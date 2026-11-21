import type { InputDialog } from '../components/dialog.ts';
import { selectionLabel } from '../components/selection-label.ts';
import { CANVAS_METRICS, canvasToGrid } from '../features/canvas/metrics.ts';
import { VIEW_MARGIN } from '../features/canvas/viewport.ts';
import { floorAt, floorNumber } from '../features/floorplan/floors.ts';
import { validateLevels } from '../features/floorplan/levels.ts';
import { editSnapshot } from '../features/history/edit-snapshot.ts';
import { TrackEditor } from '../features/track/editor.ts';
import type { TrackSegment, TrackSurface } from '../features/track/model.ts';
import { validateTrackLines } from '../features/track/persistence.ts';
import { reconcileTunnels } from '../features/tunnel/editing.ts';
import { TunnelEditor } from '../features/tunnel/editor.ts';
import type { TunnelSurface } from '../features/tunnel/model.ts';
import { hitTunnelLabel, tunnelLabelPosition } from '../features/tunnel/render.ts';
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
  readonly readOnly: boolean;
  readonly measuring: boolean;
  readonly tool: Tool;
  readonly editingFacility: boolean;
  scale(): number;
  measureView(): string;
  actionButton(parent: HTMLElement, action: string, text: string, disabled?: boolean): void;
  clearSelection(): void;
  restoreDocument(doc: MapDocument): void;
  commit(before: MapDocument): void;
  update(): void;
  requestRender(): void;
  message(message: string, error?: boolean): void;
}

export class RailTools {
  readonly trackEditor = new TrackEditor();
  readonly tunnelEditor = new TunnelEditor();
  private tunnelLabelDrag: { before: MapDocument; id: string; start: Cell; initial: Cell; moved: boolean } | null = null;

  /** 地域と間取りの軌道・隧道操作を管理する。@param host 編集画面との接続 @returns なし */
  constructor(private readonly host: RailToolHost) {}

  /** 現在の隧道編集面を返す。@param なし @returns 地域または間取り */
  tunnelSurface(): TunnelSurface { return this.host.floorplan.plan() ?? this.host.doc; }
  /** 道路・軌道の変更と隧道の整合を確認する。@param before 編集前 @returns 拒否理由 */
  reconcileTunnelEdit(before: MapDocument): string | undefined {
    const plan = this.host.floorplan.plan(), previous = plan ? before.facilities.find(/** 編集中の施設を探す。@param facility 施設 @returns 編集中か */ facility => facility.id === this.host.floorplan.activeId)?.floorplan : undefined;
    if (plan && previous) { const prior = floorAt(previous, floorNumber(plan)); return prior ? reconcileTunnels(prior, plan) : undefined; }
    return reconcileTunnels(before, this.host.doc);
  }
  /** 隧道の選択と設置操作を処理する。@param event ポインタ @returns 処理したか */
  tunnelDown(event: PointerEvent): boolean {
    const plan = this.host.floorplan.plan(), tool = plan ? this.host.floorplan.tool : this.host.tool;
    if (this.host.readOnly || this.host.measuring || this.host.floorplan.buildingReview || event.button !== 0 || plan && plan.level !== '1階' || !['select','tunnel'].includes(tool)) return false;
    const surface = this.tunnelSurface(), at = this.trackPointer(event), tolerance = Math.max(.2, 6 / (this.host.scale() / surface.division)), rect = this.host.canvas.getBoundingClientRect();
    if (event.clientX - rect.left < CANVAS_METRICS.rulerPx || event.clientY - rect.top < CANVAS_METRICS.rulerPx || at.x < 0 || at.y < 0 || at.x >= surface.cols * surface.division || at.y >= surface.rows * surface.division) return false;
    this.tunnelEditor.view(this.host.measureView());
    if (tool === 'select' && !this.tunnelEditor.confirming()) {
      const step = this.host.scale() / surface.division, ox = CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.host.stage.scrollLeft, oy = CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.host.stage.scrollTop;
      const label = [...surface.tunnels ?? []].reverse().find(/** 表示された名前を探す。@param tunnel 隧道 @returns 名前に当たったか */ tunnel => hitTunnelLabel(this.host.context, tunnel, step, this.host.scale(), ox, oy, { x: event.clientX - rect.left, y: event.clientY - rect.top }));
      if (label) {
        this.tunnelEditor.cancel(); this.tunnelEditor.selected = label.id; this.trackEditor.reset(); this.host.clearSelection();
        if (event.metaKey || event.ctrlKey) { this.tunnelLabelDrag = { before: editSnapshot(this.host.doc, this.host.floorplan.activeId ?? undefined), id: label.id, start: at, initial: { ...tunnelLabelPosition(label, step) }, moved: false }; this.host.canvas.setPointerCapture(event.pointerId); }
        this.host.canvas.focus(); this.host.update(); return true;
      }
    }
    if (this.tunnelEditor.beginGuideDrag(surface, at, tolerance)) { this.host.canvas.setPointerCapture(event.pointerId); this.host.canvas.focus(); this.host.update(); return true; }
    if (this.tunnelEditor.confirming()) return true;
    if (tool === 'select') { if (!this.tunnelEditor.select(surface, at, tolerance, this.host.scale() / surface.division)) return false; this.trackEditor.reset(); }
    else { const result = this.tunnelEditor.down(surface, at, tolerance); if (result.issue) this.host.message(result.issue, true); if (result.candidate) { const before = editSnapshot(this.host.doc, this.host.floorplan.activeId ?? undefined); surface.tunnels = [...surface.tunnels ?? [], result.candidate]; this.host.commit(before); } }
    this.host.clearSelection(); this.host.canvas.focus(); this.host.update(); return true;
  }
  /** 隧道の終点候補とガイドの操作点を更新する。@param event ポインタ @returns 処理したか */
  tunnelMove(event: PointerEvent): boolean {
    if (this.host.readOnly) return false;
    const surface = this.tunnelSurface(), at = this.trackPointer(event);
    if (this.tunnelLabelDrag) {
      const drag = this.tunnelLabelDrag, tunnel = surface.tunnels?.find(/** ドラッグ対象を探す。@param item 隧道 @returns 対象か */ item => item.id === drag.id);
      if (tunnel && (at.x !== drag.start.x || at.y !== drag.start.y)) { tunnel.label = { x: drag.initial.x + at.x - drag.start.x, y: drag.initial.y + at.y - drag.start.y }; drag.moved = true; this.host.requestRender(); }
      return true;
    }
    if (!this.tunnelEditor.move(surface, at, Math.max(.2, 6 / (this.host.scale() / surface.division)))) return false;
    this.host.requestRender(); return true;
  }
  /** 選択した隧道の操作を右ペインへ表示する。@param なし @returns なし */
  tunnelInspector(): void {
    this.tunnelEditor.view(this.host.measureView());
    const surface = this.tunnelSurface(), tunnel = this.tunnelEditor.selection(surface), tool = this.host.floorplan.plan() ? this.host.floorplan.tool : this.host.tool, confirming = this.tunnelEditor.confirming();
    if (!tunnel && tool !== 'tunnel' && !confirming) return;
    const actions = element('#selection-actions'); actions.replaceChildren();
    if (confirming) {
      const valid = this.tunnelEditor.valid(surface); element('#selection-info').textContent = valid ? '●またはガイド線をドラッグして調整し、確定してください。' : '赤い●が道の上に来るようガイドを調整してください。';
      this.host.actionButton(actions, 'tunnel-confirm', 'ガイドを確定'); (actions.lastElementChild as HTMLButtonElement).disabled = !valid; this.host.actionButton(actions, 'tunnel-cancel', 'ガイドをキャンセル');
    } else {
      element('#selection-info').textContent = tunnel ? `${selectionLabel('隧道', tunnel.name, tunnel.subtitle)}\n${tunnel.kind === 'road' ? '道路' : '軌道'}${tunnel.kind === 'road' ? ' · ●またはガイド線をドラッグして調整' : ''}` : this.tunnelEditor.pending() ? '出口を指定してください。右クリック・Escapeで取消。' : '道・軌道上で入口をクリックしてください。';
      if (tunnel) { this.host.actionButton(actions, 'tunnel-settings', '隧道の設定'); this.host.actionButton(actions, 'tunnel-delete', '隧道を削除'); }
      else { const label = document.createElement('label'), select = document.createElement('select'); label.textContent = '隧道の対象'; select.setAttribute('aria-label','隧道の対象'); for (const [value, name] of [['auto','自動（軌道優先）'],['road','道路'],['track','軌道']]) { const option = document.createElement('option'); option.value = value; option.textContent = name; select.append(option); } select.value = this.tunnelEditor.target; select.addEventListener('change', this.tunnelTargetChange.bind(this)); label.append(select); actions.append(label); }
    }
    const note = document.createElement('p'); note.textContent = '道路の●は地域8m・間取り2m間隔。'; actions.append(note);
  }
  /** 調整済みガイドを一操作として確定する。@param なし @returns なし */
  confirmTunnel(): void {
    const surface = this.tunnelSurface(), result = this.tunnelEditor.confirm(surface); if (!result.candidate) { this.host.message(result.issue ?? 'ガイドを確定できません。', true); return; }
    const before = editSnapshot(this.host.doc, this.host.floorplan.activeId ?? undefined), candidate = result.candidate, index = surface.tunnels?.findIndex(/** 編集対象の隧道を探す。@param item 隧道 @returns 同じIDか */ item => item.id === candidate.id) ?? -1;
    if (index >= 0) surface.tunnels![index] = candidate; else surface.tunnels = [...surface.tunnels ?? [], candidate]; this.host.commit(before);
  }

  /** 対象の道・軌道を切り替える。@param event 選択変更 @returns なし */
  private tunnelTargetChange(event: Event): void { this.tunnelEditor.cancel(); this.tunnelEditor.target = (event.target as HTMLSelectElement).value as 'auto' | 'road' | 'track'; this.host.update(); }
  /** 隧道の属性を変更する。@param なし @returns 完了 */
  async editTunnel(): Promise<void> {
    const tunnel = this.tunnelEditor.selection(this.tunnelSurface()); if (!tunnel) return;
    const values = await this.host.dialog.open('隧道の設定', [{ id:'name',label:'名称',value:tunnel.name,required:false },{id:'subtitle',label:'補足',value:tunnel.subtitle,required:false},{id:'size',label:'文字サイズ',type:'number',value:String(tunnel.fontSize),min:8,max:72},{id:'writing',label:'文字方向',type:'select',value:tunnel.writing === 'vertical' ? '縦書き' : '横書き',options:['横書き','縦書き']}]); if (!values) return;
    const before = editSnapshot(this.host.doc, this.host.floorplan.activeId ?? undefined); tunnel.name = values.name; tunnel.subtitle = values.subtitle; tunnel.fontSize = Number(values.size); tunnel.writing = values.writing === '縦書き' ? 'vertical' : 'horizontal'; this.host.commit(before);
  }
  /** 一組の坑口と隧道範囲を削除する。@param なし @returns なし */
  deleteTunnel(): void { const surface = this.tunnelSurface(), selected = this.tunnelEditor.selected; if (!selected) return; const before = editSnapshot(this.host.doc, this.host.floorplan.activeId ?? undefined); surface.tunnels = surface.tunnels?.filter(/** 削除対象を除く。@param tunnel 隧道 @returns 残すか */ tunnel => tunnel.id !== selected); if (!surface.tunnels?.length) delete surface.tunnels; this.tunnelEditor.reset(); this.host.commit(before); }
  /** 現在の軌道編集面を返す。@param なし @returns 編集面 */
  trackSurface(): TrackSurface { return this.host.floorplan.plan() ?? this.host.doc; }
  /** 軌道の選択状態を右ペインへ表示する。@param なし @returns なし */
  trackInspector(): void {
    const surface = this.trackSurface(); if (!this.trackEditor.selection(surface)) return;
    element('#selection-info').textContent = '軌道を選択中 · 両端アンカーで伸縮';
    const actions = element('#selection-actions'); actions.replaceChildren(); this.host.actionButton(actions, 'track-delete', '軌道を削除');
  }
  /** ポインタを軌道編集面の分割セル座標へ変換する。@param event ポインタ @returns 座標 */
  private trackPointer(event: MouseEvent): Cell {
    const rect = this.host.canvas.getBoundingClientRect(); return canvasToGrid({ x: event.clientX - rect.left, y: event.clientY - rect.top }, { x: this.host.stage.scrollLeft, y: this.host.stage.scrollTop }, this.host.scale(), this.trackSurface().division);
  }
  /** 両モード共通で軌道クリックを処理する。@param event ポインタ @returns 操作を処理したか */
  trackDown(event: PointerEvent): boolean {
    const plan = this.host.floorplan.plan(), tool = plan ? this.host.floorplan.tool : this.host.tool;
    if (event.button !== 0 || this.host.readOnly || plan && plan.level !== '1階' || !['track', 'select'].includes(tool) || this.host.editingFacility || this.host.floorplan.editingStation || this.host.floorplan.editingObject || this.host.floorplan.buildingReview) return false;
    this.trackEditor.view(this.host.measureView());
    const at = this.trackPointer(event), surface = this.trackSurface(), rect = this.host.canvas.getBoundingClientRect();
    if (event.clientX - rect.left < CANVAS_METRICS.rulerPx || event.clientY - rect.top < CANVAS_METRICS.rulerPx || at.x < 0 || at.y < 0 || at.x >= surface.cols * surface.division || at.y >= surface.rows * surface.division) return false;
    const result = this.trackEditor.down(surface, at, Math.min(.45, 6 / (this.host.scale() / surface.division)), tool === 'track', event.shiftKey);
    if (!result.handled) return false;
    this.host.canvas.focus(); this.host.clearSelection(); this.host.update();
    if (result.issue) this.host.message(result.issue, true);
    this.host.canvas.setPointerCapture(event.pointerId); return true;
  }
  /** 軌道の伸縮または仮線を更新する。@param event ポインタ @returns 操作中か */
  trackMove(event: PointerEvent): boolean {
    const surface = this.trackSurface(); if (!this.trackEditor.move(surface, this.trackPointer(event), Math.min(.45, 6 / (this.host.scale() / surface.division)))) return false;
    this.host.requestRender(); return true;
  }
  /** 軌道の伸縮を確定する。@param event ポインタ @returns 処理したか */
  trackUp(event: PointerEvent): boolean {
    const surface = this.trackSurface(), result = this.trackEditor.up(surface); if (!result.handled) return false;
    if (result.candidate) this.applyTrackCandidates([result.candidate]);
    else this.host.update();
    if (result.issue) this.host.message(result.issue, true);
    if (this.host.canvas.hasPointerCapture(event.pointerId)) this.host.canvas.releasePointerCapture(event.pointerId); return true;
  }
  /** 線分群を一操作で適用し、間取りの階層接続との競合を検証する。@param candidates 確定候補 @returns 適用に成功した場合true */
  applyTrackCandidates(candidates: TrackSegment[]): boolean {
    const before = editSnapshot(this.host.doc, this.host.floorplan.activeId ?? undefined);
    try { for (const candidate of candidates) this.trackEditor.apply(this.trackSurface(), candidate); validateTrackLines(this.trackSurface()); const root = this.host.floorplan.facility()?.floorplan; if (root) validateLevels(root); this.host.commit(before); return true; }
    catch (error) { this.host.restoreDocument(before); this.trackEditor.cancel(); this.host.update(); this.host.message((error as Error).message, true); return false; }
  }
  /** 選択軌道を削除して履歴へ記録する。@param なし @returns なし */
  deleteTrack(): void { const before = editSnapshot(this.host.doc, this.host.floorplan.activeId ?? undefined); if (this.trackEditor.remove(this.trackSurface())) this.host.commit(before); }

  /** 隧道名の移動またはガイドの操作を終了する。@param event ポインタ @returns 処理したか */
  tunnelUp(event: PointerEvent): boolean {
    const drag = this.tunnelLabelDrag;
    if (!drag && !this.tunnelEditor.endGuideDrag()) return false;
    this.tunnelLabelDrag = null;
    if (this.host.canvas.hasPointerCapture(event.pointerId)) this.host.canvas.releasePointerCapture(event.pointerId);
    if (drag?.moved) this.host.commit(drag.before);
    else this.host.update();
    return true;
  }

  /** 進行中の軌道・隧道操作を取り消す。@param なし @returns なし */
  cancelGesture(): void {
    if (this.tunnelLabelDrag) {
      this.host.restoreDocument(this.tunnelLabelDrag.before);
      this.tunnelLabelDrag = null;
    }
    this.tunnelEditor.cancel();
    this.trackEditor.reset();
  }
}
