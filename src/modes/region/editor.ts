import { addEntrance } from '../../features/placed-assets/entrances.ts';
import { themedButton } from '../../components/themed-button.ts';
import { labelSideField, nameSettingsFields, selectedLabelSide } from '../../features/labels/settings-fields.ts';
import { InputDialog } from '../../components/dialog.ts';
import { entranceMetrics, fontGridSize } from '../../features/canvas/metrics.ts';
import { type LineSelection } from '../../features/canvas/line-selection.ts';
import { shapeAt } from '../../features/canvas/shape-index.ts';
import { canPlaceDirection, moveDirection, snapDirection } from '../../features/directions/markers.ts';
import { editSnapshot } from '../../features/history/edit-snapshot.ts';
import { DEFAULT_FONT_SIZE } from '../../features/labels/defaults.ts';
import { editNameRange, editNameRangeFont, nameRangeCenter } from '../../features/labels/editor.ts';
import { subtitleField } from '../../features/labels/subtitle.ts';
import { selectedWriting, writingField } from '../../features/labels/writing.ts';
import { addEdge } from '../../features/map/document.ts';
import type { RegionRoute } from '../../features/map/route.ts';
import { stationLabelAt } from '../../features/placed-assets/station-label.ts';
import { selectTerrain, type TerrainSelection } from '../../features/brush/terrain-selection.ts';
import { type Cell, type CellKey, type DirectionMarker, type Edge, type Facility, type MapDocument, type NameRange, type Tool } from '../../models/map.ts';
import { bounds, point, position } from '../../utils/grid.ts';
import { MAP_MAX_SIZE } from './config.ts';

export type RegionSelection = TerrainSelection | { kind: 'multiple'; ids: string[] } | { kind: 'facility' | 'label' | 'direction'; id: string } | LineSelection | { kind: 'all' } | null;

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
        const edited = await editNameRange(this.host.dialog, 'map', doc.palettes.map, object.cells, doc.division, object, '表示を設定');
        if (edited) { const before = structuredClone(doc); Object.assign(object, edited); this.host.commit(before); }
      }
      return;
    }
    const values = await this.host.dialog.open(action === 'font' ? 'フォントサイズ' : '表示を設定', action === 'font' ? [{ id: 'size', label: 'フォントサイズ（8〜72）', value: String(object.fontSize), type: 'number', min: 8, max: 72 }] : nameSettingsFields(object.name, { subtitle: object.subtitle ?? '', writing: object.writing, section: object.kind === 'station' ? '駅' : '施設', size: { value: object.fontSize, minimum: 8 } }));
    if (!values) return;
    const before = structuredClone(doc);
    if (action === 'font') object.fontSize = Number(values.size);
    else { object.name = values.name; object.subtitle = values.subtitle.trim(); object.writing = selectedWriting(values.writing); object.fontSize = Number(values.size); }
    this.host.commit(before);
  }

  /** 出入り口を下書きで追加・削除し、確定時にまとめて反映する。@param なし @returns 完了 */
  async editEntrances(): Promise<void> {
    const facility = this.host.selected();
    if (!facility || !('origin' in facility)) return;
    const doc = this.host.doc(), draft = { ...facility, entrances: structuredClone(facility.entrances) };
    const rows = document.createElement('div'), content = document.createElement('div');
    const add = themedButton('出入り口を追加', appendEntrance);
    content.className = 'entrance-settings';
    content.append(rows, add);

    /** 出入り口の一覧を下書きから組み立てる。@param なし @returns なし */
    function render(): void {
      rows.replaceChildren();
      for (const [index] of draft.entrances.entries()) {
        const row = document.createElement('div');
        const name = document.createElement('span');
        name.textContent = index === 0 ? 'メインの出入り口' : `出入り口${index + 1}`;
        const remove = themedButton(`${name.textContent}を削除`, /** 選んだ出入り口を下書きから除く。@param なし @returns なし */ () => {
          draft.entrances.splice(index, 1);
          render();
          focus(rows.children[Math.min(index, draft.entrances.length - 1)]?.querySelector('wa-button') ?? add);
        });
        row.append(name, remove);
        rows.append(row);
      }
      add.disabled = draft.entrances.length >= 4;
    }

    /** 自動位置に出入り口を追加する。@param なし @returns なし */
    function appendEntrance(): void {
      addEntrance(draft, doc.division);
      render();
      const last = rows.lastElementChild?.querySelector('wa-button');
      if (add.disabled && last) focus(last);
    }

    /** ボタンの描画後にキーボードフォーカスを戻す。@param button フォーカス先 @returns なし */
    function focus(button: ReturnType<typeof themedButton>): void {
      void button.updateComplete.then(/** モーダル内のボタンにフォーカスを移す。@param なし @returns なし */ () => {
        if (button.isConnected) button.focus();
      });
    }

    render();
    const values = await this.host.dialog.open('出入り口の設定', [], '', undefined, '確定', /** 編集する一覧を返す。@param なし @returns 一覧 */ () => content);
    if (!values || JSON.stringify(facility.entrances) === JSON.stringify(draft.entrances)) return;
    const before = editSnapshot(doc, undefined, facility.id);
    facility.entrances = draft.entrances;
    this.host.commit(before);
  }

  /** 行き先の名称を入力し、新規設置または改名する。@param at 設置セル @param id 既存行き先ID @returns 完了 */
  async editDirection(at: Cell, id?: string): Promise<void> {
    const doc = this.host.doc();
    const existing = doc.directions.find(/** 指定IDの行き先を照合する。@param marker 行き先 @returns 一致するか */ marker => marker.id === id);
    if (!existing && !canPlaceDirection(doc, snapDirection(at))) { this.host.message('行き先の丸を、施設・水域を除く塗りのある場所に一部でも重ねて設置してください。', true); return; }
    if (existing) { await this.editDirectionDisplay(existing); return; }
    const values = await this.host.dialog.open('行き先を設定', [{ id: 'name', label: '行き先', value: '' }]);
    if (!values) return; const name = values.name.trim(); if (!name) { this.host.message('行き先を入力してください。', true); return; }
    const before = structuredClone(doc);
    const marker: DirectionMarker = { id: crypto.randomUUID(), name, position: point(0, 0, doc.division), warning: false, showLabel: false, fontSize: DEFAULT_FONT_SIZE.map, labelSide: 'right' };
    if (!moveDirection(doc, marker, at)) return;
    doc.directions.push(marker); this.host.setSelection({ kind: 'direction', id: marker.id });
    this.host.commit(before);
  }

  /** 選択行き先の表示を設定する。@param なし @returns 完了 */
  async editSelectedDirection(): Promise<void> {
    const marker = this.host.selectedDirection();
    if (marker) await this.editDirectionDisplay(marker);
  }

  /** 行き先の名称と表示属性を一度の変更として反映する。@param marker 対象の行き先 @returns 完了 */
  private async editDirectionDisplay(marker: DirectionMarker): Promise<void> {
    const values = await this.host.dialog.open('表示を設定', nameSettingsFields(marker.name, {
      size: { value: marker.fontSize ?? DEFAULT_FONT_SIZE.map, minimum: 8 }, writing: marker.writing, section: '行き先',
      display: [{ id: 'showLabel', label: '行き先を常に表示', type: 'switch', value: String(marker.showLabel ?? false) }, labelSideField(marker.labelSide)],
    }));
    if (!values?.name.trim()) return;
    const before = editSnapshot(this.host.doc());
    marker.name = values.name.trim(); marker.fontSize = Number(values.size); marker.writing = selectedWriting(values.writing);
    marker.showLabel = values.showLabel === 'true'; marker.labelSide = selectedLabelSide(values.labelSide);
    this.host.setSelection({ kind: 'direction', id: marker.id });
    this.host.commit(before);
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
