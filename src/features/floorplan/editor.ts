import { inheritPlanEntrances, refreshPlanEntrances, movePlanEntrance } from './entrances.ts';
import { FixtureTools } from './fixture-tools.ts';
import type { FixtureMaterialId } from './materials.ts';
import { VIEW_MARGIN } from '../canvas/viewport.ts';
import type { EraseTarget } from '../../components/eraser-controls.ts';
import { terrainPalette, railwayPalette, placementPalette } from '../../components/environment-tools.ts';
import { isEnvironmentTool, paintEnvironment, type EnvironmentTool } from '../brush/environment.ts';
import { stationsError, placementError } from '../brush/tracks.ts';
import { addFacility, facilityCells, recenterFacility } from '../map/document.ts';
import { landscape } from './environment.ts';
import { detectRoom, registerRoom, roomAt, roomMatches, roomContents, type RoomSelection } from './rooms.ts';
import { placeRegisteredRoom } from './room-placement.ts';
import { connectWalls } from './connect.ts';
import { FIXTURE_MATERIALS, materialIds, materialByName } from './materials.ts';
import { crossesWall, parallelTooClose, translateWall } from './walls.ts';
import { cutWall, eraseWallSegment, eraseWallsInCells } from './erase.ts';
import { lineInsideSite, strandsConstruction } from './site.ts';
import { InputDialog } from '../../components/dialog.ts';
import type { Cell, Division, Edge, Facility, MapDocument } from '../../models/map.ts';
import { bounds, columnName, key, point, position, rectangle } from '../../utils/grid.ts';
import { addPlanEdge, createFloorplan, deletePlanLine, fixtureOffsets, makeFixture, projectWall, wallLength, changePlanDivision } from './document.ts';
import { FLOOR_MATERIALS, type FloorMaterial, type Floorplan, type PlanFixture, type PlanRoom, type PlanWall } from './model.ts';

interface Host {
  document(): MapDocument;
  replace(doc: MapDocument): void;
  commit(before: MapDocument): void;
  refresh(): void;
  notify(message: string, error?: boolean): void;
  dialog: InputDialog;
  scale(): number;
}
type PlanTool = 'walkable' | 'room' | 'select' | 'cut' | 'site' | 'site-erase' | 'floor-erase' | `floor-${FloorMaterial}` | EnvironmentTool | 'station' | 'wall' | 'fence' | PlanFixture['kind'];
type Selection = { kind: 'station' | 'room' | 'wall' | 'fixture'; id: string } | { kind: 'line'; axis: 'x' | 'y'; index: number } | { kind: 'all' } | null;
interface Gesture { before: MapDocument; entranceId?: string; station?: Facility; roomId?: string; room?: RoomSelection; mode: 'entrance' | 'station-move' | 'station-resize' | 'station-shape' | 'station-label' | 'room' | 'paint' | 'wall' | 'resize' | 'move' | 'fixture' | 'fixture-resize'; start: Cell; last: Cell; fine: boolean; wall?: PlanWall; fixture?: PlanFixture; anchor?: 'start' | 'end'; offset?: number; skipped?: boolean; delta?: Cell; notice?: string }

export const PLAN_PALETTE = `<div class="section"><h3>操作</h3><button class="tool" data-plan-tool="select">選択・編集</button><button class="tool" data-plan-tool="erase">消しゴム</button><button class="tool" data-plan-tool="room">部屋を設定</button><button class="tool" data-plan-tool="cut">カット</button><button class="side-action" data-action="plan-connect">塀・壁を接続</button><p class="hint">選択・編集でCommand＋ドラッグすると壁・塀と建具を移動。閉塞領域を「部屋を設定」で登録。Command＋Shift＋室内ドラッグで移動・コピー。カットは交点をクリックして2本に分割。</p></div>
<div class="section"><h3>敷地</h3><button class="tool" data-plan-tool="site">敷地を塗る</button><p class="hint">床・建築は敷地内に配置。必要に応じて先に敷地を広げます。</p></div>
<div class="section"><h3>床</h3>${Object.entries(FLOOR_MATERIALS).map(floorButton).join('')}</div>
<div class="section"><h3>通行</h3><button class="tool" data-plan-tool="walkable">通行可能域を設定</button><p class="hint">敷地内に床材と独立して設定。選択中だけ色で表示。壁・塀は越えず、戸・門の開口で接続します。</p></div>
<div class="section"><h3>建築</h3><button class="tool" data-plan-tool="wall">壁を描く</button><button class="tool" data-plan-tool="fence">塀を描く</button><p class="hint">ドラッグで水平・垂直に描画。連続する同種の線は「塀・壁を接続」でまとめられます。選択した終点アンカーで長さを変更。Shift＋クリックでサブガイド1区間を削除。</p></div>
<div class="section"><h3>建具</h3><button class="tool" data-plan-tool="door">戸を置く</button><button class="tool" data-plan-tool="window">窓を置く</button><button class="tool" data-plan-tool="gate">門を置く</button><p class="hint">戸・窓は壁、門は塀の上で始点から終点へドラッグ。選択後は両端のアンカーで調整できます。</p></div>
${terrainPalette('plan-tool')}${railwayPalette('plan-tool', 'plan-')}${placementPalette('plan-tool', 'plan-')}`;
/** 床ブラシのボタンを作る。@param entry 床の種類と表示 @returns ボタンHTML */
function floorButton([kind, info]: [string, { name: string; color: string }]): string { return `<button class="tool" data-plan-tool="floor-${kind}"><span class="swatch" style="background:${info.color}"></span>${info.name}</button>`; }
/** 画面要素を取得する。@param selector セレクタ @returns 要素 */
function element<T extends HTMLElement>(selector: string): T { return document.querySelector<T>(selector)!; }

export class FloorplanEditor {
  activeId: string | null = null;
  tool: PlanTool = 'select';
  selection: Selection = null;
  gesture: Gesture | null = null;
  brushDivision: Division = 1;
  eraseTargets = new Set<EraseTarget>(['terrain']);
  private fixtureTools?: FixtureTools;
  private fixtureMaterials: Record<PlanFixture['kind'], FixtureMaterialId> = { door: 'wood-door', window: 'full-shoji-window', gate: 'wood-gate' };
  editingStation: string | null = null;
  roomPreview: Floorplan | null = null;
  roomRegionPreview: PlanRoom['cells'] | null = null;
  /** 共通画面へ接続する。@param host 画面と保存・履歴の接続 @returns 編集制御 */
  constructor(private host: Host) {}
  /** アイコン作成後に長押し素材メニューを接続する。@param なし @returns なし */
  setupTools(): void { this.fixtureTools = new FixtureTools(this.fixtureMaterials, this.chooseFixtureMaterial.bind(this)); }
  /** 種類ごとの素材を記憶し、対応ツールを有効にする。@param kind 建具種類 @param id 素材ID @returns なし */
  private chooseFixtureMaterial(kind: PlanFixture['kind'], id: FixtureMaterialId): void { this.fixtureMaterials[kind] = id; this.tool = kind; this.selection = null; this.editingStation = null; this.host.refresh(); }

  /** 所属施設を取得する。@param なし @returns 所属施設 */
  facility(): Facility | undefined { return this.host.document().facilities.find(this.matchesActive.bind(this)); }
  /** 所属IDと比較する。@param f 施設 @returns 一致 */
  private matchesActive(f: Facility): boolean { return f.id === this.activeId; }
  /** 現在の間取りを取得する。@param なし @returns 間取り */
  plan(): Floorplan | undefined { return this.facility()?.floorplan; }
  /** 初回だけ作成条件を確認して間取りを開く。@param facility 施設 @returns 操作完了 */
  async open(facility: Facility): Promise<void> {
    if (!facility.floorplan) {
      const values = await this.host.dialog.open('間取りを作成', [
        { id: 'inherit', label: '施設の形状・道への接続', type: 'select', value: '引き継ぐ', options: ['引き継ぐ', '引き継がない'] },
        { id: 'division', label: '分割数（基準セル1m固定）', type: 'select', value: '4', options: ['1', '2', '4'] },
      ], '引き継ぎは初回のみ。後からマップ側の形状・道路接続を変更しても追従しません。引き継がない場合は空白の50m四方から開始します。出入り口の番号・方向・並び順はどちらでも取得し、敷地を描いた時に配置します。');
      if (!values) return;
      const plan = createFloorplan(this.host.document(), facility, values.inherit === '引き継ぐ', Number(values.division) as Division), before = structuredClone(this.host.document());
      facility.floorplan = plan; this.host.commit(before);
    }
    this.activeId = facility.id; this.editingStation = null; this.selection = null; this.tool = 'select'; this.host.refresh();
    this.host.notify(`${facility.name}の1階を編集します。`);
  }
  /** 施設の全間取りデータを確認後に削除する。@param facility 所属施設 @returns 操作完了 */
  async removeData(facility: Facility): Promise<void> {
    if (!facility.floorplan) return;
    const values = await this.host.dialog.open('間取りデータを削除', [], `「${facility.name}」の1階（1F）だけでなく、この施設の間取りデータをすべて削除します。\n施設自体は残ります。削除しますか？`, undefined, '間取りデータを削除');
    if (!values) return;
    const before = structuredClone(this.host.document()); delete facility.floorplan;
    if (this.activeId === facility.id) { this.activeId = null; this.selection = null; }
    this.host.commit(before); this.host.notify('施設の間取りデータをすべて削除しました。「戻す」で復元できます。');
  }
  /** マップに戻る。@param なし @returns なし */
  close(): void { this.fixtureTools?.close(); this.cancel(); this.editingStation = null; this.activeId = null; this.selection = null; this.tool = 'select'; this.host.refresh(); }
  /** 現在の選択が履歴で消えた場合に解除する。@param なし @returns なし */
  reconcile(): void {
    const plan = this.plan(); if (!plan) { this.activeId = null; this.selection = null; this.editingStation = null; return; }
    if (this.editingStation) { let exists = false; for (const station of plan.stations) if (station.id === this.editingStation && station.brushed && this.selection?.kind === 'station' && this.selection.id === station.id) exists = true; if (!exists) this.editingStation = null; }
  }
  /** 右ペインとツールの状態を更新する。@param なし @returns なし */
  update(): void {
    const plan = this.plan(); if (!plan) return;
    const actions = element('#selection-actions'), info = element('#selection-info'); actions.replaceChildren();
    for (const button of document.querySelectorAll<HTMLElement>('[data-plan-tool]')) button.classList.toggle('active', button.dataset.planTool === this.tool);
    element<HTMLSelectElement>('#objects').replaceChildren(new Option('選択なし', ''));
    const object = this.selected();
    if (this.selection?.kind === 'all') { info.textContent = '編集領域内をすべて選択'; this.button(actions, 'plan-delete', '選択した対象を削除'); }
    else if (this.selection?.kind === 'line') { info.textContent = `${this.selection.axis === 'x' ? '列' : '行'}${this.selection.index + 1}を選択`; this.button(actions, 'plan-delete', '選択行・列を削除'); }
    else if (object && 'start' in object && !('parentId' in object)) {
      info.textContent = `${object.kind === 'wall' ? '壁' : '塀'} · ${wallLength(object, plan.division) / plan.division}m`;
 this.button(actions, 'plan-delete', '選択した対象を削除');
    } else if (object && 'origin' in object) {
      info.textContent = `${object.name} · 駅`; this.button(actions, 'plan-station-name', '名称を設定'); this.button(actions, 'plan-station-font', 'フォントサイズ');
      this.button(actions, this.editingStation ? 'plan-station-finish' : 'plan-station-shape', this.editingStation ? '形状編集を終了' : 'ブラシで形状を変更'); this.button(actions, 'plan-delete', '選択した対象を削除');
    } else if (object && 'cells' in object) {
      info.textContent = `${object.name} · ${object.cells.length / plan.division ** 2}m²`; this.button(actions, 'plan-room-name', '部屋名を変更'); this.button(actions, 'plan-delete', '部屋の設定を解除');
    } else if (object) {
      const offsets = fixtureOffsets(object, plan.division); info.textContent = `${object.kind === 'window' ? '窓' : object.kind === 'gate' ? '門' : '戸'} · ${object.material}\n幅 ${(offsets.end - offsets.start) / plan.division}m`;
      this.button(actions, 'plan-fixture', '始点・終点・素材を変更'); this.button(actions, 'plan-delete', '選択した対象を削除');
    } else info.textContent = `敷地 ${plan.site.length / plan.division ** 2}m²\n壁・塀 ${plan.walls.length}本\n部屋 ${plan.rooms.length}室`;
    const note = document.createElement('p'); note.className = 'hint';
    note.textContent = '出入り口は番号付き三角をドラッグして同じ方向の敷地境界上で移動できます。並び順を保ち、マップへは反映しません。消しゴムで主・副を選び、塗った範囲の出入り口を削除します。'; actions.append(note);
    for (const entrance of plan.entrances) { const item = document.createElement('p'); item.className = 'hint'; item.textContent = `出入り口${entrance.number}（${entrance.number === 1 ? '主' : '副'}）・${{ top: '上', bottom: '下', left: '左', right: '右' }[entrance.side]}${entrance.x === null ? '：敷地を描くと配置' : ''}`; actions.append(item); }
    this.button(actions, 'plan-entrances-import', 'マップから出入り口を再取得');
    info.style.whiteSpace = 'pre-line';
  }
  /** 操作ボタンを追加する。@param parent 親要素 @param action 操作 @param label 表示 @returns なし */
  private button(parent: HTMLElement, action: string, label: string): void { const button = document.createElement('button'); button.dataset.action = action; button.className = 'side-action'; button.textContent = label; parent.append(button); }
  /** 選択中の壁または建具を返す。@param なし @returns 要素 */
  selected(): PlanWall | PlanFixture | PlanRoom | Facility | undefined {
    const plan = this.plan(); if (!plan || !this.selection || (this.selection.kind === 'line' || this.selection.kind === 'all')) return undefined;
    return (this.selection.kind === 'wall' ? plan.walls : this.selection.kind === 'room' ? plan.rooms : this.selection.kind === 'station' ? plan.stations : plan.fixtures).find(this.matchesSelection.bind(this));
  }
  /** 選択IDと比較する。@param object 要素 @returns 一致 */
  private matchesSelection(object: { id: string }): boolean { return this.selection !== null && 'id' in this.selection && object.id === this.selection.id; }
  /** 間取りの端に指定数の空白行・列を追加する。@param edge 追加側 @returns 操作完了 */
  async add(edge: Edge): Promise<void> {
    const plan = this.plan(); if (!plan) return;
    const max = 256 - (edge === 'left' || edge === 'right' ? plan.cols : plan.rows);
    if (!max) throw new Error('上限256に達しています。');
    const values = await this.host.dialog.open('空白の行・列を追加', [{ id: 'count', label: `追加数（最大${max}）`, value: '1', type: 'number', min: 1, max }]);
    if (values) { const before = structuredClone(this.host.document()); addPlanEdge(plan, edge, Number(values.count)); this.selection = null; this.host.commit(before); }
  }
  /** クリック操作を処理する。@param button ボタン @returns 操作完了 */
  async action(button: HTMLButtonElement): Promise<void> {
    const plan = this.plan(); if (!plan) return;
    if (button.dataset.planTool) { this.fixtureTools?.close(); this.editingStation = null; this.tool = button.dataset.planTool as PlanTool; this.selection = null; this.host.refresh(); return; }
    const action = button.dataset.action, object = this.selected();
    if (action === 'plan-station-finish') { this.editingStation = null; this.host.refresh(); return; }
    if (object && 'origin' in object) {
      if (action === 'plan-station-name' || action === 'plan-station-font') {
        const font = action === 'plan-station-font', values = await this.host.dialog.open(font ? 'フォントサイズ' : '名称を設定', [{ id: 'value', label: font ? 'サイズ' : '名前', type: font ? 'number' : 'text', value: String(font ? object.fontSize : object.name), min: 8, max: 72 }]);
        if (values) { const before = structuredClone(this.host.document()); if (font) object.fontSize = Number(values.value); else object.name = values.value; this.host.commit(before); } return;
      }
      if (action === 'plan-station-shape') {
        if (!object.brushed) { const values = await this.host.dialog.open('駅の形状をブラシで編集', [], 'ブラシ編集後はアンカーによる拡大・縮小はできなくなります。以後の形状変更はブラシで行ってください。', undefined, 'ブラシ編集を開始'); if (!values) return; const before = structuredClone(this.host.document()); object.brushed = true; this.host.commit(before); }
        this.editingStation = object.id; this.tool = 'select'; this.host.refresh(); this.host.notify('クリック・ドラッグで形を追加、Shiftで消去。サブガイド単位で編集します。'); return;
      }
    }
    if (action === 'plan-connect') {
      const candidate = connectWalls(plan);
      if (!candidate.count) { this.host.notify('接続できる連続した塀・壁はありません。同じ種類の直線が対象です。'); return; }
      const values = await this.host.dialog.open('塀・壁を接続', [], `${candidate.count}面の連続する塀・壁が存在します。接続しますか？\n接続後は${candidate.groups}面になります。レイアウトと建具の位置は変わりません。`, undefined, '接続');
      if (!values) return;
      const before = structuredClone(this.host.document()); this.facility()!.floorplan = candidate.plan; this.selection = null; this.host.commit(before); return;
    }
    if (action === 'plan-room-name' && object && 'cells' in object && !('origin' in object)) {
      const values = await this.host.dialog.open('部屋名を変更', [{ id: 'name', label: '部屋名', value: object.name }]);
      if (values) { if (!values.name.trim()) throw new Error('部屋名を入力してください。'); const before = structuredClone(this.host.document()); object.name = values.name.trim(); this.host.commit(before); } return;
    }
    if (action === 'plan-delete') await this.remove();
    if (action === 'plan-fixture' && object && 'parentId' in object) await this.editFixture(object);
    if (action === 'plan-entrances-import') {
      const answer = await this.host.dialog.open('マップから出入り口を再取得', [], '間取りの出入り口を、現在のマップ側の設定で置き換えます。間取りで調整した位置と削除状態は失われ、各方向の中央付近に再配置されます。敷地・床・壁は変更しません。', undefined, '再取得');
      if (!answer) return;
      const entrances = inheritPlanEntrances(plan, this.facility()!), before = structuredClone(this.host.document()); plan.entrances = entrances; this.host.commit(before);
    }
  }
  /** 建具の位置・幅・素材を編集する。@param fixture 建具 @returns 操作完了 */
  private async editFixture(fixture: PlanFixture): Promise<void> {
    const plan = this.plan()!, wall = plan.walls.find(matchesParent)!;
    /** 親壁を探す。@param item 壁 @returns 一致 */
    function matchesParent(item: PlanWall): boolean { return item.id === fixture.parentId; }
    const offsets = fixtureOffsets(fixture, plan.division), step = 1 / plan.division, ids = materialIds(fixture.kind), names = ids.map(materialName);
    /** 素材の選択表示名を返す。@param id 素材ID @returns 表示名 */
    function materialName(id: keyof typeof FIXTURE_MATERIALS): string { return FIXTURE_MATERIALS[id].name; }
    const known = fixture.materialId ?? materialByName(fixture.kind, fixture.material), current = known ? FIXTURE_MATERIALS[known].name : fixture.material;
    if (!names.includes(current)) names.unshift(current);

    const values = await this.host.dialog.open('建具を編集', [
      { id: 'start', label: '始点（親の始点からの距離・m）', value: String(offsets.start / plan.division), type: 'number', min: 0, max: wallLength(wall, plan.division) / plan.division, step },
      { id: 'end', label: '終点（親の始点からの距離・m）', value: String(offsets.end / plan.division), type: 'number', min: step, max: wallLength(wall, plan.division) / plan.division, step },
      { id: 'material', label: '素材', type: 'select', options: names, value: current },
    ]);
    if (!values) return;
    const offset = Number(values.start) * plan.division, width = Number(values.end) * plan.division - offset;
    this.validateFixture(wall, offset, width, fixture.id);
    const before = structuredClone(this.host.document()), next = makeFixture(wall, plan.division, fixture.kind, offset, width);
    fixture.start = next.start; fixture.end = next.end;
    const materialId = materialByName(fixture.kind, values.material);
    if (materialId) {
      if (materialId !== fixture.materialId) fixture.transparency = FIXTURE_MATERIALS[materialId].transparency;
      fixture.materialId = materialId; fixture.material = FIXTURE_MATERIALS[materialId].name;
    }
    this.host.commit(before);
  }
  /** 建具が壁内に収まり他の建具と重ならないか確認する。@param wall 親 @param offset 始点距離 @param width 幅 @param exclude 自分のID @returns なし */
  private validateFixture(wall: PlanWall, offset: number, width: number, exclude?: string): void {
    const plan = this.plan()!;
    if (!Number.isInteger(offset) || !Number.isInteger(width) || offset < 0 || width < 1 || offset + width > wallLength(wall, plan.division)) throw new Error('建具の位置・幅が親の範囲またはサブガイドの刻みに適合しません。');
    const candidate = makeFixture(wall, plan.division, 'gate', offset, width), origin = position(wall.start, plan.division), a = position(candidate.start, plan.division), b = position(candidate.end, plan.division);
    if (!lineInsideSite({ ...wall, start: point(origin.x + a.x, origin.y + a.y, plan.division), end: point(origin.x + b.x, origin.y + b.y, plan.division) }, plan.division, new Set(plan.site))) throw new Error('敷地外には建具を配置できません。先に敷地を広げてください。');
    for (const fixture of plan.fixtures) if (fixture.parentId === wall.id && fixture.id !== exclude) { const other = fixtureOffsets(fixture, plan.division); if (offset < other.end && offset + width > other.start) throw new Error('他の建具と重なるため配置できません。'); }
  }
  /** 選択した行列・壁・建具を削除する。@param なし @returns 操作完了 */
  async remove(): Promise<void> {
    const plan = this.plan(); if (!plan || !this.selection) return;
    if (this.selection.kind === 'wall' && plan.fixtures.some(this.childOfSelection.bind(this))) {
      const values = await this.host.dialog.open('壁と建具を削除', [], '親の壁・塀と、それに設置した建具を削除します。', undefined, '削除'); if (!values) return;
    }
    const before = structuredClone(this.host.document());
    if (this.selection.kind === 'all') { plan.site = []; plan.walkable = []; plan.paint = {}; plan.stairs = {}; plan.tracks = {}; plan.stations = []; plan.floors = {}; plan.rooms = []; plan.walls = []; plan.fixtures = []; plan.entrances = []; this.editingStation = null; }
    else if (this.selection.kind === 'line') deletePlanLine(plan, this.selection.axis, this.selection.index);
    else if (this.selection.kind === 'wall') { plan.walls = plan.walls.filter(this.notSelected.bind(this)); plan.fixtures = plan.fixtures.filter(this.notChild.bind(this)); }
    else if (this.selection.kind === 'station') { plan.stations = plan.stations.filter(this.notSelected.bind(this)); this.editingStation = null; }
    else if (this.selection.kind === 'room') plan.rooms = plan.rooms.filter(this.notSelected.bind(this));
    else plan.fixtures = plan.fixtures.filter(this.notSelected.bind(this));
    this.selection = null; this.host.commit(before);
  }
  /** 選択壁の子か判定する。@param f 建具 @returns 子か */
  private childOfSelection(f: PlanFixture): boolean { return this.selection !== null && 'id' in this.selection && f.parentId === this.selection.id; }
  /** 選択壁の子を除く。@param f 建具 @returns 残すか */
  private notChild(f: PlanFixture): boolean { return !this.childOfSelection(f); }
  /** 選択要素を除く。@param item 要素 @returns 残すか */
  private notSelected(item: { id: string }): boolean { return !this.matchesSelection(item); }
  /** 小数のポインタを間取り座標に換算する。@param event ポインタ @returns 小数位置 */
  private at(event: MouseEvent): Cell {
    const canvas = element('#map-canvas'), stage = element('#stage'), rect = canvas.getBoundingClientRect(), step = this.host.scale() / this.plan()!.division;
    return { x: (event.clientX - rect.left + stage.scrollLeft - VIEW_MARGIN - 32) / step, y: (event.clientY - rect.top + stage.scrollTop - VIEW_MARGIN - 32) / step };
  }
  /** サブガイド交点へスナップする。@param at 小数位置 @returns 交点 */
  private snap(at: Cell): Cell { const p = this.plan()!; return { x: Math.max(0, Math.min(p.cols * p.division, Math.round(at.x))), y: Math.max(0, Math.min(p.rows * p.division, Math.round(at.y))) }; }
  /** クリック付近の壁を探す。@param at 小数位置 @returns 壁 */
  private wallAt(at: Cell): PlanWall | undefined {
    const plan = this.plan()!;
    for (const wall of [...plan.walls].reverse()) if (projectWall(wall, at, plan.division).distance <= (7 * plan.division / this.host.scale()) ** 2) return wall;
    return undefined;
  }
  /** 表示位置に最も近い出入り口を探す。@param at 分割座標 @returns 対象の出入り口 */
  private entranceAt(at: Cell): import('./model.ts').PlanEntrance | undefined {
    const plan = this.plan()!; let best: import('./model.ts').PlanEntrance | undefined, nearest = 10 * this.host.scale() / 32;
    for (const entrance of plan.entrances) if (entrance.x !== null && entrance.y !== null) {
      const distance = Math.hypot(at.x / plan.division - entrance.x, at.y / plan.division - entrance.y) * this.host.scale();
      if (distance <= nearest) { best = entrance; nearest = distance; }
    } return best;
  }
  /** 建具の親を照合する関数を作る。@param fixture 建具 @returns 親を照合する関数 */
  private fixtureParent(fixture: PlanFixture): (wall: PlanWall) => boolean {
    /** 親IDを照合する。@param wall 壁・塀 @returns 親か */
    return function matches(wall: PlanWall): boolean { return wall.id === fixture.parentId; };
  }
  /** 壁上の建具を探す。@param wall 親 @param at 小数位置 @returns 建具 */
  private fixtureAt(wall: PlanWall, at: Cell): PlanFixture | undefined {
    const plan = this.plan()!, offset = projectWall(wall, at, plan.division).offset;
    for (const fixture of plan.fixtures) if (fixture.parentId === wall.id) { const range = fixtureOffsets(fixture, plan.division); if (offset >= range.start && offset <= range.end) return fixture; } return undefined;
  }
  /** ポインタ操作を開始する。@param event 開始 @returns 操作完了 */
  async down(event: PointerEvent): Promise<void> {
    const plan = this.plan(); if (!plan || event.button !== 0) return;
    element('#context').hidden = true; element('#map-canvas').focus();
    const at = this.at(event), rect = element('#map-canvas').getBoundingClientRect(), localX = event.clientX - rect.left, localY = event.clientY - rect.top;
    if (localY < 32 && at.x >= 0 && at.x < plan.cols * plan.division) { this.selection = { kind: 'line', axis: 'x', index: Math.floor(at.x / plan.division) }; this.host.refresh(); return; }
    if (localX < 32 && at.y >= 0 && at.y < plan.rows * plan.division) { this.selection = { kind: 'line', axis: 'y', index: Math.floor(at.y / plan.division) }; this.host.refresh(); return; }
    if (at.x < 0 || at.y < 0 || at.x > plan.cols * plan.division || at.y > plan.rows * plan.division) return;
    if (this.selection?.kind === 'all') this.selection = null;
    const start = this.snap(at), before = structuredClone(this.host.document()), wall = this.wallAt(at), selected = this.selected();
    const entrance = this.tool === 'select' ? this.entranceAt(at) : undefined;
    if (entrance) {
      this.selection = null; this.gesture = { mode: 'entrance', entranceId: entrance.id, before, start, last: start, fine: true };
      (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); this.host.refresh(); return;
    }
    const station = this.stationAt(at);
    if (this.editingStation) {
      const target = this.stationById(this.editingStation);
      this.selection = { kind: 'station', id: target.id };
      this.gesture = { mode: 'station-shape', before, station: structuredClone(target), start: { x: Math.floor(at.x), y: Math.floor(at.y) }, last: { x: Math.floor(at.x), y: Math.floor(at.y) }, fine: event.shiftKey };
      this.stationStroke(at);
      (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); this.host.refresh(); return;
    }
    if (this.tool === 'station') { this.placeStation(at); return; }
    if (this.tool === 'select' && selected && 'origin' in selected && !selected.brushed && !event.metaKey && !event.ctrlKey) {
      const b = bounds(facilityCells(selected, plan.division));
      if (Math.hypot(at.x - b.x - b.width, at.y - b.y - b.height) * this.host.scale() / plan.division <= 10) {
        this.gesture = { mode: 'station-resize', before, station: structuredClone(selected), start, last: start, fine: true }; (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); this.host.refresh(); return;
      }
    }
    const labelStation = (event.metaKey || event.ctrlKey) && this.tool === 'select' ? [...plan.stations].reverse().find(
      /** 名称の表示位置付近からも移動対象を探す。@param item 駅 @returns 名称付近か */
      (item) => { const label = position(item.label, plan.division); return Math.hypot(label.x - at.x, label.y - at.y) * this.host.scale() / plan.division <= 14; }
    ) : undefined;
    if (this.tool === 'select' && (station || labelStation)) {
      const target = station ?? labelStation!;
      this.selection = { kind: 'station', id: target.id };
      this.gesture = { mode: event.metaKey || event.ctrlKey ? 'station-label' : 'station-move', before, station: structuredClone(target), start: { x: Math.floor(at.x), y: Math.floor(at.y) }, last: start, fine: event.metaKey || event.ctrlKey || event.shiftKey };
      (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); this.host.refresh(); return;
    }
    if (this.tool === 'room') {
      const seed = { x: Math.floor(at.x), y: Math.floor(at.y) }, found = detectRoom(plan, seed, false);
      if (!found) throw new Error('壁・塀で閉塞した領域をクリックしてください。');
      this.roomRegionPreview = found.cells; this.host.refresh();
      try {
        const values = await this.host.dialog.open('部屋を設定', [{ id: 'name', label: '部屋名', value: roomAt(plan, seed)?.name ?? '部屋' }], '強調表示した閉塞領域を部屋として登録します。床材や床の有無は問いません。');
        if (values) { const room = registerRoom(plan, seed, values.name); this.selection = { kind: 'room', id: room.id }; this.tool = 'select'; this.host.commit(before); }
      } finally { this.roomRegionPreview = null; this.host.refresh(); } return;
    }
    if (this.tool === 'select' && (event.metaKey || event.ctrlKey) && event.shiftKey) {
      const registered = roomAt(plan, at);
      if (!registered) throw new Error('「部屋を設定」で登録した部屋の内側からドラッグしてください。');
      if (!roomMatches(plan, registered)) throw new Error('部屋の境界が変更されています。「部屋を設定」で再設定してください。');
      const room = detectRoom(plan, { x: Math.floor(at.x), y: Math.floor(at.y) })!;
      this.roomPreview = roomContents(plan, room, { x: 0, y: 0 }, true).moving;
      this.selection = null; this.gesture = { mode: 'room', before, room, roomId: registered.id, start, last: start, fine: true, delta: { x: 0, y: 0 } };
      (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); this.host.refresh(); return;
    }
    if (this.tool === 'cut') {
      if (!wall) throw new Error('カットする壁・塀の交点をクリックしてください。');
      this.facility()!.floorplan = cutWall(plan, wall.id, Math.round(projectWall(wall, at, plan.division).offset));
      this.selection = null; this.host.commit(before); return;
    }
    if (this.tool === 'select' && wall && (event.metaKey || event.ctrlKey)) {
      this.selection = { kind: 'wall', id: wall.id };
      this.gesture = { mode: 'move', before, start, last: start, fine: true, delta: { x: 0, y: 0 }, wall: structuredClone(wall) };
      (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); this.host.refresh(); return;
    }
    if (event.shiftKey && wall && (this.tool === 'select' || this.tool === 'wall' || this.tool === 'fence')) {
      const candidate = eraseWallSegment(plan, wall.id, projectWall(wall, at, plan.division).offset);
      if (candidate.removedFixtures) {
        const values = await this.host.dialog.open('壁・塀の一部と建具を削除', [], `削除する区間に重なる${candidate.removedFixtures}個の建具も削除します。残る建具の位置は変わりません。`, undefined, '削除');
        if (!values) return;
      }
      this.facility()!.floorplan = candidate.plan; this.selection = null; this.host.commit(before); return;
    }
    if (this.tool === 'select') {
      if (selected && 'parentId' in selected) {
        const parent = plan.walls.find(this.fixtureParent(selected))!, origin = position(parent.start, plan.division);
        for (const anchor of ['start', 'end'] as const) {
          const p = position(selected[anchor], plan.division);
          if (Math.hypot(origin.x + p.x - at.x, origin.y + p.y - at.y) * this.host.scale() / plan.division <= 7) {
            this.gesture = { mode: 'fixture-resize', before, start, last: start, fine: true, fixture: structuredClone(selected), anchor }; break;
          }
        }
      }
      if (selected && 'start' in selected && !('parentId' in selected)) { const end = position(selected.end, plan.division); if (Math.hypot(end.x - at.x, end.y - at.y) * this.host.scale() / plan.division <= 9) this.gesture = { mode: 'resize', before, start: position(selected.start, plan.division), last: start, fine: true, wall: structuredClone(selected) }; }
      if (!this.gesture) { const fixture = wall && this.fixtureAt(wall, at); this.selection = fixture ? { kind: 'fixture', id: fixture.id } : wall ? { kind: 'wall', id: wall.id } : roomAt(plan, at) ? { kind: 'room', id: roomAt(plan, at)!.id } : null; }
    } else if (this.tool === 'wall' || this.tool === 'fence') this.gesture = { mode: 'wall', before, start, last: start, fine: true, wall: { id: crypto.randomUUID(), kind: this.tool, start: point(start.x, start.y, plan.division), end: point(start.x, start.y, plan.division) } };
    else if (this.tool === 'door' || this.tool === 'window' || this.tool === 'gate') {
      if (!wall || (this.tool === 'gate' ? wall.kind !== 'fence' : wall.kind !== 'wall')) throw new Error(this.tool === 'gate' ? '門は塀の上に配置してください。' : '戸・窓は壁の上に配置してください。');
      const offset = Math.round(projectWall(wall, at, plan.division).offset);
      this.gesture = { mode: 'fixture', before, start, last: start, fine: true, offset, fixture: makeFixture(wall, plan.division, this.tool, offset, 0) };
      const materialId = this.fixtureMaterials[this.tool], material = FIXTURE_MATERIALS[materialId]; Object.assign(this.gesture.fixture!, { materialId, material: material.name, transparency: material.transparency });
    } else { this.gesture = { mode: 'paint', before, start: { x: Math.floor(at.x), y: Math.floor(at.y) }, last: { x: Math.floor(at.x), y: Math.floor(at.y) }, fine: event.shiftKey }; this.stroke(this.gesture.start); }
    if (this.gesture) (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); this.host.refresh();
  }
  /** 一地点に敷地または床ブラシを適用する。@param at セル @returns なし */
  private stroke(at: Cell): void {
    const plan = this.plan()!, size = this.gesture!.fine ? 1 : plan.division / Math.min(this.brushDivision, plan.division), sx = Math.floor(at.x / size) * size, sy = Math.floor(at.y / size) * size, site = new Set(plan.site);
    for (let y = sy; y < sy + size; y++) for (let x = sx; x < sx + size; x++) {
      if (x < 0 || y < 0 || x >= plan.cols * plan.division || y >= plan.rows * plan.division) continue;
      const value = key(x, y);
      if (this.tool === 'site') site.add(value); else if (this.tool === 'site-erase') site.delete(value);
      else if (this.tool === 'erase') {
        if (this.eraseTargets.has('terrain')) paintEnvironment(plan, value, 'erase', false);
        if (this.eraseTargets.has('tracks')) delete plan.tracks[value];
        if (this.eraseTargets.has('walkable')) { const index = plan.walkable.indexOf(value); if (index >= 0) plan.walkable.splice(index, 1); }
        if (this.eraseTargets.has('floors')) delete plan.floors[value];
        if (this.eraseTargets.has('site')) site.delete(value);
      }
      else if (isEnvironmentTool(this.tool)) paintEnvironment(plan, value, this.tool, false);
      else if (this.tool === 'walkable') { if (site.has(value)) { if (!plan.walkable.includes(value)) plan.walkable.push(value); } else this.gesture!.skipped = true; }
      else if (this.tool === 'floor-erase') delete plan.floors[value]; else if (this.tool.startsWith('floor-') && Object.hasOwn(FLOOR_MATERIALS, this.tool.slice(6))) { if (site.has(value)) plan.floors[value] = this.tool.slice(6) as FloorMaterial; else this.gesture!.skipped = true; }
    }
    plan.site = [...site];
    if (this.tool === 'erase') plan.entrances = plan.entrances.filter(
      /** チェックした主・副かつ塗った範囲の出入り口だけを削除する。@param entrance 出入り口 @returns 残すか */
      (entrance) => !this.eraseTargets.has(entrance.number === 1 ? 'entrance-main' : 'entrance-secondary') || entrance.x === null || entrance.y === null || entrance.x * plan.division < sx || entrance.x * plan.division > sx + size || entrance.y * plan.division < sy || entrance.y * plan.division > sy + size);

    if (this.tool === 'erase' && this.eraseTargets.has('walls')) {
      const cells = new Set<import('../../models/map.ts').CellKey>();
      for (let y = sy; y < sy + size; y++) for (let x = sx; x < sx + size; x++) if (x >= 0 && y >= 0 && x < plan.cols * plan.division && y < plan.rows * plan.division) cells.add(key(x, y));
      const candidate = eraseWallsInCells(plan, cells); plan.walls = candidate.walls; plan.fixtures = candidate.fixtures;
    }
  }
  /** ポインタ移動を壁プレビューまたはブラシへ反映する。@param event 移動 @returns なし */
  move(event: PointerEvent): void {
    const at = this.at(event), plan = this.plan()!;
    element('#map-canvas').style.cursor = event.altKey ? 'grab' : this.gesture?.mode === 'entrance' ? 'grabbing' : this.tool === 'select' && this.entranceAt(at) ? 'grab' : '';
    if (at.x >= 0 && at.y >= 0 && at.x < plan.cols * plan.division && at.y < plan.rows * plan.division) { const p = point(Math.floor(at.x), Math.floor(at.y), plan.division); element('#coordinates').textContent = `列${columnName(p.X)} · 行${p.Y + 1} / X=${p.X} SX=${p.SX} Y=${p.Y} SY=${p.SY}`; }
    if (!this.gesture) return; const g = this.gesture;
    if (g.mode === 'entrance') { movePlanEntrance(plan, g.entranceId!, { x: at.x / plan.division, y: at.y / plan.division }); }
    else if (g.station) { this.moveStation(at, g); }
    else if (g.mode === 'room') {
      g.delta = { x: Math.round(at.x) - g.start.x, y: Math.round(at.y) - g.start.y };
      const source = g.before.facilities.find(this.matchesActive.bind(this))!.floorplan!;
      this.roomPreview = roomContents(source, g.room!, g.delta, true).moving;
    } else if (g.mode === 'paint') {
      const target = { x: Math.max(0, Math.min(plan.cols * plan.division - 1, Math.floor(at.x))), y: Math.max(0, Math.min(plan.rows * plan.division - 1, Math.floor(at.y))) }, dx = target.x - g.last.x, dy = target.y - g.last.y, count = Math.max(Math.abs(dx), Math.abs(dy));
      for (let i = 1; i <= count; i++) this.stroke({ x: Math.round(g.last.x + dx * i / count), y: Math.round(g.last.y + dy * i / count) }); g.last = target;
    } else if (g.mode === 'move') {
      const original = g.before.facilities.find(this.matchesActive.bind(this))!.floorplan!.walls.find(matchesMoving)!;
      /** 移動開始時の壁を照合する。@param wall 壁 @returns 対象か */
      function matchesMoving(wall: PlanWall): boolean { return wall.id === g.wall!.id; }
      const target = { x: Math.round(at.x) - g.start.x, y: Math.round(at.y) - g.start.y }, from = g.delta!, dx = target.x - from.x, dy = target.y - from.y, count = Math.max(Math.abs(dx), Math.abs(dy));
      g.notice = undefined;
      for (let i = 1; i <= count; i++) {
        const delta = { x: Math.round(from.x + dx * i / count), y: Math.round(from.y + dy * i / count) }, candidate = translateWall(original, delta, plan.division);
        if (parallelTooClose(candidate, plan.walls, plan.division)) { g.notice = '平行する壁・塀は中心線をサブガイド1セル以上離してください。'; break; }
        if (!lineInsideSite(candidate, plan.division, new Set(plan.site))) { g.notice = '敷地外には移動できません。先に敷地を広げてください。'; break; }
        g.wall = candidate; g.delta = delta;
      }
    } else if (g.fixture) {
      const parent = plan.walls.find(this.fixtureParent(g.fixture))!, offset = Math.round(projectWall(parent, at, plan.division).offset), range = fixtureOffsets(g.fixture, plan.division);
      const a = g.mode === 'fixture' ? Math.min(g.offset!, offset) : g.anchor === 'start' ? Math.min(offset, range.end - 1) : range.start;
      const b = g.mode === 'fixture' ? Math.max(g.offset!, offset) : g.anchor === 'end' ? Math.max(offset, range.start + 1) : range.end;
      const next = makeFixture(parent, plan.division, g.fixture.kind, a, b - a);
      g.fixture.start = next.start; g.fixture.end = next.end;
    } else {
      const p = this.snap(at), initial = g.before.facilities.find(this.matchesActive.bind(this))?.floorplan?.walls.find(matchesWall);
      /** 編集開始時の壁を探す。@param wall 壁 @returns 一致 */
      function matchesWall(wall: PlanWall): boolean { return wall.id === g.wall?.id; }
      if (g.mode === 'resize' && initial) { const a = position(initial.start, plan.division), b = position(initial.end, plan.division); if (a.y === b.y) p.y = a.y; else p.x = a.x; }
      else if (Math.abs(p.x - g.start.x) >= Math.abs(p.y - g.start.y)) p.y = g.start.y; else p.x = g.start.x;
      const candidate = { ...g.wall!, end: point(p.x, p.y, plan.division) };
      if (wallLength(candidate, plan.division) && parallelTooClose(candidate, plan.walls, plan.division)) g.notice = '平行する壁・塀は中心線をサブガイド1セル以上離してください。';
      else { g.wall = candidate; g.last = p; g.notice = undefined; }
    }
    this.host.refresh();
  }
  /** 壁編集と建具の削除確認を確定する。@param event 終了 @returns 操作完了 */
  async up(event: PointerEvent): Promise<void> {
    const pending = this.gesture, plan = this.plan(); if (!pending || !plan) return; const g = pending;
    this.gesture = null; const canvas = element<HTMLCanvasElement>('#map-canvas'); canvas.style.cursor = ''; if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (g.mode === 'room') { await this.placeRoom(g); return; }
    const stationIssue = g.notice && g.station ? g.notice : stationsError(landscape(plan)); if (stationIssue) { this.host.replace(g.before); this.host.refresh(); this.host.notify(stationIssue, true); return; }
    if (g.mode === 'move' && g.wall && (g.delta!.x || g.delta!.y) && crossesWall(g.wall, plan.walls, plan.division)) {
      this.host.replace(g.before); this.host.refresh(); this.host.notify('移動先で壁・塀を横切るため、移動を取り消しました。', true); return;
    }
    if (g.notice) this.host.notify(g.notice, true);
    const oldPlan = g.before.facilities.find(this.matchesActive.bind(this))!.floorplan!;
    if (g.wall && wallLength(g.wall, plan.division) && !lineInsideSite(g.wall, plan.division, new Set(plan.site)) || g.mode === 'paint' && (this.tool === 'site-erase' || this.tool === 'erase' && this.eraseTargets.has('site')) && strandsConstruction(oldPlan, plan)) {
      this.host.replace(g.before); this.host.refresh(); this.host.notify('敷地外には建築できません。先に敷地を広げるか、消去範囲の床・建築を削除してください。', true); return;
    }
    if (g.mode === 'paint' && JSON.stringify(oldPlan.site) !== JSON.stringify(plan.site)) {
      try { refreshPlanEntrances(plan); }
      catch (error) { this.host.replace(g.before); this.host.refresh(); this.host.notify((error as Error).message, true); return; }
    }
    if (g.mode === 'paint' && this.tool === 'erase') {
      const ids = new Set(plan.fixtures.map(fixtureId)), removed = oldPlan.fixtures.filter(missingFixture).length;
      /** 建具のIDを返す。@param fixture 建具 @returns ID */
      function fixtureId(fixture: PlanFixture): string { return fixture.id; }
      /** 消去で失われた建具を調べる。@param fixture 元の建具 @returns 消去対象か */
      function missingFixture(fixture: PlanFixture): boolean { return !ids.has(fixture.id); }
      if (removed) { const answer = await this.host.dialog.open('壁・塀の一部と建具を削除', [], `${removed}個の建具も削除します。残る建具の位置は変わりません。`, undefined, '削除');
        if (!answer) { this.host.replace(g.before); this.host.refresh(); return; } }
    }
    if (g.fixture) {
      const parent = plan.walls.find(this.fixtureParent(g.fixture))!, range = fixtureOffsets(g.fixture, plan.division);
      if (g.mode === 'fixture' && range.start === range.end) { this.host.refresh(); return; }
      try { this.validateFixture(parent, range.start, range.end - range.start, g.fixture.id); }
      catch (error) { this.host.replace(g.before); this.host.refresh(); this.host.notify((error as Error).message, true); return; }
      plan.fixtures = plan.fixtures.filter(otherFixture);
      /** 編集中の建具を置換対象として除く。@param fixture 建具 @returns 他の建具か */
      function otherFixture(fixture: PlanFixture): boolean { return fixture.id !== g.fixture!.id; }
      plan.fixtures.push(g.fixture); this.selection = { kind: 'fixture', id: g.fixture.id };
    }
    if (g.skipped) this.host.notify('敷地外は塗れません。先に敷地を広げてください。', true);
    if (g.wall) {
      const length = wallLength(g.wall, plan.division), original = g.before.facilities.find(this.matchesActive.bind(this))?.floorplan?.walls.find(matchesOriginal), removed = plan.fixtures.filter(outside);
      /** 同じ施設の元の壁を探す。@param w 壁 @returns 一致 */
      function matchesOriginal(w: PlanWall): boolean { return w.id === g.wall!.id; }
      /** 編集後に収まらない建具を判定する。@param fixture 建具 @returns 削除対象か */
      function outside(fixture: PlanFixture): boolean { return fixture.parentId === g.wall!.id && (length === 0 || fixtureOffsets(fixture, plan!.division).end > length || reversed()); }
      /** 元の壁と進行方向が逆か判定する。@param なし @returns 逆か */
      function reversed(): boolean {
        if (!original) return false;
        const a = position(original.start, plan!.division), b = position(original.end, plan!.division), c = position(g.wall!.start, plan!.division), d = position(g.wall!.end, plan!.division);
        return Math.sign(b.x - a.x) !== Math.sign(d.x - c.x) || Math.sign(b.y - a.y) !== Math.sign(d.y - c.y);
      }
      if (removed.length) {
        const values = await this.host.dialog.open('壁の編集で建具を削除', [], `${removed.length}個の建具が収まらなくなります。壁の編集と建具の削除を確定しますか？`, undefined, '編集を確定');
        if (!values) { this.host.replace(g.before); this.host.refresh(); return; }
      }
      plan.walls = plan.walls.filter(otherWall);
      /** 編集した壁を除く。@param w 壁 @returns 他の壁か */
      function otherWall(w: PlanWall): boolean { return w.id !== g.wall!.id; }
      plan.fixtures = plan.fixtures.filter(keepFixture);
      /** 収まる建具を残す。@param f 建具 @returns 残すか */
      function keepFixture(f: PlanFixture): boolean { return !removed.includes(f); }
      if (length) { plan.walls.push(g.wall); this.selection = { kind: 'wall', id: g.wall.id }; } else this.selection = null;
    }
    if (JSON.stringify(g.before) !== JSON.stringify(this.host.document())) this.host.commit(g.before); else this.host.refresh();
  }
  /** 部屋の配置条件を確認し、一括で確定する。@param g 部屋ドラッグ @returns 操作完了 */
  private async placeRoom(g: Gesture): Promise<void> {
    try {
      if (!g.delta!.x && !g.delta!.y) return;
      const source = g.before.facilities.find(this.matchesActive.bind(this))!.floorplan!, room = g.room!;
      let shared = 0; for (const portion of room.portions) if (portion.shared) shared++;
      /** 入力した配置条件と、解除される隣室の警告を表示する。@param values 条件 @returns 説明 */
      function explain(values: Record<string, string>): string {
        let note = `共有壁は${shared}区間あります。敷地は移動・コピーしません。
`;
        if (values.mode === '部屋ごとコピー') note += '元の部屋・壁・床・建具はすべて残します。新しい部屋を配置します。';
        else if (values.copy === 'true') note += '共有する区切り壁と建具を元にも残し、部屋を移動します。';
        else {
          note += '共有する区切り壁も移動します。';
          try { const candidate = placeRegisteredRoom(source, g.roomId!, g.delta!, false, false, values.merge === 'true'); if (candidate.released.length) note += `
警告：「${candidate.released.join('」「')}」は境界が変わるため、部屋の設定が解除されます。床や残る壁は削除しません。`; }
          catch { note += `
警告：区切り壁を失う隣室の設定は解除されます。`; }
        }
        return note + `
マージは同種の重なった壁が対象です。建具が重なる場合は配置できません。`;
      }
      const values = await this.host.dialog.open('部屋の移動・コピー', [
        { id: 'mode', label: '操作', type: 'select', value: '移動', options: ['移動', '部屋ごとコピー'] },
        { id: 'copy', label: '共有する壁をコピーする', type: 'checkbox', value: 'true', showWhen: { id: 'mode', value: '移動' } },
        { id: 'merge', label: '設置先の壁にマージする', type: 'checkbox', value: 'false' },
      ], '', explain, '配置を確定');
      if (!values) return;
      const copyWhole = values.mode === '部屋ごとコピー', candidate = placeRegisteredRoom(source, g.roomId!, g.delta!, copyWhole, values.copy === 'true', values.merge === 'true');
      this.facility()!.floorplan = candidate.plan;
      this.selection = null; this.host.commit(g.before);
      this.host.notify(candidate.released.length ? `部屋を移動しました。「${candidate.released.join('」「')}」の部屋設定を解除しました。` : copyWhole ? '部屋をコピーしました。' : '部屋を移動しました。', !!candidate.released.length);
    } catch (error) { this.host.notify((error as Error).message, true); }
    finally { this.roomPreview = null; this.host.refresh(); }
  }
  /** 中断されたドラッグを元へ戻す。@param なし @returns なし */
  cancel(): void { if (this.gesture) this.host.replace(this.gesture.before); this.gesture = null; this.roomPreview = null; this.roomRegionPreview = null; }
  /** 右クリックで対象と削除操作を選ぶ。@param event 右クリック @returns なし */
  context(event: MouseEvent): void {
    event.preventDefault(); const plan = this.plan(); if (!plan) return;
    const at = this.at(event), rect = element('#map-canvas').getBoundingClientRect(), menu = element('#context');
    if (event.clientY - rect.top < 32 && at.x >= 0 && at.x < plan.cols * plan.division) this.selection = { kind: 'line', axis: 'x', index: Math.floor(at.x / plan.division) };
    else if (event.clientX - rect.left < 32 && at.y >= 0 && at.y < plan.rows * plan.division) this.selection = { kind: 'line', axis: 'y', index: Math.floor(at.y / plan.division) };
    else { const wall = this.wallAt(at), fixture = wall && this.fixtureAt(wall, at), station = this.stationAt(at); this.selection = station ? { kind: 'station', id: station.id } : fixture ? { kind: 'fixture', id: fixture.id } : wall ? { kind: 'wall', id: wall.id } : roomAt(plan, at) ? { kind: 'room', id: roomAt(plan, at)!.id } : null; }
    this.host.refresh(); menu.replaceChildren(); if (!this.selection) return;
    if (this.selection.kind === 'station') { this.button(menu, 'plan-station-name', '名称を設定'); this.button(menu, 'plan-station-font', 'フォントサイズ'); this.button(menu, 'plan-station-shape', 'ブラシで形状を変更'); }
    this.button(menu, 'plan-delete', '削除'); menu.hidden = false;
    menu.style.left = `${Math.max(0, Math.min(event.clientX, window.innerWidth - menu.offsetWidth))}px`; menu.style.top = `${Math.max(0, Math.min(event.clientY, window.innerHeight - menu.offsetHeight))}px`;
  }
  /** 駅をIDで探す。@param id ID @returns 駅 */
  private stationById(id: string): Facility { for (const station of this.plan()!.stations) if (station.id === id) return station; throw new Error('駅が見つかりません。'); }
  /** ポインタ位置にある駅を探す。@param at 分割座標 @returns 駅 */
  private stationAt(at: Cell): Facility | undefined { const plan = this.plan()!, value = key(Math.floor(at.x), Math.floor(at.y)); for (const station of [...plan.stations].reverse()) if (facilityCells(station, plan.division).includes(value)) return station; return undefined; }
  /** 共通の駅を基準セル単位で設置する。@param at 分割座標 @returns なし */
  private placeStation(at: Cell): void {
    const plan = this.plan()!, before = structuredClone(this.host.document()), station = addFacility(landscape(plan), Math.floor(at.x / plan.division), Math.floor(at.y / plan.division), 'station');
    this.selection = { kind: 'station', id: station.id }; this.editingStation = null; this.tool = 'select'; this.host.commit(before);
  }
  /** パレットから駅をドロップする。@param event ドロップ @returns なし */
  drop(event: DragEvent): void { if (event.dataTransfer?.getData('text/plain') !== 'storymap:station') return; const at = this.at(event), plan = this.plan()!; if (at.x >= 0 && at.y >= 0 && at.x < plan.cols * plan.division && at.y < plan.rows * plan.division) this.placeStation(at); }
  /** 駅の形状に1分割セルを追加・消去する。@param at ポインタ位置 @returns なし */
  private stationStroke(at: Cell): void {
    const g = this.gesture!, station = this.stationById(g.station!.id), plan = this.plan()!, origin = position(station.origin, plan.division), values = new Set(station.cells), value = key(Math.floor(at.x) - origin.x, Math.floor(at.y) - origin.y);
    if (g.fine) { if (values.size > 1) values.delete(value); } else values.add(value);
    const candidate = { ...station, cells: [...values] }; g.notice = placementError(landscape(plan), candidate);
    if (!g.notice) { station.cells = candidate.cells; recenterFacility(station, plan.division); }
  }
  /** 駅の移動・形状・ラベルを更新する。@param at ポインタ位置 @param g 編集操作 @returns なし */
  private moveStation(at: Cell, g: Gesture): void {
    const plan = this.plan()!, initial = g.station!, station = this.stationById(initial.id), target = { x: Math.floor(at.x), y: Math.floor(at.y) };
    if (g.mode === 'station-shape') {
      const dx = target.x - g.last.x, dy = target.y - g.last.y, count = Math.max(Math.abs(dx), Math.abs(dy));
      for (let i = 1; i <= count; i++) this.stationStroke({ x: Math.round(g.last.x + dx * i / count), y: Math.round(g.last.y + dy * i / count) });
    } else if (g.mode === 'station-move') {
      const origin = position(initial.origin, plan.division), step = g.fine ? 1 : plan.division, x = Math.round((origin.x + target.x - g.start.x) / step) * step, y = Math.round((origin.y + target.y - g.start.y) / step) * step, candidate = { ...station, origin: point(x, y, plan.division) };
      g.notice = placementError(landscape(plan), candidate);
      if (!g.notice) { station.origin = candidate.origin; const label = position(initial.label, plan.division); station.label = point(Math.max(0, Math.min(plan.cols * plan.division - 1, label.x + x - origin.x)), Math.max(0, Math.min(plan.rows * plan.division - 1, label.y + y - origin.y)), plan.division); }
    } else if (g.mode === 'station-resize') {
      const origin = position(initial.origin, plan.division), candidate = { ...station, cells: rectangle({ x: 0, y: 0 }, { x: Math.max(0, target.x - origin.x), y: Math.max(0, target.y - origin.y) }) };
      g.notice = placementError(landscape(plan), candidate); if (!g.notice) { station.cells = candidate.cells; recenterFacility(station, plan.division); }
    } else if (g.mode === 'station-label') {
      const label = position(initial.label, plan.division), x = label.x + target.x - g.start.x, y = label.y + target.y - g.start.y;
      if (x >= 0 && y >= 0 && x < plan.cols * plan.division && y < plan.rows * plan.division) station.label = point(x, y, plan.division);
    }
    g.last = target;
  }
  /** 分割数の変更を検証して適用する。@param n 分割数 @returns なし */
  division(n: Division): void { const facility = this.facility()!; const next = changePlanDivision(facility.floorplan!, n), before = structuredClone(this.host.document()); facility.floorplan = next; this.selection = null; this.host.commit(before); }
}
