import { tunnelPortal, hitTunnelPortal } from './portal.ts';
import type { Cell } from '../../models/map.ts';
import { key } from '../../utils/grid.ts';
import type { Tunnel, TunnelSurface } from './model.ts';
import { trackLinesOverlap } from '../track/line-geometry.ts';
import { distance, isRoad, roadTunnel, roadTunnelCells, trackTunnel, tunnelTrackPoint, pathLength } from './geometry.ts';
import { roadTunnelDots, roadDotSpacing, insertRoadGuideAnchor, nearestRoadGuidePoint, moveRoadGuide } from './road-guide.ts';
import { drawRoadDots, drawTunnels } from './render.ts';

/** 隧道の未確定状態とガイドの調整を管理する。 */
export class TunnelEditor {
  selected: string | null = null;
  target: 'auto' | 'road' | 'track' = 'auto';
  preview: Tunnel | null = null;
  private start: { kind: 'road'; point: Cell } | { kind: 'track'; point: Cell; id: string } | null = null;
  private hover = '';
  private context = '';
  private ready = false;
  private editingId: string | null = null;
  private drag: { index: number; at: Cell; original: Cell[]; distances: number[]; dot: boolean } | null = null;
  /** 編集面が変わったら一時状態を破棄する。@param context 編集面ID @returns なし */
  view(context: string): void { if (context !== this.context) { this.reset(); this.context = context; } }
  /** 設置途中と選択を取り消す。@param なし @returns なし */
  reset(): void { this.cancel(); this.selected = null; }
  /** 作成中またはガイド調整中の候補を破棄する。@param なし @returns 取り消したか */
  cancel(): boolean { const pending = !!this.start || this.ready || !!this.drag; this.start = null; this.preview = null; this.hover = ''; this.drag = null; this.ready = false; this.editingId = null; return pending; }
  /** 選択中の隧道を返す。@param surface 編集面 @returns 隧道またはundefined */
  selection(surface: TunnelSurface): Tunnel | undefined { return surface.tunnels?.find(/** 選択IDを照合する。@param tunnel 隧道 @returns 選択対象か */ tunnel => tunnel.id === this.selected); }
  /** 坑口から隧道を選ぶ。@param surface 編集面 @param at ポインタ @param tolerance 許容距離 @param step 分割セル当たりのCSS画素 @returns 選択したか */
  select(surface: TunnelSurface, at: Cell, tolerance: number, step: number): boolean {
    for (const tunnel of surface.tunnels ?? []) if (hitTunnelPortal(tunnelPortal(tunnel, 0, step), at, tolerance) || hitTunnelPortal(tunnelPortal(tunnel, 1, step), at, tolerance)) { this.cancel(); this.selected = tunnel.id; return true; }
    this.selected = null; return false;
  }
  /** 入口または出口を指定する。道路はガイド確認に進み、軌道はそのまま候補を返す。@param surface 編集面 @param at ポインタ @param tolerance 軌道選択距離 @returns 確定候補または説明 */
  down(surface: TunnelSurface, at: Cell, tolerance: number): { candidate?: Tunnel; issue?: string } {
    if (this.ready) return {};
    if (!this.start) {
      const track = this.target !== 'road' ? tunnelTrackPoint(surface, at, tolerance) : undefined;
      if (track) this.start = { kind: 'track', ...track };
      else if (this.target !== 'track' && isRoad(surface, key(Math.floor(at.x), Math.floor(at.y)))) this.start = { kind: 'road', point: at };
      else return { issue: '道または軌道上で入口をクリックしてください。' };
      this.selected = null; return {};
    }
    this.move(surface, at, tolerance, true);
    if (!this.preview) return { issue: '入口とつながる道・軌道上で出口を指定してください。' };
    if (this.preview.kind === 'road') { this.ready = true; return {}; }
    const candidate = this.preview;
    if (overlap(surface, candidate)) return { issue: '既存の隧道と重なるため設置できません。' };
    this.cancel(); this.selected = candidate.id; return { candidate };
  }
  /** ポインタ位置から候補区間またはガイドの操作点を更新する。@param surface 編集面 @param at ポインタ @param tolerance 軌道選択距離 @param force キャッシュを無視するか @returns 処理中ならtrue */
  move(surface: TunnelSurface, at: Cell, tolerance: number, force = false): boolean {
    if (this.drag && this.preview) { this.preview.path = moveRoadGuide(this.drag.original, this.drag.index, { x: at.x - this.drag.at.x, y: at.y - this.drag.at.y }, roadDotSpacing(surface) * 1.5, this.drag.distances); if (this.drag.dot) this.preview.dotPhase = pathLength(this.preview.path.slice(0, this.drag.index + 1)) % roadDotSpacing(surface); return true; }
    if (!this.start || this.ready) return false;
    const k = `${Math.floor(at.x * 4)},${Math.floor(at.y * 4)}`; if (!force && this.hover === k) return true; this.hover = k;
    if (this.start.kind === 'road') this.preview = isRoad(surface, key(Math.floor(at.x), Math.floor(at.y))) ? roadTunnel(surface, this.start.point, at) : null;
    else { const end = tunnelTrackPoint(surface, at, tolerance); this.preview = end ? trackTunnel(surface, this.start, end) : null; }
    return true;
  }
  /** 表示中の●またはガイド線をつかんでドラッグを開始する。@param surface 編集面 @param at ポインタ @param tolerance 許容距離 @returns 開始したか */
  beginGuideDrag(surface: TunnelSurface, at: Cell, tolerance: number): boolean {
    const tunnel = this.ready ? this.preview : this.selection(surface); if (!tunnel || tunnel.kind !== 'road') return false;
    let chosen: ReturnType<typeof roadTunnelDots>[number] | undefined, best = tolerance;
    for (const dot of roadTunnelDots(tunnel, surface)) { const d = distance(dot.point, at); if (d <= best) { best = d; chosen = dot; } }
    const nearest = chosen ? undefined : nearestRoadGuidePoint(tunnel.path, at);
    if (!chosen && (!nearest || nearest.distance > tolerance || nearest.along < .1 || nearest.along > pathLength(tunnel.path) - .1)) return false;
    if (!this.ready) { this.preview = structuredClone(tunnel); this.editingId = tunnel.id; this.ready = true; }
    const anchor = insertRoadGuideAnchor(this.preview!.path, chosen ?? nearest!, this.preview!.guideDistances);
    this.preview!.path = anchor.path; this.preview!.guideDistances = anchor.distances;
    this.drag = { index: anchor.index, at, original: anchor.path, distances: anchor.distances, dot: !!chosen }; return true;
  }
  /** ガイドのドラッグを終了する。@param なし @returns ドラッグしていたか */
  endGuideDrag(): boolean { if (!this.drag) return false; this.drag = null; return true; }
  /** 確定前の道路ガイドかを返す。@param なし @returns 確認中ならtrue */
  confirming(): boolean { return this.ready; }
  /** 調整中の既存隧道のIDを返す。@param なし @returns 非表示にするID */
  hiddenId(): string | undefined { return this.editingId ?? undefined; }
  /** 候補の点がすべて道の上にあるか調べる。@param surface 編集面 @returns 点が道の上ならtrue */
  valid(surface: TunnelSurface): boolean { return !!this.preview && roadTunnelDots(this.preview, surface).every(/** 道路上の点だけを許可する。@param dot 点 @returns 道路上か */ dot => dot.onRoad); }
  /** 道路のガイドを確定するための候補を返す。@param surface 編集面 @returns 候補または理由 */
  confirm(surface: TunnelSurface): { candidate?: Tunnel; issue?: string } {
    if (!this.ready || !this.preview) return { issue: '隧道の入口と出口を指定してください。' };
    if (!this.valid(surface)) return { issue: '赤い点が道の上に来るようガイドを調整してください。' };
    const candidate = structuredClone(this.preview); candidate.cells = roadTunnelCells(surface, candidate.path, candidate.widths);
    if (overlap(surface, candidate, this.editingId)) return { issue: '既存の隧道と重なるため設置できません。' };
    this.cancel(); this.selected = candidate.id; return { candidate };
  }
  /** 仮の隧道とガイド・操作点を描く。@param ctx 描画先 @param surface 編集面 @param scale 基準セル画素 @param ox 横原点 @param oy 縦原点 @returns なし */
  draw(ctx: CanvasRenderingContext2D, surface: TunnelSurface, scale: number, ox: number, oy: number): void {
    const tunnel = this.preview ?? this.selection(surface), step = scale / surface.division;
    ctx.save(); ctx.beginPath(); ctx.rect(32, 32, ctx.canvas.width, ctx.canvas.height); ctx.clip();
    if (tunnel) {
      if (this.preview) drawTunnels(ctx, { ...surface, tunnels: [tunnel] }, scale, ox, oy);
      ctx.strokeStyle = '#26734c'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(ox + tunnel.path[0].x * step, oy + tunnel.path[0].y * step); for (const p of tunnel.path.slice(1)) ctx.lineTo(ox + p.x * step, oy + p.y * step); ctx.stroke();
      if (tunnel.kind === 'road') {
        drawRoadDots(ctx, tunnel, surface, scale, ox, oy, true);
      }
      for (const p of [tunnel.path[0], tunnel.path.at(-1)!]) { ctx.beginPath(); ctx.arc(ox + p.x * step, oy + p.y * step, 5, 0, Math.PI * 2); ctx.stroke(); }
    } else if (this.start) { const p = this.start.point; ctx.strokeStyle = '#26734c'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(ox + p.x * step, oy + p.y * step, 5, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
  }
  /** 入口指定済みかを返す。@param なし @returns 指定済みならtrue */
  pending(): boolean { return !!this.start && !this.ready; }
}

/** 既存の隧道と候補が重なるか調べる。@param surface 編集面 @param candidate 候補 @param ignored 編集中のID @returns 重なればtrue */
function overlap(surface: TunnelSurface, candidate: Tunnel, ignored?: string | null): boolean {
  for (const existing of surface.tunnels ?? []) {
    if (existing.id === ignored || candidate.kind !== existing.kind) continue;
    if (candidate.kind === 'road' ? candidate.cells.some(/** セルの重なりを調べる。@param value セル @returns 重なるか */ value => existing.cells.includes(value)) : pathsOverlap(candidate, existing)) return true;
  } return false;
}
/** 軌道隧道同士に正の長さの重なりがあるか確認する。@param a 隧道 @param b 隧道 @returns 重なればtrue */
function pathsOverlap(a: Tunnel,b: Tunnel): boolean { for(let i=1;i<a.path.length;i++)for(let j=1;j<b.path.length;j++)if(trackLinesOverlap({start:a.path[i-1],end:a.path[i]},{start:b.path[j-1],end:b.path[j]}))return true;return false; }
