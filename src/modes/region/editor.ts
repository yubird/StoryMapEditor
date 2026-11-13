import { InputDialog } from '../../components/dialog.ts';
import { selectionLabel } from '../../components/selection-label.ts';
import { formatShapeMeasurements } from '../../features/canvas/area.ts';
import { CANVAS_METRICS, directionMetrics, entranceMetrics, fontGridSize, handleMetrics } from '../../features/canvas/metrics.ts';
import { lineRange, lineSelectionText, type LineSelection } from '../../features/canvas/line-selection.ts';
import { drawDocument, drawRulers, outline, outlineShape } from '../../features/canvas/render.ts';
import { showResizeSize } from '../../features/canvas/resize-size.ts';
import { shapeAt } from '../../features/canvas/shape-index.ts';
import { VIEW_MARGIN } from '../../features/canvas/viewport.ts';
import { canPlaceDirection, directionAt, moveDirection, snapDirection } from '../../features/directions/markers.ts';
import { editSnapshot } from '../../features/history/edit-snapshot.ts';
import { DEFAULT_FONT_SIZE } from '../../features/labels/defaults.ts';
import { editNameRange, editNameRangeFont, nameRangeCenter, updateNameRangeCells } from '../../features/labels/editor.ts';
import { drawNameAnchor, rectangularName } from '../../features/labels/resize.ts';
import { subtitleField } from '../../features/labels/subtitle.ts';
import { selectedWriting, writingField } from '../../features/labels/writing.ts';
import { addEdge, facilityCells } from '../../features/map/document.ts';
import { renderPlanValidation } from '../../features/map/plan-validation.ts';
import type { RegionRoute } from '../../features/map/route.ts';
import { renderSiteWarnings } from '../../features/map/site-warnings.ts';
import type { ValidationState } from '../../features/persistence/package-validation.ts';
import { stationLabelAt } from '../../features/placed-assets/station-label.ts';
import { drawRoute } from '../../features/routing/render.ts';
import { selectTerrain, type TerrainSelection } from '../../features/brush/terrain-selection.ts';
import { PAINTS, type Cell, type CellKey, type DirectionMarker, type Edge, type Facility, type MapDocument, type NameRange, type Tool } from '../../models/map.ts';
import { bounds, cell, columnName, point, position, rectangle } from '../../utils/grid.ts';
import { MAP_MAX_SIZE } from './config.ts';

export type RegionSelection = TerrainSelection | { kind: 'multiple'; ids: string[] } | { kind: 'facility' | 'label' | 'direction'; id: string } | LineSelection | { kind: 'all' } | null;

export interface RegionRenderState {
  doc: MapDocument;
  scale: number;
  scrollLeft: number;
  scrollTop: number;
  width: number;
  height: number;
  dpr: number;
  tool: Tool;
  selection: RegionSelection;
  nameCells: ReadonlySet<CellKey>;
  gestureRange?: { start: Cell; last: Cell };
  resizingFacilityBounds?: ReturnType<typeof bounds>;
  selected: Facility | NameRange | undefined;
  selectedDirection: DirectionMarker | undefined;
  paletteTargets: (Facility | NameRange)[];
  route: RegionRoute;
  tunnelHiddenId: string | undefined;
  planValidation: (facility: Facility) => ValidationState | null;
  drawExtra: (ctx: CanvasRenderingContext2D, ox: number, oy: number) => void;
  drawAllSelection: (cols: number, rows: number, width: number, height: number) => void;
}

export interface RegionHost {
  doc(): MapDocument;
  scale(): number;
  dialog: InputDialog;
  commit(before: MapDocument, brush?: boolean): void;
  message(text: string, error?: boolean): void;
  pointerPosition(event: MouseEvent): Cell;
  selected(): Facility | NameRange | undefined;
  selectedDirection(): DirectionMarker | undefined;
  setSelection(selection: RegionSelection): void;
  setTool(tool: Tool): void;
  setEditingLabel(id: string | null): void;
  clearNameCells(): void;
  nameCells(): Set<CellKey>;
  editingLabel(): string | null;
  editingFacility(): string | null;
  selection(): RegionSelection;
  tool(): Tool;
  route(): RegionRoute;
  planAction(parent: HTMLElement, facility: Facility): void;
  actionButton(parent: HTMLElement, action: string, text: string, disabled?: boolean): void;
}

/** 地域マップモードの描画・インスペクタ・編集操作を統括する。 */
export class RegionEditor {
  /** 地域マップホストへ接続する。@param host 親エディタからの接続窓口 @returns 地域マップ編集制御 */
  constructor(private host: RegionHost) {}

  /** 地域マップのキャンバス全体を描画する。@param ctx 描画先 @param canvas 対象キャンバス @param warnings 敷地警告要素 @param sizeLabel リサイズ寸法要素 @param s 描画状態 @returns なし */
  render(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, warnings: HTMLElement, sizeLabel: HTMLElement, s: RegionRenderState): void {
    canvas.style.width = `${s.width}px`;
    canvas.style.height = `${s.height}px`;
    canvas.width = Math.round(s.width * s.dpr);
    canvas.height = Math.round(s.height * s.dpr);
    ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
    ctx.fillStyle = '#202328';
    ctx.fillRect(0, 0, s.width, s.height);
    const ox = CANVAS_METRICS.rulerPx + VIEW_MARGIN - s.scrollLeft;
    const oy = CANVAS_METRICS.rulerPx + VIEW_MARGIN - s.scrollTop;
    const step = s.scale / s.doc.division;
    renderSiteWarnings(warnings, s.doc, s.scale, ox, oy, s.width, s.height);
    drawDocument(ctx, s.doc, s.scale, ox, oy, true, s.tunnelHiddenId);
    renderPlanValidation(ctx, warnings, s.doc, s.planValidation, s.scale, ox, oy, s.width, s.height);
    if (s.tool === 'route') drawRoute(ctx, s.route.path, s.route.stops, step, ox, oy);
    if (s.selection?.kind === 'terrain') {
      ctx.fillStyle = '#538f6638';
      for (const value of s.selection.cells) { const p = cell(value); ctx.fillRect(ox + p.x * step, oy + p.y * step, step, step); }
      outline(ctx, s.selection.cells, step, ox, oy, '#2c7653');
    }
    if (s.nameCells.size) {
      ctx.fillStyle = '#538f6638';
      for (const value of s.nameCells) { const p = cell(value); ctx.fillRect(ox + p.x * step, oy + p.y * step, step, step); }
      outline(ctx, [...s.nameCells], step, ox, oy, '#4c8d61');
    }
    if (s.gestureRange) outline(ctx, rectangle(s.gestureRange.start, s.gestureRange.last), step, ox, oy, '#447953');
    if (s.selectedDirection) {
      const at = position(s.selectedDirection.position, s.doc.division);
      ctx.save(); ctx.strokeStyle = '#2c7653'; ctx.lineWidth = 2; ctx.beginPath();
      ctx.arc(ox + at.x * step, oy + at.y * step, directionMetrics(s.scale).selectionRadiusPx, 0, Math.PI * 2);
      ctx.stroke(); ctx.restore();
    }
    if (s.selection?.kind === 'multiple') for (const item of s.paletteTargets) outlineShape(ctx, item, s.doc.division, step, ox, oy, '#2c7653');
    if (s.selected) {
      const cells = 'origin' in s.selected ? facilityCells(s.selected, s.doc.division) : s.selected.cells;
      outlineShape(ctx, s.selected, s.doc.division, step, ox, oy, '#2c7653');
      if (!('origin' in s.selected) && s.tool === 'select') drawNameAnchor(ctx, cells, step, ox, oy);
      if ('origin' in s.selected && rectangularName(s.selected.cells)) {
        const b = bounds(cells); ctx.fillStyle = '#2d7252';
        ctx.fillRect(ox + (b.x + b.width) * step - handleMetrics().halfPx, oy + (b.y + b.height) * step - handleMetrics().halfPx, handleMetrics().sizePx, handleMetrics().sizePx);
      }
    }
    drawRulers(ctx, s.doc, s.scale, s.scrollLeft - VIEW_MARGIN, s.scrollTop - VIEW_MARGIN, s.width, s.height);
    if (s.selection?.kind === 'line') {
      ctx.fillStyle = '#39724c33';
      if (s.selection.axis === 'x') ctx.fillRect(CANVAS_METRICS.rulerPx + VIEW_MARGIN + lineRange(s.selection).start * s.scale - s.scrollLeft, 0, lineRange(s.selection).count * s.scale, s.height);
      else ctx.fillRect(0, CANVAS_METRICS.rulerPx + VIEW_MARGIN + lineRange(s.selection).start * s.scale - s.scrollTop, s.width, lineRange(s.selection).count * s.scale);
    }
    if (s.selection?.kind === 'all') s.drawAllSelection(s.doc.cols, s.doc.rows, s.width, s.height);
    s.drawExtra(ctx, ox, oy);
    showResizeSize(sizeLabel, s.resizingFacilityBounds, s.doc.division, s.scale, ox, oy, s.width, s.height);
  }

  /** 右側の選択情報・操作パネルを地域マップ用に更新する。@param info 情報欄 @param actions 操作欄 @returns なし */
  inspector(info: HTMLElement, actions: HTMLElement): void {
    const doc = this.host.doc(), object = this.host.selected(), selection = this.host.selection(), tool = this.host.tool(), route = this.host.route();
    actions.replaceChildren();
    if (tool === 'route') {
      info.textContent = route.description(doc); info.style.whiteSpace = 'pre-line';
      if (route.path.length) this.host.actionButton(actions, 'route-waypoint', route.addingWaypoint ? '経由地を選択中' : '経由地を追加', route.busy || route.addingWaypoint || route.stops.length >= 12);
      this.host.actionButton(actions, 'route-clear', 'ルート探索を解除'); return;
    }
    if (this.host.editingFacility()) { info.textContent = '施設の形状をブラシ編集中\nShiftで形状を削る'; this.host.actionButton(actions, 'finish-shape', '形状編集を終了'); }
    else if (this.host.editingLabel() && (tool === 'name' || tool === 'name-brush')) { info.textContent = '名称範囲を編集中\n追加・Shift消去は操作ごとに反映されます'; this.host.actionButton(actions, 'finish-range', '範囲編集を終了'); }
    else if (selection?.kind === 'terrain') { info.textContent = `${PAINTS[selection.paint].name} · 連続範囲\n${formatShapeMeasurements(selection.cells, doc.division, doc.cellMeters)}`; this.host.actionButton(actions, 'terrain-to-name', '名称範囲に変換'); }
    else if (selection?.kind === 'multiple') { info.textContent = `${selection.ids.length}件を選択`; this.host.actionButton(actions, 'bulk-font', '文字サイズを統一'); this.host.actionButton(actions, 'delete', '選択した対象を削除'); }
    else if (selection?.kind === 'all') { info.textContent = '編集領域内をすべて選択'; this.host.actionButton(actions, 'delete', '選択した対象を削除'); }
    else if (selection?.kind === 'line') { info.textContent = lineSelectionText(selection); this.host.actionButton(actions, 'delete', '選択行・列を削除'); }
    else if (selection?.kind === 'direction') this.directionInspector(info, actions);
    else if (object) {
      info.textContent = `${selectionLabel('origin' in object ? object.kind === 'station' ? '駅' : '施設' : '名称範囲', object.name, object.subtitle)}\n${formatShapeMeasurements(object.cells, doc.division, doc.cellMeters, 'origin' in object)}`;
      this.host.actionButton(actions, 'object-name', '名称を設定'); this.host.actionButton(actions, 'font', `文字サイズ · ${object.fontSize}`);
      if ('origin' in object) {
        this.host.planAction(actions, object);
        this.host.actionButton(actions, 'shape', 'ブラシで形状を変更');
        if (object.kind !== 'station') this.host.actionButton(actions, 'color', object.appeared ? '未登場にする' : '登場済みにする');
        this.host.actionButton(actions, 'add-entrance', object.entrances.length ? '追加の出入り口を追加' : 'メインの出入り口を追加', object.entrances.length >= 4);
        for (let index = 0; index < object.entrances.length; index++) this.host.actionButton(actions, `remove-entrance:${index}`, index === 0 ? 'メインの出入り口を削除' : `出入り口${index + 1}を削除`);
        const hint = document.createElement('p'); hint.className = 'hint'; hint.textContent = `出入り口：${object.entrances.length}/4。先頭がメインです。削除すると残った順に番号を振り直します。三角をドラッグして位置と向きを変更できます。`; actions.append(hint);
      } else {
        this.host.actionButton(actions, 'edit-range', '名称範囲を編集'); this.host.actionButton(actions, 'name-to-facility', '施設に変換');
      }
      this.host.actionButton(actions, 'delete', '選択した対象を削除');
    } else {
      const count = this.host.nameCells().size;
      info.textContent = count ? `${count}サブガイドセルを名称範囲に選択` : '選択なし';
    }
    info.style.whiteSpace = 'pre-line';
  }

  /** 行き先の座標・名称と表示設定を右ペインへ構成する。@param info 情報欄 @param actions 操作欄 @returns なし */
  private directionInspector(info: HTMLElement, actions: HTMLElement): void {
    const doc = this.host.doc(), marker = this.host.selectedDirection();
    if (!marker) { info.textContent = '選択なし'; return; }
    const at = position(marker.position, doc.division), p = marker.position;
    info.textContent = `${selectionLabel('行き先', marker.name)}\n列${columnName(p.X)} · 行${p.Y + 1}\nX=${p.X} SX=${p.SX} / Y=${p.Y} SY=${p.SY}\n分割セル座標 (${at.x}, ${at.y})`;
    this.host.actionButton(actions, 'direction-name', '文字を変更');
    const label = document.createElement('label'), checkbox = document.createElement('input');
    checkbox.type = 'checkbox'; checkbox.checked = marker.showLabel ?? false; checkbox.dataset.directionSetting = 'showLabel';
    label.append(checkbox, '行き先を常に表示する'); actions.append(label);
    if (marker.showLabel) {
      this.host.actionButton(actions, 'direction-font', `文字サイズ · ${marker.fontSize ?? DEFAULT_FONT_SIZE.map}`);
      const placement = document.createElement('label'), select = document.createElement('select');
      placement.append('表示位置', select); select.dataset.directionSetting = 'labelSide'; select.setAttribute('aria-label', '表示位置');
      for (const [value, name] of [['top', '上'], ['bottom', '下'], ['left', '左'], ['right', '右']]) select.add(new Option(name, value));
      select.value = marker.labelSide ?? 'right'; actions.append(placement);
      const writingLabel = document.createElement('label'), writingSelect = document.createElement('select');
      writingLabel.append('文字方向', writingSelect); writingSelect.dataset.directionSetting = 'writing'; writingSelect.setAttribute('aria-label', '文字方向');
      writingSelect.add(new Option('横書き', 'horizontal')); writingSelect.add(new Option('縦書き', 'vertical'));
      writingSelect.value = marker.writing ?? 'horizontal'; actions.append(writingLabel);
    }
    this.host.actionButton(actions, 'delete', '選択した対象を削除');
  }

  /** 端への空白行・列追加ダイアログを実行する。@param edge 追加側 @returns 操作完了 */
  async addEdgeDialog(edge: Edge): Promise<void> {
    const doc = this.host.doc(), max = MAP_MAX_SIZE - (edge === 'left' || edge === 'right' ? doc.cols : doc.rows);
    if (!max) throw new Error(`上限${MAP_MAX_SIZE}に達しているため追加できません。`);
    const values = await this.host.dialog.open('空白の行・列を追加', [{ id: 'count', label: `追加数（最大${max}）`, value: '1', type: 'number', min: 1, max }]);
    if (!values) return;
    const before = structuredClone(doc); addEdge(doc, edge, Number(values.count));
    this.host.setSelection(null); this.host.clearNameCells(); this.host.commit(before);
  }

  /** 名称範囲を作成または更新し、必要なら地形塗りを変換する。@param convertTerrain 地形選択を変換するか @returns 操作完了 */
  async makeNameRange(convertTerrain = false): Promise<void> {
    const doc = this.host.doc(), selection = this.host.selection(), nameCells = this.host.nameCells();
    const terrain = convertTerrain && selection?.kind === 'terrain' ? selection : undefined;
    if (convertTerrain && !terrain) return;
    let existing: NameRange | undefined;
    for (const label of doc.labels) if (!terrain && label.id === this.host.editingLabel()) existing = label;
    if (!nameCells.size && existing) for (const value of existing.cells) nameCells.add(value);
    if (!terrain && !nameCells.size) throw new Error('まず名称の範囲を選択・ブラシ描画してください。');
    const cells = terrain ? [...terrain.cells] : [...nameCells];
    const label = await editNameRange(this.host.dialog, 'map', doc.palettes.map, cells, doc.division, existing, terrain ? '地形を名称範囲に変換' : existing ? '名称範囲を更新' : '名称範囲を設定');
    if (!label) return;
    const before = structuredClone(doc); label.label = nameRangeCenter(cells, doc.division, 'map');
    if (terrain) { doc.paint = { ...doc.paint }; for (const at of cells) { delete doc.paint[at]; delete doc.stairs[at]; } }
    if (existing) doc.labels[doc.labels.indexOf(existing)] = label; else doc.labels.push(label);
    this.host.clearNameCells(); this.host.setEditingLabel(null);
    this.host.setSelection({ kind: 'label', id: label.id }); this.host.setTool('select'); this.host.commit(before);
  }

  /** 施設または名称範囲の名称・フォントサイズを変更する。@param action 操作種別 @returns 操作完了 */
  async editObject(action: string): Promise<void> {
    const doc = this.host.doc(), object = this.host.selected(); if (!object) return;
    if (!('origin' in object)) {
      if (action === 'font') {
        const size = await editNameRangeFont(this.host.dialog, 'map', object);
        if (size !== null) { const before = structuredClone(doc); object.fontSize = size; this.host.commit(before); }
      } else {
        const edited = await editNameRange(this.host.dialog, 'map', doc.palettes.map, object.cells, doc.division, object, '名称設定');
        if (edited) { const before = structuredClone(doc); Object.assign(object, edited); this.host.commit(before); }
      }
      return;
    }
    const values = await this.host.dialog.open(action === 'font' ? 'フォントサイズ' : '名称設定', action === 'font' ? [{ id: 'size', label: 'フォントサイズ（8〜72）', value: String(object.fontSize), type: 'number', min: 8, max: 72 }] : [{ id: 'name', label: '名称', value: object.name }, writingField(object.writing), subtitleField(object.subtitle)]);
    if (!values) return;
    const before = structuredClone(doc);
    if (action === 'font') object.fontSize = Number(values.size);
    else { object.name = values.name; object.subtitle = values.subtitle.trim(); object.writing = selectedWriting(values.writing); }
    this.host.commit(before);
  }

  /** 行き先の名称を入力し、新規設置または改名する。@param at 設置セル @param id 既存行き先ID @returns 完了 */
  async editDirection(at: Cell, id?: string): Promise<void> {
    const doc = this.host.doc();
    const existing = doc.directions.find(/** 指定IDの行き先を照合する。@param marker 行き先 @returns 一致するか */ marker => marker.id === id);
    if (!existing && !canPlaceDirection(doc, snapDirection(at))) { this.host.message('行き先の丸を、施設・水域を除く塗りのある場所に一部でも重ねて設置してください。', true); return; }
    const values = await this.host.dialog.open(existing ? '行き先の名称変更' : '行き先を設定', [{ id: 'name', label: '行き先', value: existing?.name ?? '' }]);
    if (!values) return; const name = values.name.trim(); if (!name) { this.host.message('行き先を入力してください。', true); return; }
    const before = structuredClone(doc);
    if (existing) { existing.name = name; this.host.setSelection({ kind: 'direction', id: existing.id }); }
    else {
      const marker: DirectionMarker = { id: crypto.randomUUID(), name, position: point(0, 0, doc.division), warning: false, showLabel: false, fontSize: DEFAULT_FONT_SIZE.map, labelSide: 'right' };
      if (!moveDirection(doc, marker, at)) return;
      doc.directions.push(marker); this.host.setSelection({ kind: 'direction', id: marker.id });
    }
    this.host.commit(before);
  }

  /** 選択行き先の名称または文字サイズを変更する。@param action 操作名 @returns 完了 */
  async editSelectedDirection(action: string): Promise<void> {
    const doc = this.host.doc(), marker = this.host.selectedDirection(); if (!marker) return;
    if (action === 'direction-name') { await this.editDirection(position(marker.position, doc.division), marker.id); return; }
    if (!marker.showLabel) return;
    const values = await this.host.dialog.open('行き先のフォントサイズ', [{ id: 'size', label: 'フォントサイズ（8〜72）', type: 'number', value: String(marker.fontSize ?? DEFAULT_FONT_SIZE.map), min: 8, max: 72 }]);
    if (values) { const before = editSnapshot(doc); marker.fontSize = Number(values.size); this.host.commit(before); }
  }

  /** ラベルをクリックで見つける。@param p セル @returns ラベルの選択情報 */
  labelAt(p: Cell): RegionSelection {
    const doc = this.host.doc(), all: Array<{ kind: 'facility' | 'label'; object: Facility | NameRange }> = [];
    for (const f of doc.facilities) all.push({ kind: 'facility', object: f });
    for (const l of doc.labels) all.push({ kind: 'label', object: l });
    for (const item of all.reverse()) {
      if ('kind' in item.object && item.object.kind === 'station') { if (stationLabelAt(item.object, doc.division, p)) return { kind: item.kind, id: item.object.id }; continue; }
      const at = position(item.object.label, doc.division), vertical = item.object.writing === 'vertical', b = bounds(item.object.cells);
      const size = fontGridSize(item.object.fontSize, doc.division), length = Array.from(item.object.name).length * size;
      const width = vertical ? size : Math.min(b.width, length), height = vertical ? Math.min(b.height, length) : size;
      if (Math.abs(p.x - at.x) <= Math.max(.5, width / 2) && Math.abs(p.y - at.y) <= Math.max(.5, height / 2)) return { kind: item.kind, id: item.object.id };
    }
    return null;
  }

  /** 指定地形の同種連続範囲を取得する。@param p 分割セル @returns 地形選択、対象外ならnull */
  terrainAt(p: Cell): RegionSelection { return selectTerrain(this.host.doc(), p); }

  /** 名称範囲のセルから対象を探す。@param p セル @returns 選択情報 */
  nameRangeAt(p: Cell): RegionSelection { const doc = this.host.doc(), label = shapeAt(doc.labels, p, doc.division); return label ? { kind: 'label', id: label.id } : null; }

  /** セルの施設を上から見つける。@param p セル @returns 施設 */
  facilityAt(p: Cell): Facility | undefined { const doc = this.host.doc(); return shapeAt(doc.facilities, p, doc.division); }

  /** ポインタが指す出入り口を表示上の大きさで探す。@param event ポインタイベント @returns 施設と出入り口番号 */
  entranceAt(event: MouseEvent): { facility: Facility; index: number } | undefined {
    const doc = this.host.doc(), p = this.host.pointerPosition(event), n = doc.division, scale = this.host.scale(), tolerance = entranceMetrics(scale).hitRadiusPx;
    for (let i = doc.facilities.length - 1; i >= 0; i--) {
      const facility = doc.facilities[i], origin = position(facility.origin, n); let nearest = tolerance, found: number | undefined;
      for (let index = facility.entrances.length - 1; index >= 0; index--) {
        const entrance = facility.entrances[index], dx = (p.x - origin.x - entrance.x * n) * scale / n, dy = (p.y - origin.y - entrance.y * n) * scale / n;
        const distance = Math.hypot(dx, dy); if (distance <= nearest) { found = index; nearest = distance; }
      }
      if (found !== undefined) return { facility, index: found };
    }
    return undefined;
  }
}
