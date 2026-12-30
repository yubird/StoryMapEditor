/**
 * @file 地域と間取りの線路・トンネルの編集操作を処理する。
 * @see [地域・間取りの線路編集](../../docs/specs/L5/editor.track-lines.md)
 */
import type { InputDialog } from '../components/dialog.ts';
import { inspectorSelection } from '../components/inspector-details.ts';
import { CANVAS_METRICS, canvasToGrid } from '../features/canvas/metrics.ts';
import { VIEW_MARGIN } from '../features/canvas/viewport.ts';
import { validateLevels } from '../features/floorplan/levels.ts';
import { editSnapshot } from '../features/history/edit-snapshot.ts';
import { nameSettingsFields } from '../features/labels/settings-fields.ts';
import { selectedWriting } from '../features/labels/writing.ts';
import { MIN_FONT_SIZE } from '../features/labels/defaults.ts';
import { hitTrack } from '../features/track/geometry.ts';
import { repairTrackEnds } from '../features/track/reconnect.ts';
import { TrackEditor } from '../features/track/editor.ts';
import type { TrackSegment, TrackSurface } from '../features/track/model.ts';
import { validateTrackLines } from '../features/track/persistence.ts';
import { portalRotationCursor } from '../features/tunnel/portal.ts';
import { tunnelHitTolerance } from '../features/tunnel/mountain-draft.ts';
import { TunnelEditor } from '../features/tunnel/editor.ts';
import type { TunnelSurface } from '../features/tunnel/model.ts';
import {
  createEndpointTunnel,
  endpointLabelPosition,
  moveEndpointLabel,
  setTunnelPath,
  tunnelPath,
} from '../features/tunnel/endpoints.ts';
import { hitTunnelLabel } from '../features/tunnel/render.ts';
import type { Cell, MapDocument, Tool } from '../models/map.ts';
import type { FloorplanEditor } from '../modes/floorplan/editor.ts';
import { element } from '../utils/element.ts';

interface RailToolHost {
  readonly canvas: HTMLCanvasElement;
  readonly context: CanvasRenderingContext2D;
  readonly stage: HTMLElement;
  readonly dialog: InputDialog;
  readonly floorplan: FloorplanEditor;
  readonly doc: MapDocument;
  readonly measuring: boolean;
  readonly tool: Tool;
  setTunnelTool(tool: 'select' | 'tunnel'): void;
  scale(): number;
  measureView(): string;
  actionButton(parent: HTMLElement, action: string, text: string, disabled?: boolean): void;
  clearSelection(): void;
  restoreDocument(doc: MapDocument): void;
  commit(before: MapDocument, trackId?: string): void;
  update(): void;
  requestRender(): void;
  message(message: string, error?: boolean): void;
}

export class RailTools {
  readonly trackEditor = new TrackEditor();
  readonly tunnelEditor = new TunnelEditor();
  private tunnelDrag: {
    before: MapDocument;
    id: string;
    start: Cell;
    initial: Cell;
    part: 'label' | 'start' | 'end';
    moved: boolean;
    rotation?: { pointer: number; initial: number };
  } | null = null;

  /**
   * 地域と間取りの線路・トンネル操作を管理する。
   * @param host 編集画面との接続
   * @returns なし
   */
  constructor(private readonly host: RailToolHost) {}

  /**
   * 現在のトンネル編集面を返す。
   * @param なし
   * @returns 地域または間取り
   */
  tunnelSurface(): TunnelSurface {
    return this.host.floorplan.plan() ?? this.host.doc;
  }
  /**
   * トンネルの選択と設置操作を処理する。
   * @param event ポインタ
   * @returns 処理したか
   */
  tunnelDown(event: PointerEvent): boolean {
    const plan = this.host.floorplan.plan();
    const tool = plan ? this.host.floorplan.tool : this.host.tool;
    if (
      this.host.measuring ||
      this.host.floorplan.buildingReview ||
      event.button !== 0 ||
      (plan && plan.level !== '1階') ||
      !['select', 'tunnel'].includes(tool)
    ) {
      return false;
    }
    const surface = this.tunnelSurface();
    const at = this.trackPointer(event);
    const tolerance = tunnelHitTolerance(this.host.scale() / surface.division);
    const rect = this.host.canvas.getBoundingClientRect();
    if (event.clientX - rect.left < CANVAS_METRICS.rulerPx || event.clientY - rect.top < CANVAS_METRICS.rulerPx) {
      return false;
    }
    this.tunnelEditor.view(this.host.measureView());
    if (tool === 'select') {
      const angle = this.tunnelEditor.handleAngle(surface, at, this.host.scale() / surface.division);
      if (angle !== null) {
        const tunnel = this.tunnelEditor.selection(surface)!;
        const part = this.tunnelEditor.end ? 'end' : 'start';
        this.tunnelDrag = {
          before: editSnapshot(this.host.doc, this.host.floorplan.activeId ?? undefined),
          id: tunnel.id,
          start: at,
          initial: { ...tunnel[part] },
          part,
          moved: false,
          rotation: { pointer: angle, initial: tunnel[part].angleDeg },
        };
        this.host.canvas.setPointerCapture(event.pointerId);
        this.host.canvas.focus();
        return true;
      }
    }
    if (at.x < 0 || at.y < 0 || at.x >= surface.cols * surface.division || at.y >= surface.rows * surface.division) {
      return false;
    }
    if (!plan && tool === 'tunnel') {
      const draft = this.tunnelEditor.mountain;
      draft.down(this.host.doc, at, this.host.scale() / surface.division);
      if (draft.dragIndex !== undefined) {
        this.host.canvas.setPointerCapture(event.pointerId);
      }
      this.host.clearSelection();
      this.host.canvas.focus();
      this.host.update();
      return true;
    }
    const portalSelected =
      tool === 'select' && this.tunnelEditor.select(surface, at, tolerance, this.host.scale() / surface.division);
    if (tool === 'select' && (!portalSelected || event.metaKey || event.ctrlKey)) {
      const step = this.host.scale() / surface.division;
      const ox = CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.host.stage.scrollLeft;
      const oy = CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.host.stage.scrollTop;
      const label = [...(surface.tunnels ?? [])].reverse().find(
        /**
         * 表示された名前を探す。
         * @param tunnel トンネル
         * @returns 名前に当たったか
         */
        tunnel =>
          hitTunnelLabel(this.host.context, tunnel, step, this.host.scale(), ox, oy, {
            x: event.clientX - rect.left,
            y: event.clientY - rect.top,
          }),
      );
      if (label) {
        this.tunnelEditor.selectTunnel(label.id);
        this.trackEditor.reset();
        this.host.clearSelection();
        if (event.metaKey || event.ctrlKey) {
          this.tunnelDrag = {
            before: editSnapshot(this.host.doc, this.host.floorplan.activeId ?? undefined),
            id: label.id,
            start: at,
            part: 'label',
            initial: endpointLabelPosition(label),
            moved: false,
          };
          this.host.canvas.setPointerCapture(event.pointerId);
        }
        this.host.canvas.focus();
        this.host.update();
        return true;
      }
    }
    if (tool === 'select') {
      if (!portalSelected) {
        return false;
      }
      const tunnel = this.tunnelEditor.selection(surface)!;
      const part = this.tunnelEditor.end ? 'end' : 'start';
      if (!tunnel.controls) {
        this.tunnelDrag = {
          before: editSnapshot(this.host.doc, this.host.floorplan.activeId ?? undefined),
          id: tunnel.id,
          start: at,
          part,
          initial: { ...tunnel[part] },
          moved: false,
        };
        this.host.canvas.setPointerCapture(event.pointerId);
      }
      this.trackEditor.reset();
    } else {
      const candidate = this.tunnelEditor.down(surface, at);
      if (candidate) {
        const before = editSnapshot(this.host.doc, this.host.floorplan.activeId ?? undefined);
        surface.tunnels = [...(surface.tunnels ?? []), candidate];
        this.host.commit(before);
      }
    }
    this.host.clearSelection();
    this.host.canvas.focus();
    this.host.update();
    return true;
  }
  /**
   * ドラッグ中の坑口または名称中心を更新する。
   * @param event ポインタ
   * @returns 処理したか
   */
  tunnelMove(event: PointerEvent): boolean {
    const surface = this.tunnelSurface();
    const at = this.trackPointer(event);
    if (!this.host.floorplan.plan() && !this.host.measuring && this.host.tool === 'tunnel') {
      this.tunnelEditor.mountain.move(this.host.doc, at);
      this.host.requestRender();
      return true;
    }
    if (this.tunnelDrag) {
      const drag = this.tunnelDrag;
      const tunnel = surface.tunnels?.find(
        /**
         * ドラッグ対象を探す。
         * @param item トンネル
         * @returns 対象か
         */
        item => item.id === drag.id,
      );
      if (tunnel && (drag.moved || at.x !== drag.start.x || at.y !== drag.start.y)) {
        const position = { x: drag.initial.x + at.x - drag.start.x, y: drag.initial.y + at.y - drag.start.y };
        if (drag.part === 'label') {
          moveEndpointLabel(tunnel, position);
        } else if (drag.rotation) {
          const dx = at.x - drag.initial.x;
          const dy = at.y - drag.initial.y;
          if (dx || dy) {
            const angle = Math.atan2(dy, dx);
            tunnel[drag.part].angleDeg =
              (drag.rotation.initial + ((angle - drag.rotation.pointer) * 180) / Math.PI + 720) % 360;
            this.host.canvas.style.cursor = portalRotationCursor(angle);
          }
        } else if (
          position.x >= 0 &&
          position.y >= 0 &&
          position.x < surface.cols * surface.division &&
          position.y < surface.rows * surface.division
        ) {
          Object.assign(tunnel[drag.part], position);
        }
        drag.moved = true;
        this.host.requestRender();
      }
      return true;
    }
    if (
      !event.buttons &&
      !event.altKey &&
      !this.host.measuring &&
      (this.host.floorplan.plan() ? this.host.floorplan.tool : this.host.tool) === 'select'
    ) {
      const angle = this.tunnelEditor.handleAngle(surface, at, this.host.scale() / surface.division);
      if (angle !== null) {
        this.host.canvas.style.cursor = portalRotationCursor(angle);
        return true;
      }
    }
    return false;
  }
  /**
   * 選択したトンネルの操作を右ペインへ表示する。
   * @param なし
   * @returns なし
   */
  tunnelInspector(): void {
    this.tunnelEditor.view(this.host.measureView());
    const surface = this.tunnelSurface();
    const tunnel = this.tunnelEditor.selection(surface);
    const tool = this.host.floorplan.plan() ? this.host.floorplan.tool : this.host.tool;
    if (!tunnel && tool !== 'tunnel') {
      return;
    }
    const actions = element('#selection-actions');
    actions.replaceChildren();
    inspectorSelection(
      element('#selection-info'),
      tunnel ? 'トンネル' : '選択されていません',
      tunnel?.name,
      tunnel?.subtitle,
    );
    if (!this.host.floorplan.plan() && tool === 'tunnel' && this.tunnelEditor.mountain.points.length) {
      const editing = this.tunnelEditor.mountain.points.length >= 2;
      inspectorSelection(element('#selection-info'), editing ? '経路の下書き' : '始点の坑口');
      if (editing) {
        this.host.actionButton(actions, 'tunnel-confirm', '確定');
      }
      this.host.actionButton(actions, 'tunnel-cancel', 'キャンセル');
      return;
    }
    if (tunnel) {
      if (tunnel.controls) {
        this.host.actionButton(actions, 'tunnel-edit-path', 'トンネルを編集');
      }
      this.host.actionButton(actions, 'tunnel-settings', '表示を設定');
      this.host.actionButton(actions, 'tunnel-delete', 'トンネルを削除');
    }
  }
  /**
   * 確定済みの経路を下書きへ複製する。
   * @param なし
   * @returns なし
   */
  editPath(): void {
    const editor = this.tunnelEditor;
    const tunnel = editor.selection(this.host.doc);
    if (!tunnel?.controls) {
      return;
    }
    editor.reset();
    editor.mountain.editingId = tunnel.id;
    editor.mountain.points = tunnelPath(tunnel).map(
      /**
       * 座標を複製する。
       * @param p 頂点
       * @returns 下書き座標
       */
      p => ({ x: p.x, y: p.y }),
    );
    editor.mountain.size = tunnel.portalSize ?? '中';
    this.host.setTunnelTool('tunnel');
    this.host.canvas.focus();
    this.host.update();
  }
  /**
   * 配置条件を満たす下書きを一つの履歴操作として反映する。
   * @param なし
   * @returns なし
   */
  confirmPath(): void {
    if (this.host.floorplan.plan()) {
      return;
    }
    const doc = this.host.doc;
    const draft = this.tunnelEditor.mountain;
    const issue = draft.issue(doc);
    if (issue) {
      this.host.message(issue, true);
      this.host.canvas.focus();
      return;
    }
    const before = editSnapshot(doc);
    const points = draft.points;
    const existing = doc.tunnels?.find(
      /**
       * 編集元を探す。
       * @param item トンネル
       * @returns ID一致
       */
      item => item.id === draft.editingId,
    );
    const tunnel = existing ?? createEndpointTunnel(points[0], points[points.length - 1], 12);
    setTunnelPath(tunnel, points);
    tunnel.portalSize = draft.size;
    if (!existing) {
      (doc.tunnels ??= []).push(tunnel);
    }
    this.tunnelEditor.selectTunnel(tunnel.id);
    this.host.setTunnelTool('select');
    this.host.canvas.focus();
    this.host.commit(before);
  }
  /**
   * 経路の再編集を取り消して元の選択へ戻る。
   * @param なし
   * @returns 下書きがあったか
   */
  cancelPath(): boolean {
    const id = this.tunnelEditor.mountain.editingId;
    if (!id) {
      return this.tunnelEditor.cancel();
    }
    this.tunnelEditor.selectTunnel(id);
    this.host.setTunnelTool('select');
    return true;
  }
  /**
   * トンネルの属性を変更する。
   * @param なし
   * @returns 完了
   */
  async editTunnel(): Promise<void> {
    const tunnel = this.tunnelEditor.selection(this.tunnelSurface());
    if (!tunnel) {
      return;
    }
    const minimum = this.host.floorplan.plan() ? MIN_FONT_SIZE.floorplan : MIN_FONT_SIZE.map;
    const fields = nameSettingsFields(tunnel.name, {
      nameRequired: false,
      subtitle: tunnel.subtitle,
      writing: tunnel.writing,
      size: { value: tunnel.fontSize, minimum },
      section: 'トンネル',
    });
    if (tunnel.controls) {
      fields.push({
        id: 'portalSize',
        label: '坑口のサイズ',
        type: 'select',
        options: ['小', '中', '大'],
        value: tunnel.portalSize ?? '中',
      });
    }
    const values = await this.host.dialog.open('表示を設定', fields);
    if (!values) {
      return;
    }
    const before = editSnapshot(this.host.doc, this.host.floorplan.activeId ?? undefined);
    if (tunnel.controls && (values.portalSize === '小' || values.portalSize === '中' || values.portalSize === '大')) {
      tunnel.portalSize = values.portalSize;
    }
    tunnel.name = values.name;
    tunnel.subtitle = values.subtitle;
    tunnel.fontSize = Number(values.size);
    tunnel.writing = selectedWriting(values.writing);
    this.host.commit(before);
  }
  /**
   * 一組の坑口とトンネル範囲を削除する。
   * @param なし
   * @returns なし
   */
  deleteTunnel(): void {
    const surface = this.tunnelSurface();
    const selected = this.tunnelEditor.selected;
    if (!selected) {
      return;
    }
    const before = editSnapshot(this.host.doc, this.host.floorplan.activeId ?? undefined);
    surface.tunnels = surface.tunnels?.filter(
      /**
       * 削除対象を除く。
       * @param tunnel トンネル
       * @returns 残すか
       */
      tunnel => tunnel.id !== selected,
    );
    if (!surface.tunnels?.length) {
      delete surface.tunnels;
    }
    this.tunnelEditor.reset();
    this.host.commit(before);
  }
  /**
   * 経路編集中の右クリックを処理する。
   * @param event 右クリック
   * @returns 下書きが操作を受けたか
   */
  draftContext(event: MouseEvent): boolean {
    const draft = this.tunnelEditor.mountain;
    if (draft.points.length < 2) {
      return false;
    }
    const issue = draft.remove(
      this.trackPointer(event),
      tunnelHitTolerance(this.host.scale() / this.host.doc.division),
    );
    this.host.update();
    if (issue) {
      this.host.message(issue, true);
    }
    return true;
  }
  /**
   * 現在の線路編集面を返す。
   * @param なし
   * @returns 編集面
   */
  trackSurface(): TrackSurface {
    return this.host.floorplan.plan() ?? this.host.doc;
  }
  /**
   * 線路の選択状態を右ペインへ表示する。
   * @param なし
   * @returns なし
   */
  trackInspector(): void {
    const surface = this.trackSurface();
    if (!this.trackEditor.selection(surface)) {
      return;
    }
    inspectorSelection(element('#selection-info'), '線路');
    const actions = element('#selection-actions');
    actions.replaceChildren();
    this.trackActions(actions);
  }
  /**
   * 選択中の線路に対する操作を右ペインと文脈メニューに配置する。
   * @param actions 操作の表示先
   * @returns なし
   */
  trackActions(actions: HTMLElement): void {
    if (!this.host.floorplan.plan() && this.host.tool === 'select') {
      this.host.actionButton(actions, 'track-edit', '線路を編集');
    }
    this.host.actionButton(actions, 'track-delete', '線路を削除');
  }
  /**
   * ポインタを線路編集面の分割セル座標へ変換する。
   * @param event ポインタ
   * @returns 座標
   */
  private trackPointer(event: MouseEvent): Cell {
    const rect = this.host.canvas.getBoundingClientRect();
    return canvasToGrid(
      { x: event.clientX - rect.left, y: event.clientY - rect.top },
      { x: this.host.stage.scrollLeft, y: this.host.stage.scrollTop },
      this.host.scale(),
      this.trackSurface().division,
    );
  }
  /**
   * 両モード共通で線路クリックを処理する。
   * @param event ポインタ
   * @returns 操作を処理したか
   */
  trackDown(event: PointerEvent): boolean {
    const plan = this.host.floorplan.plan();
    const tool = plan ? this.host.floorplan.tool : this.host.tool;
    if (
      event.button !== 0 ||
      (plan && plan.level !== '1階') ||
      !['track', 'select'].includes(tool) ||
      this.host.floorplan.buildingReview
    ) {
      return false;
    }
    this.trackEditor.view(this.host.measureView());
    const at = this.trackPointer(event);
    const surface = this.trackSurface();
    const rect = this.host.canvas.getBoundingClientRect();
    if (
      event.clientX - rect.left < CANVAS_METRICS.rulerPx ||
      event.clientY - rect.top < CANVAS_METRICS.rulerPx ||
      at.x < 0 ||
      at.y < 0 ||
      at.x >= surface.cols * surface.division ||
      at.y >= surface.rows * surface.division
    ) {
      return false;
    }
    const result = this.trackEditor.down(
      surface,
      at,
      Math.min(0.45, 6 / (this.host.scale() / surface.division)),
      tool === 'track',
      event.shiftKey,
    );
    if (!result.handled) {
      return false;
    }
    this.host.canvas.focus();
    this.host.clearSelection();
    this.host.update();
    if (result.issue) {
      this.host.message(result.issue, true);
    }
    this.host.canvas.setPointerCapture(event.pointerId);
    return true;
  }
  /**
   * 伸縮を開始せず線路だけを選択する。
   * @param event ポインタ
   * @returns 線路が見つかったか
   */
  selectTrack(event: MouseEvent): boolean {
    const line = this.targetTrack(event);
    this.trackEditor.selected = line?.id ?? null;
    if (!line) {
      return false;
    }
    this.host.clearSelection();
    this.host.canvas.focus();
    return true;
  }
  /**
   * 右クリックと消去候補・削除で同じ線分を特定し、定規と図面外を除く。
   * @param event ポインタ位置
   * @returns 対象の線分
   */
  private targetTrack(event: MouseEvent): TrackSegment | undefined {
    const surface = this.trackSurface();
    const rect = this.host.canvas.getBoundingClientRect();
    const at = this.trackPointer(event);
    if (
      event.clientX - rect.left < CANVAS_METRICS.rulerPx ||
      event.clientY - rect.top < CANVAS_METRICS.rulerPx ||
      at.x < 0 ||
      at.y < 0 ||
      at.x >= surface.cols * surface.division ||
      at.y >= surface.rows * surface.division
    ) {
      return;
    }
    return hitTrack(surface, at, Math.min(0.45, 6 / (this.host.scale() / surface.division)));
  }
  /**
   * 消去対象が変わったときだけ赤い予告線を更新する。
   * @param event ポインタ位置
   * @returns なし
   */
  previewErase(event: PointerEvent): void {
    const id = this.targetTrack(event)?.id ?? null;
    if (this.trackEditor.eraseCandidate !== id) {
      this.trackEditor.eraseCandidate = id;
      this.host.requestRender();
    }
  }
  /**
   * クリックした線分だけを下書きから削除する。
   * @param event ポインタ位置
   * @returns なし
   */
  eraseTrack(event: PointerEvent): void {
    this.host.canvas.focus();
    const line = this.targetTrack(event);
    if (line) {
      this.trackEditor.selected = line.id;
      this.deleteTrack();
    }
  }
  /**
   * 線路の伸縮または仮線を更新する。
   * @param event ポインタ
   * @returns 操作中か
   */
  trackMove(event: PointerEvent): boolean {
    const surface = this.trackSurface();
    if (
      !this.trackEditor.move(
        surface,
        this.trackPointer(event),
        Math.min(0.45, 6 / (this.host.scale() / surface.division)),
      )
    ) {
      return false;
    }
    this.host.requestRender();
    return true;
  }
  /**
   * 線路の伸縮を確定する。
   * @param event ポインタ
   * @returns 処理したか
   */
  trackUp(event: PointerEvent): boolean {
    const surface = this.trackSurface();
    const result = this.trackEditor.up(surface);
    if (!result.handled) {
      return false;
    }
    if (result.candidate) {
      this.applyTrackCandidates([result.candidate]);
    } else {
      this.host.update();
    }
    if (result.issue) {
      this.host.message(result.issue, true);
    }
    if (this.host.canvas.hasPointerCapture(event.pointerId)) {
      this.host.canvas.releasePointerCapture(event.pointerId);
    }
    return true;
  }
  /**
   * 線分群を一操作で適用し、間取りの階層接続との競合を検証する。
   * @param candidates 確定候補
   * @returns 適用に成功した場合true
   */
  applyTrackCandidates(candidates: TrackSegment[]): boolean {
    const before = editSnapshot(this.host.doc, this.host.floorplan.activeId ?? undefined);
    try {
      const surface = this.trackSurface();
      const edited = new Set<string>();
      for (const candidate of candidates) {
        this.trackEditor.apply(surface, candidate);
        edited.add(candidate.id);
      }
      if (surface === this.host.doc) {
        repairTrackEnds(surface, edited);
      }
      validateTrackLines(surface);
      const root = this.host.floorplan.facility()?.floorplan;
      if (root) {
        validateLevels(root);
      }
      this.host.commit(before, candidates[0]?.id);
      return true;
    } catch (error) {
      this.host.restoreDocument(before);
      this.trackEditor.cancel();
      this.host.update();
      this.host.message((error as Error).message, true);
      return false;
    }
  }
  /**
   * 選択線路を削除して履歴へ記録する。
   * @param なし
   * @returns なし
   */
  deleteTrack(): void {
    const selected = this.trackEditor.selected;
    if (!selected || this.trackEditor.editing) {
      return;
    }
    const before = editSnapshot(this.host.doc, this.host.floorplan.activeId ?? undefined);
    if (this.trackEditor.remove(this.trackSurface())) {
      this.host.commit(before, selected);
    }
  }

  /**
   * トンネル名の移動またはガイドの操作を終了する。
   * @param event ポインタ
   * @returns 処理したか
   */
  tunnelUp(event: PointerEvent): boolean {
    if (this.tunnelEditor.mountain.dragIndex !== undefined) {
      const draft = this.tunnelEditor.mountain;
      if (draft.dragIndex === 0 || draft.dragIndex === draft.points.length - 1) {
        draft.move(this.host.doc, this.trackPointer(event));
        const rect = this.host.canvas.getBoundingClientRect();
        if (
          event.clientX < rect.left + CANVAS_METRICS.rulerPx ||
          event.clientY < rect.top + CANVAS_METRICS.rulerPx ||
          event.clientX >= rect.right ||
          event.clientY >= rect.bottom
        ) {
          draft.hover = undefined;
        }
      }
      const issue = draft.finishDrag();
      if (issue) {
        this.host.message(issue, true);
      }
      this.host.requestRender();
      if (this.host.canvas.hasPointerCapture(event.pointerId)) {
        this.host.canvas.releasePointerCapture(event.pointerId);
      }
      return true;
    }
    const drag = this.tunnelDrag;
    if (!drag) {
      return false;
    }
    this.tunnelDrag = null;
    if (this.host.canvas.hasPointerCapture(event.pointerId)) {
      this.host.canvas.releasePointerCapture(event.pointerId);
    }
    if (drag?.moved) {
      this.host.commit(drag.before);
    } else {
      this.host.update();
    }
    return true;
  }

  /**
   * 線路の下書きと坑口の入力・ドラッグを取り消す。
   * @param なし
   * @returns 未確定操作を取り消したか
   */
  cancelPending(): boolean {
    if (this.tunnelDrag) {
      this.cancelGesture();
      return true;
    }
    return this.trackEditor.cancelPending() || this.cancelPath();
  }
  /**
   * 進行中の線路・トンネル操作を取り消す。
   * @param なし
   * @returns なし
   */
  cancelGesture(): void {
    if (this.tunnelDrag) {
      this.host.restoreDocument(this.tunnelDrag.before);
      this.tunnelDrag = null;
    }
    this.tunnelEditor.cancel();
    this.trackEditor.reset();
  }
}
