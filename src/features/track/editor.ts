/**
 * @file 線路の作図と端点の編集を管理する。
 * @see [地域・間取りの線路編集](../../../docs/specs/L5/editor.track-lines.md)
 */
import { CANVAS_METRICS } from '../canvas/metrics.ts';
import type { Cell, GridPoint } from '../../models/map.ts';
import type { TrackSurface, TrackSegment, TrackConnection } from './model.ts';
import { hitTrack, snapTrackEndpoint, trackEndpoint, trackPath, trackSegmentError } from './geometry.ts';
import { cleanTrackConnections } from './connection-edit.ts';
import { drawTrackLines } from './render.ts';

/** 地域と間取りが共有する線路の操作状態。文書の変更確定はホストへ返す。 */
export class TrackEditor {
  /**
   * フィルターの変更を止める未確定操作があるか調べる。
   * @param なし
   * @returns 作業中か
   */
  get editing(): boolean {
    return !!(this.start || this.resize);
  }
  selected: string | null = null;
  eraseCandidate: string | null = null;
  private start: { point: GridPoint; connection?: TrackConnection } | null = null;
  private preview: TrackSegment | null = null;
  private pending: TrackSegment[] = [];
  private resize: { end: 'start' | 'end'; original: TrackSegment } | null = null;
  private context = '';
  /**
   * 画面を切り替えた場合に一時状態を破棄する。
   * @param id 編集画面の識別子
   * @returns なし
   */
  view(id: string): void {
    if (this.context !== id) {
      this.reset();
      this.context = id;
    }
  }
  /**
   * 仮線・選択を解除する。
   * @param なし
   * @returns なし
   */
  reset(): void {
    this.cancel();
    this.selected = null;
    this.eraseCandidate = null;
  }
  /**
   * 仮線や伸縮を中断する。
   * @param なし
   * @returns なし
   */
  cancel(): void {
    this.start = null;
    this.preview = null;
    this.resize = null;
    this.pending = [];
  }
  /**
   * 線路の仮線・連続描画・伸縮が進行中なら中断する。
   * @param なし
   * @returns 中断した場合true
   */
  cancelPending(): boolean {
    if (!this.start && !this.resize) {
      return false;
    }
    this.cancel();
    return true;
  }
  /**
   * 作成中のクリック済み区間を含む検証・描画用の編集面を返す。
   * @param surface 確定済みの編集面
   * @returns 作成中の区間を含む編集面
   */
  private draftSurface(surface: TrackSurface): TrackSurface {
    return { ...surface, trackLines: [...(surface.trackLines ?? []), ...this.pending] };
  }
  /**
   * クリック済みの区間をEnterで一括確定するために検証する。ポインタ追従中の仮線は含めない。
   * @param surface 確定済みの編集面
   * @returns 作成中か、確定候補とエラー
   */
  confirm(surface: TrackSurface): { handled: boolean; candidates?: TrackSegment[]; issue?: string } {
    if (!this.start || this.resize) {
      return { handled: false };
    }
    if (!this.pending.length) {
      return { handled: true, issue: '線路の終点がありません。' };
    }
    const draft = this.draftSurface(surface);
    for (const candidate of this.pending) {
      const issue = trackSegmentError(draft, candidate);
      if (issue) {
        return { handled: true, issue };
      }
    }
    return { handled: true, candidates: structuredClone(this.pending) };
  }
  /**
   * 現在選択中の線路を取得する。
   * @param surface 編集面
   * @returns 選択中の線路
   */
  selection(surface: TrackSurface): TrackSegment | undefined {
    return surface.trackLines?.find(
      /**
       * 選択IDと照合する。
       * @param line 線路
       * @returns 選択中か
       */
      line => line.id === this.selected,
    );
  }
  /**
   * 端点アンカー・線路線を選択するか、作成中の通過点をクリックで追加する。
   * @param surface 編集面
   * @param at ポインタ位置
   * @param tolerance 許容距離
   * @param drawing 線路描画ツールか
   * @param selecting 選択を優先するか
   * @returns 操作を処理したかとエラー
   */
  down(
    surface: TrackSurface,
    at: Cell,
    tolerance: number,
    drawing: boolean,
    selecting: boolean,
  ): { handled: boolean; issue?: string } {
    const selected = this.selection(surface);
    if (selected && !this.start) {
      for (const end of ['start', 'end'] as const) {
        const p = trackEndpoint(surface, selected, end);
        if (Math.hypot(at.x - p.x, at.y - p.y) <= tolerance) {
          this.resize = { end, original: structuredClone(selected) };
          this.preview = structuredClone(selected);
          return { handled: true };
        }
      }
    }
    if (selecting || !drawing) {
      const line = hitTrack(surface, at, tolerance);
      this.selected = line?.id ?? null;
      if (line) {
        this.cancel();
        return { handled: true };
      }
      return { handled: false };
    }
    const draft = this.draftSurface(surface);
    const endpoint = snapTrackEndpoint(draft, at, tolerance);
    if (!this.start) {
      this.selected = null;
      this.start = endpoint;
      this.move(surface, at, tolerance);
      return { handled: true };
    }
    const candidate = this.candidate(endpoint);
    const issue = trackSegmentError(draft, candidate);
    if (issue) {
      return { handled: true, issue };
    }
    this.pending.push({ ...candidate, id: crypto.randomUUID() });
    this.start = endpoint;
    this.preview = null;
    return { handled: true };
  }
  /**
   * ポインタに追従して仮線を更新する。
   * @param surface 編集面
   * @param at ポインタ
   * @param tolerance 接続許容距離
   * @returns 操作中ならtrue
   */
  move(surface: TrackSurface, at: Cell, tolerance: number): boolean {
    if (this.resize) {
      const endpoint = snapTrackEndpoint(surface, at, tolerance, this.resize.original.id);
      const field = this.resize.end === 'start' ? 'startConnection' : 'endConnection';
      this.preview = { ...this.resize.original, [this.resize.end]: endpoint.point };
      delete this.preview[field];
      if (endpoint.connection) {
        this.preview[field] = endpoint.connection;
      }
      return true;
    }
    if (!this.start) {
      return false;
    }
    this.preview = this.candidate(snapTrackEndpoint(this.draftSurface(surface), at, tolerance));
    return true;
  }
  /**
   * 伸縮操作の完了時に候補を返す。
   * @param surface 編集面
   * @returns 操作の有無と候補またはエラー
   */
  up(surface: TrackSurface): { handled: boolean; candidate?: TrackSegment; issue?: string } {
    if (!this.resize || !this.preview) {
      return { handled: false };
    }
    const candidate = this.preview;
    const issue = trackSegmentError(surface, candidate);
    this.resize = null;
    this.preview = null;
    return issue ? { handled: true, issue } : { handled: true, candidate };
  }
  /**
   * 始点と指定終点から候補を作る。
   * @param endpoint 終点
   * @returns 未確定の線路
   */
  private candidate(endpoint: { point: GridPoint; connection?: TrackConnection }): TrackSegment {
    return {
      id: 'track-preview',
      start: this.start!.point,
      end: endpoint.point,
      ...(this.start!.connection ? { startConnection: this.start!.connection } : {}),
      ...(endpoint.connection ? { endConnection: endpoint.connection } : {}),
    };
  }
  /**
   * 候補を新規登録または更新する。
   * @param surface 編集面
   * @param candidate 確定する線
   * @returns なし
   */
  apply(surface: TrackSurface, candidate: TrackSegment): void {
    surface.trackLines ??= [];
    const index = surface.trackLines.findIndex(
      /**
       * 既存の編集対象を探す。
       * @param line 線路
       * @returns 対象か
       */
      line => line.id === candidate.id,
    );
    if (index >= 0) {
      surface.trackLines[index] = candidate;
    } else {
      const id = candidate.id === 'track-preview' ? crypto.randomUUID() : candidate.id;
      surface.trackLines.push({ ...candidate, id });
    }
    cleanTrackConnections(surface);
  }
  /**
   * 選択中の線を削除する。
   * @param surface 編集面
   * @returns 削除した場合true
   */
  remove(surface: TrackSurface): boolean {
    const index =
      surface.trackLines?.findIndex(
        /**
         * 選択IDを照合する。
         * @param line 線路
         * @returns 対象か
         */
        line => line.id === this.selected,
      ) ?? -1;
    if (index < 0) {
      return false;
    }
    surface.trackLines!.splice(index, 1);
    cleanTrackConnections(surface);
    this.reset();
    return true;
  }
  /**
   * 仮線と端点アンカーを画面へ描く。
   * @param ctx 描画先
   * @param surface 編集面
   * @param scale 基準セル画素
   * @param ox 横原点
   * @param oy 縦原点
   * @returns なし
   */
  draw(ctx: CanvasRenderingContext2D, surface: TrackSurface, scale: number, ox: number, oy: number): void {
    const step = scale / surface.division;
    const erasing = this.eraseCandidate !== null;
    const selected = erasing
      ? surface.trackLines?.find(
          /**
           * 描画直前の図面で消去候補を照合する。
           * @param line 線路
           * @returns 消去候補か
           */
          line => line.id === this.eraseCandidate,
        )
      : this.selection(surface);
    const transform = ctx.getTransform();
    ctx.save();
    ctx.beginPath();
    ctx.rect(
      CANVAS_METRICS.rulerPx,
      CANVAS_METRICS.rulerPx,
      Math.max(0, ctx.canvas.width / Math.abs(transform.a || 1) - CANVAS_METRICS.rulerPx),
      Math.max(0, ctx.canvas.height / Math.abs(transform.d || 1) - CANVAS_METRICS.rulerPx),
    );
    ctx.clip();
    if (this.preview || this.pending.length) {
      const draft = this.draftSurface(surface);
      const preview = this.preview;
      ctx.save();
      ctx.globalAlpha = 0.75;
      const issue = preview ? trackSegmentError(draft, preview) : undefined;
      if (issue) {
        ctx.globalAlpha = 0.4;
      }
      drawTrackLines(
        ctx,
        {
          ...draft,
          trackLines: [
            ...(draft.trackLines ?? []).filter(
              /**
               * 伸縮中の元線を除く。
               * @param line 線路
               * @returns 元線以外か
               */
              line => line.id !== preview?.id,
            ),
            ...(preview ? [preview] : []),
          ],
        },
        scale,
        ox,
        oy,
      );
      if (issue && preview) {
        const p = trackEndpoint(draft, preview, 'end');
        ctx.strokeStyle = '#ce4040';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ox + p.x * step, oy + p.y * step, 5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (selected) {
      ctx.save();
      ctx.strokeStyle = erasing ? '#e43131' : '#26734c';
      ctx.fillStyle = '#fff';
      ctx.lineWidth = erasing ? 5 : 2;
      const path = trackPath(surface, selected);
      ctx.beginPath();
      ctx.moveTo(ox + path[0].x * step, oy + path[0].y * step);
      for (const p of path.slice(1)) {
        ctx.lineTo(ox + p.x * step, oy + p.y * step);
      }
      ctx.stroke();
      if (!erasing) {
        for (const p of [trackEndpoint(surface, selected, 'start'), trackEndpoint(surface, selected, 'end')]) {
          ctx.fillRect(ox + p.x * step - 4, oy + p.y * step - 4, 8, 8);
          ctx.strokeRect(ox + p.x * step - 4, oy + p.y * step - 4, 8, 8);
        }
      }
      ctx.restore();
    }
    ctx.restore();
  }
}
