import { FloorplanRoomEditing } from './room-editing.ts';
import { FloorplanStructureEditing } from './structure-editing.ts';
import { applyFloorplanStroke, fillFloorplanBrush, usesLocalBrush } from './brush.ts';
import { renderFloorplanInspector } from './inspector.ts';
import { shiftComments } from '../../features/comments/grid.ts';
import { buildingNameHit } from '../../features/floorplan/building-render.ts';
import { buildingLabelCenter, disconnectedSelection, confirmedBuildingSelection, validateBuildingOverlap, detectBuilding, connectsBuilding, type PlanBuilding } from '../../features/floorplan/buildings.ts';
import { validateLocalConstruction, type ConstructionChange } from '../../features/floorplan/local-validation.ts';
import { StructureTools } from '../../features/floorplan/structure-tools.ts';
import { selectStructure, type StructureSelection } from '../../features/floorplan/structure-selection.ts';
import { placeStructure, deleteStructure } from '../../features/floorplan/structure-edit.ts';
import { centeredConnectionOrigin } from '../../features/floorplan/connection-placement.ts';
import { layoutLevelCells, layoutVector, syncWallLadders } from '../../features/floorplan/connection-layout.ts';
import { resizeWallFixtures } from '../../features/floorplan/wall-resize.ts';
import { PillarTools } from '../../features/floorplan/pillar-tools.ts';
import { pillarAt, pillarBounds, pillarPlacementError, pillarOverlapsFixtures, rectangularPillar, type PlanPillar } from '../../features/floorplan/pillars.ts';
import { snapObject } from '../../features/placed-assets/object-snap.ts';
import { CANVAS_METRICS, scaledPixels, fontGridSize, canvasToGrid, gridPixels, wallMetrics, pixelsToGrid, entranceMetrics, handleHit } from '../../features/canvas/metrics.ts';
import { objectLabelInside, objectOverlapsWall, resizeObjectAtWalls } from '../../features/placed-assets/object-wall-snap.ts';
import { roomLabelPosition } from '../../features/floorplan/room-label.ts';
import { editFloor } from '../../features/floorplan/floor-edit.ts';
import { floorplanFill } from '../../features/brush/fill.ts';
import { selectLine, lineRange, lineContainsCell, type LineSelection } from '../../features/canvas/line-selection.ts';
import { isBrushReplay } from '../../features/brush/replay.ts';
import { selectTerrain, type TerrainSelection } from '../../features/brush/terrain-selection.ts';
import { stationLabelAt, stationLabelOverlaps } from '../../features/placed-assets/station-label.ts';
import { subtitleField } from '../../features/labels/subtitle.ts';
import { DEFAULT_FONT_SIZE, MIN_FONT_SIZE, SUBTITLE_SCALE } from '../../features/labels/defaults.ts';
import { editSnapshot } from '../../features/history/edit-snapshot.ts';
import { shapeAt, shapeMembership } from '../../features/canvas/shape-index.ts';
import { applyPalette, paletteField, paletteColor } from '../../features/palette/palette.ts';
import { applyNameRangeCells, editNameRange, editNameRangeFont, nameRangeCenter, transformNameRange, updateNameRangeCells } from '../../features/labels/editor.ts';
import { rectangularName } from '../../features/labels/resize.ts';
import { writingField, selectedWriting } from '../../features/labels/writing.ts';
import { shapeStroke } from '../../features/brush/shape.ts';
import { exceedsSiteLimit, SITE_LIMIT_MESSAGE } from '../../features/floorplan/site-limits.ts';
import { PLAN_INITIAL_SIZE, PLAN_MAX_SIZE, PLAN_SITE_MARGIN } from '../../features/floorplan/limits.ts';
import { OBJECT_NAMES, makeObject, objectCells, objectBounds, objectContains, objectLabelPosition, normalizeObject, objectPlacementError, recenterObject, type ObjectKind, type PlanObject } from '../../features/placed-assets/objects.ts';
import { MAX_FLOOR, floorAt, floorNumber, floorConnections, connectionLevels, syncUpperSites } from '../../features/floorplan/floors.ts';
import { type FloorplanReference } from '../../features/floorplan/level-reference.ts';
import { moveConnection, basementExitCells, installConnection, removeConnection, validateLevels } from '../../features/floorplan/levels.ts';
import type { LevelConnection } from '../../features/floorplan/model.ts';
import { inheritPlanEntrances, refreshPlanEntrances, movePlanEntrance } from '../../features/floorplan/entrances.ts';
import { FixtureConfirmation } from '../../features/fixture-presets/confirmation.ts';
import type { EraseTarget } from '../../components/eraser-controls.ts';
import { paintStairs } from '../../features/brush/stairs.ts';
import { type EnvironmentTool } from '../../features/brush/environment.ts';
import { stationsError, createPlacementCheck, type PlacementCheck } from '../../features/brush/tracks.ts';
import { addFacility, facilityCells, recenterFacility } from '../../features/map/document.ts';
import { landscape } from '../../features/floorplan/environment.ts';
import { detectRoom, roomAt, roomMatches } from '../../features/floorplan/rooms.ts';
import { connectWalls } from '../../features/floorplan/connect.ts';
import { validateFixtureSettings } from '../../features/floorplan/materials.ts';
import { crossesWall, parallelTooClose, translateWall } from '../../features/floorplan/walls.ts';
import { cutWall, eraseWallSegment } from '../../features/floorplan/erase.ts';
import { lineInsideSite, strandsConstruction } from '../../features/floorplan/site.ts';
import { InputDialog } from '../../components/dialog.ts';
import type { Cell, CellKey, NameRange, Edge, Facility, MapDocument } from '../../models/map.ts';
import { bounds, columnName, key, point, position, rectangle } from '../../utils/grid.ts';
import { addPlanEdge, createFloorplan, deletePlanLines, fixtureOffsets, makeFixture, projectWall, wallLength } from '../../features/floorplan/document.ts';
import { type FloorMaterial, type Floorplan, type PlanFixture, type PlanRoom, type PlanWall } from '../../features/floorplan/model.ts';

interface Host {
  document(): MapDocument;
  replace(doc: MapDocument): void;
  commit(before: MapDocument, brush?: boolean): void;
  refresh(brush?: boolean): void;
  notify(message: string, error?: boolean): void;
  dialog: InputDialog;
  scale(): number;
  fixturePresets(): import('../../features/fixture-presets/model.ts').PresetCollection | undefined;
  readOnly(): boolean;
}
type PlanTool = 'tunnel' | 'structure' | ObjectKind | 'name' | 'name-brush' | 'dig' | 'fill' | 'level-stairs' | 'ladder' | 'walkable' | 'stairs' | 'room' | 'select' | 'cut' | 'site' | 'site-erase' | 'floor-erase' | `floor-${FloorMaterial}` | EnvironmentTool | 'station' | 'wall' | 'fence' | 'pillar' | PlanFixture['kind'];
type Selection = {kind:'building';id:string} | {kind:'structure'} | { kind: 'rooms'; ids: string[] } | { kind: 'floor'; material: FloorMaterial; cells: CellKey[] } | TerrainSelection | { kind: 'multiple'; ids: string[] } | { kind: 'object' | 'label' | 'connection' | 'station' | 'room' | 'wall' | 'fixture' | 'pillar'; id: string } | LineSelection | { kind: 'all' } | null;
interface Gesture { walkableSet?: Set<CellKey>; buildingLabel?:PlanBuilding; chooseRoomOperation?: boolean; roomIds?: string[]; pillar?: PlanPillar; originalPillar?: PlanPillar; roomLabel?: PlanRoom; floor?: Extract<Selection, { kind: 'floor' }>; placement?: PlacementCheck; erase?: boolean; object?: PlanObject; label?: NameRange; before: MapDocument; connection?: LevelConnection; entranceId?: string; station?: Facility; mode: 'building-label' | 'structure-move' | 'room-axis' | 'connection-create' | 'pillar-create' | 'pillar-move' | 'pillar-resize' | 'room-label' | 'floor-move' | 'floor-resize' | 'object-move' | 'object-resize' | 'object-shape' | 'object-label' | 'name-range' | 'stairs-range' | 'name-label' | 'name-move' | 'name-resize' | 'connection-move' | 'entrance' | 'station-move' | 'station-resize' | 'station-shape' | 'station-label' | 'room' | 'paint' | 'wall' | 'resize' | 'move' | 'fixture' | 'fixture-resize'; start: Cell; last: Cell; fine: boolean; wall?: PlanWall; fixture?: PlanFixture; anchor?: 'start' | 'end'; offset?: number; skipped?: boolean; delta?: Cell; notice?: string }


/** 画面要素を取得する。@param selector セレクタ @returns 要素 */
function element<T extends HTMLElement>(selector: string): T { return document.querySelector<T>(selector)!; }

export class FloorplanEditor {
  activeId: string | null = null;
  tool: PlanTool = 'select';
  activeLevel: Floorplan['level'] = '1階';
  private fixtureConfirmation = new FixtureConfirmation();
  showAdjacentWalls = true;
  connectionTravel: 'up' | 'down' = 'down';
  nameCells = new Set<CellKey>();
  private editingLabel: string | null = null;
  connectionPreview: LevelConnection | null = null;
  private pillarTools?: PillarTools;
  private structureTools?: StructureTools;
  showBuildingNames = false;
  private connectionAnchor: Cell = { x: 0, y: 0 };
  private stairWidth: number = 1;
  private ladderWidth: number = 1;
  private floorEditCells = new Set<CellKey>();
  editingFloor: Extract<Selection, { kind: 'floor' }> | null = null;
  selection: Selection = null;
  gesture: Gesture | null = null;
  brushSize = 4;
  eraseTargets = new Set<EraseTarget>(['terrain', 'road', 'street']);
  editingStation: string | null = null;
  editingObject: string | null = null;
  /** 共通画面へ接続する。@param host 画面と保存・履歴の接続 @returns 編集制御 */
  constructor(private host: Host) {
    const editor = this;
    this.brushState = this.createBrushContext();
    this.rooms = new FloorplanRoomEditing({
      /** 編集中の施設IDを取得する。@param なし @returns 施設ID */
      get activeId() { return editor.activeId; },
      /** 表示中の階を取得する。@param なし @returns 階 */
      get activeLevel() { return editor.activeLevel; },
      /** 部屋の移動先の階へ切り替える。@param value 階 @returns なし */
      set activeLevel(value) { editor.activeLevel = value; },
      /** 選択状態を取得する。@param なし @returns 選択 */
      get selection() { return editor.selection; },
      /** 部屋の選択を反映する。@param value 選択 @returns なし */
      set selection(value) { editor.selection = value; },
      /** 進行中のドラッグを取得する。@param なし @returns 編集操作 */
      get gesture() { return editor.gesture; },
      /** 部屋グループのドラッグを登録する。@param value 編集操作 @returns なし */
      set gesture(value) { editor.gesture = value; },
      /** 使用中のツールを取得する。@param なし @returns ツール */
      get tool() { return editor.tool; },
      /** 部屋操作のツールを反映する。@param value ツール @returns なし */
      set tool(value) { editor.tool = value; },
      button: this.button.bind(this), connections: this.connections.bind(this), facility: this.facility.bind(this),
      plan: this.plan.bind(this), planFrom: this.planFrom.bind(this), replacePlan: this.replacePlan.bind(this), setFloor: this.setFloor.bind(this),
    }, host);
    this.structure = new FloorplanStructureEditing({
      /** 編集中の施設IDを取得する。@param なし @returns 施設ID */
      get activeId() { return editor.activeId; },
      /** 表示中の階を取得する。@param なし @returns 階 */
      get activeLevel() { return editor.activeLevel; },
      /** 構造の確認対象の階へ切り替える。@param value 階 @returns なし */
      set activeLevel(value) { editor.activeLevel = value; },
      /** 選択状態を取得する。@param なし @returns 選択 */
      get selection() { return editor.selection; },
      /** 構造の選択を設定する。@param value 選択 @returns なし */
      set selection(value) { editor.selection = value; },
      /** 柱ツールを取得する。@param なし @returns 柱ツール */
      get pillarTools() { return editor.pillarTools; },
      /** 構造選択ツールを取得する。@param なし @returns 構造ツール */
      get structureTools() { return editor.structureTools; },
      button: this.button.bind(this), facility: this.facility.bind(this), plan: this.plan.bind(this),
      remove: this.remove.bind(this), wallAt: this.wallAt.bind(this),
    }, host);
  }

  private readonly rooms: FloorplanRoomEditing;

  /** 部屋グループの配置プレビューを取得する。@param なし @returns 間取りのプレビュー */
  get roomPreview() { return this.rooms.roomPreview; }

  /** 部屋グループの対称軸を選択中か取得する。@param なし @returns 選択中か */
  get choosingRoomAxis() { return this.rooms.choosingRoomAxis; }

  /** 部屋グループの対称軸を取得する。@param なし @returns 対称軸 */
  get roomAxis() { return this.rooms.roomAxis; }

  /** ドラッグ中の対称軸を取得する。@param なし @returns 対称軸 */
  get roomAxisDraft() { return this.rooms.roomAxisDraft; }

  /** 部屋の範囲選択プレビューを取得する。@param なし @returns 選択セル */
  get roomRegionPreview() { return this.rooms.roomRegionPreview; }

  /** 選択中の部屋IDを得る。@param なし @returns 部屋ID */
  selectedRoomIds(): string[] { return this.rooms.selectedRoomIds(); }

  private readonly structure: FloorplanStructureEditing;

  /** 建物確認中の状態を取得する。@param なし @returns 建物確認 */
  get buildingReview() { return this.structure.buildingReview; }

  /** 構造の選択を取得する。@param なし @returns 選択した構造 */
  get structureSelection() { return this.structure.structureSelection; }

  /** 確認表示用の構造を取得する。@param なし @returns 確認対象 */
  get structureConfirmation() { return this.structure.structureConfirmation; }

  /** 編集中の構造プレビューを取得する。@param なし @returns 間取りのプレビュー */
  get structurePreview() { return this.structure.structurePreview; }

  /** 建物確認を取り消す。@param なし @returns なし */
  cancelBuildingReview(): void { this.structure.cancelBuildingReview(); }
  /** アイコン作成後に長押し素材メニューを接続する。@param なし @returns なし */
  setupTools(): void { this.pillarTools = new PillarTools();this.structureTools=new StructureTools();  }
  /** 1階または地下を置き換える。@param next 編集後の階 @returns なし */
  private replacePlan(next: Floorplan): void { const root = structuredClone(this.facility()!.floorplan!); this.setFloor(root, next); validateLevels(root); this.facility()!.floorplan = root; }
  /** 階の内容をルートへ置換する。@param root 1階 @param next 編集した階 @returns なし */
  private setFloor(root: Floorplan, next: Floorplan): void { const level = floorNumber(next); if (level === 1) Object.assign(root, next); else if (level === 0) root.basement = next; else { root.upperFloors ??= []; for (let i = 0; i < root.upperFloors.length; i++) if (floorNumber(root.upperFloors[i]) === level) root.upperFloors[i] = next; } }
  /** 履歴文書から編集中の階を取得する。@param doc 文書 @returns 間取り */
  private planFrom(doc: MapDocument): Floorplan { return floorAt(doc.facilities.find(this.matchesActive.bind(this))!.floorplan!, floorNumber({ level: this.activeLevel }))!; }

  /** 所属施設を取得する。@param なし @returns 所属施設 */
  facility(): Facility | undefined { return this.host.document().facilities.find(this.matchesActive.bind(this)); }
  /** アンカー拡縮中の設置物・駅の現在の外接範囲を返す。@param なし @returns 操作中の範囲、その他はundefined */
  resizeBounds(): ReturnType<typeof bounds> | undefined {
    const plan = this.plan(), gesture = this.gesture; if (!plan || !gesture) return undefined;
    if (gesture.mode === 'floor-resize' && this.selection?.kind === 'floor') return bounds(this.selection.cells);
    if (gesture.mode === 'pillar-resize' && gesture.pillar) return pillarBounds(gesture.pillar, plan.division);
    if (gesture.mode === 'object-resize' && gesture.object) {
      for (const object of plan.objects) if (object.id === gesture.object.id) return objectBounds(object, plan.division);
    }
    if (gesture.mode === 'station-resize' && gesture.station) return bounds(facilityCells(this.stationById(gesture.station.id), plan.division));
    return undefined;
  }
  /** 所属IDと比較する。@param f 施設 @returns 一致 */
  private matchesActive(f: Facility): boolean { return f.id === this.activeId; }
  /** 現在の間取りを取得する。@param なし @returns 間取り */
  plan(): Floorplan | undefined { const root = this.facility()?.floorplan; return root ? floorAt(root, floorNumber({ level: this.activeLevel })) : undefined; }
  /** 編集表示用の敷地境界と隣接階の壁を取得する。表示用データは文書へ保存しない。@param なし @returns 参考表示 */
  reference(): FloorplanReference {
    const root = this.facility()?.floorplan, plan = this.plan(); if (!root || !plan) return {};
    const level = floorNumber(plan), adjacent = floorAt(root, level === 0 ? 1 : level - 1);
    return { site: level !== 1 ? { cells: root.site, division: root.division } : undefined, adjacentWalls: level !== 1 && adjacent && this.showAdjacentWalls ? { walls: adjacent.walls, division: adjacent.division } : undefined };
  }
  /** 初回だけ作成条件を確認して間取りを開く。@param facility 施設 @returns 操作完了 */
  async open(facility: Facility): Promise<void> {
    this.editingFloor = null;
    if (!facility.floorplan) {
      const oversized = exceedsSiteLimit(this.host.document(), facility);
      const values = await this.host.dialog.open('間取りを作成', [
        { id: 'inherit', label: '施設の形状・道への接続', type: 'select', value: oversized ? '引き継がない' : '引き継ぐ', options: ['引き継ぐ', '引き継がない'], disabledOptions: oversized ? ['引き継ぐ'] : [] },
      ], `${oversized ? SITE_LIMIT_MESSAGE + '\n' : ''}引き継ぐ場合は施設形状を敷地にし、外接範囲に上下左右${PLAN_SITE_MARGIN}mの余白を加えて描画領域を決定します。接続道路は余白内へ描きます。引き継ぎは初回のみで、後からマップ側の形状・道路接続を変更しても追従しません。引き継がない場合は空白の${PLAN_INITIAL_SIZE}m四方から開始します。出入り口の番号・方向・並び順はどちらでも取得し、敷地を描いた時に配置します。`);
      if (!values) return;
      const plan = createFloorplan(this.host.document(), facility, values.inherit === '引き継ぐ', 4), before = editSnapshot(this.host.document(), this.activeId!);
      if (this.host.document().editGrid) plan.editGrid = {};
      facility.floorplan = plan; this.host.commit(before);
    }
    this.nameCells.clear(); this.editingLabel = null; this.activeId = facility.id; this.activeLevel = '1階'; this.brushSize = facility.floorplan!.division; this.connectionPreview = null; this.editingStation = null; this.editingObject = null; this.selection = null; this.tool = 'select'; this.host.refresh();
  }
  /** 施設の全間取りデータを確認後に削除する。@param facility 所属施設 @returns 操作完了 */
  async removeData(facility: Facility): Promise<void> {
    if (!facility.floorplan && !facility.floorplanId) return;
    const values = await this.host.dialog.open('間取りデータを削除', [], `「${facility.name}」の1階（1F）だけでなく、この施設の間取りデータをすべて削除します。\n施設自体は残ります。削除しますか？`, undefined, '間取りデータを削除');
    if (!values) return;
    const before = editSnapshot(this.host.document(), this.activeId!); delete facility.floorplan; delete facility.floorplanId; delete facility.floorplanFurnitureNames;
    if (this.activeId === facility.id) { this.activeId = null; this.selection = null; }
    this.host.commit(before); this.host.notify('施設の間取りデータをすべて削除しました。「戻す」で復元できます。');
  }
  /** マップに戻る。@param なし @returns なし */
  close(): void { this.structureTools?.close();this.pillarTools?.close(); this.editingFloor = null; this.cancel(); this.floorEditCells.clear(); this.editingStation = null; this.editingObject = null; this.nameCells.clear(); this.editingLabel = null; this.activeId = null; this.selection = null; this.tool = 'select'; this.host.refresh(); }
  /** 現在の選択が履歴で消えた場合に解除する。@param なし @returns なし */
  reconcile(): void {
    if (this.tool !== 'room') { this.rooms.roomDraftId = null; this.rooms.roomRegionPreview = null; }
    if (this.facility()?.floorplan && !this.plan()) { this.activeLevel = '1階'; this.tool = 'select'; this.connectionPreview = null; }
    if(this.structure.buildingReview&&this.facility()?.floorplan!==this.structure.buildingReview.root){this.structure.buildingReview=null;this.structure.clearStructure();}
    const plan = this.plan(); if (!plan) { this.activeId = null; this.selection = null; this.editingStation = null; this.editingObject = null; return; }
    if(this.selection?.kind==='building'&&!this.selectedBuilding())this.selection=null;
    if (this.selection?.kind === 'rooms') { const ids=this.rooms.selectedRoomIds().filter(/** 存在する部屋だけ選択する。@param id 部屋ID @returns 存在するか */ id=>plan.rooms.some(/** IDを照合する。@param room 部屋 @returns 一致か */ room=>room.id===id));this.selection=ids.length?{kind:'rooms',ids}:null; }
    if (this.selection?.kind === 'room' && !plan.rooms.some(/** 選択部屋の存在を確認する。@param room 部屋 @returns 一致か */ room=>room.id===this.rooms.selectedRoomIds()[0]))this.selection=null;
    this.rooms.reconcile();
    if(this.structure.structureSelection&&(this.tool!=='structure'||this.facility()?.floorplan!==this.structure.structureRoot))this.structure.clearStructure();
    if (this.editingFloor && this.tool !== `floor-${this.editingFloor.material}`) this.editingFloor = null;
    if (this.editingFloor) {
      const cells: CellKey[] = []; for (const value of this.floorEditCells) if (plan.floors[value] === this.editingFloor.material) cells.push(value);
      this.editingFloor.cells = cells; this.selection = this.editingFloor;
    }
    if (this.selection?.kind === 'connection') { let exists = false; for (const connection of this.facility()?.floorplan?.connections ?? []) if (connection.id === this.selection.id) exists = true; if (!exists) this.selection = null; }
    if (this.editingObject) { let exists = false; for (const item of plan.objects) if (item.id === this.editingObject && this.selection?.kind === 'object' && this.selection.id === item.id) exists = true; if (!exists) this.editingObject = null; }
    if (this.selection?.kind === 'object' && !this.objectById(this.selection.id)) this.selection = null;
    if (this.editingStation) { let exists = false; for (const station of plan.stations) if (station.id === this.editingStation && this.selection?.kind === 'station' && this.selection.id === station.id) exists = true; if (!exists) this.editingStation = null; }
  }
  /** 1階に接続ツールを使える通常床材があるか調べる。穴は除く。@param なし @returns 通常床材があるか */
  private hasConnectionFloor(): boolean { for (const floor of Object.values(this.plan()?.floors ?? {})) if (floor && floor !== 'hole') return true; return false; }
  /** 間取りの選択情報とツール状態を表示する。@param なし @returns なし */
  update(): void {
    const plan = this.plan();
    if (!plan) return;
    if (plan.division === 1) { this.stairWidth = 1; this.ladderWidth = 1; }
    const hasFloor = this.hasConnectionFloor();
    if (!hasFloor && (this.tool === 'level-stairs' || this.tool === 'ladder')) { this.tool = 'select'; this.connectionPreview = null; }
    renderFloorplanInspector({
      plan, root: this.facility()!.floorplan!, tool: this.tool, selection: this.selection, nameCells: this.nameCells,
      connectionPreview: this.connectionPreview, connectionTravel: this.connectionTravel, ladderWidth: this.ladderWidth, stairWidth: this.stairWidth,
      buildingReview: this.structure.buildingReview, structureSelection: this.structure.structureSelection, structureOperation: this.structure.structureOperation,
      choosingRoomAxis: this.rooms.choosingRoomAxis, roomRegionPreview: this.rooms.roomRegionPreview, roomDraftId: this.rooms.roomDraftId,
      editingFloor: this.editingFloor, editingLabel: this.editingLabel, editingObject: this.editingObject, editingStation: this.editingStation,
      hasFloor, hasFixturePresets: this.host.fixturePresets.bind(this.host),
      selected: this.selected.bind(this), selectedBuilding: this.selectedBuilding.bind(this), selectedFixtures: this.selectedFixtures.bind(this),
      selectedRoomIds: this.rooms.selectedRoomIds.bind(this.rooms), matchesSelection: this.matchesSelection.bind(this),
      buildingReviewControls: this.structure.buildingReviewControls.bind(this.structure), buildingNameControls: this.buildingNameControls.bind(this),
      roomControls: this.rooms.roomControls.bind(this.rooms), changeConnectionWidth: this.changeConnectionWidth.bind(this), changeFixtureSettings: this.changeFixtureSettings.bind(this),
    });
  }
  /** 操作ボタンを追加する。@param parent 親要素 @param action 操作 @param label 表示 @returns なし */
  private button(parent: HTMLElement, action: string, label: string): void { const button = document.createElement('button'); button.dataset.action = action; button.className = 'side-action'; button.textContent = label; parent.append(button); }
  /** 描画と同じ位置・文字寸法で部屋名を当たり判定する。@param at 分割セル位置 @returns 文字に重なる部屋、なければ未定義 */
  private roomNameAt(at: Cell): PlanRoom | undefined {
    const plan = this.plan(), ctx = element<HTMLCanvasElement>('#map-canvas').getContext('2d'); if (!plan || !ctx) return undefined;
    const step = gridPixels(this.host.scale(), plan.division);
    ctx.save();
    for (const room of [...plan.rooms].reverse()) {
      if (!room.cells.length || !room.name.trim()) continue;
      const center = roomLabelPosition(room, plan.division), anchor = { x: center.x - .5, y: center.y - .5 }, vertical = room.writing === 'vertical', size = scaledPixels(room.fontSize ?? DEFAULT_FONT_SIZE.floorplan, this.host.scale());
      ctx.font = `${size}px sans-serif`;
      const width = vertical ? size : ctx.measureText(room.name).width, height = vertical ? Array.from(room.name).length * size : size;
      if (Math.abs(at.x - anchor.x - .5) * step <= width / 2 && Math.abs(at.y - anchor.y - .5) * step <= height / 2) { ctx.restore(); return room; }
      if (room.subtitle) {
        const small = size * SUBTITLE_SCALE; ctx.font = `${small}px sans-serif`;
        const w = vertical ? small : ctx.measureText(room.subtitle).width, h = vertical ? Array.from(room.subtitle).length * small : small;
        const x = (at.x - anchor.x - .5) * step + (vertical ? size : 0), y = (at.y - anchor.y - .5) * step - (vertical ? 0 : size);
        ctx.font = `${size}px sans-serif`; if (Math.abs(x) <= w / 2 && Math.abs(y) <= h / 2) { ctx.restore(); return room; }
      }
    }
    ctx.restore(); return undefined;
  }
  /** クリックした床材の連続範囲を壁・塀と異素材で区切って選ぶ。@param at 分割セル位置 @returns 床材選択、床材がなければnull */
  private floorAt(at: Cell): Extract<Selection, { kind: 'floor' }> | null {
    const plan = this.plan(); if (!plan) return null;
    const start = { x: Math.floor(at.x), y: Math.floor(at.y) }, material = plan.floors[key(start.x, start.y)];
    if (!material || material === 'hole') return null;
    const cells = floorplanFill(plan, start, `floor-${material}`, true);
    return cells?.length ? { kind: 'floor', material, cells } : null;
  }
  /** 選択中の壁または建具を返す。@param なし @returns 要素 */
  selected(): PlanObject | PlanWall | PlanFixture | PlanRoom | Facility | NameRange | undefined {
    const plan = this.plan(); if (!plan || !this.selection || (this.selection.kind === 'floor' || this.selection.kind === 'terrain' || this.selection.kind === 'connection' || this.selection.kind === 'line' || this.selection.kind === 'all' || this.selection.kind === 'multiple' || this.selection.kind === 'rooms')) return undefined;
    if (this.selection.kind === 'pillar') return undefined;
    return (this.selection.kind === 'object' ? plan.objects : this.selection.kind === 'label' ? plan.labels ?? [] : this.selection.kind === 'wall' ? plan.walls : this.selection.kind === 'room' ? plan.rooms : this.selection.kind === 'station' ? plan.stations : plan.fixtures).find(this.matchesSelection.bind(this));
  }
  /** 選択中の建物登録を取得する。@param なし @returns 建物または未定義 */
  private selectedBuilding():PlanBuilding|undefined{if(this.selection?.kind!=='building')return undefined;const id=this.selection.id;return this.facility()?.floorplan?.buildings?.find(/** 選択IDを照合する。@param item 建物 @returns 一致か */item=>item.id===id);}
  /** 表示中の建物名を描画順の手前から探す。@param at 分割座標 @returns 建物または未定義 */
  private buildingNameAt(at:Cell):PlanBuilding|undefined{
    if(!this.showBuildingNames&&this.tool!=='structure')return undefined;
    const root=this.facility()?.floorplan,plan=this.plan();if(!root||!plan)return undefined;const ctx=element<HTMLCanvasElement>('#map-canvas').getContext('2d')!;
    for(let i=(root.buildings?.length??0)-1;i>=0;i--){const building=root.buildings![i],part=building.selection.levels[floorNumber(plan)];if(part&&(part.floors.length||part.walls.length||part.site.length||part.pillars.length)&&buildingNameHit(ctx,building,at,plan.division,this.host.scale()))return building;}
    return undefined;
  }
  /** 建物名専用の編集ボタンを構成する。@param actions 追加先 @param building 建物 @returns なし */
  private buildingNameControls(actions:HTMLElement,building:PlanBuilding):void{this.button(actions,'plan-building-name','建物名・補足を変更');this.button(actions,'plan-building-font',`文字サイズ · ${building.fontSize}`);this.button(actions,'plan-building-center','名前を中央へ戻す');}
  /** 選択中の名称範囲を型とIDで取得する。@param なし @returns 名称範囲、その他は未定義 */
  private selectedNameRange(): NameRange | undefined { if (this.selection?.kind !== 'label') return undefined; for (const label of this.plan()?.labels ?? []) if (label.id === this.selection.id) return label; return undefined; }
  /** 現在選択された建具を取得する。@param なし @returns 建具一覧 */
  private selectedFixtures(): PlanFixture[] {
    const plan = this.plan(); if (!plan || !this.selection) return [];
    const ids = this.selection.kind === 'fixture' ? [this.selection.id] : this.selection.kind === 'multiple' ? this.selection.ids : [];
    return plan.fixtures.filter(/** 選択IDと比較する。@param item 建具 @returns 選択中か */ item => ids.includes(item.id));
  }
  /** 一括編集できる名称範囲・家具・駅を列挙する。@param なし @returns 選択対象 */
  selectedObjects(): (PlanObject | Facility | NameRange)[] {
    const plan = this.plan(); if (!plan) return [];
    if (this.selection?.kind === 'multiple') { const ids = new Set(this.selection.ids), result: (PlanObject | Facility | NameRange)[] = []; for (const item of [...plan.objects, ...plan.stations, ...plan.labels ?? []]) if (ids.has(item.id)) result.push(item); return result; }
    if (this.selection?.kind === 'label') { const label = this.selectedNameRange(); return label ? [label] : []; }
    const item = this.selected(); return item && 'origin' in item ? [item] : [];
  }
  /** Shiftクリックで同種建具の選択を切り替える。@param at 分割セル座標 @returns 建具をクリックしたか */
  private toggleFixtures(at: Cell): boolean {
    const plan = this.plan()!, hitRadius = pixelsToGrid(wallMetrics(this.host.scale(), plan.division).hitRadiusPx, this.host.scale(), plan.division);
    let fixture: PlanFixture | undefined;
    for (const wall of [...plan.walls].reverse()) {
      if (projectWall(wall, at, plan.division).distance > hitRadius ** 2) continue;
      fixture = this.fixtureAt(wall, at); if (fixture) break;
    }
    if (!fixture) return false;
    const selected = this.selectedFixtures().filter(/** 同じ種類だけを対象にする。@param item 建具 @returns 同種か */ item => item.kind === fixture!.kind), ids = new Set(selected.map(/** IDを取得する。@param item 建具 @returns ID */ item => item.id));
    if (ids.has(fixture.id)) ids.delete(fixture.id); else ids.add(fixture.id);
    this.selection = ids.size > 1 ? { kind: 'multiple', ids: [...ids] } : ids.size === 1 ? { kind: 'fixture', id: [...ids][0] } : null;
    return true;
  }
  /** Shiftクリックで名称範囲・家具・駅の選択を切り替える。@param at 分割セル座標 @returns 選択対象をクリックしたか */
  private toggleMultiple(at: Cell): boolean {
    const plan = this.plan()!;
    const object = this.objectAt(at), station = this.stationAt(at); let hit: PlanObject | Facility | NameRange | undefined = object ?? station;
    if (!hit) for (const label of [...plan.labels ?? []].reverse()) {
      const p = position(label.label, plan.division), b = bounds(label.cells), size = fontGridSize(label.fontSize, plan.division), length = Array.from(label.name).length * size, vertical = label.writing === 'vertical', width = vertical ? size : Math.min(b.width, length), height = vertical ? Math.min(b.height, length) : size;
      if (label.cells.includes(key(Math.floor(at.x), Math.floor(at.y))) || Math.abs(at.x - p.x) <= width / 2 && Math.abs(at.y - p.y) <= height / 2) { hit = label; break; }
    }
    if (!hit) return false;
    const ids = new Set<string>(); for (const item of this.selectedObjects()) ids.add(item.id); if (ids.has(hit.id)) ids.delete(hit.id); else ids.add(hit.id);
    if (ids.size > 1) this.selection = { kind: 'multiple', ids: [...ids] };
    else if (!ids.size) this.selection = null;
    else { const id = [...ids][0]; let kind: 'object' | 'station' | 'label' = 'label'; for (const item of plan.objects) if (item.id === id) kind = 'object'; for (const item of plan.stations) if (item.id === id) kind = 'station'; this.selection = { kind, id }; }
    return true;
  }
  /** 選択IDと比較する。@param object 要素 @returns 一致 */
  private matchesSelection(object: { id: string }): boolean { return this.selection !== null && 'id' in this.selection && object.id === this.selection.id; }
  /** 間取りの端に指定数の空白行・列を追加する。@param edge 追加側 @returns 操作完了 */
  async add(edge: Edge): Promise<void> {
    if(this.structure.buildingReview)return;
    const plan = this.plan(); if (!plan) return;
    const max = PLAN_MAX_SIZE - (edge === 'left' || edge === 'right' ? plan.cols : plan.rows);
    if (!max) throw new Error(`上限${PLAN_MAX_SIZE}に達しています。`);
    const values = await this.host.dialog.open('空白の行・列を追加', [{ id: 'count', label: `追加数（最大${max}）`, value: '1', type: 'number', min: 1, max }]);
    if (values) { const before = editSnapshot(this.host.document(), this.activeId!); addPlanEdge(this.facility()!.floorplan!, edge, Number(values.count)); if (edge === 'left' || edge === 'top') shiftComments(this.host.document(), this.facility()!.floorplanId ?? null, edge === 'left' ? 'x' : 'y', 0, Number(values.count)); this.nameCells.clear(); this.editingLabel = null; this.selection = null; this.host.commit(before); }
  }
  /** 現在階が指定接続の下側か確認する。@param connection 接続 @returns 下側か */
  isLowerSide(connection: LevelConnection): boolean { return floorNumber(this.plan()!) === Math.min(...connectionLevels(connection)); }
  /** 編集中の階の接続一覧を返す。@param なし @returns 接続一覧 */
  connections(): LevelConnection[] { return floorConnections(this.facility()!.floorplan!, floorNumber(this.plan()!)); }
  /** 表示範囲内のセルへ丸める。@param at 小数座標 @returns セル */
  private clampCell(at: Cell): Cell { const plan = this.plan()!; return { x: Math.max(0, Math.min(plan.cols * plan.division - 1, Math.floor(at.x))), y: Math.max(0, Math.min(plan.rows * plan.division - 1, Math.floor(at.y))) }; }
  /** 名称範囲の編集対象を解除する。@param なし @returns なし */
  clearNameEdit(): void { this.editingLabel = null; }
  /** 名称範囲を登録・更新し、必要なら地形を変換する。@param convertTerrain 地形選択を変換するか @returns 完了 */
  private async makeName(convertTerrain = false): Promise<void> {
    const terrain = convertTerrain && this.selection?.kind === 'terrain' ? this.selection : undefined; if (convertTerrain && !terrain) return;
    const plan = this.plan()!; let existing: NameRange | undefined; for (const label of plan.labels ?? []) if (!terrain && label.id === this.editingLabel) existing = label;
    if (!this.nameCells.size && existing) this.nameCells = new Set(existing.cells);
    if (!terrain && !this.nameCells.size) throw new Error('まず名称の範囲を選択・ブラシ描画してください。');
    const cells = terrain ? [...terrain.cells] : [...this.nameCells], label = await editNameRange(this.host.dialog, 'floorplan', this.host.document().palettes.floorplan, cells, plan.division, existing, terrain ? '地形を名称範囲に変換' : existing ? '名称範囲を更新' : '名称範囲を設定'); if (!label) return;
    const before = editSnapshot(this.host.document(), this.activeId!); label.label = nameRangeCenter(cells, plan.division, 'floorplan'); if (terrain) { plan.paint = {...plan.paint}; for (const at of cells) { delete plan.paint[at]; if (plan.stairs) delete plan.stairs[at]; } } plan.labels ??= []; if (existing) plan.labels[plan.labels.indexOf(existing)] = label; else plan.labels.push(label);
    this.nameCells.clear(); this.editingLabel = null; this.selection = { kind: 'label', id: label.id }; this.tool = 'select'; this.host.commit(before);
  }
  /** クリック操作を処理する。@param button ボタン @returns 操作完了 */
  async action(button: HTMLButtonElement): Promise<void> {
    const plan = this.plan(); if (!plan) return;
    if(this.structure.buildingReview){const action=button.dataset.action;if(action==='plan-building-review-cancel'){this.structure.cancelBuildingReview();return;}if(action==='plan-building-review-confirm'){await this.structure.confirmBuildingReview();return;}if(action?.startsWith('plan-level-')){const level=action==='plan-level-b1'?0:Number(action.slice(11)),floor=floorAt(this.structure.buildingReview.root,level);if(floor){this.activeLevel=floor.level;this.structure.structureConfirmation=this.structure.buildingReview.candidate;this.host.refresh();}}return;}
    if (button.dataset.planTool) { this.structure.clearStructure();this.rooms.resetRoomOperation(); if (button.hidden || button.disabled) return; this.rooms.roomRegionPreview = null; this.rooms.roomDraftId = null; if (button.dataset.planTool !== 'name' && button.dataset.planTool !== 'name-brush') { this.nameCells.clear(); this.editingLabel = null; } this.connectionPreview = null; this.editingStation = null; this.editingObject = null; this.editingFloor = null; this.tool = button.dataset.planTool as PlanTool; this.selection = null; this.host.refresh(); return; }
    const action = button.dataset.action, object = this.selected();
    if (action === 'plan-fixture-confirm') { await this.confirmFixtures(); return; }
    if(action?.startsWith('plan-building-')){
      const building=this.selectedBuilding();if(!building)return;
      if(action==='plan-building-center'){const before=editSnapshot(this.host.document(),this.activeId!);building.label=buildingLabelCenter(this.facility()!.floorplan!,building.selection);this.host.commit(before);return;}
      const font=action==='plan-building-font',values=await this.host.dialog.open(font?'建物名の文字サイズ':'建物名・補足を変更',font?[{id:'size',label:'文字サイズ（4〜72）',type:'number',value:String(building.fontSize),min:4,max:72}]:[{id:'name',label:'建物名',type:'text',value:building.name},{id:'subtitle',label:'補足',type:'text',value:building.subtitle,required:false}]);
      if(!values)return;if(!font&&!values.name.trim())throw new Error('建物名を入力してください。');const size=font?Number(values.size):building.fontSize;if(!Number.isFinite(size)||size<4||size>72)throw new Error('文字サイズは4〜72で指定してください。');
      const before=editSnapshot(this.host.document(),this.activeId!);if(font)building.fontSize=size;else{building.name=values.name.trim();building.subtitle=values.subtitle;}this.host.commit(before);return;
    }

    if (action === 'plan-room-operation') { await this.rooms.configureRoomOperation(); return; }
    if (action === 'plan-room-axis') { this.rooms.roomPreview=null;this.rooms.choosingRoomAxis = true; this.host.notify('反転の基準にする基準線をドラッグで選択して下さい。'); this.host.refresh(); return; }
    if (action === 'plan-room-place') { const before = editSnapshot(this.host.document(),this.activeId!); await this.rooms.placeRoom({mode:'room',roomIds:this.rooms.selectedRoomIds(),before,start:{x:0,y:0},last:{x:0,y:0},fine:true,delta:{x:0,y:0}}); return; }
    if (action === 'plan-room-save') { await this.rooms.saveRoomDraft(); return; }
    if (action === 'plan-room-cancel') { const id = this.rooms.roomDraftId; this.rooms.roomRegionPreview = null; this.rooms.roomDraftId = null; this.tool = 'select'; this.selection = id ? { kind: 'room', id } : null; this.host.refresh(); return; }
    if (action === 'plan-room-compose' && this.selection?.kind === 'room' && object && 'cells' in object) { this.rooms.roomDraftId = object.id; this.rooms.roomRegionPreview = [...object.cells]; this.tool = 'room'; this.host.refresh(); return; }
    if (action === 'plan-floor-shape' && this.selection?.kind === 'floor') { this.editingFloor = structuredClone(this.selection); this.floorEditCells = new Set(this.selection.cells); this.tool = `floor-${this.selection.material}`; this.host.refresh(); return; }
    if (action === 'plan-floor-finish') { this.selection = this.editingFloor?.cells.length ? this.editingFloor : null; this.editingFloor = null; this.tool = 'select'; this.host.refresh(); return; }

    if (action?.startsWith('plan-level-')) {
      const level = action === 'plan-level-b1' ? 0 : Number(action.slice(11)), next = floorAt(this.facility()!.floorplan!, level); if (!next) return;
      this.cancel(); this.editingFloor = null; this.rooms.roomRegionPreview = null; this.rooms.roomDraftId = null; this.activeLevel = next.level; this.nameCells.clear(); this.editingLabel = null; this.selection = null; this.tool = 'select'; this.editingStation = null; this.editingObject = null; this.eraseTargets = new Set(['floors']); this.connectionTravel = level === 0 ? 'up' : level === MAX_FLOOR ? 'down' : level > 1 ? 'up' : 'down'; this.host.refresh(); return;
    }
    if (action?.startsWith('plan-travel-')) { const direction = action.slice(12) as 'up' | 'down', level = floorNumber(plan); if (direction === 'up' && level >= MAX_FLOOR || direction === 'down' && level === 0) return; this.connectionTravel = direction; if (this.connectionPreview) { this.connectionPreview.sourceLevel = level; const target = level + (direction === 'up' ? 1 : -1); this.connectionPreview.target = target; } this.host.refresh(); return; }

    if (action === 'plan-finish-range') { const id = this.editingLabel; this.editingLabel = null; this.nameCells.clear(); this.selection = id ? { kind: 'label', id } : null; this.tool = 'select'; this.host.refresh(); return; }
    if (action === 'plan-clear-range') { this.nameCells.clear(); this.editingLabel = null; this.host.refresh(); return; }
    if (action === 'plan-terrain-to-name') { await this.makeName(true); return; }
    if (action === 'plan-make-name') { await this.makeName(); return; }
    if (object && 'fontSize' in object && !('origin' in object)) {
      if (action === 'plan-edit-range') { this.editingLabel = object.id; this.nameCells.clear(); this.tool = 'name'; this.host.notify('既存範囲を編集：四角形・ブラシで追加、Shiftで消去。変更は操作ごとに反映されます。'); this.host.refresh(); return; }
      if (action === 'plan-label-name') { const target = this.selectedNameRange(); if (!target) return; const edited = await editNameRange(this.host.dialog, 'floorplan', this.host.document().palettes.floorplan, target.cells, plan.division, target, '名称設定'); if (edited) { const before = editSnapshot(this.host.document(), this.activeId!); Object.assign(target, edited); this.host.commit(before); } return; }
      if (action === 'plan-label-font') { const target = this.selectedNameRange(); if (!target) return; const size = await editNameRangeFont(this.host.dialog, 'floorplan', target); if (size !== null) { const before = editSnapshot(this.host.document(), this.activeId!); target.fontSize = size; this.host.commit(before); } return; }
    }
    if (action?.startsWith('plan-direction-') && this.connectionPreview) { this.connectionPreview.direction = action.slice(15) as Edge;  this.host.refresh(); return; }
    if (action === 'plan-connection-cancel') { this.connectionPreview = null; this.host.refresh(); return; }
    if (action === 'plan-connection-confirm' && this.connectionPreview) {
      const before = editSnapshot(this.host.document(), this.activeId!); installConnection(this.facility()!.floorplan!, this.connectionPreview); this.connectionPreview = null; this.selection = null; this.host.commit(before); return;
    }
    if (action === 'plan-station-finish') { this.editingStation = null; this.editingObject = null; this.host.refresh(); return; }
    if (action === 'plan-object-finish') { this.editingObject = null; this.host.refresh(); return; }
    if (object && 'color' in object) {
      if (action === 'plan-object-center-name') { const before = editSnapshot(this.host.document(), this.activeId!); recenterObject(object, plan.division); this.host.commit(before); return; }
      if (action === 'plan-object-settings') { await this.objectSettings(object); return; }
      if (action === 'plan-object-shape') { this.editingObject = object.id; this.brushSize = plan.division; this.tool = 'select'; this.host.refresh(); return; }
    }
    if (object && 'origin' in object && !('color' in object)) {
      if (action === 'plan-station-name' || action === 'plan-station-font') {
        const font = action === 'plan-station-font', values = await this.host.dialog.open(font ? 'フォントサイズ' : '名称を設定', [{ id: 'value', label: font ? 'サイズ' : '名前', type: font ? 'number' : 'text', value: String(font ? object.fontSize : object.name), min: MIN_FONT_SIZE.floorplan, max: 72 }, ...(font ? [] : [writingField(object.writing), subtitleField(object.subtitle)])]);
        if (values) { const before = editSnapshot(this.host.document(), this.activeId!); if (font) object.fontSize = Number(values.value); else { object.name = values.value; object.subtitle = values.subtitle.trim(); object.writing = selectedWriting(values.writing); } this.host.commit(before); } return;
      }
      if (action === 'plan-station-shape') {

        this.editingStation = object.id; this.brushSize = plan.division; this.tool = 'select'; this.host.refresh(); this.host.notify('クリック・ドラッグで形を追加、Shiftで選択サイズを消去。ブラシサイズを選べます。'); return;
      }
    }
    if (action === 'plan-connect') {
      const candidate = connectWalls(plan);
      if (!candidate.count) { this.host.notify('接続できる連続した塀・壁はありません。同じ種類の直線が対象です。'); return; }
      const values = await this.host.dialog.open('塀・壁を接続', [], `${candidate.count}面の連続する塀・壁が存在します。接続しますか？\n接続後は${candidate.groups}面になります。レイアウトと建具の位置は変わりません。`, undefined, '接続');
      if (!values) return;
      const before = editSnapshot(this.host.document(), this.activeId!); this.replacePlan(candidate.plan); this.selection = null; this.host.commit(before); return;
    }
    if (action === 'plan-room-center-name' && this.selection?.kind === 'room' && object && 'cells' in object && !('origin' in object)) { const before = editSnapshot(this.host.document(), this.activeId!); delete object.label; this.host.commit(before); return; }
    if (action === 'plan-room-font' && this.selection?.kind === 'room' && object && 'cells' in object) {
      const values = await this.host.dialog.open('文字サイズ', [{ id: 'size', label: '文字サイズ（4〜72）', type: 'number', value: String(object.fontSize ?? DEFAULT_FONT_SIZE.floorplan), min: MIN_FONT_SIZE.floorplan, max: 72 }]);
      if (values) { const size = Number(values.size); if (!Number.isInteger(size) || size < MIN_FONT_SIZE.floorplan || size > 72) throw new Error('文字サイズは4〜72で指定してください。'); const before = editSnapshot(this.host.document(), this.activeId!); object.fontSize = size; this.host.commit(before); } return;
    }
    if (action === 'plan-room-name' && object && 'cells' in object && !('origin' in object)) {
      const values = await this.host.dialog.open('部屋名を変更', [{ id: 'name', label: '部屋名', required: true, value: object.name }, subtitleField(object.subtitle), writingField(object.writing)]);
      if (values) { if (!values.name.trim() || values.name.trim().length > 300) throw new Error('部屋名を1〜300文字で入力してください。'); const before = editSnapshot(this.host.document(), this.activeId!); object.name = values.name.trim(); object.subtitle = values.subtitle.trim(); object.writing = selectedWriting(values.writing); this.host.commit(before); } return;
    }
    if (action === 'plan-delete') await this.remove();
    if (action === 'plan-fixture' && object && 'parentId' in object) await this.editFixture(object);
    if (action === 'plan-entrances-import') {
      const answer = await this.host.dialog.open('マップから出入り口を再取得', [], '間取りの出入り口を、現在のマップ側の設定で置き換えます。間取りで調整した位置と削除状態は失われ、各方向の中央付近に再配置されます。敷地・床・壁は変更しません。', undefined, '再取得');
      if (!answer) return;
      const entrances = inheritPlanEntrances(plan, this.facility()!), before = editSnapshot(this.host.document(), this.activeId!); plan.entrances = entrances; this.host.commit(before);
    }
  }
  /** 建具の位置・幅・素材を編集する。@param fixture 建具 @returns 操作完了 */
  private async editFixture(fixture: PlanFixture): Promise<void> {
    const plan = this.plan()!, wall = plan.walls.find(matchesParent)!;
    /** 親壁を探す。@param item 壁 @returns 一致 */
    function matchesParent(item: PlanWall): boolean { return item.id === fixture.parentId; }
    const offsets = fixtureOffsets(fixture, plan.division), step = 1 / plan.division;
    const values = await this.host.dialog.open('建具を編集', [
      { id: 'start', label: '始点（親の始点からの距離・m）', value: String(offsets.start / plan.division), type: 'number', min: 0, max: wallLength(wall, plan.division) / plan.division, step },
      { id: 'end', label: '終点（親の始点からの距離・m）', value: String(offsets.end / plan.division), type: 'number', min: step, max: wallLength(wall, plan.division) / plan.division, step },
    ]);
    if (!values) return;
    const offset = Number(values.start) * plan.division, width = Number(values.end) * plan.division - offset;
    this.validateFixture(wall, offset, width, fixture.id);
    const before = editSnapshot(this.host.document(), this.activeId!), next = makeFixture(wall, plan.division, fixture.kind, offset, width);
    fixture.start = next.start; fixture.end = next.end;
    this.host.commit(before);
  }
  /** 右ペインの詳細を検証して履歴へ確定する。@param candidate 設定変更済みの建具 @returns なし */
  private changeFixtureSettings(candidate: PlanFixture): void {
    validateFixtureSettings(candidate); const plan = this.plan()!; let fixture: PlanFixture | undefined;
    for (const item of plan.fixtures) if (item.id === candidate.id) fixture = item;
    if (!fixture) return; const before = editSnapshot(this.host.document(), this.activeId!);
    const index = plan.fixtures.indexOf(fixture); plan.fixtures[index] = candidate; this.host.commit(before);
  }
  /** 選択中の同種建具を確認し、プリセットと雨戸の変更を履歴に記録する。@param なし @returns 完了 */
  private async confirmFixtures(): Promise<void> {
    const fixtures = this.selectedFixtures(), collection = this.host.fixturePresets(); if (!fixtures.length || !collection) return;
    const kind = fixtures[0].kind; if (fixtures.some(/** 種類を確認する。@param item 建具 @returns 異なるか */ item => item.kind !== kind || !item.configuration)) return;
    const choices = kind === 'door' ? collection.doors : collection.windows;
    const division = this.plan()!.division;
    const values = await this.fixtureConfirmation.open(kind, fixtures.map(/** 確認画面へ渡す値を作る。@param item 建具 @returns 確認用設定 */ item => { const range = fixtureOffsets(item, division); return { configuration: item.configuration!, widthMeters: (range.end - range.start) / division, ...(item.kind === 'window' ? { shutters: item.shutters } : {}) }; }), choices, this.host.readOnly());
    if (!values) return;
    const changed = fixtures.some(/** 変更の有無を調べる。@param item 建具 @returns 異なるか */ item => (values.configuration !== undefined && JSON.stringify(values.configuration) !== JSON.stringify(item.configuration)) || (kind === 'window' && values.shutters !== undefined && values.shutters !== item.shutters));
    if (!changed) return;
    const before = editSnapshot(this.host.document(), this.activeId!);
    for (const fixture of fixtures) {
      if (values.configuration) fixture.configuration = structuredClone(values.configuration);
      if (fixture.kind === 'window' && values.shutters !== undefined && values.shutters !== fixture.shutters) { fixture.shutters = values.shutters; fixture.shutterState = values.shutters ? 'open' : null; }
    }
    this.host.commit(before);
  }
  /** カーソル直下の柱または建具を取得する。@param at 分割座標 @returns 対象 */
  copyItemAt(at: Cell): PlanPillar | PlanFixture | undefined {
    const plan = this.plan(); if (!plan || this.tool !== 'select' || this.editingObject || this.editingStation || this.structure.buildingReview) return undefined;
    const pillar = pillarAt(plan, at); if (pillar) return pillar;
    const wall = this.wallAt(at); return wall ? this.fixtureAt(wall, at) : undefined;
  }
  /** 同じ向きの壁へ建具の貼り付け候補を作る。@param source コピー元 @param horizontal 元の壁が水平か @param at カーソルの分割座標 @returns 候補と拒否理由 */
  fixturePaste(source: PlanFixture, horizontal: boolean, at: Cell): {item: PlanFixture; issue: string | null} | null {
    const plan = this.plan()!, wall = this.wallAt(at); if (!wall) return null;
    const a = position(wall.start, plan.division), b = position(wall.end, plan.division);
    if ((a.y === b.y) !== horizontal || source.kind === 'window' && wall.kind !== 'wall') return null;
    const range = fixtureOffsets(source, plan.division), width = range.end - range.start, offset = Math.round(projectWall(wall, at, plan.division).offset - width / 2);
    const geometry = makeFixture(wall, plan.division, source.kind, offset, width);
    const item = { ...structuredClone(source), id: geometry.id, parentId: wall.id, start: geometry.start, end: geometry.end };
    try {
      this.validateFixture(wall, offset, width);
      const root = structuredClone(this.facility()!.floorplan!), level = floorAt(root, floorNumber(plan))!; level.fixtures.push(item); validateLevels(root);
      return {item, issue:null};
    } catch (error) { return {item, issue:(error as Error).message}; }
  }
  /** 建具が壁内に収まり他の建具と重ならないか確認する。@param wall 親 @param offset 始点距離 @param width 幅 @param exclude 自分のID @returns なし */
  private validateFixture(wall: PlanWall, offset: number, width: number, exclude?: string): void {
    const plan = this.plan()!;
    if (!Number.isInteger(offset) || !Number.isInteger(width) || offset < 0 || width < 1 || offset + width > wallLength(wall, plan.division)) throw new Error('建具の位置・幅が親の範囲またはサブガイドの刻みに適合しません。');
    const candidate = makeFixture(wall, plan.division, 'door', offset, width), origin = position(wall.start, plan.division), a = position(candidate.start, plan.division), b = position(candidate.end, plan.division);
    if (!lineInsideSite({ ...wall, start: point(origin.x + a.x, origin.y + a.y, plan.division), end: point(origin.x + b.x, origin.y + b.y, plan.division) }, plan.division, new Set(plan.site))) throw new Error('敷地外には建具を配置できません。先に敷地を広げてください。');
    for (const pillar of plan.pillars ?? []) if (pillarOverlapsFixtures({ ...plan, fixtures: [candidate] }, pillar)) throw new Error('柱には戸・窓を設置できません。');
    for (const fixture of plan.fixtures) if (fixture.parentId === wall.id && fixture.id !== exclude) { const other = fixtureOffsets(fixture, plan.division); if (offset < other.end && offset + width > other.start) throw new Error('他の建具と重なるため配置できません。'); }
  }
  /** 接続撤去で切り離される建物内の階を確認する。@param before 編集前文書 @returns 確定できるか */
  private async confirmLastConnectionRemoval(before:MapDocument):Promise<boolean>{
    const old=before.facilities.find(this.matchesActive.bind(this))!.floorplan!;let root=this.facility()!.floorplan!;
    const remaining=new Set<string>();for(const c of root.connections??[])remaining.add(c.id);
    const removed:LevelConnection[]=[];for(const c of old.connections??[])if(!remaining.has(c.id))removed.push(c);
    if(!removed.length)return true;
    const affected=new Set<string>();
    for(const connection of removed){
      let owner:PlanBuilding|undefined;for(const item of old.buildings??[])if(item.selection.connections.includes(connection.id)){owner=item;break;}
      if(owner){
        if(affected.has(owner.id))continue;affected.add(owner.id);
        if(owner.needsReview){this.host.replace(before);this.host.refresh();this.host.notify('階段・梯子の撤去前に建物の範囲を更新してください。',true);return false;}
        let detected:StructureSelection;try{detected=detectBuilding(root,owner);}catch(error){this.host.replace(before);this.host.refresh();this.host.notify((error as Error).message,true);return false;}
        const lost=disconnectedSelection(owner.selection,detected),upper:number[]=[];
        for(const [level,part]of Object.entries(lost.levels))if(Number(level)>1&&(part.floors.length||part.walls.length||part.pillars.length))upper.push(Number(level));
        if(upper.length>1){this.host.replace(before);this.host.refresh();this.host.notify('さらに上の階が残るため撤去できません。先に上の階を削除してください（最上層から）。',true);return false;}
        if(upper.length===1){const level=upper[0],previousSelection=this.selection,previousLevel=this.activeLevel;this.structure.structureConfirmation=lost;this.activeLevel=`${level}階`;this.host.refresh();
          const answer=await this.host.dialog.open('最後の接続と上層を削除',[],`建物「${owner.name}」の${level}階への最後の接続を撤去します。表示された上層構造も削除します。他の建物は削除しません。`,undefined,'上層も削除');
          this.structure.clearStructure();if(!answer){this.host.replace(before);this.activeLevel=previousLevel;this.selection=previousSelection;this.host.refresh();return false;}
          this.activeLevel=previousLevel;
          const upperSelection:StructureSelection={levels:{[level]:lost.levels[level]},connections:[],count:lost.count};
          const next=deleteStructure(this.facility()!.floorplan!,upperSelection);next.buildings=structuredClone(root.buildings??[]);const registered=next.buildings.find(/** 所属建物を探す。@param item 建物 @returns 一致か */item=>item.id===owner!.id)!;
          registered.selection=detectBuilding(next,registered);registered.needsReview=false;validateBuildingOverlap(next,registered.selection,new Set([registered.id]));this.facility()!.floorplan=next;root=next;
          if(!floorAt(next,floorNumber(this.plan()??{level:this.activeLevel})))this.activeLevel='1階';
        }else if(lost.levels[0]&&(lost.levels[0].site.length||lost.levels[0].floors.length||lost.levels[0].walls.length)){
          const answer=await this.host.dialog.open('地下への最後の接続を撤去',[],'地下につながる最後の階段・梯子を撤去します。地下の構造と掘った空間は残ります。建物の範囲を更新すると未登録になります。',undefined,'接続を撤去');if(!answer){this.host.replace(before);this.host.refresh();return false;}
        }
      }else{
        const seed={x:connection.origin.x*root.division+.1,y:connection.origin.y*root.division+.1},previous=selectStructure(old,connection.sourceLevel,seed,connection.parentWallId),next=selectStructure(root,connection.sourceLevel,seed,connection.parentWallId);
        if(previous){const lost=disconnectedSelection(previous,next??{levels:{},connections:[],count:0});let detached=false;for(const part of Object.values(lost.levels))if(part.site.length||part.floors.length||part.walls.some(/** 撤去に伴う自動壁だけを除外する。@param id 壁ID @returns 独立した壁か */id=>id!==connection.generatedWallId))detached=true;
          if(detached){const answer=await this.host.dialog.open('最後の接続を撤去',[],'接続先の構造が切り離されます。構造と掘った空間は残ります。不要な構造は「構造を選択」で削除してください。',undefined,'接続を撤去');if(!answer){this.host.replace(before);this.host.refresh();return false;}}
        }
      }
    }
    return true;
  }
  /** 壁の変更で成立しなくなる部屋設定を確認して解除する。取消時は編集全体を戻す。@param before 編集前の文書 @param nearby 指定時は変更壁に触れる部屋だけ確認 @returns 編集を続けるか */
  private async confirmInvalidRooms(before: MapDocument, nearby?:ReadonlySet<string>): Promise<boolean> {
    const plan = this.plan(); if (!plan) return true;
    const old = this.planFrom(before);
    if (JSON.stringify(old.walls) === JSON.stringify(plan.walls)) return true;
    const affected: PlanRoom[] = [];
    for (const room of old.rooms) {
      if(nearby&&!nearby.has(room.id))continue;
      let current: PlanRoom | undefined; for (const item of plan.rooms) if (item.id === room.id) current = item;
      if (!current || !roomMatches(plan, current)) affected.push(room);
    }
    if (!affected.length) return true;
    const names: string[] = []; for (const room of affected) names.push(`「${room.name}」`);
    const answer = await this.host.dialog.open('部屋の設定を解除', [], `壁の変更で${names.join('、')}の部屋の境界が成立しなくなるため、部屋の設定を解除します。壁の編集を続けますか？\n部屋名と範囲の登録を解除します。`, undefined, '設定を解除して続ける');
    if (!answer) { this.host.replace(before); this.host.refresh(); return false; }
    const ids = new Set<string>(); for (const room of affected) ids.add(room.id);
    plan.rooms = plan.rooms.filter(
      /** 境界が変わっていない部屋を残す。@param room 登録部屋 @returns 維持するか */
      (room) => !ids.has(room.id));
    if (this.selection?.kind === 'room' && ids.has(this.selection.id)) this.selection = null;
    return true;
  }
  /** 選択した行列・壁・建具を削除する。@param なし @returns 操作完了 */
  async remove(): Promise<void> {
    if(this.structure.buildingReview)return;
    const plan = this.plan(); if (!plan || !this.selection || this.selection.kind === 'terrain') return;
    if(this.selection.kind==='building'){this.host.notify('建物の削除は「構造を選択」から行ってください。');return;}
    if(this.selection.kind==='structure'&&this.structure.structureSelection) {
      const root=this.facility()!.floorplan!;for(const building of root.buildings??[])if(connectsBuilding(this.structure.structureSelection,building))confirmedBuildingSelection(building);
      const values=await this.host.dialog.open('選択した構造を削除',[],'選択した壁・床材・家具・建具・部屋と、接続する地下・上層構造を削除します。地形は保持します。',undefined,'削除');if(!values)return;
      const before=editSnapshot(this.host.document(),this.activeId!);this.facility()!.floorplan=deleteStructure(this.facility()!.floorplan!,this.structure.structureSelection);this.structure.clearStructure();this.host.commit(before);return;
    }
    const before = editSnapshot(this.host.document(), this.activeId!);
    if (this.selection.kind === 'multiple') { const ids = new Set(this.selection.ids);
      /** 選択外の要素を残す。@param item 要素 @returns 残すか */
      function keep(item: { id: string }): boolean { return !ids.has(item.id); }
      plan.objects = plan.objects.filter(keep); plan.stations = plan.stations.filter(keep); if (plan.labels) plan.labels = plan.labels.filter(keep); plan.fixtures = plan.fixtures.filter(keep);
    }
    else if (this.selection.kind === 'connection') { removeConnection(this.facility()!.floorplan!, this.selection.id); }
    else if (this.selection.kind === 'all') { for (const connection of this.connections()) removeConnection(this.facility()!.floorplan!, connection.id); if (plan.level === '1階' || plan.level === '地下1階') plan.site = []; plan.walkable = []; plan.paint = {}; plan.stairs = {}; plan.tracks = {}; plan.trackLines = []; plan.stations = []; plan.objects = []; if (plan.pillars) plan.pillars = []; plan.floors = {}; plan.rooms = []; if (plan.labels) plan.labels = []; plan.walls = []; plan.fixtures = []; plan.entrances = []; this.editingStation = null; this.editingObject = null;  }
    else if (this.selection.kind === 'line') { const range = lineRange(this.selection); const probe = structuredClone(this.host.document()); shiftComments(probe, this.facility()!.floorplanId ?? null, this.selection.axis, range.start, -(range.end - range.start + 1)); deletePlanLines(this.facility()!.floorplan!, this.selection.axis, range.start, range.end); this.host.document().workComments = probe.workComments; }
    else if (this.selection.kind === 'floor') { for (const value of this.selection.cells) delete plan.floors[value]; }
    else if (this.selection.kind === 'pillar') { plan.pillars = (plan.pillars ?? []).filter(this.notSelected.bind(this)); }
    else if (this.selection.kind === 'wall') { plan.walls = plan.walls.filter(this.notSelected.bind(this)); plan.fixtures = plan.fixtures.filter(this.notChild.bind(this)); }
    else if (this.selection.kind === 'station') { plan.stations = plan.stations.filter(this.notSelected.bind(this)); this.editingStation = null; this.editingObject = null; }
    else if (this.selection.kind === 'object') { plan.objects = plan.objects.filter(this.notSelected.bind(this)); this.editingObject = null; }
    else if (this.selection.kind === 'label') plan.labels = (plan.labels ?? []).filter(this.notSelected.bind(this));
    else if (this.selection.kind === 'rooms') { const ids=this.rooms.selectedRoomIds(); plan.rooms=plan.rooms.filter(/** 選択外の部屋登録を残す。@param room 部屋 @returns 残すか */ room=>!ids.includes(room.id)); }
    else if (this.selection.kind === 'room') plan.rooms = plan.rooms.filter(this.notSelected.bind(this));
    else plan.fixtures = plan.fixtures.filter(this.notSelected.bind(this));
    syncWallLadders(this.facility()!.floorplan!,before.facilities.find(this.matchesActive.bind(this))!.floorplan!);
    if (!await this.confirmLastConnectionRemoval(before)) return;
    try { syncUpperSites(this.facility()!.floorplan!); validateLevels(this.facility()!.floorplan!); } catch (error) { this.host.replace(before); this.host.refresh(); throw error; }
    if (this.selection?.kind !== 'all' && !await this.confirmInvalidRooms(before)) return;
    this.nameCells.clear(); this.editingLabel = null; this.selection = null; this.host.commit(before);
  }
  /** 選択壁の子か判定する。@param f 建具 @returns 子か */
  private childOfSelection(f: PlanFixture): boolean { return this.selection !== null && 'id' in this.selection && f.parentId === this.selection.id; }
  /** 選択壁の子を除く。@param f 建具 @returns 残すか */
  private notChild(f: PlanFixture): boolean { return !this.childOfSelection(f); }
  /** 選択要素を除く。@param item 要素 @returns 残すか */
  private notSelected(item: { id: string }): boolean { return !this.matchesSelection(item); }
  /** 小数のポインタを間取り座標に換算する。@param event ポインタ @returns 小数位置 */
  private at(event: MouseEvent): Cell {
    const canvas = element('#map-canvas'), stage = element('#stage'), rect = canvas.getBoundingClientRect();
    return canvasToGrid({ x: event.clientX - rect.left, y: event.clientY - rect.top }, { x: stage.scrollLeft, y: stage.scrollTop }, this.host.scale(), this.plan()!.division);
  }
  /** サブガイド交点へスナップする。@param at 小数位置 @returns 交点 */
  private snap(at: Cell): Cell { const p = this.plan()!; return { x: Math.max(0, Math.min(p.cols * p.division, Math.round(at.x))), y: Math.max(0, Math.min(p.rows * p.division, Math.round(at.y))) }; }
  /** クリック付近の壁を探す。@param at 小数位置 @returns 壁 */
  private wallAt(at: Cell): PlanWall | undefined {
    const plan = this.plan()!;
    for (const wall of [...plan.walls].reverse()) if (projectWall(wall, at, plan.division).distance <= pixelsToGrid(wallMetrics(this.host.scale(), plan.division).hitRadiusPx, this.host.scale(), plan.division) ** 2) return wall;
    return undefined;
  }
  /** 表示位置に最も近い出入り口を探す。@param at 分割座標 @returns 対象の出入り口 */
  private entranceAt(at: Cell): import('../../features/floorplan/model.ts').PlanEntrance | undefined {
    const plan = this.plan()!; let best: import('../../features/floorplan/model.ts').PlanEntrance | undefined, nearest = entranceMetrics(this.host.scale()).hitRadiusPx;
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
  /** 幅を更新し、配置候補を再検証する。@param event 幅の変更 @returns なし */
  private changeConnectionWidth(event:Event):void{const width=Number((event.target as HTMLSelectElement).value);if(this.connectionPreview){const c=this.connectionPreview,plan=this.plan()!,wall=c.kind==='ladder'?plan.walls.find(/** 梯子の親壁を探す。@param item 壁 @returns 親か */item=>item.id===c.parentWallId):undefined;c.width=width;c.origin=centeredConnectionOrigin(this.connectionAnchor,width,c.direction,plan.division,wall);}if(this.tool==='ladder')this.ladderWidth=width;else this.stairWidth=width;this.host.refresh();}
  /** ドラッグから長さ・方向と壁への接地位置を更新する。@param at 分割位置 @param g 配置操作 @returns なし */
  private updateConnectionDraft(at:Cell,g:Gesture):void{const c=this.connectionPreview;if(!c)return;const n=this.plan()!.division,dx=at.x-g.start.x,dy=at.y-g.start.y;if(c.kind==='stairs'){if(Math.abs(dx)+Math.abs(dy)>.01)c.direction=Math.abs(dx)>=Math.abs(dy)?dx<0?'left':'right':dy<0?'top':'bottom';c.length=Math.max(2,Math.min(3,Math.round(Math.max(Math.abs(dx),Math.abs(dy)))/n));c.stairKind=c.length>=2.5?'standard':'steep';}else if(g.wall){const a=position(g.wall.start,n),b=position(g.wall.end,n);c.direction=a.x===b.x?at.x<a.x?'left':'right':at.y<a.y?'top':'bottom';}c.origin=centeredConnectionOrigin({x:g.start.x/n,y:g.start.y/n},c.width,c.direction,n,g.wall);}
  /** 設置物の通常条件と地下出口との重なりを調べる。@param plan 編集階 @param item 設置候補 @returns 問題、なければnull */
  objectPlacementIssue(plan: Floorplan, item: PlanObject): string | null {
    const issue = objectPlacementError(plan, item); if (issue) return issue;
    if (plan.level === '地下1階') {
      const occupied = new Set(objectCells(item, plan.division));
      for (const connection of this.connections()) for (const at of basementExitCells(connection, plan.division)) if (occupied.has(at)) return '地下の階段・梯子の出口には設置物を置けません。';
    }
    return null;
  }
  /** 床材を塗れる位置か調べる。地下出口は接続範囲でも床材を許可する。@param at 分割セル位置 @returns 床材を塗れるか */
  private floorAllowedAt(at: Cell): boolean {
    const connection = this.connectionAt(at); if (!connection) return true;
    return this.plan()!.level === '地下1階' && basementExitCells(connection, this.plan()!.division).includes(key(Math.floor(at.x), Math.floor(at.y)));
  }
  /** 表示階の占有範囲から接続を探す。@param at 分割セル位置 @returns 接続または未定義 */
  private connectionAt(at: Cell): LevelConnection | undefined { const plan = this.plan()!, value = key(Math.floor(at.x), Math.floor(at.y)); for (const connection of this.connections()) if (layoutLevelCells(connection,floorNumber(plan),plan.division).includes(value)) return connection; return undefined; }
  /** 編集を伴わずクリック位置の要素を選択する。@param event ポインタ @returns なし */
  selectReadOnly(event: PointerEvent): void {
    const plan=this.plan();if(!plan || event.button!==0)return;const at=this.at(event);
    if(at.x<0||at.y<0||at.x>plan.cols*plan.division||at.y>plan.rows*plan.division)return;
    const pillar=pillarAt(plan,at),object=this.objectAt(at),station=this.stationAt(at),room=this.roomNameAt(at),wall=this.wallAt(at),fixture=wall&&this.fixtureAt(wall,at),label=shapeAt(plan.labels??[],at,plan.division);
    this.selection=pillar?{kind:'pillar',id:pillar.id}:object?{kind:'object',id:object.id}:station?{kind:'station',id:station.id}:room?{kind:'room',id:room.id}:fixture?{kind:'fixture',id:fixture.id}:wall?{kind:'wall',id:wall.id}:label?{kind:'label',id:label.id}:this.floorAt(at)??selectTerrain(plan,at);
    this.host.refresh();
  }
  /** ポインタ操作を開始する。@param event 開始 @returns 操作完了 */
  async down(event: PointerEvent): Promise<void> {
    if(this.structure.buildingReview)return;
    const plan = this.plan(); if (!plan || event.button !== 0) return;
    element('#context').hidden = true; element('#map-canvas').focus();
    const at = this.at(event), rect = element('#map-canvas').getBoundingClientRect(), localX = event.clientX - rect.left, localY = event.clientY - rect.top;
    if (this.tool === 'select' && event.shiftKey && !event.metaKey && !event.ctrlKey && !this.editingObject && !this.editingStation && localX >= CANVAS_METRICS.rulerPx && localY >= CANVAS_METRICS.rulerPx && at.x >= 0 && at.y >= 0 && at.x <= plan.cols * plan.division && at.y <= plan.rows * plan.division && this.toggleFixtures(at)) { this.host.refresh(); return; }
    const buildingName=this.buildingNameAt(at);
    if(buildingName&&(this.tool==='select'||event.metaKey||event.ctrlKey)){
      this.rooms.resetRoomOperation();this.editingFloor=null;this.editingObject=null;this.editingStation=null;this.selection={kind:'building',id:buildingName.id};
      if(event.metaKey||event.ctrlKey){this.gesture={mode:'building-label',buildingLabel:buildingName,before:editSnapshot(this.host.document(),this.activeId!),start:at,last:{...buildingName.label},fine:true};(event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId);}
      this.host.refresh();return;
    }
    if(this.tool==='structure') {
      if(at.x<0||at.y<0||at.x>=plan.cols*plan.division||at.y>=plan.rows*plan.division)return;
      if(this.structure.structureSelection&&this.structure.structureContains(at)) {
        for(const building of this.facility()!.floorplan!.buildings??[])if(connectsBuilding(this.structure.structureSelection,building)&&building.needsReview){this.structure.clearStructure();this.host.refresh();this.host.notify('建物の範囲を更新してください。',true);return;}
        this.gesture={mode:'structure-move',before:editSnapshot(this.host.document(),this.activeId!),start:{x:Math.round(at.x),y:Math.round(at.y)},last:at,fine:true,delta:{x:0,y:0}};
        this.structure.structurePreview=placeStructure(this.facility()!.floorplan!,this.structure.structureSelection,{x:0,y:0},this.structure.structureOperation==='コピー',true,this.structure.structureGroundMove);(event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId);this.host.refresh();return;
      }
      await this.structure.chooseStructure(at);return;
    }
    if (this.tool === 'select' && this.rooms.choosingRoomAxis && !event.shiftKey && !event.metaKey && !event.ctrlKey && this.rooms.selectedRoomIds().length) {
      if(at.x<0||at.y<0||at.x>plan.cols*plan.division||at.y>plan.rows*plan.division)return;
      this.rooms.roomAxis=null;this.rooms.roomAxisDraft=null;
      this.gesture={mode:'room-axis',before:editSnapshot(this.host.document(),this.activeId!),start:at,last:at,fine:true};
      (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId);this.host.refresh();return;
    }
    if (this.tool === 'select' && !event.metaKey && !event.ctrlKey && !this.editingObject && !this.editingStation) {
      const room = this.roomNameAt(at), ids = this.rooms.selectedRoomIds();
      if (event.shiftKey && room) { const selected = new Set(ids); if(selected.has(room.id))selected.delete(room.id);else selected.add(room.id); this.selection=selected.size?{kind:'rooms',ids:[...selected]}:null;this.rooms.refreshRoomPreview();this.host.refresh();return; }
      const previewHit = this.rooms.roomMirror && this.rooms.roomPreview?.rooms.some(/** 配置候補内か調べる。@param item 部屋 @returns 命中か */ item=>item.cells.includes(key(Math.floor(at.x),Math.floor(at.y))));
      if (!event.shiftKey && ids.length && (previewHit || !this.rooms.roomMirror && room && ids.includes(room.id))) {this.rooms.startRoomGroup(event,at);return;}
      if (!event.shiftKey && room) this.rooms.resetRoomOperation();
    }
    if (!isBrushReplay(event) && localY < CANVAS_METRICS.rulerPx && at.x >= 0 && at.x < plan.cols * plan.division) { this.selection = selectLine(this.selection?.kind === 'line' ? this.selection : null, 'x', Math.floor(at.x / plan.division), event.shiftKey); this.host.refresh(); return; }
    if (!isBrushReplay(event) && localX < CANVAS_METRICS.rulerPx && at.y >= 0 && at.y < plan.rows * plan.division) { this.selection = selectLine(this.selection?.kind === 'line' ? this.selection : null, 'y', Math.floor(at.y / plan.division), event.shiftKey); this.host.refresh(); return; }
    if (at.x < 0 || at.y < 0 || at.x > plan.cols * plan.division || at.y > plan.rows * plan.division) return;
    if (this.tool === 'select' && !event.shiftKey && !event.metaKey && !event.ctrlKey && this.selection?.kind === 'wall') {
      const selectedWall = plan.walls.find(this.matchesSelection.bind(this));
      if (selectedWall) { let nearest: 'start' | 'end' | undefined, distance = Infinity; const step = gridPixels(this.host.scale(), plan.division);
        for (const anchor of ['start', 'end'] as const) { const p = position(selectedWall[anchor], plan.division), dx = (p.x - at.x) * step, dy = (p.y - at.y) * step; if (handleHit(dx, dy) && dx * dx + dy * dy < distance) { nearest = anchor; distance = dx * dx + dy * dy; } }
        if (nearest) { this.gesture = { mode: 'resize', anchor: nearest, before: editSnapshot(this.host.document(), this.activeId!), start: position(selectedWall[nearest === 'start' ? 'end' : 'start'], plan.division), last: this.snap(at), fine: true, wall: structuredClone(selectedWall) }; (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); this.host.refresh(); return; }
      }
    }
    if (this.tool === 'pillar') { const start = this.snapPillar(at), pillar = rectangularPillar(start, start, plan.division); this.selection = null; this.gesture = { mode: 'pillar-create', pillar, before: editSnapshot(this.host.document(), this.activeId!), start, last: start, fine: true }; (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); this.host.refresh(); return; }
    if (this.tool === 'select' && !event.metaKey && !event.ctrlKey) {
      const selectedPillar = this.selection?.kind === 'pillar' ? plan.pillars?.find(this.matchesSelection.bind(this)) : undefined, b = selectedPillar && pillarBounds(selectedPillar, plan.division), step = gridPixels(this.host.scale(), plan.division);
      const resize = b && at.x > b.x + b.width / 2 && at.y > b.y + b.height / 2 && handleHit((at.x - b.x - b.width) * step, (at.y - b.y - b.height) * step), pillar = resize ? selectedPillar : pillarAt(plan, at);
      if (pillar) { const start = { x: at.x, y: at.y }; this.selection = { kind: 'pillar', id: pillar.id }; this.gesture = { mode: resize ? 'pillar-resize' : 'pillar-move', pillar: structuredClone(pillar), originalPillar: structuredClone(pillar), before: editSnapshot(this.host.document(), this.activeId!), start, last: start, fine: true }; (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); this.host.refresh(); return; }
    }
    if (this.tool === 'select' && event.shiftKey && !event.metaKey && !event.ctrlKey && !this.editingObject && !this.editingStation && this.toggleMultiple(at)) { this.host.refresh(); return; }
    if (this.tool === 'select' && this.selection?.kind === 'floor' && rectangularName(this.selection.cells) && !event.shiftKey && !event.metaKey && !event.ctrlKey) {
      const b = bounds(this.selection.cells);
      if (handleHit((at.x - b.x - b.width) * gridPixels(this.host.scale(), plan.division), (at.y - b.y - b.height) * gridPixels(this.host.scale(), plan.division))) {
        const start = { x: Math.floor(at.x), y: Math.floor(at.y) };
        this.gesture = { mode: 'floor-resize', floor: structuredClone(this.selection), before: editSnapshot(this.host.document(), this.activeId!), start, last: start, fine: true };
        (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); this.host.refresh(); return;
      }
    }
    if (this.tool === 'select' && !event.shiftKey && (event.metaKey || event.ctrlKey) && !this.editingObject && !this.editingStation) {
      const room = this.roomNameAt(at);
      if (room) { this.selection = { kind: 'room', id: room.id }; this.gesture = { mode: 'room-label', roomLabel: structuredClone(room), before: editSnapshot(this.host.document(), this.activeId!), start: at, last: at, fine: true }; (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); this.host.refresh(); return; }
    }
    if (this.tool === 'select' && !event.shiftKey && !event.metaKey && !event.ctrlKey && !this.editingObject && !this.editingStation) {
      const room = this.roomNameAt(at); if (room) { this.selection = { kind: 'room', id: room.id }; this.host.refresh(); return; }
    }
    if (this.tool === 'ladder' || this.tool === 'level-stairs') {
      if (!this.hasConnectionFloor()) return; const level = floorNumber(plan); if (this.connectionTravel === 'up' && level >= MAX_FLOOR || this.connectionTravel === 'down' && level === 0) return;
      const n=plan.division,width=this.tool==='ladder'?Math.min(1,Math.max(1/n,Math.round(this.ladderWidth*n)/n)):Math.min(2,Math.max(1/n,Math.round(this.stairWidth*n)/n)),wall=this.tool==='ladder'?this.wallAt(at):undefined;
      if(this.tool==='ladder'&&(!wall||wall.kind!=='wall'))throw new Error('梯子は壁から取り付けたい面へドラッグしてください。');
      this.connectionAnchor={x:at.x/n,y:at.y/n};
      this.connectionPreview={width,id:crypto.randomUUID(),kind:this.tool==='ladder'?'ladder':'stairs',stairKind:'steep',direction:'right',sourceLevel:level,target:level+(this.connectionTravel==='up'?1:-1),origin:{...this.connectionAnchor},previousFloors:{},...(wall?{parentWallId:wall.id}:{})};
      this.selection=null;this.gesture={mode:'connection-create',before:editSnapshot(this.host.document(),this.activeId!),start:at,last:at,fine:true,wall,connection:structuredClone(this.connectionPreview)};this.updateConnectionDraft(at,this.gesture);(event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId);this.host.refresh();return;
    }
    if (this.tool === 'stairs') { const start = this.clampCell(at); this.gesture = { mode: 'stairs-range', before: editSnapshot(this.host.document(), this.activeId!), start, last: start, fine: true }; (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); this.host.refresh(); return; }
    if (this.tool === 'name' || this.tool === 'name-brush') { for (const label of plan.labels ?? []) if (label.id === this.editingLabel) this.nameCells = new Set(label.cells); const start = this.clampCell(at); this.gesture = { mode: this.tool === 'name' ? 'name-range' : 'paint', before: editSnapshot(this.host.document(), this.activeId!), start, last: start, fine: false, erase: event.shiftKey }; if (this.tool === 'name-brush') this.stroke(start); (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); this.host.refresh(); return; }
    if (this.tool === 'furniture' || this.tool === 'landscape') { await this.placeObject(at, this.tool); return; }
    if (this.tool === 'select') {
      const selected = this.selected();
      if (selected && this.selection?.kind === 'label' && 'fontSize' in selected && !('origin' in selected) && rectangularName(selected.cells) && !event.metaKey && !event.ctrlKey) {
        const b = bounds(selected.cells), step = gridPixels(this.host.scale(), plan.division);
        if (handleHit((at.x - b.x - b.width) * step, (at.y - b.y - b.height) * step)) {
          const start = this.clampCell(at); this.gesture = { mode: 'name-resize', label: structuredClone(this.selectedNameRange()!), before: editSnapshot(this.host.document(), this.activeId!), start, last: start, fine: true };
          (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); this.host.refresh(); return;
        }
      }
    }
    if (this.tool === 'select') {
      const selected = this.selected(), target = this.editingObject ? this.objectById(this.editingObject) : this.objectAt(at);
      let object = target, mode: Gesture['mode'] = this.editingObject ? 'object-shape' : event.metaKey || event.ctrlKey ? 'object-label' : 'object-move';
      if (selected && 'color' in selected && rectangularName(selected.cells) && !event.metaKey && !event.ctrlKey) { const b = objectBounds(selected, plan.division); if (handleHit((at.x - b.x - b.width) * gridPixels(this.host.scale(), plan.division), (at.y - b.y - b.height) * gridPixels(this.host.scale(), plan.division))) { object = selected; mode = 'object-resize'; } }
      if (object) { const start = { x: at.x, y: at.y }; this.selection = { kind: 'object', id: object.id }; this.gesture = { mode, object: structuredClone(object), before: editSnapshot(this.host.document(), this.activeId!), start, last: start, fine: event.shiftKey || event.metaKey || event.ctrlKey, erase: event.shiftKey }; if (mode === 'object-shape') this.objectStroke(at); (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); this.host.refresh(); return; }
    }
    if (this.tool === 'select') for (const label of [...plan.labels ?? []].reverse()) { const p = position(label.label, plan.division), vertical = label.writing === 'vertical', size = fontGridSize(label.fontSize, plan.division), b = bounds(label.cells), length = Array.from(label.name).length * size, width = vertical ? size : Math.min(b.width, length), height = vertical ? Math.min(b.height, length) : size; if (!(event.shiftKey && (event.metaKey || event.ctrlKey)) && (Math.abs(at.x - p.x) <= width / 2 && Math.abs(at.y - p.y) <= height / 2 || label.cells.includes(key(Math.floor(at.x), Math.floor(at.y))) && (this.selection?.kind === 'label' && this.selection.id === label.id || !this.wallAt(at) && !this.stationAt(at) && !roomAt(plan, at)))) { this.selection = { kind: 'label', id: label.id }; this.gesture = { mode: event.metaKey || event.ctrlKey ? 'name-label' : 'name-move', label: structuredClone(label), before: editSnapshot(this.host.document(), this.activeId!), start: this.clampCell(at), last: this.clampCell(at), fine: event.metaKey || event.ctrlKey || event.shiftKey }; (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); this.host.refresh(); return; } }
    const connection = this.connectionAt(at);
    if (connection && this.tool === 'select') {
      this.connectionPreview = null; this.selection = { kind: 'connection', id: connection.id };
      { const start = { x: at.x, y: at.y }; this.gesture = { mode: 'connection-move', connection: structuredClone(connection), before: editSnapshot(this.host.document(), this.activeId!), start, last: start, fine: true }; (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); }
      this.host.refresh(); return;
    }
    if (this.selection?.kind === 'all') this.selection = null;
    const start = this.snap(at), before = editSnapshot(this.host.document(), this.activeId!), wall = this.wallAt(at), selected = this.selected();
    const entrance = this.tool === 'select' ? this.entranceAt(at) : undefined;
    if (entrance) {
      this.selection = null; this.gesture = { mode: 'entrance', entranceId: entrance.id, before, start, last: start, fine: true };
      (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); this.host.refresh(); return;
    }
    const station = this.stationAt(at);
    if (this.editingObject) { let exists = false; for (const item of plan.objects) if (item.id === this.editingObject && this.selection?.kind === 'object' && this.selection.id === item.id) exists = true; if (!exists) this.editingObject = null; }
    if (this.selection?.kind === 'object' && !this.objectById(this.selection.id)) this.selection = null;
    if (this.editingStation) {
      const target = this.stationById(this.editingStation);
      this.selection = { kind: 'station', id: target.id };
      this.gesture = { mode: 'station-shape', before, station: structuredClone(target), start: { x: Math.floor(at.x), y: Math.floor(at.y) }, last: { x: Math.floor(at.x), y: Math.floor(at.y) }, fine: event.shiftKey };
      this.gesture.placement = createPlacementCheck(landscape(plan), target); this.stationStroke(at);
      (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); this.host.refresh(); return;
    }
    if (this.tool === 'station') { this.placeStation(at); return; }
    if (this.tool === 'select' && selected && 'origin' in selected && !('color' in selected) && rectangularName(selected.cells) && !event.metaKey && !event.ctrlKey) {
      const b = bounds(facilityCells(selected, plan.division));
      if (handleHit((at.x - b.x - b.width) * gridPixels(this.host.scale(), plan.division), (at.y - b.y - b.height) * gridPixels(this.host.scale(), plan.division))) {
        this.gesture = { mode: 'station-resize', before, station: structuredClone(selected), start, last: start, fine: true }; this.gesture.placement = createPlacementCheck(landscape(plan), selected); (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); this.host.refresh(); return;
      }
    }
    const labelStation = (event.metaKey || event.ctrlKey) && this.tool === 'select' ? [...plan.stations].reverse().find(
      /** 名称の表示位置付近からも移動対象を探す。@param item 駅 @returns 名称付近か */
      (item) => stationLabelAt(item, plan.division, at)
    ) : undefined;
    if (this.tool === 'select' && (station || labelStation)) {
      const target = station ?? labelStation!;
      this.selection = { kind: 'station', id: target.id };
      this.gesture = { mode: event.metaKey || event.ctrlKey ? 'station-label' : 'station-move', before, station: structuredClone(target), start: { x: Math.floor(at.x), y: Math.floor(at.y) }, last: start, fine: event.metaKey || event.ctrlKey || event.shiftKey };
      this.gesture.placement = createPlacementCheck(landscape(plan), target);
      (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); this.host.refresh(); return;
    }
    if (this.tool === 'room') {
      const seed = { x: Math.floor(at.x), y: Math.floor(at.y) }, found = detectRoom(plan, seed, false);
      if (!found) throw new Error('壁・塀で閉塞した領域をクリックしてください。');
      if (event.shiftKey) {
        const values = new Set(this.rooms.roomRegionPreview ?? []), remove = values.has(key(seed.x, seed.y));
        for (const value of found.cells) { if (remove) values.delete(value); else values.add(value); }
        this.rooms.roomRegionPreview = [...values];
      } else {
        if (!this.rooms.roomDraftId) this.rooms.roomDraftId = roomAt(plan, seed)?.id ?? null;
        this.rooms.roomRegionPreview = found.cells;
      }
      this.selection = null; this.host.refresh(); return;
    }
    if (this.tool === 'select' && (event.metaKey || event.ctrlKey) && event.shiftKey) {
      const registered = roomAt(plan, at);
      if (!registered) throw new Error('「部屋を設定」で登録した部屋の内側からドラッグしてください。');
      if (!roomMatches(plan, registered)) throw new Error('部屋の境界が変更されています。「部屋を設定」で再設定してください。');
      if (!this.rooms.selectedRoomIds().includes(registered.id)) this.selection={kind:'room',id:registered.id};
      this.rooms.resetRoomOperation();this.rooms.startRoomGroup(event,at);if(this.gesture)this.gesture.chooseRoomOperation=true;return;
    }
    if (this.tool === 'cut') {
      if (!wall) throw new Error('カットする壁・塀の交点をクリックしてください。');
      this.replacePlan(cutWall(plan, wall.id, Math.round(projectWall(wall, at, plan.division).offset)));
      this.selection = null; this.host.commit(before); return;
    }
    if (this.tool === 'select' && wall && (event.metaKey || event.ctrlKey)) {
      this.selection = { kind: 'wall', id: wall.id };
      this.gesture = { mode: 'move', before, start, last: start, fine: true, delta: { x: 0, y: 0 }, wall: structuredClone(wall) };
      (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); this.host.refresh(); return;
    }
    if (event.shiftKey && wall && (this.tool === 'select' || this.tool === 'wall' || this.tool === 'fence')) {
      const candidate = eraseWallSegment(plan, wall.id, projectWall(wall, at, plan.division).offset);
      const root=structuredClone(this.facility()!.floorplan!);this.setFloor(root,candidate.plan);syncWallLadders(root,before.facilities.find(this.matchesActive.bind(this))!.floorplan!);this.facility()!.floorplan=root;
      if(!await this.confirmLastConnectionRemoval(before))return;
      try{validateLevels(this.facility()!.floorplan!);}catch(error){this.host.replace(before);this.host.refresh();throw error;}
      if (!await this.confirmInvalidRooms(before)) return;
      this.selection = null; this.host.commit(before); return;
    }
    if (this.tool === 'select') {
      if (selected && 'parentId' in selected) {
        const parent = plan.walls.find(this.fixtureParent(selected))!, origin = position(parent.start, plan.division);
        for (const anchor of ['start', 'end'] as const) {
          const p = position(selected[anchor], plan.division);
          if (handleHit((origin.x + p.x - at.x) * gridPixels(this.host.scale(), plan.division), (origin.y + p.y - at.y) * gridPixels(this.host.scale(), plan.division), 'fixture')) {
            this.gesture = { mode: 'fixture-resize', before, start, last: start, fine: true, fixture: structuredClone(selected), anchor }; break;
          }
        }
      }
      if (!this.gesture) {
        const fixture = wall && this.fixtureAt(wall, at);
        this.selection = fixture ? { kind: 'fixture', id: fixture.id } : wall ? { kind: 'wall', id: wall.id } : this.floorAt(at) ?? selectTerrain(plan, at);
        if (this.selection?.kind === 'floor') { const start = { x: Math.floor(at.x), y: Math.floor(at.y) }; this.gesture = { mode: 'floor-move', floor: structuredClone(this.selection), before, start, last: start, fine: true }; }
        if (wall && !fixture) this.gesture = { mode: 'move', before, start, last: start, fine: true, delta: { x: 0, y: 0 }, wall: structuredClone(wall) };
      }
    } else if (this.tool === 'wall' || this.tool === 'fence') this.gesture = { mode: 'wall', before, start, last: start, fine: true, wall: { id: crypto.randomUUID(), kind: this.tool, start: point(start.x, start.y, plan.division), end: point(start.x, start.y, plan.division) } };
    else if (this.tool === 'door' || this.tool === 'window') {
      if (!wall || this.tool === 'window' && wall.kind !== 'wall') throw new Error(this.tool === 'window' ? '窓は壁の上に配置してください。' : '戸は壁・塀の上に配置してください。');
      const offset = Math.round(projectWall(wall, at, plan.division).offset);
      this.gesture = { mode: 'fixture', before, start, last: start, fine: true, offset, fixture: makeFixture(wall, plan.division, this.tool, offset, 0) };
    } else { this.gesture = { mode: 'paint', before, start: { x: Math.floor(at.x), y: Math.floor(at.y) }, last: { x: Math.floor(at.x), y: Math.floor(at.y) }, fine: false, erase: event.shiftKey }; this.stroke(this.gesture.start); }
    if (this.gesture) (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); this.host.refresh(this.gesture?.mode === 'paint' && this.partialBrush());
  }
  private readonly brushState: Parameters<typeof fillFloorplanBrush>[0];

  /** ブラシが使う現在の間取りと編集状態を渡す。@param なし @returns ブラシ操作の接続 */
  private createBrushContext(): Parameters<typeof fillFloorplanBrush>[0] {
    const editor = this;
    return {
      /** 施設IDを取得する。@param なし @returns 施設ID */
      get activeId() { return editor.activeId; },
      /** ブラシ幅を取得する。@param なし @returns ブラシ幅 */
      get brushSize() { return editor.brushSize; },
      /** 編集中の床を取得する。@param なし @returns 編集中の床 */
      get editingFloor() { return editor.editingFloor; },
      /** 編集中の名称範囲IDを取得する。@param なし @returns 編集中の名称範囲ID */
      get editingLabel() { return editor.editingLabel; },
      /** 編集中の設置物IDを取得する。@param なし @returns 編集中の設置物ID */
      get editingObject() { return editor.editingObject; },
      /** 編集中の駅IDを取得する。@param なし @returns 編集中の駅ID */
      get editingStation() { return editor.editingStation; },
      /** 消去対象を取得する。@param なし @returns 消去対象 */
      get eraseTargets() { return editor.eraseTargets; },
      /** 床材の選択セルを取得する。@param なし @returns 床材の選択セル */
      get floorEditCells() { return editor.floorEditCells; },
      /** 編集中の操作を取得する。@param なし @returns 編集中の操作 */
      get gesture() { return editor.gesture; },
      /** 現在のツールを取得する。@param なし @returns 現在のツール */
      get tool() { return editor.tool; },
      /** 名称範囲の一時セルを取得する。@param なし @returns セル集合 */
      get nameCells() { return editor.nameCells; },
      /** 名称範囲の一時セルを置き換える。@param value セル集合 @returns なし */
      set nameCells(value) { editor.nameCells = value; },
      /** ブラシ適用後の選択を保つ。@param value 選択状態 @returns なし */
      set selection(value: Selection) { editor.selection = value; },
      plan: this.plan.bind(this), facility: this.facility.bind(this), document: this.host.document.bind(this.host),
      replace: this.host.replace.bind(this.host), commit: this.host.commit.bind(this.host), refresh: this.host.refresh.bind(this.host),
      notify: this.host.notify.bind(this.host), objectById: this.objectById.bind(this), objectAt: this.objectAt.bind(this),
      stationById: this.stationById.bind(this), objectPlacementIssue: this.objectPlacementIssue.bind(this), floorAllowedAt: this.floorAllowedAt.bind(this),
    };
  }

  /** 同じブラシで閉じた範囲を一括で塗る。@param at 内側の分割セル @param preset ペンから渡すセル集合 @returns なし */
  fillBrush(at: Cell, preset?: CellKey[]): void { fillFloorplanBrush(this.brushState, at, preset); }

  /** 通常のブラシで局所更新を使うか判定する。@param なし @returns 局所更新を使うか */
  private partialBrush(): boolean { return usesLocalBrush(this.tool, this.eraseTargets); }

  /** ブラシの現在位置に塗りを適用する。@param at セル @returns なし */
  private stroke(at: Cell): void { applyFloorplanStroke(this.brushState, at); }
  /** ドラッグ中の接続IDを照合する。@param connection 接続 @returns 移動対象か */
  private matchesMovingConnection(connection: LevelConnection): boolean { return connection.id === this.gesture?.connection?.id; }
  /** ポインタ移動を壁プレビューまたはブラシへ反映する。@param event 移動 @returns なし */
  move(event: PointerEvent): void {
    if(this.structure.buildingReview)return;
    if(this.gesture?.mode==='building-label'){const g=this.gesture,at=this.at(event),plan=this.plan()!;g.buildingLabel!.label={x:Math.max(0,Math.min(plan.cols*plan.division,g.last.x+at.x-g.start.x)),y:Math.max(0,Math.min(plan.rows*plan.division,g.last.y+at.y-g.start.y))};this.host.refresh();return;}
    const at = this.at(event), plan = this.plan()!;
    const hover = this.objectAt(at) ?? this.stationAt(at); let hoverId = hover?.paletteId;
    if (!hover) hoverId = shapeAt(plan.labels ?? [], at, plan.division)?.paletteId;
    element('#map-canvas').title = hoverId ? paletteColor(this.host.document(), 'floorplan', hoverId).name : '';
    element('#map-canvas').style.cursor = this.rooms.choosingRoomAxis ? 'default' : event.altKey ? 'grab' : this.gesture?.mode === 'entrance' ? 'grabbing' : this.tool === 'select' && this.entranceAt(at) ? 'grab' : '';
    if (at.x >= 0 && at.y >= 0 && at.x < plan.cols * plan.division && at.y < plan.rows * plan.division) { const p = point(Math.floor(at.x), Math.floor(at.y), plan.division); element('#coordinates').textContent = `列${columnName(p.X)} · 行${p.Y + 1} / X=${p.X} SX=${p.SX} Y=${p.Y} SY=${p.SY}`; }
    if (this.rooms.choosingRoomAxis) {
      const g=this.gesture;
      if(g?.mode==='room-axis') {
        const dx=at.x-g.start.x,dy=at.y-g.start.y;
        if(Math.max(Math.abs(dx),Math.abs(dy))*gridPixels(this.host.scale(),plan.division)>=4) {
          const axis=Math.abs(dy)>=Math.abs(dx)?'x':'y';this.rooms.roomAxisDraft={axis,value:Math.round(g.start[axis])};
        }
      } else if(at.x>=0&&at.y>=0&&at.x<=plan.cols*plan.division&&at.y<=plan.rows*plan.division) {
        this.rooms.roomAxisDraft={axis:'x',value:Math.round(at.x)};
      }
      this.host.refresh();return;
    }
    if (!this.gesture) return; const g = this.gesture;
    if(g.mode==='structure-move') {g.delta={x:Math.round(at.x)-g.start.x,y:Math.round(at.y)-g.start.y};this.structure.structurePreview=placeStructure(g.before.facilities.find(this.matchesActive.bind(this))!.floorplan!,this.structure.structureSelection!,g.delta,this.structure.structureOperation==='コピー',true,this.structure.structureGroundMove);this.host.refresh();return;}

    if(g.mode==='connection-create'){this.updateConnectionDraft(at,g);this.host.refresh();return;}
    if (g.mode === 'room-label' && g.roomLabel) {
      const start = roomLabelPosition(g.roomLabel, plan.division), dx = at.x - g.start.x, dy = at.y - g.start.y;
      const x = Math.max(0, Math.min(plan.cols * plan.division - .001, start.x + dx)), y = Math.max(0, Math.min(plan.rows * plan.division - .001, start.y + dy));
      for (const room of plan.rooms) if (room.id === g.roomLabel.id) room.label = point(x, y, plan.division);
    }
    else if (g.floor) {
      const source = this.planFrom(g.before), delta = g.mode === 'floor-resize' ? at : { x: Math.floor(at.x) - g.start.x, y: Math.floor(at.y) - g.start.y };
      try {
        const candidate = editFloor(source, g.floor.cells, g.floor.material, delta, g.mode === 'floor-resize');
        plan.floors = candidate.floors; this.selection = { ...g.floor, cells: candidate.cells }; g.notice = undefined;
      } catch (error) { g.notice = (error as Error).message; }
    }
    else if (g.mode === 'name-range' || g.mode === 'stairs-range') { g.last = this.clampCell(at); }
    else if (g.label && (g.mode === 'name-resize' || g.mode === 'name-move' || g.mode === 'name-label')) { const label = this.selected(); if (label && 'label' in label && !('origin' in label)) { try { Object.assign(label, transformNameRange(g.label, g.mode === 'name-resize' ? 'resize' : g.mode === 'name-move' ? 'move' : 'label', this.clampCell(at), g.start, plan, 'floorplan')); g.notice = undefined; } catch (error) { g.notice = (error as Error).message; } } }
    else if (g.mode === 'connection-move') {
      const root = g.before.facilities.find(this.matchesActive.bind(this))!.floorplan!, original = root.connections!.find(this.matchesMovingConnection.bind(this))!;
      const snap = plan.division;
      g.connection!.origin = { x: original.origin.x + Math.round((at.x - g.start.x) / plan.division * snap) / snap, y: original.origin.y + Math.round((at.y - g.start.y) / plan.division * snap) / snap };
      if(original.kind==='ladder'){const d=layoutVector(original);if(d.x)g.connection!.origin.x=original.origin.x;else g.connection!.origin.y=original.origin.y;}
      try { moveConnection(root, original.id, g.connection!.origin); g.notice = undefined; } catch (error) { g.notice = (error as Error).message; }
    }
    else if (g.mode === 'entrance') { movePlanEntrance(plan, g.entranceId!, { x: at.x / plan.division, y: at.y / plan.division }); }
    else if (g.pillar) { this.movePillar(at, g); }
    else if (g.object) { this.moveObject(at, g); }
    else if (g.station) { this.moveStation(at, g); }
    else if (g.mode === 'room') {
      g.delta = { x: Math.round(at.x) - g.start.x, y: Math.round(at.y) - g.start.y };
      // 候補は開始時に作成し、描画時に移動量を適用する。確定時は全条件を再検証する。
    } else if (g.mode === 'paint') {
      const target = { x: Math.max(0, Math.min(plan.cols * plan.division - 1, Math.floor(at.x))), y: Math.max(0, Math.min(plan.rows * plan.division - 1, Math.floor(at.y))) }, dx = target.x - g.last.x, dy = target.y - g.last.y, count = Math.max(Math.abs(dx), Math.abs(dy));
      for (let i = 1; i <= count; i++) this.stroke({ x: Math.round(g.last.x + dx * i / count), y: Math.round(g.last.y + dy * i / count) }); g.last = target;
    } else if (g.mode === 'move') {
      const original = this.planFrom(g.before).walls.find(matchesMoving)!;
      /** 移動開始時の壁を照合する。@param wall 壁 @returns 対象か */
      function matchesMoving(wall: PlanWall): boolean { return wall.id === g.wall!.id; }
      const target = { x: Math.round(at.x) - g.start.x, y: Math.round(at.y) - g.start.y }, from = g.delta!, dx = target.x - from.x, dy = target.y - from.y, count = Math.max(Math.abs(dx), Math.abs(dy));
      g.notice = undefined;
      for (let i = 1; i <= count; i++) {
        const delta = { x: Math.round(from.x + dx * i / count), y: Math.round(from.y + dy * i / count) }, candidate = translateWall(original, delta, plan.division);
        if (parallelTooClose(candidate, plan.walls, plan.division)) { g.notice = '平行する壁・塀は中心線をサブガイド1セル以上離してください。'; break; }
        if (!lineInsideSite(candidate, plan.division, shapeMembership(plan.site))) { g.notice = '敷地外には移動できません。先に敷地を広げてください。'; break; }
        g.wall = candidate; g.delta = delta;
      }
    } else if (g.fixture) {
      const parent = plan.walls.find(this.fixtureParent(g.fixture))!, offset = Math.round(projectWall(parent, at, plan.division).offset), range = fixtureOffsets(g.fixture, plan.division);
      const a = g.mode === 'fixture' ? Math.min(g.offset!, offset) : g.anchor === 'start' ? Math.min(offset, range.end - 1) : range.start;
      const b = g.mode === 'fixture' ? Math.max(g.offset!, offset) : g.anchor === 'end' ? Math.max(offset, range.start + 1) : range.end;
      const next = makeFixture(parent, plan.division, g.fixture.kind, a, b - a);
      g.fixture.start = next.start; g.fixture.end = next.end;
    } else {
      const p = this.snap(at), initial = this.planFrom(g.before).walls.find(matchesWall);
      /** 編集開始時の壁を探す。@param wall 壁 @returns 一致 */
      function matchesWall(wall: PlanWall): boolean { return wall.id === g.wall?.id; }
      if (g.mode === 'resize' && initial) { const a = position(initial.start, plan.division), b = position(initial.end, plan.division); if (a.y === b.y) p.y = a.y; else p.x = a.x; }
      else if (Math.abs(p.x - g.start.x) >= Math.abs(p.y - g.start.y)) p.y = g.start.y; else p.x = g.start.x;
      const candidate = { ...g.wall!, [g.mode === 'resize' && g.anchor === 'start' ? 'start' : 'end']: point(p.x, p.y, plan.division) };
      if (wallLength(candidate, plan.division) && parallelTooClose(candidate, plan.walls, plan.division)) g.notice = '平行する壁・塀は中心線をサブガイド1セル以上離してください。';
      else { g.wall = candidate; g.last = p; g.notice = undefined; }
    }
    this.host.refresh(this.gesture?.mode === 'paint' && this.partialBrush());
  }
  /** 壁編集と建具の削除確認を確定する。@param event 終了 @returns 操作完了 */
  async up(event: PointerEvent): Promise<void> {
    if(this.structure.buildingReview)return;
    const pending = this.gesture, plan = this.plan(); if (!pending || !plan) return; const g = pending;
    if(g.mode==='building-label'){this.move(event);this.gesture=null;const canvas=element<HTMLCanvasElement>('#map-canvas');if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);this.host.commit(g.before);return;}
    if(g.mode==='structure-move') {
      this.move(event);this.gesture=null;const canvas=element<HTMLCanvasElement>('#map-canvas');if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);this.structure.structurePreview=null;
      if(!g.delta!.x&&!g.delta!.y&&!this.structure.structureGroundMove){this.host.refresh();return;}
      try{const root=g.before.facilities.find(this.matchesActive.bind(this))!.floorplan!,next=placeStructure(root,this.structure.structureSelection!,g.delta!,this.structure.structureOperation==='コピー',false,this.structure.structureGroundMove);if(this.structure.structureOperation==='コピー')for(const item of next.buildings??[])if(!(root.buildings??[]).some(/** 元の登録を照合する。@param old 元建物 @returns 同一か */old=>old.id===item.id))item.name=this.structure.structureCopyName;this.facility()!.floorplan=next;this.structure.clearStructure();this.host.commit(g.before);this.host.notify('構造を配置しました。');}catch(error){this.host.notify((error as Error).message,true);this.host.refresh();}return;
    }
    if(g.mode==='room-axis') {
      this.move(event);this.gesture=null;
      const canvas=element<HTMLCanvasElement>('#map-canvas');if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);
      const at=this.at(event),distance=Math.max(Math.abs(at.x-g.start.x),Math.abs(at.y-g.start.y))*gridPixels(this.host.scale(),plan.division);
      if(this.rooms.roomAxisDraft&&distance>=4){this.rooms.roomAxis=this.rooms.roomAxisDraft;this.rooms.roomAxisDraft=null;this.rooms.choosingRoomAxis=false;this.rooms.refreshRoomPreview();}
      this.host.refresh();return;
    }
    if(g.mode==='connection-create'){this.updateConnectionDraft(this.at(event),g);this.gesture=null;const canvas=element<HTMLCanvasElement>('#map-canvas');if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);this.host.refresh();return;}
    if (g.mode === 'connection-move') this.move(event);
    if (g.pillar) this.movePillar(this.at(event), g);
    if (g.mode === 'resize') this.move(event);
    if (g.mode === 'object-move') { this.moveObject(this.at(event), g); g.notice ??= this.objectPlacementIssue(plan, this.objectById(g.object!.id)!) ?? (objectOverlapsWall(plan, this.objectById(g.object!.id)!) ? '壁・塀と重なるため配置できません。' : undefined); }
    this.gesture = null; const canvas = element<HTMLCanvasElement>('#map-canvas'); canvas.style.cursor = ''; if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (g.pillar) { await this.finishPillar(g); return; }
    if (g.mode === 'paint' && this.tool === 'walkable') { if (g.notice) this.host.notify(g.notice, true); if (g.skipped) this.host.notify('敷地外は塗れません。先に敷地を広げてください。', true); this.host.commit(g.before, true); return; }
    if (g.floor && g.notice) { this.host.replace(g.before); this.selection = g.floor; this.host.refresh(); this.host.notify(g.notice, true); return; }
    if (g.mode === 'move' && !g.delta!.x && !g.delta!.y) { if (g.notice) this.host.notify(g.notice, true); this.host.refresh(); return; }
    if (g.object && g.notice) { this.host.replace(g.before); this.host.refresh(); this.host.notify(g.notice, true); return; }
    if (g.mode === 'name-move' && g.notice) { this.host.replace(g.before); this.host.refresh(); throw new Error(g.notice); }
    if (g.mode === 'stairs-range') { plan.stairs ??= {}; for (const at of rectangle(g.start, this.clampCell(this.at(event)))) paintStairs({ paint: plan.paint, stairs: plan.stairs }, at, element<HTMLSelectElement>('#stairs-direction').value === 'vertical' ? 'vertical' : 'horizontal'); this.host.commit(g.before); return; }
    if (g.mode === 'name-range') updateNameRangeCells(this.nameCells, rectangle(g.start, this.clampCell(this.at(event))), !!g.erase);
    if (g.mode === 'name-range' || g.mode === 'paint' && this.tool === 'name-brush') {
      if (this.editingLabel) {
        for (const label of plan.labels ?? []) if (label.id === this.editingLabel) {
          if (!applyNameRangeCells(label, this.nameCells, plan.division, 'floorplan')) this.host.notify('名称範囲をすべて消去することはできません。削除は対象の削除操作を使用してください。', true);
        }
        this.nameCells.clear(); this.host.commit(g.before, g.mode === 'paint' && this.partialBrush()); return;
      }
      this.host.refresh(); return;
    }
    if (g.mode === 'connection-move') {
      const root = this.facility()!.floorplan!, connection = g.connection!;
      try {
        let original: LevelConnection | undefined; for (const item of root.connections ?? []) if (item.id === connection.id) original = item;
        if (original?.origin.x === connection.origin.x && original.origin.y === connection.origin.y) { this.host.refresh(); return; }
        this.facility()!.floorplan = moveConnection(root, connection.id, connection.origin); this.host.commit(g.before);
      } catch (error) { this.host.refresh(); this.host.notify((error as Error).message, true); }
      return;
    }
    if (g.mode === 'room') { await this.rooms.placeRoom(g); return; }
    const stationIssue = g.notice && g.station ? g.notice : stationsError(landscape(plan)); if (stationIssue) { this.host.replace(g.before); this.host.refresh(); this.host.notify(stationIssue, true); return; }
    if (g.mode === 'move' && g.wall && (g.delta!.x || g.delta!.y) && crossesWall(g.wall, plan.walls, plan.division)) {
      this.host.replace(g.before); this.host.refresh(); this.host.notify('移動先で壁・塀を横切るため、移動を取り消しました。', true); return;
    }
    if (g.notice) this.host.notify(g.notice, true);
    const oldPlan = this.planFrom(g.before);
    if (g.wall && wallLength(g.wall, plan.division) && !lineInsideSite(g.wall, plan.division, shapeMembership(plan.site)) || g.mode === 'paint' && (this.tool === 'site-erase' || this.tool === 'erase' && (this.eraseTargets.has('site') || this.eraseTargets.has('excavation'))) && strandsConstruction(oldPlan, plan)) {
      this.host.replace(g.before); this.host.refresh(); this.host.notify('敷地外には建築できません。先に敷地を広げるか、消去範囲の床・建築を削除してください。', true); return;
    }
    if (g.mode === 'paint' && JSON.stringify(oldPlan.site) !== JSON.stringify(plan.site)) {
      try { refreshPlanEntrances(plan); }
      catch (error) { this.host.replace(g.before); this.host.refresh(); this.host.notify((error as Error).message, true); return; }
    }
    if (g.fixture) {
      const parent = plan.walls.find(this.fixtureParent(g.fixture))!, range = fixtureOffsets(g.fixture, plan.division);
      if (g.mode === 'fixture' && range.start === range.end) { this.host.refresh(); return; }
      try { this.validateFixture(parent, range.start, range.end - range.start, g.fixture.id); }
      catch (error) { this.host.replace(g.before); this.host.refresh(); this.host.notify((error as Error).message, true); return; }
      if (g.mode === 'fixture') {
        const presets = this.host.fixturePresets();
        if (presets) {
          const list = g.fixture.kind === 'door' ? presets.doors : presets.windows;
          const preset = list[0];
          g.fixture.configuration = structuredClone(preset.configuration); g.fixture.bodyState = 'closed';
          if (g.fixture.kind === 'window') { g.fixture.shutters = true; g.fixture.shutterState = 'open'; }
        }
      }
      plan.fixtures = plan.fixtures.filter(otherFixture);
      /** 編集中の建具を置換対象として除く。@param fixture 建具 @returns 他の建具か */
      function otherFixture(fixture: PlanFixture): boolean { return fixture.id !== g.fixture!.id; }
      plan.fixtures.push(g.fixture); this.selection = { kind: 'fixture', id: g.fixture.id };
    }
    if (g.skipped) this.host.notify('敷地外は塗れません。先に敷地を広げてください。', true);
    if (g.wall) {
      const length = wallLength(g.wall, plan.division), original = this.planFrom(g.before).walls.find(/** 元壁を探す。@param wall 壁 @returns 対象か */ wall => wall.id === g.wall!.id);
      const resized = original && g.mode === 'resize' ? resizeWallFixtures(original, g.wall, plan.fixtures, plan.division) : undefined;
      const removed = resized?.removed ?? plan.fixtures.filter(/** 新規線では建具を削除しない。@param fixture 建具 @returns 削除対象か */ fixture => fixture.parentId === g.wall!.id && !length);
      if (removed.length && length) {
        const values = await this.host.dialog.open('壁の編集で建具を削除', [], `${removed.length}個の建具が収まらなくなります。壁の編集と建具の削除を確定しますか？`, undefined, '編集を確定');
        if (!values) { this.host.replace(g.before); this.host.refresh(); return; }
      }
      plan.walls = plan.walls.filter(otherWall);
      /** 編集した壁を除く。@param w 壁 @returns 他の壁か */
      function otherWall(w: PlanWall): boolean { return w.id !== g.wall!.id; }
      plan.fixtures = resized?.kept ?? plan.fixtures.filter(keepFixture);
      /** 収まる建具を残す。@param f 建具 @returns 残すか */
      function keepFixture(f: PlanFixture): boolean { return !removed.includes(f); }
      if (length) { plan.walls.push(g.wall); this.selection = { kind: 'wall', id: g.wall.id }; } else this.selection = null;
    }
    const previousRoot=g.before.facilities.find(this.matchesActive.bind(this))!.floorplan!;let root=this.facility()!.floorplan!;
    let affectedRooms:ReadonlySet<string>|undefined;
    try {
      syncWallLadders(root,previousRoot);
      if(this.tool==='erase'){const kept=new Set<string>();for(const connection of root.connections??[])kept.add(connection.id);for(const connection of previousRoot.connections??[])if(!kept.has(connection.id))throw new Error('階段・梯子は消しゴムでは削除できません。選択して削除してください。');}
      if (!await this.confirmLastConnectionRemoval(g.before)) return;root=this.facility()!.floorplan!;
      if((g.wall||g.object)&&floorAt(root,floorNumber(plan))) {
        const change:ConstructionChange={walls:g.wall?[g.wall.id]:undefined,objects:g.object?[g.object.id]:undefined};
        affectedRooms=validateLocalConstruction(root,previousRoot,floorNumber(plan),change).rooms;
      } else { syncUpperSites(root);validateLevels(root); }
    } catch(error) {this.host.replace(g.before);this.host.refresh();this.host.notify((error as Error).message,true);return;}
    if (!await this.confirmInvalidRooms(g.before,affectedRooms)) return;
    this.host.commit(g.before, g.mode === 'paint' && this.partialBrush());
  }
  /** 中断されたドラッグを元へ戻す。@param なし @returns なし */
  cancel(): void { if(this.structure.buildingReview)this.structure.cancelBuildingReview();this.structure.pendingBuildingAnchor=null;this.structure.clearStructure();this.rooms.resetRoomOperation();this.rooms.roomDraftId = null; this.connectionPreview = null; if (this.gesture) this.host.replace(this.gesture.before); this.gesture = null; this.rooms.roomPreview = null; this.rooms.roomRegionPreview = null; }
  /** 右クリックで対象と削除操作を選ぶ。@param event 右クリック @returns なし */
  context(event: MouseEvent): void {
    if(this.structure.buildingReview){event.preventDefault();element('#context').hidden=true;return;}
    event.preventDefault(); const plan = this.plan(); if (!plan) return;
    const at = this.at(event), rect = element('#map-canvas').getBoundingClientRect(), menu = element('#context');
    const building=this.buildingNameAt(at);
    if(building){this.selection={kind:'building',id:building.id};this.rooms.resetRoomOperation();this.editingFloor=null;this.editingObject=null;this.editingStation=null;this.host.refresh();menu.replaceChildren();this.buildingNameControls(menu,building);menu.hidden=false;menu.style.left=`${Math.max(0,Math.min(event.clientX,window.innerWidth-menu.offsetWidth))}px`;menu.style.top=`${Math.max(0,Math.min(event.clientY,window.innerHeight-menu.offsetHeight))}px`;return;}

    if(this.tool==='structure'){menu.replaceChildren();if(this.structure.structureSelection)this.button(menu,'plan-delete','選択した構造を削除');menu.hidden=!this.structure.structureSelection;menu.style.left=`${event.clientX}px`;menu.style.top=`${event.clientY}px`;return;}

    if(this.rooms.roomMirror&&this.rooms.selectedRoomIds().length){
      if(this.gesture?.mode==='room-axis')this.gesture=null;
      this.rooms.roomAxis=null;this.rooms.roomAxisDraft=null;this.rooms.roomPreview=null;this.rooms.choosingRoomAxis=true;menu.hidden=true;this.host.refresh();return;
    }

    if (this.selection?.kind === 'multiple' && event.clientX - rect.left >= CANVAS_METRICS.rulerPx && event.clientY - rect.top >= CANVAS_METRICS.rulerPx) {
      menu.replaceChildren(); const fixtures = this.selectedFixtures();
      if (fixtures.length === this.selection.ids.length && fixtures.length && fixtures.every(/** 同種か確認する。@param item 建具 @returns 同種か */ item => item.kind === fixtures[0].kind && !!item.configuration)) { if (this.host.fixturePresets()) this.button(menu, 'plan-fixture-confirm', '建具を確認'); }
      else { this.button(menu, 'bulk-font', '文字サイズを統一'); this.button(menu, 'palette-select', 'パレットから色を選択'); }
      this.button(menu, 'plan-delete', '選択した対象を削除'); menu.hidden = false;
      menu.style.left = `${Math.max(0, Math.min(event.clientX, window.innerWidth - menu.offsetWidth))}px`; menu.style.top = `${Math.max(0, Math.min(event.clientY, window.innerHeight - menu.offsetHeight))}px`; return;
    }
    if (event.clientY - rect.top < CANVAS_METRICS.rulerPx && at.x >= 0 && at.x < plan.cols * plan.division) this.selection = selectLine(this.selection?.kind === 'line' ? this.selection : null, 'x', Math.floor(at.x / plan.division), event.shiftKey, true);
    else if (event.clientX - rect.left < CANVAS_METRICS.rulerPx && at.y >= 0 && at.y < plan.rows * plan.division) this.selection = selectLine(this.selection?.kind === 'line' ? this.selection : null, 'y', Math.floor(at.y / plan.division), event.shiftKey, true);
    else if (this.selection?.kind !== 'line' || !lineContainsCell(this.selection, at, plan.division)) { const wall = this.wallAt(at), fixture = wall && this.fixtureAt(wall, at), station = this.stationAt(at); const room = this.roomNameAt(at); this.selection = room ? { kind: 'room', id: room.id } : station ? { kind: 'station', id: station.id } : fixture ? { kind: 'fixture', id: fixture.id } : wall ? { kind: 'wall', id: wall.id } : this.floorAt(at) ?? selectTerrain(plan, at); }
    const label = shapeAt(plan.labels ?? [], at, plan.division); if (label && !this.wallAt(at) && !this.roomNameAt(at)) this.selection = { kind: 'label', id: label.id };
    const item = this.objectAt(at); if (item) this.selection = { kind: 'object', id: item.id };
    const connection = this.connectionAt(at); if (connection) this.selection = { kind: 'connection', id: connection.id };
    const pillar = pillarAt(plan, at); if (pillar) this.selection = { kind: 'pillar', id: pillar.id };
    this.host.refresh(); menu.replaceChildren(); if (!this.selection) return;
    if (this.selection.kind === 'object') { this.button(menu, 'plan-object-settings', '名称・色・文字方向・サイズ'); this.button(menu, 'plan-object-shape', 'ブラシで形状を変更'); }
    if (this.selection.kind === 'station') { this.button(menu, 'plan-station-name', '名称を設定'); this.button(menu, 'plan-station-font', 'フォントサイズ'); this.button(menu, 'plan-station-shape', 'ブラシで形状を変更'); }
    if (this.selection.kind === 'label') this.button(menu, 'plan-edit-range', '名称範囲を編集');
    if (this.selection.kind === 'floor') this.button(menu, 'plan-floor-shape', 'ブラシで形状を変更');
    if (this.selection.kind === 'object' || this.selection.kind === 'station' || this.selection.kind === 'pillar' || this.selection.kind === 'fixture') this.button(menu, 'copy', 'コピー');
    this.button(menu, 'plan-delete', '削除'); menu.hidden = false;
    menu.style.left = `${Math.max(0, Math.min(event.clientX, window.innerWidth - menu.offsetWidth))}px`; menu.style.top = `${Math.max(0, Math.min(event.clientY, window.innerHeight - menu.offsetHeight))}px`;
  }
  /** 設置物をIDで探す。@param id ID @returns 設置物 */
  private objectById(id: string): PlanObject | undefined { for (const item of this.plan()?.objects ?? []) if (item.id === id) return item; return undefined; }
  /** ポインタの下にある設置物を探す。@param at 分割座標 @returns 設置物 */
  private objectAt(at: Cell): PlanObject | undefined { const plan = this.plan()!; for (let i = plan.objects.length - 1; i >= 0; i--) if (objectContains(plan.objects[i], at, plan.division)) return plan.objects[i]; return undefined; }
  /** 名称・色・文字方向・矩形寸法を入力し、履歴も保存する。@param item 設置物 @param placing 初回配置か @returns 確定したか */
  private async objectSettings(item: PlanObject, placing = false): Promise<boolean> {
    const plan = this.plan()!, doc = this.host.document(), b = bounds(item.cells), fields: import('../../components/dialog.ts').Field[] = [
      { id: 'name', label: '名称', value: placing ? '' : item.name, suggestions: doc.objectNames[item.kind] },
      paletteField(doc, 'floorplan', item.paletteId),
      { id: 'writing', label: '文字方向', type: 'select', value: item.writing === 'vertical' ? '縦書き' : '横書き', options: ['横書き', '縦書き'] },
      { id: 'font', label: 'フォントサイズ（4〜72）', type: 'number', value: String(item.fontSize), min: MIN_FONT_SIZE.floorplan, max: 72 },
    ];
    if (rectangularName(item.cells)) fields.push({ id: 'width', label: '幅（m）', type: 'number', value: String(b.width / plan.division), min: 1 / plan.division, max: plan.cols, step: 1 / plan.division }, { id: 'height', label: '奥行き（m）', type: 'number', value: String(b.height / plan.division), min: 1 / plan.division, max: plan.rows, step: 1 / plan.division });
    const values = await this.host.dialog.open(`${OBJECT_NAMES[item.kind]}${placing ? 'を設置' : 'を編集'}`, fields, '使用済み名称は入力候補またはタグから選択できます。通行可能域では障害物になります。'); if (!values) return false;
    const candidate = structuredClone(item); candidate.name = values.name.trim(); if (!candidate.name) throw new Error('名称を入力してください。'); applyPalette(doc, 'floorplan', candidate, values.paletteId); candidate.writing = values.writing === '縦書き' ? 'vertical' : 'horizontal'; candidate.fontSize = Number(values.font);
    if (rectangularName(item.cells)) { const width = Number(values.width) * plan.division, height = Number(values.height) * plan.division; if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) throw new Error('サイズはサブガイドの刻みに合わせてください。'); Object.assign(candidate, resizeObjectAtWalls(plan, candidate, width, height)); if (placing) recenterObject(candidate, plan.division); else normalizeObject(candidate, plan.division); }
    if (placing) Object.assign(candidate, snapObject(plan, candidate, this.host.scale()));
    const issue = this.objectPlacementIssue(plan, candidate) ?? (objectOverlapsWall(plan, candidate) ? '壁・塀と重なるため配置できません。' : null); if (issue) throw new Error(issue);
    const before = structuredClone(doc); Object.assign(item, candidate); if (placing) plan.objects.push(item);
    if (!doc.objectNames[item.kind].includes(item.name)) doc.objectNames[item.kind].push(item.name);
    this.selection = { kind: 'object', id: item.id }; this.tool = 'select'; this.host.commit(before); return true;
  }
  /** 分割セルへ家具・景観を置き、近い壁表面へ吸着する。@param at 分割座標 @param kind 種類 @returns 完了 */
  private async placeObject(at: Cell, kind: ObjectKind): Promise<void> { const plan = this.plan()!, item = makeObject(kind, 0, 0, plan.division); item.origin = point(Math.floor(at.x), Math.floor(at.y), plan.division); Object.assign(item, snapObject(plan, item, this.host.scale())); const issue = this.objectPlacementIssue(plan, item) ?? (objectOverlapsWall(plan, item) ? '壁・塀と重なるため配置できません。' : null); if (issue) throw new Error(issue); await this.objectSettings(item, true); }
  /** 選択サイズのブラシで占有形状を追加・消去する。@param at 分割座標 @param finalize 名称も更新するか @returns なし */
  private objectStroke(at: Cell, finalize = true): void {
    const g = this.gesture!, item = this.objectById(g.object!.id)!, plan = this.plan()!, origin = position(item.origin, plan.division), cells = shapeStroke(item.cells, origin, at, plan.division, this.brushSize, !!g.erase, plan.cols, plan.rows);
    if (cells === item.cells) { g.notice = undefined; return; }
    const candidate = { ...item, cells }; g.notice = this.objectPlacementIssue(plan, candidate) ?? (objectOverlapsWall(plan, candidate) ? '壁・塀と重なるため配置できません。' : undefined); if (!g.notice) { item.cells = candidate.cells; if (finalize) normalizeObject(item, plan.division); }
  }
  /** 設置物の移動プレビュー・サイズ・名称位置・ブラシ形状を更新する。移動の配置条件は離した時に判定する。@param at 分割座標 @param g 操作 @returns なし */
  private moveObject(at: Cell, g: Gesture): void {
    const plan = this.plan()!, initial = g.object!, item = this.objectById(initial.id)!, target = { x: Math.floor(at.x), y: Math.floor(at.y) }, candidate = structuredClone(initial), origin = position(initial.origin, plan.division);
    if (g.mode === 'object-shape') { const previous = item.cells, dx = target.x - g.last.x, dy = target.y - g.last.y, count = Math.max(Math.abs(dx), Math.abs(dy)); for (let i = 1; i <= count; i++) this.objectStroke({ x: Math.round(g.last.x + dx * i / count), y: Math.round(g.last.y + dy * i / count) }, false); if (item.cells !== previous) normalizeObject(item, plan.division); g.last = target; return; }
    if (g.mode === 'object-move') { candidate.origin = point(Math.round(origin.x + at.x - g.start.x), Math.round(origin.y + at.y - g.start.y), plan.division); Object.assign(candidate, snapObject(plan, candidate, this.host.scale())); }
    else if (g.mode === 'object-resize') { const width = Math.max(1, Math.round(at.x - origin.x)), height = Math.max(1, Math.round(at.y - origin.y)); Object.assign(candidate, resizeObjectAtWalls(plan, candidate, width, height)); normalizeObject(candidate, plan.division); }
    else { const label = position(initial.label, plan.division); candidate.label = point(label.x + at.x - g.start.x, label.y + at.y - g.start.y, plan.division); }
    g.notice = g.mode === 'object-move' ? undefined : this.objectPlacementIssue(plan, candidate) ?? (objectOverlapsWall(plan, candidate) ? '壁・塀と重なるため配置できません。' : undefined);
    const label = objectLabelPosition(candidate, plan.division); if (!objectLabelInside(plan, label)) g.notice = '名称が描画領域外です。';
    if (g.mode === 'object-move' || !g.notice) Object.assign(item, candidate); g.last = target;
  }
  /** 駅をIDで探す。@param id ID @returns 駅 */
  private stationById(id: string): Facility { for (const station of this.plan()!.stations) if (station.id === id) return station; throw new Error('駅が見つかりません。'); }
  /** ポインタ位置にある駅を探す。@param at 分割座標 @returns 駅 */
  private stationAt(at: Cell): Facility | undefined { const plan = this.plan()!; return shapeAt(plan.stations, at, plan.division); }
  /** 共通の駅を基準セル単位で設置する。@param at 分割座標 @returns なし */
  private placeStation(at: Cell): void {
    const plan = this.plan()!, before = editSnapshot(this.host.document(), this.activeId!), station = addFacility(landscape(plan), Math.floor(at.x / plan.division), Math.floor(at.y / plan.division), 'station', 'floorplan');
    try { syncUpperSites(this.facility()!.floorplan!); validateLevels(this.facility()!.floorplan!); } catch (error) { this.host.replace(before); throw error; }
    this.selection = { kind: 'station', id: station.id }; this.editingStation = null; this.editingObject = null; this.tool = 'select'; this.host.commit(before);
  }
  /** パレットから駅をドロップする。@param event ドロップ @returns なし */
  async drop(event: DragEvent): Promise<void> { if(this.structure.buildingReview){event.preventDefault();return;} const kind = event.dataTransfer?.getData('text/plain'); if (kind === 'storymap:furniture' || kind === 'storymap:landscape') { await this.placeObject(this.at(event), kind.slice(9) as ObjectKind); return; } if (this.plan()?.level === '地下1階') return; if (event.dataTransfer?.getData('text/plain') !== 'storymap:station') return; const at = this.at(event), plan = this.plan()!; if (at.x >= 0 && at.y >= 0 && at.x < plan.cols * plan.division && at.y < plan.rows * plan.division) this.placeStation(at); }
  /** 選択サイズのブラシで駅の形状を追加・消去する。@param at ポインタ位置 @param finalize 名称と出入り口も更新するか @returns なし */
  private stationStroke(at: Cell, finalize = true): void {
    const g = this.gesture!, station = this.stationById(g.station!.id), plan = this.plan()!, origin = position(station.origin, plan.division), values = shapeStroke(station.cells, origin, at, plan.division, this.brushSize, g.fine, plan.cols, plan.rows);
    if (values === station.cells) { g.notice = undefined; return; }
    const candidate = { ...station, cells: values }; g.notice = g.placement!(candidate);
    if (!g.notice) { station.cells = candidate.cells; if (finalize) recenterFacility(station, plan.division); }
  }
  /** 駅の移動・形状・ラベルを更新する。@param at ポインタ位置 @param g 編集操作 @returns なし */
  private moveStation(at: Cell, g: Gesture): void {
    const plan = this.plan()!, initial = g.station!, station = this.stationById(initial.id), target = { x: Math.floor(at.x), y: Math.floor(at.y) };
    if (g.mode === 'station-shape') {
      const previous = station.cells, dx = target.x - g.last.x, dy = target.y - g.last.y, count = Math.max(Math.abs(dx), Math.abs(dy));
      for (let i = 1; i <= count; i++) this.stationStroke({ x: Math.round(g.last.x + dx * i / count), y: Math.round(g.last.y + dy * i / count) }, false);
      if (station.cells !== previous) recenterFacility(station, plan.division);
    } else if (g.mode === 'station-move') {
      const origin = position(initial.origin, plan.division), step = 1, x = Math.round((origin.x + target.x - g.start.x) / step) * step, y = Math.round((origin.y + target.y - g.start.y) / step) * step, candidate = { ...station, origin: point(x, y, plan.division) };
      g.notice = g.placement!(candidate);
      if (!g.notice) { station.origin = candidate.origin; const label = position(initial.label, plan.division); station.label = point(Math.max(0, Math.min(plan.cols * plan.division - 1, label.x + x - origin.x)), Math.max(0, Math.min(plan.rows * plan.division - 1, label.y + y - origin.y)), plan.division); }
    } else if (g.mode === 'station-resize') {
      const origin = position(initial.origin, plan.division), b = bounds(initial.cells), candidate = { ...station, cells: rectangle({ x: b.x, y: b.y }, { x: Math.max(b.x, target.x - origin.x), y: Math.max(b.y, target.y - origin.y) }) };
      g.notice = g.placement!(candidate); if (!g.notice) { station.cells = candidate.cells; recenterFacility(station, plan.division); }
    } else if (g.mode === 'station-label') {
      const label = position(initial.label, plan.division), x = label.x + target.x - g.start.x, y = label.y + target.y - g.start.y;
      if (x >= 0 && y >= 0 && x < plan.cols * plan.division && y < plan.rows * plan.division && stationLabelOverlaps(station, plan.division, {x,y})) station.label = point(x, y, plan.division);
    }
    g.last = target;
  }
  /** 柱の座標を半分割セル刻みに丸める。@param at 分割座標 @returns 丸めた座標 */
  private snapPillar(at: Cell): Cell { return { x: Math.round(at.x * 2) / 2, y: Math.round(at.y * 2) / 2 }; }
  /** 柱の矩形・移動・右下サイズ変更の候補を更新する。@param at 分割座標 @param g 操作状態 @returns なし */
  private movePillar(at: Cell, g: Gesture): void {
    const plan = this.plan()!, initial = g.originalPillar;
    if (!initial) g.pillar = rectangularPillar(g.start, this.snapPillar(at), plan.division, g.pillar!.id);
    else { const origin = position(initial.origin, plan.division); g.pillar = g.mode === 'pillar-resize' ? { ...initial, width: Math.max(.5, Math.round((at.x - origin.x) * 2) / 2), height: Math.max(.5, Math.round((at.y - origin.y) * 2) / 2) } : { ...initial, origin: point(origin.x + Math.round((at.x - g.start.x) * 2) / 2, origin.y + Math.round((at.y - g.start.y) * 2) / 2, plan.division) }; }
    g.notice = pillarPlacementError(plan, g.pillar) ?? undefined;
  }
  /** 柱の候補を検証して保存し、部屋の面積と履歴へ反映する。@param g 操作状態 @returns 完了 */
  private async finishPillar(g: Gesture): Promise<void> {
    const plan = this.plan()!, issue = pillarPlacementError(plan, g.pillar!);
    if (issue) { this.host.refresh(); this.host.notify(issue, true); return; }
    plan.pillars ??= []; const index = plan.pillars.findIndex(/** 編集元を探す。@param pillar 柱 @returns 同じ柱か */ pillar => pillar.id === g.pillar!.id); if (index < 0) plan.pillars.push(g.pillar!); else plan.pillars[index] = g.pillar!;
    try { validateLocalConstruction(this.facility()!.floorplan!,g.before.facilities.find(this.matchesActive.bind(this))!.floorplan!,floorNumber(plan),{pillars:[g.pillar!.id]}); } catch (error) { this.host.replace(g.before); this.host.refresh(); this.host.notify((error as Error).message, true); return; }
    if (!await this.confirmInvalidRooms(g.before)) return;
    this.selection = { kind: 'pillar', id: g.pillar!.id }; this.host.commit(g.before);
  }
}
