import { shiftComments } from '../../features/comments/grid.ts';
import { presetDisplayName } from '../../features/fixture-presets/model.ts';
import { eraseTrackCell } from '../../features/track/geometry.ts';
import { selectionLabel } from '../../components/selection-label.ts';
import { buildingNameHit } from '../../features/floorplan/building-render.ts';
import { buildingLabelCenter, disconnectedSelection, buildingAt, confirmedBuildingSelection, validateBuildingOverlap, detectBuilding, connectsBuilding, updateBuilding, type PlanBuilding } from '../../features/floorplan/buildings.ts';
import { validateLocalConstruction, type ConstructionChange } from '../../features/floorplan/local-validation.ts';
import { adjacentRoomCopyLevels, copyRoomsToLevel } from '../../features/floorplan/room-level-copy.ts';
import { StructureTools } from '../../features/floorplan/structure-tools.ts';
import { selectStructure, type StructureSelection } from '../../features/floorplan/structure-selection.ts';
import { deleteBuildingLevel, placeStructure, deleteStructure } from '../../features/floorplan/structure-edit.ts';
import { roomGroupContents, placeRoomGroup, type MirrorAxis } from '../../features/floorplan/room-group.ts';
import { centeredConnectionOrigin } from '../../features/floorplan/connection-placement.ts';
import { layoutLevelCells, layoutVector, syncWallLadders } from '../../features/floorplan/connection-layout.ts';
import { resizeWallFixtures } from '../../features/floorplan/wall-resize.ts';
import { PillarTools } from '../../features/floorplan/pillar-tools.ts';
import { pillarAt, pillarBounds, pillarCells, pillarPlacementError, pillarOverlapsFixtures, rectangularPillar, type PlanPillar } from '../../features/floorplan/pillars.ts';
import { snapObject } from '../../features/placed-assets/object-snap.ts';
import { CANVAS_METRICS, scaledPixels, fontGridSize, canvasToGrid, gridPixels, wallMetrics, pixelsToGrid, entranceMetrics, handleHit } from '../../features/canvas/metrics.ts';
import { objectLabelInside, objectOverlapsWall, resizeObjectAtWalls } from '../../features/placed-assets/object-wall-snap.ts';
import { roomLabelPosition } from '../../features/floorplan/room-label.ts';
import { editFloor } from '../../features/floorplan/floor-edit.ts';
import { floorplanFill } from '../../features/brush/fill.ts';
import { selectLine, lineRange, lineContainsCell, lineSelectionText, type LineSelection } from '../../features/canvas/line-selection.ts';
import { isBrushReplay } from '../../features/brush/replay.ts';
import { PAINTS } from '../../models/map.ts';
import { selectTerrain, type TerrainSelection } from '../../features/brush/terrain-selection.ts';
import { formatShapeMeasurements } from '../../features/canvas/area.ts';
import { stationLabelAt, stationLabelOverlaps } from '../../features/placed-assets/station-label.ts';
import { subtitleField } from '../../features/labels/subtitle.ts';
import { DEFAULT_FONT_SIZE, MIN_FONT_SIZE, SUBTITLE_SCALE } from '../../features/labels/defaults.ts';
import { editSnapshot } from '../../features/history/edit-snapshot.ts';
import { shapeAt, shapeMembership } from '../../features/canvas/shape-index.ts';
import { enclosedFill, fillBoundary, filledShape } from '../../features/brush/fill.ts';
import { applyPalette, paletteField, paletteColor } from '../../features/palette/palette.ts';
import { floorplanSite, invalidateFloorplanBrush } from '../../features/floorplan/render-cache.ts';
import { applyNameRangeCells, editNameRange, editNameRangeFont, nameRangeCenter, transformNameRange, updateNameRangeCells } from '../../features/labels/editor.ts';
import { rectangularName } from '../../features/labels/resize.ts';
import { writingField, selectedWriting } from '../../features/labels/writing.ts';
import { shapeStroke } from '../../features/brush/shape.ts';
import { exceedsSiteLimit, SITE_LIMIT_MESSAGE } from '../../features/floorplan/site-limits.ts';
import { PLAN_INITIAL_SIZE, PLAN_MAX_SIZE, PLAN_SITE_MARGIN } from '../../features/floorplan/limits.ts';
import { OBJECT_NAMES, makeObject, objectCells, objectBounds, objectContains, objectLabelPosition, normalizeObject, objectPlacementError, recenterObject, type ObjectKind, type PlanObject } from '../../features/placed-assets/objects.ts';
import { supportsWalkable, addWalkable } from '../../features/floorplan/walkability.ts';
import { MAX_FLOOR, floorAt, floorNumber, floorConnections, connectionLevels, unreachableUpperFloors, syncUpperSites } from '../../features/floorplan/floors.ts';
import { formatRoomArea } from '../../features/floorplan/room-area.ts';
import { type FloorplanReference } from '../../features/floorplan/level-reference.ts';
import { canPlaceConnection, moveConnection, connectionCells, initialExcavation, basementExitCells, installConnection, removeConnection, deleteUpperFloor, validateLevels } from '../../features/floorplan/levels.ts';
import type { LevelConnection } from '../../features/floorplan/model.ts';
import { inheritPlanEntrances, refreshPlanEntrances, movePlanEntrance } from '../../features/floorplan/entrances.ts';
import { fixtureInspector } from '../../features/floorplan/fixture-inspector.ts';
import { FixtureConfirmation } from '../../features/fixture-presets/confirmation.ts';
import type { FixtureMaterialId } from '../../features/floorplan/materials.ts';
import { VIEW_MARGIN } from '../../features/canvas/viewport.ts';
import type { EraseTarget } from '../../components/eraser-controls.ts';
import { terrainPalette, railwayPalette, placementPalette } from '../../components/environment-tools.ts';
import { paintStairs } from '../../features/brush/stairs.ts';
import { eraseEnvironment, isEnvironmentTool, paintEnvironment, type EnvironmentTool } from '../../features/brush/environment.ts';
import { eraseTrackPoint, stationsError, placementError, createPlacementCheck, type PlacementCheck } from '../../features/brush/tracks.ts';
import { addFacility, facilityCells, recenterFacility } from '../../features/map/document.ts';
import { landscape } from '../../features/floorplan/environment.ts';
import { detectRoom, registerRoomCells, selectRoomCells, roomAt, roomMatches } from '../../features/floorplan/rooms.ts';
import { connectWalls } from '../../features/floorplan/connect.ts';
import { FIXTURE_MATERIALS, validateFixtureSettings } from '../../features/floorplan/materials.ts';
import { crossesWall, parallelTooClose, translateWall } from '../../features/floorplan/walls.ts';
import { cutWall, eraseWallSegment, eraseWallsInCells } from '../../features/floorplan/erase.ts';
import { lineInsideSite, strandsConstruction } from '../../features/floorplan/site.ts';
import { InputDialog } from '../../components/dialog.ts';
import type { Cell, CellKey, NameRange, Edge, Facility, MapDocument } from '../../models/map.ts';
import { cell, bounds, center, columnName, key, point, position, rectangle } from '../../utils/grid.ts';
import { addPlanEdge, createFloorplan, deletePlanLines, fixtureOffsets, makeFixture, projectWall, wallLength } from '../../features/floorplan/document.ts';
import { FLOOR_MATERIALS, type FloorMaterial, type Floorplan, type PlanFixture, type PlanRoom, type PlanWall } from '../../features/floorplan/model.ts';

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

interface BuildingReview { root:Floorplan; buildingId:string; name:string; candidate:StructureSelection; merged: {id:string;name:string}[]; previousLevel:Floorplan['level'] }

export const PLAN_PALETTE = `<div class="section"><h3>操作</h3><button class="tool" data-plan-tool="select">選択・編集</button><button class="tool" data-plan-tool="erase">消しゴム</button><button class="tool" data-plan-tool="room">部屋を設定</button><button class="tool" data-plan-tool="cut">カット</button><button class="tool" data-action="measure">計測</button><button class="side-action" data-action="plan-connect">塀・壁を接続</button><p class="hint">選択・編集で壁・塀の本体をドラッグすると建具ごと分割セル単位で移動。部屋名は必須。部屋名の文字をクリックして部屋を選択し、文字以外の床材をクリックして床材を選択。「部屋を設定」でクリックして範囲を選択、Shift＋クリックで閉塞空間を追加・除外し、右ペインで登録。選択ツールの長押しで「構造を選択」。壁・床材から階層をまたぐ接続構造を選べます。Shift＋部屋名クリックで複数選択。右ペインの「コピーと移動」から操作と鏡面を指定し、選択中の部屋名をドラッグ。鏡面では基準線を上下・左右にドラッグして選び、反転候補をドラッグ。カットは交点をクリックして2本に分割。</p></div>
<div class="section"><h3>敷地</h3><button class="tool" data-plan-tool="site">敷地を塗る</button><p class="hint">床・建築は敷地内に配置。必要に応じて先に敷地を広げます。</p></div>
<div class="section"><h3>設置物</h3><button class="tool" data-plan-tool="furniture" draggable="true" id="plan-furniture-palette">家具</button><button class="tool" data-plan-tool="landscape" draggable="true" id="plan-landscape-palette">景観</button><p class="hint">家具は床材の上、景観は1階の敷地内の屋外（水域以外）へ配置。選択後にサイズ・色・名称・文字方向を設定。形状はブラシでも編集できます。</p></div>
<div class="section"><h3>床</h3>${Object.entries(FLOOR_MATERIALS).map(floorButton).join('')}</div>
<div class="section"><h3>通行</h3><button class="tool" data-plan-tool="walkable">通行可能域を設定</button><p class="hint">1階は敷地内、地下は掘削済みの範囲、上層は床材がある場所に設定。選択中だけ色で表示。壁・塀は越えず、戸・門の開口で接続します。</p></div>
<div class="section"><h3>建築</h3><button class="tool" data-plan-tool="wall">壁を描く</button><button class="tool" data-plan-tool="fence">塀を描く</button><p class="hint">ドラッグで水平・垂直に描画。連続する同種の線は「塀・壁を接続」でまとめられます。選択した線の両端アンカーで長さを変更。Shift＋クリックでサブガイド1区間を削除。</p></div>
<div class="section"><h3>階層</h3><button class="tool" data-plan-tool="level-stairs">階段を置く</button><button class="tool" data-plan-tool="ladder">梯子を置く</button><button class="tool" data-plan-tool="dig">掘る</button><button class="tool" data-plan-tool="fill">埋める</button></div>
<div class="section"><h3>建具</h3><button class="tool" data-plan-tool="door">戸を置く</button><button class="tool" data-plan-tool="window">窓を置く</button><p class="hint">戸は壁・塀、窓は壁の上で始点から終点へドラッグ。標準設定で設置し、選択後に右ペインで種類や高さを変更できます。</p></div>
<div class="section"><h3>名称範囲</h3><button class="tool" data-plan-tool="name">四角形で範囲選択</button><button class="tool" data-plan-tool="name-brush">ブラシで範囲を追加</button><button class="side-action" data-action="plan-make-name">範囲に名称を設定</button><button class="side-action" data-action="plan-clear-range">範囲選択をクリア</button></div>
<div class="section"><h3>段差</h3><button class="tool" data-plan-tool="stairs">段差を上塗り</button></div>${terrainPalette('plan-tool')}${railwayPalette('plan-tool')}${placementPalette('plan-tool', 'plan-')}`;
/** 床ブラシのボタンを作る。@param entry 床の種類と表示 @returns ボタンHTML */
function floorButton([kind, info]: [string, { name: string; color: string }]): string { return `<button class="tool" data-plan-tool="floor-${kind}"><span class="swatch" style="background:${info.color}"></span>${info.name}</button>`; }
/** 画面要素を取得する。@param selector セレクタ @returns 要素 */
function element<T extends HTMLElement>(selector: string): T { return document.querySelector<T>(selector)!; }

export class FloorplanEditor {
  activeId: string | null = null;
  tool: PlanTool = 'select';
  activeLevel: Floorplan['level'] = '1階';
  private fixturePresetIds: Record<'door' | 'window', string> = { door: 'default-door', window: 'default-window' };
  private fixtureConfirmation = new FixtureConfirmation();
  private newWindowShutters = true;
  showAdjacentWalls = true;
  connectionTravel: 'up' | 'down' = 'down';
  nameCells = new Set<CellKey>();
  private editingLabel: string | null = null;
  connectionPreview: LevelConnection | null = null;
  private pillarTools?: PillarTools;
  private structureTools?: StructureTools;
  structureSelection: StructureSelection | null = null;
  structureConfirmation: StructureSelection | null = null;
  buildingReview:BuildingReview|null=null;
  structurePreview: Floorplan | null = null;
  private structureRoot: Floorplan | null = null;
  private structureBuildingId: string | null = null;
  private structureGroundMove = false;
  private structureCopyName = '';
  private pendingBuildingAnchor: string | null = null;
  showBuildingNames = false;
  private structureOperation: '移動' | 'コピー' = '移動';
  /** 構造の選択と配置待ちを解除する。@param なし @returns なし */
  private clearStructure(): void { this.structureSelection=null;this.structureConfirmation=null;this.structureBuildingId=null;this.structureGroundMove=false;this.structurePreview=null;this.structureRoot=null;if(this.selection?.kind==='structure')this.selection=null; }
  /** 接続構造と登録済み建物を選び、確認した範囲に操作する。@param at クリック位置 @returns 完了 */
  private async chooseStructure(at:Cell):Promise<void>{try{await this.chooseStructureAction(at);}catch(error){this.clearStructure();this.host.refresh();throw error;}}
  /** 構造の選択と確認ダイアログを実行する。@param at 選択地点 @returns 完了 */
  private async chooseStructureAction(at:Cell):Promise<void>{
    const root=this.facility()!.floorplan!,level=floorNumber(this.plan()!),wall=this.wallAt(at),pillar=pillarAt(this.plan()!,at);
    let direct=buildingAt(root,level,at,wall?.id);
    if(!direct&&!this.pendingBuildingAnchor){const ctx=element<HTMLCanvasElement>('#map-canvas').getContext('2d')!;for(const item of root.buildings??[]){const part=item.selection.levels[level];if(part&&(part.floors.length||part.walls.length||part.site.length||part.pillars.length)&&buildingNameHit(ctx,item,at,root.division,this.host.scale())){direct=item;break;}}}
    const detected=direct&&!this.pendingBuildingAnchor?direct.selection:selectStructure(root,level,at,wall?.id,pillar?.id);

    if(!detected){this.clearStructure();this.host.refresh();this.host.notify('壁・床材・柱または地下の掘削範囲を選択してください。');return;}
    if(this.pendingBuildingAnchor){
      if(level!==1){this.host.notify('1階で基準位置を選択してください。',true);return;}
      const next=structuredClone(root),building=next.buildings?.find(/** 基準を変更する建物を探す。@param item 建物 @returns 一致か */item=>item.id===this.pendingBuildingAnchor);
      if(!building)return;building.anchor={...at};building.anchorWallId=wall?.id;building.needsReview=true;
      const before=editSnapshot(this.host.document(),this.activeId!);this.facility()!.floorplan=next;this.pendingBuildingAnchor=null;this.host.commit(before);this.host.notify('基準位置を変更しました。構造を選択して範囲を更新してください。');return;
    }
    let building=direct;
    if(!building){const candidates:PlanBuilding[]=[];for(const item of root.buildings??[])if(connectsBuilding(detected,item))candidates.push(item);
      if(candidates.length===1)building=candidates[0];
      else if(candidates.length>1){const answer=await this.host.dialog.open('接続している建物を選択',[{id:'building',label:'建物',type:'select',value:`1: ${candidates[0].name}`,options:candidates.map(/** 名称付きの候補を返す。@param item 建物 @param index 候補番号 @returns 表示選択肢 */(item,index)=>`${index+1}: ${item.name}`)}]);if(!answer)return;building=candidates[Number(answer.building.split(':')[0])-1];}
    }
    this.structureSelection=building?structuredClone(building.selection):detected;this.structureBuildingId=building?.id??null;this.structureRoot=root;this.selection={kind:'structure'};this.host.refresh();
    const options=building?['移動','コピー','削除',...(level>1?['この階の構造を削除']:[]),'範囲を更新','名称を編集','基準を選び直す']:level===1?['登録','削除']:['削除','1階へ移動'];
    const action=await this.host.dialog.open(building?`建物「${building.name}」`:'未登録の構造',[{id:'operation',label:'操作',type:'select',value:building?(building.needsReview?'範囲を更新':'移動'):level===1?'登録':'削除',options}],(building?.needsReview?'範囲の確認が必要です。移動・コピー・削除の前に範囲を更新してください。\n':'')+'階段・梯子でつながる地下・上層構造も対象です。画面の範囲を確認して操作を選んでください。',undefined,'操作を開始');
    if(!action){this.clearStructure();this.host.refresh();return;}
    if(action.operation==='基準を選び直す'&&building){this.pendingBuildingAnchor=building.id;this.activeLevel='1階';this.clearStructure();this.host.refresh();this.host.notify('1階の壁・床材・柱をクリックして基準位置を選択してください。');return;}
    if(action.operation==='登録'||action.operation==='名称を編集'){
      const values=await this.host.dialog.open(building?'建物名を編集':'建物を登録',[{id:'name',label:'建物名',type:'text',value:building?.name??''},{id:'subtitle',label:'補足',required:false,type:'text',value:building?.subtitle??''},{id:'fontSize',label:'文字サイズ',type:'number',value:String(building?.fontSize??DEFAULT_FONT_SIZE.floorplan),min:4,max:72}]);
      if(!values){this.clearStructure();this.host.refresh();return;}if(!values.name.trim()||values.name.trim().length>300)throw new Error('建物名を1〜300文字で入力してください。');
      const size=Number(values.fontSize);if(!Number.isFinite(size)||size<4||size>72)throw new Error('文字サイズは4〜72で指定してください。');
      if(!building)validateBuildingOverlap(root,detected);
      const before=editSnapshot(this.host.document(),this.activeId!);
      if(building){building.name=values.name.trim();building.subtitle=values.subtitle;building.fontSize=size;}
      else{root.buildings??=[];root.buildings.push({id:crypto.randomUUID(),name:values.name.trim(),subtitle:values.subtitle,anchor:{...at},...(wall?{anchorWallId:wall.id}:{}),selection:detected,needsReview:false,fontSize:size,label:buildingLabelCenter(root,detected)});}
      this.clearStructure();this.host.commit(before);return;
    }
    if(building&&action.operation==='範囲を更新'){
      const candidate=detectBuilding(root,building),merged:{id:string;name:string}[]=[];
      for(const other of root.buildings??[])if(other.id!==building.id&&connectsBuilding(candidate,other))merged.push({id:other.id,name:other.name});
      this.clearStructure();this.structureTools?.close();this.pillarTools?.close();
      this.buildingReview={root,buildingId:building.id,name:building.name,candidate,merged,previousLevel:this.activeLevel};this.structureConfirmation=candidate;
      element<HTMLCanvasElement>('#map-canvas').focus();this.host.refresh();element('.inspector').scrollTop=0;this.host.notify('建物確認モード：各階の範囲を確認してください。Escapeでキャンセルできます。');return;
    }
    if(building?.needsReview){this.clearStructure();this.host.refresh();this.host.notify('範囲が確定できません。建物の範囲を更新してください。',true);return;}
    if(building)this.structureSelection=confirmedBuildingSelection(building);
    if(action.operation==='この階の構造を削除'&&building){
      const next=deleteBuildingLevel(root,building.id,level);this.structureSelection={levels:{[level]:building.selection.levels[level]},connections:[],count:building.selection.count};this.host.refresh();
      const answer=await this.host.dialog.open('建物の上層を削除',[],`建物「${building.name}」の${level}階の構造を削除します。他の建物の構造は残ります。`,undefined,'この階の構造を削除');
      if(!answer){this.clearStructure();this.host.refresh();return;}const before=editSnapshot(this.host.document(),this.activeId!);this.facility()!.floorplan=next;this.clearStructure();if(!floorAt(next,level))this.activeLevel='1階';this.host.commit(before);return;
    }
    if(action.operation==='削除'){await this.remove();this.clearStructure();this.host.refresh();return;}
    if(action.operation==='コピー'){
      const values=await this.host.dialog.open('建物のコピー',[{id:'name',label:'コピー先の建物名',type:'text',value:`${building!.name}（コピー）`}]);if(!values){this.clearStructure();this.host.refresh();return;}if(!values.name.trim())throw new Error('建物名を入力してください。');this.structureCopyName=values.name.trim();
    }
    this.structureOperation=action.operation==='コピー'?'コピー':'移動';this.structureGroundMove=action.operation==='1階へ移動';
    if(this.structureGroundMove){this.activeLevel='1階';this.structurePreview=placeStructure(root,this.structureSelection!,{x:0,y:0},false,true,true);}
    this.host.refresh();this.host.notify('選択範囲をドラッグして配置してください。');
  }
  /** 建物確認モードを取消し、元の階へ戻す。@param なし @returns なし */
  cancelBuildingReview():void{
    const review=this.buildingReview;if(!review)return;this.buildingReview=null;this.clearStructure();this.selection=null;
    if(floorAt(this.facility()!.floorplan!,floorNumber({level:review.previousLevel})))this.activeLevel=review.previousLevel;
    this.host.refresh();
  }
  /** 範囲候補の有無を判定する。@param part 階ごとの構造範囲 @returns 構造を含むか */
  private hasReviewRange(part:StructureSelection['levels'][number]|undefined):boolean{return !!part&&(part.floors.length+part.walls.length+part.pillars.length+part.site.length+part.objects.length+part.rooms.length+part.labels.length)>0;}
  /** 各階を確認できる専用パネルを表示する。@param actions 操作欄 @param info 説明欄 @returns なし */
  private buildingReviewControls(actions:HTMLElement,info:HTMLElement):void{
    const review=this.buildingReview!,part=review.candidate.levels[floorNumber(this.plan()!)];
    info.textContent=`建物「${review.name}」の範囲を確認中\n1階の基準位置から再検出した候補です。\n緑：更新後の候補／色付き：現在の登録範囲\n各階を切り替えて確認してください。\n現在の階：${this.activeLevel}${this.hasReviewRange(part)?` · 床材${part.floors.length}セル／壁${part.walls.length}本`:'（範囲なし）'}\n確認中は編集できません。Escapeでキャンセル。`;info.style.whiteSpace='pre-line';
    const panel=document.createElement('section');panel.setAttribute('aria-label','建物確認モード');actions.append(panel);
    for(let level=MAX_FLOOR;level>=0;level--){const floor=floorAt(review.root,level);if(!floor)continue;this.button(panel,level===0?'plan-level-b1':`plan-level-${level}`,`${floor.level}${this.hasReviewRange(review.candidate.levels[level])?'':'（範囲なし）'}`);const button=panel.lastElementChild as HTMLButtonElement;button.setAttribute('aria-pressed',String(floor.level===this.activeLevel));button.classList.toggle('active',floor.level===this.activeLevel);}
    const note=document.createElement('p');note.className='hint';note.textContent=review.merged.length?`接続先：${review.merged.map(/** 併合候補の名称を示す。@param item 建物 @returns 名称 */item=>`「${item.name}」`).join('、')}。併合せず接続を解消する場合はキャンセルしてください。`:'切り離された構造は未登録として残ります。';panel.append(note);
    this.button(panel,'plan-building-review-cancel','キャンセル（Escape）');this.button(panel,'plan-building-review-confirm',review.merged.length?'併合して更新':'この範囲で更新');
  }
  /** 確認した候補範囲を一度の履歴として確定する。@param なし @returns 完了 */
  private async confirmBuildingReview():Promise<void>{
    const review=this.buildingReview;if(!review)return;
    if(this.facility()?.floorplan!==review.root){this.cancelBuildingReview();throw new Error('間取りが変更されたため、もう一度範囲を確認してください。');}
    if(review.merged.length){const answer=await this.host.dialog.open('建物を併合',[],`建物「${review.name}」に${review.merged.map(/** 併合相手を説明する。@param item 建物 @returns 名称 */item=>`「${item.name}」`).join('、')}を併合します。接続先の建物は独立管理されなくなり、名称と補足が失われます。`,undefined,'併合する');if(!answer)return;}
    const before=editSnapshot(this.host.document(),this.activeId!);updateBuilding(review.root,review.buildingId,review.merged.map(/** 承認されたIDを得る。@param item 建物 @returns ID */item=>item.id),review.candidate);
    this.buildingReview=null;this.clearStructure();this.selection=null;this.host.commit(before);this.host.notify('建物の範囲を更新しました。');
  }
  /** 選択済み構造のクリック位置を確認する。@param at 位置 @returns 構造内か */
  private structureContains(at:Cell):boolean {
    const plan=this.plan()!,selected=this.structureSelection?.levels[this.structureGroundMove?this.structureLowestLevel():floorNumber(plan)];if(!selected)return false;
    const value=key(Math.floor(at.x),Math.floor(at.y)),wall=this.wallAt(at);if(selected.floors.includes(value)||selected.site.includes(value)||wall&&selected.walls.includes(wall.id))return true;
    if(this.structureGroundMove){const source=floorAt(this.facility()!.floorplan!,this.structureLowestLevel());for(const item of source?.walls??[])if(selected.walls.includes(item.id)&&projectWall(item,at,plan.division).distance<.5)return true;}
    for(const item of plan.objects)if(selected.objects.includes(item.id)&&objectContains(item,at,plan.division))return true;
    for(const room of plan.rooms)if(selected.rooms.includes(room.id)&&room.cells.includes(value))return true;return false;
  }

  /** 未登録構造の最下階を得る。@param なし @returns 階番号 */
  private structureLowestLevel():number{const levels:number[]=[];for(const [level,part]of Object.entries(this.structureSelection?.levels??{}))if(part.floors.length||part.walls.length||part.site.length||part.pillars.length)levels.push(Number(level));return Math.min(...levels);}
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
  roomPreview: Floorplan | null = null;
  roomOperation: '移動' | 'コピー' = '移動';
  roomMirror = false;
  private roomOperationIds: string[] = [];
  roomAxis: MirrorAxis | null = null;
  choosingRoomAxis = false;
  roomAxisDraft: MirrorAxis | null = null;
  /** 部屋の操作待ち状態を終了し、次の選択へ持ち越さない。@param なし @returns なし */
  private resetRoomOperation(): void {
    this.roomOperation = '移動'; this.roomMirror = false; this.roomOperationIds = [];
    this.roomAxis = null; this.roomAxisDraft = null; this.choosingRoomAxis = false; this.roomPreview = null;
  }
  /** 選択中の部屋IDを取得する。@param なし @returns ID一覧 */
  selectedRoomIds(): string[] { return this.selection?.kind === 'rooms' ? this.selection.ids : this.selection?.kind === 'room' ? [this.selection.id] : []; }
  /** 部屋群の反転プレビューを更新する。@param なし @returns なし */
  private refreshRoomPreview(): void {
    try { this.roomPreview = this.roomMirror && this.roomAxis && this.selectedRoomIds().length ? roomGroupContents(this.plan()!, this.selectedRoomIds(), {x:0,y:0}, this.roomAxis, this.roomOperation === 'コピー', true).moving : null; }
    catch(error) {this.roomPreview=null;this.host.notify((error as Error).message,true);}
  }
  /** 他階と接続する部屋の一括配置を拒否する。@param なし @returns なし */
  private validateRoomConnections(): void {
    const selectedCells=new Set<CellKey>();for(const room of this.plan()!.rooms)if(this.selectedRoomIds().includes(room.id))for(const value of room.cells)selectedCells.add(value);
    for(const connection of this.connections())if(layoutLevelCells(connection,floorNumber(this.plan()!),this.plan()!.division).some(/** 接続が選択範囲に触れるか調べる。@param value セル @returns 接触か */ value=>selectedCells.has(value)))throw new Error('階段・梯子を含む部屋群は移動・コピーできません。');
  }
  /** 部屋群のドラッグを開始する。@param event ポインタ @param at 開始位置 @returns なし */
  private startRoomGroup(event: PointerEvent, at: Cell): void {
    if (this.roomMirror && !this.roomAxis) { this.choosingRoomAxis = true; this.host.refresh(); return; }
    this.validateRoomConnections();
    const ids = this.selectedRoomIds(), before = editSnapshot(this.host.document(), this.activeId!);
    this.roomPreview = roomGroupContents(this.plan()!, ids, {x:0,y:0}, this.roomMirror ? this.roomAxis : null, this.roomOperation === 'コピー', true).moving;
    this.gesture = {mode:'room',  roomIds:ids, before, start:{x:Math.round(at.x),y:Math.round(at.y)},last:at,fine:true,delta:{x:0,y:0}};
    (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId); this.host.refresh();
  }
  /** サブウィンドウで部屋群の操作条件を指定する。@param なし @returns 操作条件の反映完了 */
  private async configureRoomOperation(): Promise<void> {
    const root=this.facility()!.floorplan!,sourceLevel=floorNumber(this.plan()!),ids=this.selectedRoomIds(),levels=adjacentRoomCopyLevels(root,sourceLevel),targets=levels.map(/** コピー先の表示名を作る。@param level 階番号 @returns 選択肢 */level=>`${level}階（同じ位置へコピー）`),blocked:string[]=[],reasons:string[]=[];
    for(let i=0;i<levels.length;i++){try{copyRoomsToLevel(root,sourceLevel,levels[i],ids);}catch(error){blocked.push(targets[i]);reasons.push(`${levels[i]}階：${(error as Error).message}`);}}
    const current='現在の階',showHere=levels.length?{showWhen:{id:'destination',value:current}}:{};
    const values = await this.host.dialog.open('コピーと移動', [
      ...(levels.length?[{id:'destination',label:'配置先',type:'select' as const,value:current,options:[current,...targets],disabledOptions:blocked}]:[]),
      { id: 'operation', label: '操作', type: 'select', value: this.roomOperation, options: ['移動', 'コピー'], ...showHere },
      { id: 'mirror', label: '鏡面', type: 'checkbox', value: String(this.roomMirror), ...showHere },
    ], '',
    /** 配置先の条件と操作を説明する。@param inputs 入力値 @returns 説明 */
    (inputs:Record<string,string>):string=>{if(inputs.destination&&inputs.destination!==current)return `${sourceLevel}階の選択部屋を、${levels[targets.indexOf(inputs.destination)]}階の同じ位置へコピーします。座標と部屋名を保持し、壁・建具・床・家具・柱・名称範囲もコピーします。「操作を開始」でコピーを確定します。階段・梯子とその出口は保持します。`;return '鏡面を有効にすると、基準線を上下または左右にドラッグして選び、その後に反転プレビューをドラッグできます。\n別の階には、階段で直接つながる隣の地上階へ同じ座標でコピーできます。地下は対象外です。'+(!levels.length?'\nコピーできる接続先の階がありません。':'')+(reasons.length?'\n'+reasons.join('\n'):'');}, '操作を開始');
    if (!values) return;
    if(values.destination&&values.destination!==current){
      const index=targets.indexOf(values.destination);if(index<0)throw new Error('コピー先の階が不正です。');
      const before=editSnapshot(this.host.document(),this.activeId!),copied=copyRoomsToLevel(this.facility()!.floorplan!,sourceLevel,levels[index],ids);
      this.facility()!.floorplan=copied.root;this.resetRoomOperation();this.activeLevel=floorAt(copied.root,levels[index])!.level;this.selection={kind:'rooms',ids:copied.ids};this.tool='select';this.host.commit(before);this.host.notify(`${ids.length}部屋を${levels[index]}階の同じ位置へコピーしました。`);return;
    }
    this.roomOperationIds = [...this.selectedRoomIds()];
    this.roomOperation = values.operation as '移動' | 'コピー';
    this.roomMirror = values.mirror === 'true';
    this.roomAxis = null;
    this.roomAxisDraft = null;
    this.choosingRoomAxis = this.roomMirror;
    this.roomPreview = null;
    this.host.refresh();
  }
  /** 部屋群の操作開始ボタンと配置補助を追加する。@param actions パネル @returns なし */
  private roomControls(actions: HTMLElement): void {
    this.button(actions, 'plan-room-operation', 'コピーと移動');
    if(this.roomMirror){const hint=document.createElement('p');hint.className='hint';hint.textContent=this.choosingRoomAxis?'基準線をドラッグで選択して下さい。上下にドラッグで左右反転、左右にドラッグで上下反転。右クリックで引き直せます。':'反転候補をドラッグ、または「この位置で配置」で確定できます。';actions.append(hint);}
    if (this.roomMirror && this.roomAxis && !this.choosingRoomAxis) { this.button(actions,'plan-room-axis', '基準線を選び直す'); this.button(actions,'plan-room-place','この位置で配置'); }
  }

  private roomDraftId: string | null = null;
  roomRegionPreview: PlanRoom['cells'] | null = null;
  /** 共通画面へ接続する。@param host 画面と保存・履歴の接続 @returns 編集制御 */
  constructor(private host: Host) {}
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
      facility.floorplan = plan; this.host.commit(before);
    }
    this.nameCells.clear(); this.editingLabel = null; this.activeId = facility.id; this.activeLevel = '1階'; this.brushSize = facility.floorplan!.division; this.connectionPreview = null; this.editingStation = null; this.editingObject = null; this.selection = null; this.tool = 'select'; this.host.refresh();
    this.host.notify(`${facility.name}の1階を編集します。`);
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
    if (this.tool !== 'room') { this.roomDraftId = null; this.roomRegionPreview = null; }
    if (this.facility()?.floorplan && !this.plan()) { this.activeLevel = '1階'; this.tool = 'select'; this.connectionPreview = null; }
    if(this.buildingReview&&this.facility()?.floorplan!==this.buildingReview.root){this.buildingReview=null;this.clearStructure();}
    const plan = this.plan(); if (!plan) { this.activeId = null; this.selection = null; this.editingStation = null; this.editingObject = null; return; }
    if(this.selection?.kind==='building'&&!this.selectedBuilding())this.selection=null;
    if (this.selection?.kind === 'rooms') { const ids=this.selectedRoomIds().filter(/** 存在する部屋だけ選択する。@param id 部屋ID @returns 存在するか */ id=>plan.rooms.some(/** IDを照合する。@param room 部屋 @returns 一致か */ room=>room.id===id));this.selection=ids.length?{kind:'rooms',ids}:null; }
    if (this.selection?.kind === 'room' && !plan.rooms.some(/** 選択部屋の存在を確認する。@param room 部屋 @returns 一致か */ room=>room.id===this.selectedRoomIds()[0]))this.selection=null;
    if (!this.gesture && (!this.selectedRoomIds().length || this.roomOperationIds.length && !this.roomOperationIds.some(/** 操作対象が引き続き選択されているか確認する。@param id 部屋ID @returns 選択中か */ id => this.selectedRoomIds().includes(id)))) this.resetRoomOperation();
    if(this.structureSelection&&(this.tool!=='structure'||this.facility()?.floorplan!==this.structureRoot))this.clearStructure();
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
  /** 右ペインとツールの状態を更新する。@param なし @returns なし */
  update(): void {
    const plan = this.plan(); if (!plan) return;
    if (plan.division === 1) { this.stairWidth = 1; this.ladderWidth = 1; }
    const hasFloor = this.hasConnectionFloor();
    if (!hasFloor) { if (this.tool === 'level-stairs' || this.tool === 'ladder') { this.tool = 'select'; this.connectionPreview = null; } }
    element('#map-canvas').style.cursor = this.choosingRoomAxis ? 'default' : '';
    const actions = element('#selection-actions'), info = element('#selection-info'); actions.replaceChildren();
    if ((this.tool === 'door' || this.tool === 'window') && this.host.fixturePresets()) this.fixturePlacementControls(actions, this.tool);
    for (const button of document.querySelectorAll<HTMLElement>('[data-plan-tool]')) button.classList.toggle('active', (button.dataset.planTool === this.tool || !!button.closest('#plan-tools') && (this.tool === 'pillar' && button.dataset.planTool === 'wall' || this.tool === 'structure' && button.dataset.planTool === 'select')));
    const underground = plan.level === '地下1階', upper = floorNumber(plan) > 1;
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-plan-tool]')) {
      const tool = button.dataset.planTool!;
      if (tool === 'level-stairs' || tool === 'ladder') button.disabled = !hasFloor;
      button.hidden = upper ? ['landscape', 'site', 'fence', 'station', 'track', 'tunnel', 'dig', 'fill', 'stairs'].includes(tool) || isEnvironmentTool(tool) && tool !== 'erase' : underground ? ['landscape', 'site', 'fence', 'window', 'station', 'track', 'tunnel', 'level-stairs', 'ladder', 'stairs'].includes(tool) || isEnvironmentTool(tool) && tool !== 'erase' : tool === 'dig' || tool === 'fill';
    }
    for (const section of document.querySelectorAll<HTMLElement>('#plan-tools .section')) { let visible = false; for (const button of section.querySelectorAll<HTMLButtonElement>('button')) if (!button.hidden) visible = true; section.hidden = !visible; }
    if(this.buildingReview){this.buildingReviewControls(actions,info);return;}
    for (let level = MAX_FLOOR; level >= 1; level--) if (floorAt(this.facility()!.floorplan!, level)) this.button(actions, `plan-level-${level}`, `${level}階`);
    if (this.facility()!.floorplan!.basement) this.button(actions, 'plan-level-b1', '地下1階');
    for (const button of actions.querySelectorAll<HTMLButtonElement>('[data-action^="plan-level-"]')) { const selected = button.textContent === plan.level; button.setAttribute('aria-pressed', String(selected)); button.classList.toggle('active', selected); }
    if (this.tool === 'level-stairs' || this.tool === 'ladder' || this.connectionPreview) {
      const block = document.createElement('section'); block.className = 'connection-targets'; block.setAttribute('aria-labelledby', 'connection-target-heading');
      const heading = document.createElement('h3'); heading.id = 'connection-target-heading'; heading.textContent = '接続先'; block.append(heading);
      const travel = document.createElement('div'); travel.className = 'connection-target-options'; block.append(travel); actions.append(block);
      for (const [direction, name] of [['up', '上層へ'], ['down', '下層へ']]) { this.button(travel, `plan-travel-${direction}`, name); const button = travel.lastElementChild as HTMLButtonElement; button.disabled = direction === 'up' ? floorNumber(plan) >= MAX_FLOOR : floorNumber(plan) === 0; button.setAttribute('aria-pressed', String(this.connectionTravel === direction)); }
    }
    if (this.tool === 'level-stairs' || this.tool === 'ladder' || this.connectionPreview) {
      const label=document.createElement('label'),select=document.createElement('select'),kind=this.connectionPreview?.kind ?? (this.tool === 'ladder' ? 'ladder' : 'stairs'),width=this.connectionPreview?.width ?? (kind === 'ladder' ? this.ladderWidth : this.stairWidth);
      label.textContent='配置幅（m）';select.setAttribute('aria-label','配置幅（m）');for(let i=1;i<=plan.division*(kind==='ladder'?1:2);i++){const option=document.createElement('option');option.value=String(i/plan.division);option.textContent=option.value;select.append(option);}select.value=String(Math.min(kind==='ladder'?1:2,Math.max(1/plan.division,Math.round(width*plan.division)/plan.division)));select.addEventListener('change',this.changeConnectionWidth.bind(this));label.append(select);actions.append(label);
      if(!this.connectionPreview) info.textContent=kind==='ladder'?'壁から取り付けたい面へドラッグしてください。':'始点から接続先の方向へドラッグ。長さは2〜3mの分割セル刻み。';
    }
    if (this.connectionPreview) {
      info.textContent = this.connectionPreview.kind === 'stairs' ? `${this.connectionTravel === 'up' ? '上層' : '下層'}への階段 · ${this.connectionPreview.length??(this.connectionPreview.stairKind==='standard'?3:2)}m × ${this.connectionPreview.width}m：ドラッグで長さと向きを決め、幅・接続先を選んで確定。` : `${this.connectionTravel === 'up' ? '上層' : '下層'}への梯子：壁から取り付けたい面へドラッグし、幅・接続先を選んで確定。`;
      const valid = canPlaceConnection(this.facility()!.floorplan!, this.connectionPreview);
      const status = document.createElement('p'); status.textContent = valid ? '設置できます' : '設置できません'; actions.append(status);
      this.button(actions, 'plan-connection-confirm', '設置を確定'); (actions.lastElementChild as HTMLButtonElement).disabled = !valid;
      this.button(actions, 'plan-connection-cancel', 'キャンセル'); return;
    }
    if(this.tool==='structure') { info.style.whiteSpace='pre-line';info.textContent=this.structureSelection?`構造を選択中 · ${this.structureOperation}\n選択部分をドラッグし、離すと配置を確定します。`:'壁または床材をクリックすると、階層をまたいだ接続構造を選択します。';return; }
    if (this.selection?.kind === 'connection') {
      info.textContent = '階層間の接続\n通常ドラッグで分割セル単位の移動。梯子は親壁に沿って移動。'; this.button(actions, 'plan-delete', '接続を撤去'); return;
    }
    if(this.selection?.kind==='building'){
      const building=this.selectedBuilding();if(building){info.textContent=`${selectionLabel('建物',building.name,building.subtitle)}${building.needsReview?'\n範囲の確認が必要です。':''}`;info.style.whiteSpace='pre-line';this.buildingNameControls(actions,building);return;}
    }
    const object = this.selected();
    if (this.selectedRoomIds().length) this.roomControls(actions);
    if (this.selection?.kind === 'rooms') { info.textContent = `${this.selection.ids.length}部屋を選択\n${plan.rooms.filter(/** 選択部屋を列挙する。@param room 部屋 @returns 選択中か */ room => this.selectedRoomIds().includes(room.id)).map(/** 名前を取る。@param room 部屋 @returns 部屋名 */ room => room.name).join('・')}\n${this.choosingRoomAxis ? '基準線をドラッグで選択して下さい。' : '選択中の部屋名、または反転プレビューをドラッグして配置。'}`; info.style.whiteSpace='pre-line'; return; }
    if (this.tool === 'room') {
      info.textContent = `部屋の範囲を選択中
${this.roomRegionPreview?.length ? formatRoomArea(this.roomRegionPreview.length, plan.division) : '閉塞空間の内側をクリックしてください。'}
クリックで置換、Shift＋クリックで空間を追加・除外します。`;
      if (this.roomRegionPreview?.length) this.button(actions, 'plan-room-save', this.roomDraftId ? '部屋の構成を確定' : '部屋として登録');
      this.button(actions, 'plan-room-cancel', '部屋の範囲選択を取消'); info.style.whiteSpace = 'pre-line'; return;
    }
    if (this.editingObject && object && 'color' in object) { info.textContent = `${selectionLabel(OBJECT_NAMES[object.kind], object.name)} · 形状を編集中
${formatShapeMeasurements(object.cells, plan.division, 1)}`; this.button(actions, 'plan-object-finish', '形状編集を終了'); info.style.whiteSpace = 'pre-line'; return; }
    if (this.editingFloor) { info.textContent = `${FLOOR_MATERIALS[this.editingFloor.material].name} · 床材の形状を編集中
${formatRoomArea(this.editingFloor.cells.length, plan.division)}`; this.button(actions, 'plan-floor-finish', '形状編集を終了'); info.style.whiteSpace = 'pre-line'; return; }
    if (this.editingLabel && (this.tool === 'name' || this.tool === 'name-brush')) { info.textContent = '名称範囲を編集中\n追加・Shift消去は操作ごとに反映されます'; this.button(actions, 'plan-finish-range', '範囲編集を終了'); return; }
    if (this.selection?.kind === 'pillar') { const pillar = plan.pillars?.find(this.matchesSelection.bind(this)); if (pillar) { info.textContent = `柱 · ${pillar.width / plan.division}m × ${pillar.height / plan.division}m`; this.button(actions, 'plan-delete', '選択した柱を削除'); info.style.whiteSpace = 'pre-line'; return; } }
    if (this.selection?.kind === 'floor') { info.textContent = `${FLOOR_MATERIALS[this.selection.material].name} · 床材\n${formatRoomArea(this.selection.cells.length, plan.division)}`; this.button(actions, 'plan-floor-shape', 'ブラシで形状を変更'); this.button(actions, 'plan-delete', '選択した床材を削除'); }
    else if (this.selection?.kind === 'terrain') { info.textContent = `${PAINTS[this.selection.paint].name} · 連続範囲\n${formatShapeMeasurements(this.selection.cells, plan.division, 1)}`; this.button(actions, 'plan-terrain-to-name', '名称範囲に変換'); }
    else if (this.selection?.kind === 'multiple') {
      const fixtures = this.selectedFixtures();
      if (fixtures.length === this.selection.ids.length && fixtures.length && fixtures.every(/** 同種の建具か調べる。@param item 建具 @returns 同種か */ item => item.kind === fixtures[0].kind)) { info.textContent = `複数の${fixtures[0].kind === 'door' ? '戸' : '窓'}`; if (this.host.fixturePresets()) this.button(actions, 'plan-fixture-confirm', '建具を確認'); }
      else { info.textContent = `${this.selection.ids.length}件を選択`; this.button(actions, 'bulk-font', '文字サイズを統一'); }
      this.button(actions, 'plan-delete', '選択した対象を削除');
    }
    else if (this.selection?.kind === 'all') { info.textContent = '編集領域内をすべて選択'; this.button(actions, 'plan-delete', '選択した対象を削除'); }
    else if (this.selection?.kind === 'line') { info.textContent = lineSelectionText(this.selection, false); this.button(actions, 'plan-delete', '選択行・列を削除'); }
    else if (object && 'start' in object && !('parentId' in object)) {
      info.textContent = `${object.kind === 'wall' ? '壁' : '塀'} · ${wallLength(object, plan.division) / plan.division}m`;
 this.button(actions, 'plan-delete', '選択した対象を削除');
    } else if (object && 'color' in object) {
      info.textContent = `${selectionLabel(OBJECT_NAMES[object.kind], object.name)}\n${formatShapeMeasurements(object.cells, plan.division, 1)}`; this.button(actions, 'plan-object-settings', '名称・色・文字方向・サイズ'); this.button(actions, 'plan-object-center-name', '名前を中央へ戻す'); this.button(actions, this.editingObject ? 'plan-object-finish' : 'plan-object-shape', this.editingObject ? '形状編集を終了' : 'ブラシで形状を変更'); this.button(actions, 'plan-delete', '選択した対象を削除');
    } else if (object && 'origin' in object) {
      info.textContent = `${selectionLabel('駅', object.name, object.subtitle)}\n${formatShapeMeasurements(object.cells, plan.division, 1, true)}`; this.button(actions, 'plan-station-name', '名称を設定'); this.button(actions, 'plan-station-font', 'フォントサイズ');
      this.button(actions, this.editingStation ? 'plan-station-finish' : 'plan-station-shape', this.editingStation ? '形状編集を終了' : 'ブラシで形状を変更'); this.button(actions, 'plan-delete', '選択した対象を削除');
    } else if (object && this.selection?.kind === 'label' && 'cells' in object) {
      info.textContent = `${selectionLabel('名称範囲', object.name, object.subtitle)}\n${formatShapeMeasurements(object.cells, plan.division, 1)}`; this.button(actions, 'plan-label-name', '名称を設定'); this.button(actions, 'plan-label-font', 'フォントサイズ'); this.button(actions, 'plan-edit-range', '名称範囲を編集'); this.button(actions, 'plan-delete', '選択した対象を削除');
    } else if (object && 'cells' in object) {
      info.textContent = `${selectionLabel('部屋', object.name, object.subtitle)}\n${formatRoomArea(object.cells.length, plan.division)}`; this.button(actions, 'plan-room-name', '部屋名・補足を変更'); this.button(actions, 'plan-room-font', `文字サイズ · ${object.fontSize ?? DEFAULT_FONT_SIZE.floorplan}`); this.button(actions, 'plan-room-center-name', '名前を中央へ戻す'); this.button(actions, 'plan-room-compose', '部屋の構成を変更'); this.button(actions, 'plan-delete', '部屋の設定を解除');
    } else if (object) {
      const offsets = fixtureOffsets(object, plan.division); info.textContent = object.configuration ? (object.kind === 'window' ? '窓' : '戸') : `${object.kind === 'window' ? '窓' : '戸'} · ${object.material}\n幅 ${(offsets.end - offsets.start) / plan.division}m`;
      if (object.configuration && this.host.fixturePresets()) this.button(actions, 'plan-fixture-confirm', '建具を確認'); else fixtureInspector(actions, object, this.changeFixtureSettings.bind(this)); this.button(actions, 'plan-fixture', '始点・終点を変更'); this.button(actions, 'plan-delete', '選択した対象を削除');
    } else info.textContent = this.nameCells.size ? `${this.nameCells.size}サブガイドセルを名称範囲に選択` : `${underground ? '掘った空間' : '敷地'} ${plan.site.length / plan.division ** 2}m²\n${underground || upper ? '壁' : '壁・塀'} ${plan.walls.length}本\n部屋 ${plan.rooms.length}室`;
    if (underground || upper) { info.style.whiteSpace = 'pre-line'; return; }
    const note = document.createElement('p'); note.className = 'hint';
    note.textContent = '出入り口は番号付き三角をドラッグして同じ方向の敷地境界上で移動できます。並び順を保ち、マップへは反映しません。消しゴムで主・副を選び、塗った範囲の出入り口を削除します。'; actions.append(note);
    for (const entrance of plan.entrances) { const item = document.createElement('p'); item.className = 'hint'; item.textContent = `出入り口${entrance.number}（${entrance.number === 1 ? '主' : '副'}）・${{ top: '上', bottom: '下', left: '左', right: '右' }[entrance.side]}${entrance.x === null ? '：敷地を描くと配置' : ''}`; actions.append(item); }
    this.button(actions, 'plan-entrances-import', 'マップから出入り口を再取得');
    info.style.whiteSpace = 'pre-line';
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
  /** 建具配置時のプリセットと雨戸の選択を表示する。@param parent 操作欄 @param kind 戸または窓 @returns なし */
  private fixturePlacementControls(parent: HTMLElement, kind: 'door' | 'window'): void {
    const collection = this.host.fixturePresets(); if (!collection) return;
    const presets = kind === 'door' ? collection.doors : collection.windows, label = document.createElement('label'), select = document.createElement('select');
    label.textContent = '配置するプリセット'; select.setAttribute('aria-label', '配置するプリセット');
    for (const preset of presets) { const option = new Option(presetDisplayName(preset), preset.id); select.append(option); }
    if (!presets.some(/** 選択IDが残っているか調べる。@param preset プリセット @returns 一致するか */ preset => preset.id === this.fixturePresetIds[kind])) this.fixturePresetIds[kind] = presets[0].id;
    select.value = this.fixturePresetIds[kind]; select.addEventListener('change', this.choosePlacementPreset.bind(this, kind)); label.append(select); parent.append(label);
    if (kind === 'window') { const field = document.createElement('label'), input = document.createElement('input'); input.type = 'checkbox'; input.checked = this.newWindowShutters; input.setAttribute('aria-label', '雨戸機構あり'); input.addEventListener('change', this.chooseWindowShutters.bind(this)); field.append(input, '雨戸機構あり'); parent.append(field); }
  }
  /** 配置するプリセットIDを記録する。@param kind 建具種類 @param event 選択操作 @returns なし */
  private choosePlacementPreset(kind: 'door' | 'window', event: Event): void { this.fixturePresetIds[kind] = (event.currentTarget as HTMLSelectElement).value; }
  /** 新規窓に雨戸を付けるか記録する。@param event 選択操作 @returns なし */
  private chooseWindowShutters(event: Event): void { this.newWindowShutters = (event.currentTarget as HTMLInputElement).checked; }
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
    if(this.buildingReview)return;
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
    if(this.buildingReview){const action=button.dataset.action;if(action==='plan-building-review-cancel'){this.cancelBuildingReview();return;}if(action==='plan-building-review-confirm'){await this.confirmBuildingReview();return;}if(action?.startsWith('plan-level-')){const level=action==='plan-level-b1'?0:Number(action.slice(11)),floor=floorAt(this.buildingReview.root,level);if(floor){this.activeLevel=floor.level;this.structureConfirmation=this.buildingReview.candidate;this.host.refresh();}}return;}
    if (button.dataset.planTool) { this.clearStructure();this.resetRoomOperation(); if (button.hidden || button.disabled) return; this.roomRegionPreview = null; this.roomDraftId = null; if (button.dataset.planTool !== 'name' && button.dataset.planTool !== 'name-brush') { this.nameCells.clear(); this.editingLabel = null; } this.connectionPreview = null; this.editingStation = null; this.editingObject = null; this.editingFloor = null; this.tool = button.dataset.planTool as PlanTool; this.selection = null; this.host.refresh(); return; }
    const action = button.dataset.action, object = this.selected();
    if (action === 'plan-fixture-confirm') { await this.confirmFixtures(); return; }
    if(action?.startsWith('plan-building-')){
      const building=this.selectedBuilding();if(!building)return;
      if(action==='plan-building-center'){const before=editSnapshot(this.host.document(),this.activeId!);building.label=buildingLabelCenter(this.facility()!.floorplan!,building.selection);this.host.commit(before);return;}
      const font=action==='plan-building-font',values=await this.host.dialog.open(font?'建物名の文字サイズ':'建物名・補足を変更',font?[{id:'size',label:'文字サイズ（4〜72）',type:'number',value:String(building.fontSize),min:4,max:72}]:[{id:'name',label:'建物名',type:'text',value:building.name},{id:'subtitle',label:'補足',type:'text',value:building.subtitle,required:false}]);
      if(!values)return;if(!font&&!values.name.trim())throw new Error('建物名を入力してください。');const size=font?Number(values.size):building.fontSize;if(!Number.isFinite(size)||size<4||size>72)throw new Error('文字サイズは4〜72で指定してください。');
      const before=editSnapshot(this.host.document(),this.activeId!);if(font)building.fontSize=size;else{building.name=values.name.trim();building.subtitle=values.subtitle;}this.host.commit(before);return;
    }

    if (action === 'plan-room-operation') { await this.configureRoomOperation(); return; }
    if (action === 'plan-room-axis') { this.roomPreview=null;this.choosingRoomAxis = true; this.host.notify('反転の基準にする基準線をドラッグで選択して下さい。'); this.host.refresh(); return; }
    if (action === 'plan-room-place') { const before = editSnapshot(this.host.document(),this.activeId!); await this.placeRoom({mode:'room',roomIds:this.selectedRoomIds(),before,start:{x:0,y:0},last:{x:0,y:0},fine:true,delta:{x:0,y:0}}); return; }
    if (action === 'plan-room-save') { await this.saveRoomDraft(); return; }
    if (action === 'plan-room-cancel') { const id = this.roomDraftId; this.roomRegionPreview = null; this.roomDraftId = null; this.tool = 'select'; this.selection = id ? { kind: 'room', id } : null; this.host.refresh(); return; }
    if (action === 'plan-room-compose' && this.selection?.kind === 'room' && object && 'cells' in object) { this.roomDraftId = object.id; this.roomRegionPreview = [...object.cells]; this.tool = 'room'; this.host.refresh(); return; }
    if (action === 'plan-floor-shape' && this.selection?.kind === 'floor') { this.editingFloor = structuredClone(this.selection); this.floorEditCells = new Set(this.selection.cells); this.tool = `floor-${this.selection.material}`; this.host.refresh(); return; }
    if (action === 'plan-floor-finish') { this.selection = this.editingFloor?.cells.length ? this.editingFloor : null; this.editingFloor = null; this.tool = 'select'; this.host.refresh(); return; }

    if (action?.startsWith('plan-level-')) {
      const level = action === 'plan-level-b1' ? 0 : Number(action.slice(11)), next = floorAt(this.facility()!.floorplan!, level); if (!next) return;
      this.cancel(); this.editingFloor = null; this.roomRegionPreview = null; this.roomDraftId = null; this.activeLevel = next.level; this.nameCells.clear(); this.editingLabel = null; this.selection = null; this.tool = 'select'; this.editingStation = null; this.editingObject = null; this.eraseTargets = new Set(['floors']); this.connectionTravel = level === 0 ? 'up' : level === MAX_FLOOR ? 'down' : level > 1 ? 'up' : 'down'; this.host.refresh(); return;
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
  /** 選択した閉塞空間を部屋名・補足とともに確定する。取消時は下書きを維持する。@param なし @returns 完了 */
  private async saveRoomDraft(): Promise<void> {
    const plan = this.plan(), cells = this.roomRegionPreview; if (!plan || !cells?.length) return;
    let existing: PlanRoom | undefined; for (const room of plan.rooms) if (room.id === this.roomDraftId) existing = room;
    const values = await this.host.dialog.open('部屋を設定', [
      { id: 'name', label: '部屋名', required: true, value: existing?.name ?? '部屋' },
      subtitleField(existing?.subtitle), writingField(existing?.writing),
    ], '選択した閉塞空間を一部屋にまとめます。内部の仕切り壁・建具も移動・コピーの対象になります。');
    if (!values) return;
    const before = editSnapshot(this.host.document(), this.activeId!), candidate = structuredClone(plan);
    const room = registerRoomCells(candidate, cells, values.name, this.roomDraftId ?? undefined, values.subtitle);
    room.writing = selectedWriting(values.writing); const prior = new Set(existing?.cells ?? []); addWalkable(candidate, room.cells.filter(/** 新たに部屋へ追加したセルを選ぶ。@param at セル @returns 新規か */ at => !prior.has(at))); this.replacePlan(candidate);
    this.roomRegionPreview = null; this.roomDraftId = null; this.selection = { kind: 'room', id: room.id }; this.tool = 'select'; this.host.commit(before);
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
    const plan = this.plan(); if (!plan || this.tool !== 'select' || this.editingObject || this.editingStation || this.buildingReview) return undefined;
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
        if(upper.length===1){const level=upper[0],previousSelection=this.selection,previousLevel=this.activeLevel;this.structureConfirmation=lost;this.activeLevel=`${level}階`;this.host.refresh();
          const answer=await this.host.dialog.open('最後の接続と上層を削除',[],`建物「${owner.name}」の${level}階への最後の接続を撤去します。表示された上層構造も削除します。他の建物は削除しません。`,undefined,'上層も削除');
          this.clearStructure();if(!answer){this.host.replace(before);this.activeLevel=previousLevel;this.selection=previousSelection;this.host.refresh();return false;}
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
    if(this.buildingReview)return;
    const plan = this.plan(); if (!plan || !this.selection || this.selection.kind === 'terrain') return;
    if(this.selection.kind==='building'){this.host.notify('建物の削除は「構造を選択」から行ってください。');return;}
    if(this.selection.kind==='structure'&&this.structureSelection) {
      const root=this.facility()!.floorplan!;for(const building of root.buildings??[])if(connectsBuilding(this.structureSelection,building))confirmedBuildingSelection(building);
      const values=await this.host.dialog.open('選択した構造を削除',[],'選択した壁・床材・家具・建具・部屋と、接続する地下・上層構造を削除します。地形は保持します。',undefined,'削除');if(!values)return;
      const before=editSnapshot(this.host.document(),this.activeId!);this.facility()!.floorplan=deleteStructure(this.facility()!.floorplan!,this.structureSelection);this.clearStructure();this.host.commit(before);return;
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
    else if (this.selection.kind === 'rooms') { const ids=this.selectedRoomIds(); plan.rooms=plan.rooms.filter(/** 選択外の部屋登録を残す。@param room 部屋 @returns 残すか */ room=>!ids.includes(room.id)); }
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
    if(this.buildingReview)return;
    const plan = this.plan(); if (!plan || event.button !== 0) return;
    element('#context').hidden = true; element('#map-canvas').focus();
    const at = this.at(event), rect = element('#map-canvas').getBoundingClientRect(), localX = event.clientX - rect.left, localY = event.clientY - rect.top;
    if (this.tool === 'select' && event.shiftKey && !event.metaKey && !event.ctrlKey && !this.editingObject && !this.editingStation && localX >= CANVAS_METRICS.rulerPx && localY >= CANVAS_METRICS.rulerPx && at.x >= 0 && at.y >= 0 && at.x <= plan.cols * plan.division && at.y <= plan.rows * plan.division && this.toggleFixtures(at)) { this.host.refresh(); return; }
    const buildingName=this.buildingNameAt(at);
    if(buildingName&&(this.tool==='select'||event.metaKey||event.ctrlKey)){
      this.resetRoomOperation();this.editingFloor=null;this.editingObject=null;this.editingStation=null;this.selection={kind:'building',id:buildingName.id};
      if(event.metaKey||event.ctrlKey){this.gesture={mode:'building-label',buildingLabel:buildingName,before:editSnapshot(this.host.document(),this.activeId!),start:at,last:{...buildingName.label},fine:true};(event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId);}
      this.host.refresh();return;
    }
    if(this.tool==='structure') {
      if(at.x<0||at.y<0||at.x>=plan.cols*plan.division||at.y>=plan.rows*plan.division)return;
      if(this.structureSelection&&this.structureContains(at)) {
        for(const building of this.facility()!.floorplan!.buildings??[])if(connectsBuilding(this.structureSelection,building)&&building.needsReview){this.clearStructure();this.host.refresh();this.host.notify('建物の範囲を更新してください。',true);return;}
        this.gesture={mode:'structure-move',before:editSnapshot(this.host.document(),this.activeId!),start:{x:Math.round(at.x),y:Math.round(at.y)},last:at,fine:true,delta:{x:0,y:0}};
        this.structurePreview=placeStructure(this.facility()!.floorplan!,this.structureSelection,{x:0,y:0},this.structureOperation==='コピー',true,this.structureGroundMove);(event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId);this.host.refresh();return;
      }
      await this.chooseStructure(at);return;
    }
    if (this.tool === 'select' && this.choosingRoomAxis && !event.shiftKey && !event.metaKey && !event.ctrlKey && this.selectedRoomIds().length) {
      if(at.x<0||at.y<0||at.x>plan.cols*plan.division||at.y>plan.rows*plan.division)return;
      this.roomAxis=null;this.roomAxisDraft=null;
      this.gesture={mode:'room-axis',before:editSnapshot(this.host.document(),this.activeId!),start:at,last:at,fine:true};
      (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId);this.host.refresh();return;
    }
    if (this.tool === 'select' && !event.metaKey && !event.ctrlKey && !this.editingObject && !this.editingStation) {
      const room = this.roomNameAt(at), ids = this.selectedRoomIds();
      if (event.shiftKey && room) { const selected = new Set(ids); if(selected.has(room.id))selected.delete(room.id);else selected.add(room.id); this.selection=selected.size?{kind:'rooms',ids:[...selected]}:null;this.refreshRoomPreview();this.host.refresh();return; }
      const previewHit = this.roomMirror && this.roomPreview?.rooms.some(/** 配置候補内か調べる。@param item 部屋 @returns 命中か */ item=>item.cells.includes(key(Math.floor(at.x),Math.floor(at.y))));
      if (!event.shiftKey && ids.length && (previewHit || !this.roomMirror && room && ids.includes(room.id))) {this.startRoomGroup(event,at);return;}
      if (!event.shiftKey && room) this.resetRoomOperation();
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
        const values = new Set(this.roomRegionPreview ?? []), remove = values.has(key(seed.x, seed.y));
        for (const value of found.cells) { if (remove) values.delete(value); else values.add(value); }
        this.roomRegionPreview = [...values];
      } else {
        if (!this.roomDraftId) this.roomDraftId = roomAt(plan, seed)?.id ?? null;
        this.roomRegionPreview = found.cells;
      }
      this.selection = null; this.host.refresh(); return;
    }
    if (this.tool === 'select' && (event.metaKey || event.ctrlKey) && event.shiftKey) {
      const registered = roomAt(plan, at);
      if (!registered) throw new Error('「部屋を設定」で登録した部屋の内側からドラッグしてください。');
      if (!roomMatches(plan, registered)) throw new Error('部屋の境界が変更されています。「部屋を設定」で再設定してください。');
      if (!this.selectedRoomIds().includes(registered.id)) this.selection={kind:'room',id:registered.id};
      this.resetRoomOperation();this.startRoomGroup(event,at);if(this.gesture)this.gesture.chooseRoomOperation=true;return;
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
  /** 同じブラシで閉じた範囲を一括で塗り、全体を一つの履歴にする。@param at 内側の分割セル @param preset ペンから渡す確定セル集合 @returns なし */
  fillBrush(at: Cell, preset?: CellKey[]): void {
    const plan = this.plan(); if (!plan) return; const before = editSnapshot(this.host.document(), this.activeId!), oldNames = new Set(this.nameCells);
    try {
      const object = this.editingObject ? this.objectById(this.editingObject) : undefined, station = this.editingStation ? this.stationById(this.editingStation) : undefined;
      let source: Set<CellKey> | undefined;
      if (object) { const origin = position(object.origin, plan.division); source = new Set(); for (const value of object.cells) { const p = cell(value); source.add(key(p.x + Math.floor(origin.x), p.y + Math.floor(origin.y))); } }
      else if (station) source = new Set(facilityCells(station, plan.division));
      else if (this.tool === 'site') source = new Set(plan.site);
      else if (this.tool === 'walkable') source = new Set(plan.walkable);
      else if (this.tool === 'name-brush') { if (this.editingLabel && !this.nameCells.size) for (const label of plan.labels ?? []) if (label.id === this.editingLabel) this.nameCells = new Set(label.cells); source = this.nameCells; }
      const cells = preset ?? (this.tool === 'walkable' ? detectRoom(plan, at, false)?.cells ?? enclosedFill(at, plan.cols * plan.division, plan.rows * plan.division, fillBoundary(this.tool, plan, source)) : !source && (this.tool.startsWith('floor-') || isEnvironmentTool(this.tool)) ? floorplanFill(plan, at, this.tool) : enclosedFill(at, plan.cols * plan.division, plan.rows * plan.division, fillBoundary(this.tool, plan, source)));
      if (!cells) throw new Error('壁・塀や塗りの境界で閉じた範囲の内側をクリックしてください。'); if (!cells.length) return;
      if (object || station) {
        const item = object ?? station!, origin = position(item.origin, plan.division), gridOrigin = object ? { x: Math.floor(origin.x), y: Math.floor(origin.y) } : origin, candidate = { ...item, cells: filledShape(item.cells, gridOrigin, cells) };
        const issue = object ? this.objectPlacementIssue(plan, candidate as PlanObject) ?? (objectOverlapsWall(plan, candidate as PlanObject) ? '壁・塀と重なるため配置できません。' : null) : placementError(landscape(plan), candidate as Facility); if (issue) throw new Error(issue);
        item.cells = candidate.cells; if (object) normalizeObject(object, plan.division); else recenterFacility(station!, plan.division);
      } else if (this.tool === 'name-brush') {
        updateNameRangeCells(this.nameCells, cells, false);
        if (this.editingLabel) for (const label of plan.labels ?? []) if (label.id === this.editingLabel) applyNameRangeCells(label, this.nameCells, plan.division, 'floorplan');
      } else if (this.tool === 'site') { const site = new Set(plan.site); for (const value of cells) site.add(value); plan.site = [...site]; }
      else if (this.tool === 'walkable') { const walkable = new Set(plan.walkable), site = new Set(plan.site); for (const value of cells) { if (!site.has(value) || !supportsWalkable(plan, value)) throw new Error('通行可能域を設定できない下地が含まれています。'); walkable.add(value); } plan.walkable = [...walkable]; }
      else if (this.editingFloor) {
        const selected = new Set(this.editingFloor.cells), site = new Set(plan.site);
        for (const value of cells) if (site.has(value) && this.floorAllowedAt(cell(value)) && (plan.floors[value] === undefined || selected.has(value))) { plan.floors[value] = this.editingFloor.material; selected.add(value); this.floorEditCells.add(value); }
        this.editingFloor.cells = [...selected]; this.selection = this.editingFloor;
      }
      else if (this.tool.startsWith('floor-')) {
        const site = new Set(plan.site); for (const value of cells) { if (!site.has(value) || plan.floors[value] === 'hole' || !this.floorAllowedAt(cell(value))) throw new Error('床材を塗れない敷地外・穴・階層接続が含まれています。'); plan.floors[value] = this.tool.slice(6) as FloorMaterial; }
      } else if (isEnvironmentTool(this.tool)) for (const value of cells) paintEnvironment(plan, value, this.tool);
      if (this.tool === 'road' || this.tool === 'street') addWalkable(plan, cells);
      else if (this.tool === 'site') addWalkable(plan, cells.filter(/** 敷地内の道路を選ぶ。@param at セル @returns 道路か */ at => plan.paint[at] === 'road' || plan.paint[at] === 'street'));
      syncUpperSites(this.facility()!.floorplan!); validateLevels(this.facility()!.floorplan!); const issue = stationsError(landscape(plan)); if (issue) throw new Error(issue);
      if (JSON.stringify(before) !== JSON.stringify(this.host.document())) this.host.commit(before); else this.host.refresh();
    } catch (error) { this.nameCells = oldNames; this.host.replace(before); this.host.refresh(); this.host.notify((error as Error).message, true); }
  }
  /** 局所下地更新を使える通常ブラシか調べる。階層接続などは全体更新へ戻す。@param なし @returns 部分更新可能か */
  private partialBrush(): boolean { return this.tool === 'site' || this.tool === 'site-erase' || this.tool === 'walkable' || this.tool.startsWith('floor-') || (isEnvironmentTool(this.tool) && this.tool !== 'erase') || this.tool === 'erase' && !this.eraseTargets.has('excavation'); }
  /** 一地点に敷地または床ブラシを適用する。@param at セル @returns なし */
  private stroke(at: Cell): void {
    const plan = this.plan()!, partial = this.partialBrush(), changesSite = this.tool === 'site' || this.tool === 'site-erase' || this.tool === 'erase' && this.eraseTargets.has('site'), changed: CellKey[] = [], size = this.gesture!.fine ? 1 : this.tool === 'stairs' ? plan.division : this.brushSize, sx = this.tool === 'stairs' ? Math.floor(at.x / size) * size : at.x - Math.floor((size - 1) / 2), sy = this.tool === 'stairs' ? Math.floor(at.y / size) * size : at.y - Math.floor((size - 1) / 2), site = partial ? changesSite ? new Set(floorplanSite(plan)) : floorplanSite(plan) : new Set(plan.site);
    if (this.tool === 'fill') {
      const cells = new Set<import('../../models/map.ts').CellKey>(), protectedCells = new Set<import('../../models/map.ts').CellKey>();
      for (const connection of floorConnections(this.facility()!.floorplan!, 0)) for (const value of initialExcavation(connection, plan.division)) protectedCells.add(value);
      for (let y = sy; y < sy + size; y++) for (let x = sx; x < sx + size; x++) { const value = key(x, y); if (site.has(value) && !protectedCells.has(value)) cells.add(value); }
      if (!cells.size) { this.gesture!.notice = '階段・梯子と出口の範囲は埋められません。'; return; }
      for (const value of cells) { site.delete(value); delete plan.floors[value]; }
      plan.site = [...site]; plan.walkable = plan.walkable.filter(
        /** 埋めた通行可能域を除く。@param value セル @returns 残すか */
        (value) => !cells.has(value));
      const candidate = eraseWallsInCells(plan, cells); plan.walls = candidate.walls; plan.fixtures = candidate.fixtures;
      plan.rooms = plan.rooms.filter(
        /** 埋めた範囲や変更された境界を持つ部屋の設定を解除する。@param room 部屋 @returns 残すか */
        (room) => room.cells.every(
          /** 埋められていないセルか調べる。@param value セル @returns 未消去か */
          (value) => !cells.has(value)) && roomMatches(plan, room));
      return;
    }
    const selectedFloor = this.editingFloor ? new Set(this.editingFloor.cells) : null;
    for (let y = sy; y < sy + size; y++) for (let x = sx; x < sx + size; x++) {
      if (x < 0 || y < 0 || x >= plan.cols * plan.division || y >= plan.rows * plan.division) continue;
      const value = key(x, y), oldPaint = plan.paint[value], oldFloor = plan.floors[value], oldSite = site.has(value);
      if (this.editingFloor) {
        const selected = selectedFloor!;
        if (this.gesture!.erase) { if (selected.has(value) && plan.floors[value] === this.editingFloor.material) { delete plan.floors[value]; selected.delete(value); } }
        else if (site.has(value) && this.floorAllowedAt({ x, y }) && (plan.floors[value] === undefined || selected.has(value))) { plan.floors[value] = this.editingFloor.material; selected.add(value); this.floorEditCells.add(value); }
      }
      else if (this.tool === 'name-brush') updateNameRangeCells(this.nameCells, [value], !!this.gesture!.erase);
      else if (this.tool === 'dig') { if (this.facility()!.floorplan!.site.includes(value)) site.add(value); else this.gesture!.skipped = true; }
      else if (this.tool === 'site') site.add(value); else if (this.tool === 'site-erase') site.delete(value);
      else if (this.tool === 'erase') {
        eraseEnvironment(plan, value, this.eraseTargets);
        if (this.eraseTargets.has('objects')) { const item = this.objectAt({ x, y }); if (item) { const index = plan.objects.indexOf(item); plan.objects.splice(index, 1); } }
        if (this.eraseTargets.has('stairs') && plan.stairs) delete plan.stairs[value];
        if (this.eraseTargets.has('tracks')) { eraseTrackCell(plan, { x, y }); delete plan.tracks[value]; }
        if (this.eraseTargets.has('track-points')) eraseTrackPoint(plan, value);
        if (this.eraseTargets.has('walkable')) { const index = plan.walkable.indexOf(value); if (index >= 0) plan.walkable.splice(index, 1); }
        if (this.eraseTargets.has('floors') && plan.floors[value] !== 'hole') delete plan.floors[value];
        if (this.eraseTargets.has('site') || this.eraseTargets.has('excavation')) site.delete(value);
      }
      else if (isEnvironmentTool(this.tool)) paintEnvironment(plan, value, this.tool);
      else if (this.tool === 'walkable') { if (!site.has(value)) this.gesture!.skipped = true; else if (supportsWalkable(plan, value)) { const walkable = this.gesture!.walkableSet ??= new Set(plan.walkable); if (!walkable.has(value)) { walkable.add(value); plan.walkable.push(value); } } else this.gesture!.notice = '上層の通行可能域は床材がある場所にだけ設定できます。'; }
      else if (this.tool === 'floor-erase') delete plan.floors[value]; else if (this.tool.startsWith('floor-') && Object.hasOwn(FLOOR_MATERIALS, this.tool.slice(6))) { if (site.has(value) && plan.floors[value] !== 'hole' && this.floorAllowedAt({ x, y })) plan.floors[value] = this.tool.slice(6) as FloorMaterial; else this.gesture!.skipped = true; }
      if ((this.tool === 'road' || this.tool === 'street' || this.tool === 'site' && !oldSite && (plan.paint[value] === 'road' || plan.paint[value] === 'street')) && site.has(value)) { const walkable = this.gesture!.walkableSet ??= new Set(plan.walkable); if (!walkable.has(value)) { walkable.add(value); plan.walkable.push(value); } }
      if (partial && (oldPaint !== plan.paint[value] || oldFloor !== plan.floors[value] || oldSite !== site.has(value))) changed.push(value);
    }
    if (this.editingFloor && selectedFloor) { this.editingFloor.cells = [...selectedFloor]; this.selection = this.editingFloor; }
    if (!partial || changesSite) plan.site = [...site];
    if (partial) invalidateFloorplanBrush(plan, changed, site);
    if (this.tool !== 'walkable') plan.walkable = plan.walkable.filter(
      /** 床を消した上層の通行指定を解除する。@param value セル @returns 下地があるか */
      (value) => supportsWalkable(plan, value));
    if (this.tool === 'erase') plan.entrances = plan.entrances.filter(
      /** チェックした主・副かつ塗った範囲の出入り口だけを削除する。@param entrance 出入り口 @returns 残すか */
      (entrance) => !this.eraseTargets.has(entrance.number === 1 ? 'entrance-main' : 'entrance-secondary') || entrance.x === null || entrance.y === null || entrance.x * plan.division < sx || entrance.x * plan.division > sx + size || entrance.y * plan.division < sy || entrance.y * plan.division > sy + size);

    if (this.tool === 'erase' && this.eraseTargets.has('walls')) {
      const cells = new Set<import('../../models/map.ts').CellKey>();
      for (let y = sy; y < sy + size; y++) for (let x = sx; x < sx + size; x++) if (x >= 0 && y >= 0 && x < plan.cols * plan.division && y < plan.rows * plan.division) cells.add(key(x, y));
      const candidate = eraseWallsInCells(plan, cells); plan.walls = candidate.walls; plan.fixtures = candidate.fixtures;
      if (plan.pillars) plan.pillars = plan.pillars.filter(/** ブラシに触れない柱を残す。@param pillar 柱 @returns 残すか */ pillar => !pillarCells(pillar, plan.division).some(/** 柱の一部が消去範囲か調べる。@param value セル @returns 接触するか */ value => cells.has(value)));
    }
  }
  /** ドラッグ中の接続IDを照合する。@param connection 接続 @returns 移動対象か */
  private matchesMovingConnection(connection: LevelConnection): boolean { return connection.id === this.gesture?.connection?.id; }
  /** ポインタ移動を壁プレビューまたはブラシへ反映する。@param event 移動 @returns なし */
  move(event: PointerEvent): void {
    if(this.buildingReview)return;
    if(this.gesture?.mode==='building-label'){const g=this.gesture,at=this.at(event),plan=this.plan()!;g.buildingLabel!.label={x:Math.max(0,Math.min(plan.cols*plan.division,g.last.x+at.x-g.start.x)),y:Math.max(0,Math.min(plan.rows*plan.division,g.last.y+at.y-g.start.y))};this.host.refresh();return;}
    const at = this.at(event), plan = this.plan()!;
    const hover = this.objectAt(at) ?? this.stationAt(at); let hoverId = hover?.paletteId;
    if (!hover) hoverId = shapeAt(plan.labels ?? [], at, plan.division)?.paletteId;
    element('#map-canvas').title = hoverId ? paletteColor(this.host.document(), 'floorplan', hoverId).name : '';
    element('#map-canvas').style.cursor = this.choosingRoomAxis ? 'default' : event.altKey ? 'grab' : this.gesture?.mode === 'entrance' ? 'grabbing' : this.tool === 'select' && this.entranceAt(at) ? 'grab' : '';
    if (at.x >= 0 && at.y >= 0 && at.x < plan.cols * plan.division && at.y < plan.rows * plan.division) { const p = point(Math.floor(at.x), Math.floor(at.y), plan.division); element('#coordinates').textContent = `列${columnName(p.X)} · 行${p.Y + 1} / X=${p.X} SX=${p.SX} Y=${p.Y} SY=${p.SY}`; }
    if (this.choosingRoomAxis) {
      const g=this.gesture;
      if(g?.mode==='room-axis') {
        const dx=at.x-g.start.x,dy=at.y-g.start.y;
        if(Math.max(Math.abs(dx),Math.abs(dy))*gridPixels(this.host.scale(),plan.division)>=4) {
          const axis=Math.abs(dy)>=Math.abs(dx)?'x':'y';this.roomAxisDraft={axis,value:Math.round(g.start[axis])};
        }
      } else if(at.x>=0&&at.y>=0&&at.x<=plan.cols*plan.division&&at.y<=plan.rows*plan.division) {
        this.roomAxisDraft={axis:'x',value:Math.round(at.x)};
      }
      this.host.refresh();return;
    }
    if (!this.gesture) return; const g = this.gesture;
    if(g.mode==='structure-move') {g.delta={x:Math.round(at.x)-g.start.x,y:Math.round(at.y)-g.start.y};this.structurePreview=placeStructure(g.before.facilities.find(this.matchesActive.bind(this))!.floorplan!,this.structureSelection!,g.delta,this.structureOperation==='コピー',true,this.structureGroundMove);this.host.refresh();return;}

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
    if(this.buildingReview)return;
    const pending = this.gesture, plan = this.plan(); if (!pending || !plan) return; const g = pending;
    if(g.mode==='building-label'){this.move(event);this.gesture=null;const canvas=element<HTMLCanvasElement>('#map-canvas');if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);this.host.commit(g.before);return;}
    if(g.mode==='structure-move') {
      this.move(event);this.gesture=null;const canvas=element<HTMLCanvasElement>('#map-canvas');if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);this.structurePreview=null;
      if(!g.delta!.x&&!g.delta!.y&&!this.structureGroundMove){this.host.refresh();return;}
      try{const root=g.before.facilities.find(this.matchesActive.bind(this))!.floorplan!,next=placeStructure(root,this.structureSelection!,g.delta!,this.structureOperation==='コピー',false,this.structureGroundMove);if(this.structureOperation==='コピー')for(const item of next.buildings??[])if(!(root.buildings??[]).some(/** 元の登録を照合する。@param old 元建物 @returns 同一か */old=>old.id===item.id))item.name=this.structureCopyName;this.facility()!.floorplan=next;this.clearStructure();this.host.commit(g.before);this.host.notify('構造を配置しました。');}catch(error){this.host.notify((error as Error).message,true);this.host.refresh();}return;
    }
    if(g.mode==='room-axis') {
      this.move(event);this.gesture=null;
      const canvas=element<HTMLCanvasElement>('#map-canvas');if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);
      const at=this.at(event),distance=Math.max(Math.abs(at.x-g.start.x),Math.abs(at.y-g.start.y))*gridPixels(this.host.scale(),plan.division);
      if(this.roomAxisDraft&&distance>=4){this.roomAxis=this.roomAxisDraft;this.roomAxisDraft=null;this.choosingRoomAxis=false;this.refreshRoomPreview();}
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
    if (g.mode === 'room') { await this.placeRoom(g); return; }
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
          const preset = list.find(/** 配置時の選択を探す。@param item プリセット @returns 一致するか */ item => item.id === this.fixturePresetIds[g.fixture!.kind]) ?? list[0];
          g.fixture.configuration = structuredClone(preset.configuration); g.fixture.bodyState = 'closed';
          if (g.fixture.kind === 'window') { g.fixture.shutters = this.newWindowShutters; g.fixture.shutterState = this.newWindowShutters ? 'open' : null; }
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
  /** 事前指定した条件で部屋群を一括確定する。@param g 部屋群ドラッグ @returns 完了 */
  private async placeRoomGroupGesture(g: Gesture): Promise<void> {
    if (!this.roomMirror && !g.delta!.x && !g.delta!.y) return;
    this.validateRoomConnections();
    let operation=this.roomOperation;
    const source=this.planFrom(g.before), mirror=g.chooseRoomOperation?null:this.roomMirror?this.roomAxis:null;
    let copy=operation==='コピー';
    const selected=selectRoomCells(source,[...new Set(source.rooms.filter(/** 選択部屋を取る。@param room 部屋 @returns 選択か */room=>g.roomIds!.includes(room.id)).flatMap(/** セルを取る。@param room 部屋 @returns セル */room=>room.cells))])!;
    const shared=selected.portions.filter(/** 選択外との共有壁を数える。@param portion 壁区間 @returns 共有か */portion=>portion.shared).length;
    const values=await this.host.dialog.open('部屋の配置',[
      ...(g.chooseRoomOperation?[{id:'operation',label:'操作',type:'select' as const,value:operation,options:['移動','コピー']}]:[]),
      ...(!copy||g.chooseRoomOperation?[{id:'copy',label:'共有する壁をコピーする',type:'checkbox' as const,value:'true',...(g.chooseRoomOperation?{showWhen:{id:'operation',value:'移動'}}:{})}]:[]),
      {id:'merge',label:'設置先の壁にマージする',type:'checkbox',value:'false'},
    ],`${g.roomIds!.length}部屋を${mirror?'鏡面':''}${operation}します。敷地は変更しません。`,
    /** 隣室の解除を事前に知らせる。@param inputs 配置条件 @returns 警告 */
    (inputs:Record<string,string>):string=>{const operation=g.chooseRoomOperation?inputs.operation:this.roomOperation,copy=operation==='コピー';const note=`共有壁は${shared}区間あります。敷地は移動・コピーしません。\n${g.roomIds!.length}部屋を${mirror?'鏡面':''}${operation}します。\n`;try{const candidate=placeRoomGroup(source,g.roomIds!,g.delta!,mirror,copy,inputs.copy==='true',inputs.merge==='true');return note+(candidate.released.length?`警告：「${candidate.released.join('」「')}」は境界が変わるため、部屋の設定が解除されます。`: '配置候補を確認して確定してください。');}catch(error){return note+(error as Error).message;}},'配置を確定');
    if(!values)return;
    if(g.chooseRoomOperation){operation=values.operation as '移動'|'コピー';copy=operation==='コピー';}
    const candidate=placeRoomGroup(source,g.roomIds!,g.delta!,mirror,copy,values.copy==='true',values.merge==='true');
    const root=structuredClone(this.facility()!.floorplan!);this.setFloor(root,candidate.plan);validateLevels(root);this.replacePlan(candidate.plan);this.selection=null;this.roomAxis=null;this.choosingRoomAxis=false;this.host.commit(g.before);
    this.host.notify(candidate.released.length?`配置しました。「${candidate.released.join('」「')}」の部屋設定を解除しました。`:`${g.roomIds!.length}部屋を${mirror?'鏡面':''}${operation}しました。`,!!candidate.released.length);
  }
  /** 部屋の配置条件を確認し、一括で確定する。@param g 部屋ドラッグ @returns 操作完了 */
  private async placeRoom(g: Gesture): Promise<void> {
    try {
      await this.placeRoomGroupGesture(g);
    } catch (error) { this.host.notify((error as Error).message, true); }
    finally { this.roomPreview = null; if(this.roomMirror && this.roomAxis && this.selectedRoomIds().length)this.refreshRoomPreview(); this.host.refresh(); }
  }
  /** 中断されたドラッグを元へ戻す。@param なし @returns なし */
  cancel(): void { if(this.buildingReview)this.cancelBuildingReview();this.pendingBuildingAnchor=null;this.clearStructure();this.resetRoomOperation();this.roomDraftId = null; this.connectionPreview = null; if (this.gesture) this.host.replace(this.gesture.before); this.gesture = null; this.roomPreview = null; this.roomRegionPreview = null; }
  /** 右クリックで対象と削除操作を選ぶ。@param event 右クリック @returns なし */
  context(event: MouseEvent): void {
    if(this.buildingReview){event.preventDefault();element('#context').hidden=true;return;}
    event.preventDefault(); const plan = this.plan(); if (!plan) return;
    const at = this.at(event), rect = element('#map-canvas').getBoundingClientRect(), menu = element('#context');
    const building=this.buildingNameAt(at);
    if(building){this.selection={kind:'building',id:building.id};this.resetRoomOperation();this.editingFloor=null;this.editingObject=null;this.editingStation=null;this.host.refresh();menu.replaceChildren();this.buildingNameControls(menu,building);menu.hidden=false;menu.style.left=`${Math.max(0,Math.min(event.clientX,window.innerWidth-menu.offsetWidth))}px`;menu.style.top=`${Math.max(0,Math.min(event.clientY,window.innerHeight-menu.offsetHeight))}px`;return;}

    if(this.tool==='structure'){menu.replaceChildren();if(this.structureSelection)this.button(menu,'plan-delete','選択した構造を削除');menu.hidden=!this.structureSelection;menu.style.left=`${event.clientX}px`;menu.style.top=`${event.clientY}px`;return;}

    if(this.roomMirror&&this.selectedRoomIds().length){
      if(this.gesture?.mode==='room-axis')this.gesture=null;
      this.roomAxis=null;this.roomAxisDraft=null;this.roomPreview=null;this.choosingRoomAxis=true;menu.hidden=true;this.host.refresh();return;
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
  async drop(event: DragEvent): Promise<void> { if(this.buildingReview){event.preventDefault();return;} const kind = event.dataTransfer?.getData('text/plain'); if (kind === 'storymap:furniture' || kind === 'storymap:landscape') { await this.placeObject(this.at(event), kind.slice(9) as ObjectKind); return; } if (this.plan()?.level === '地下1階') return; if (event.dataTransfer?.getData('text/plain') !== 'storymap:station') return; const at = this.at(event), plan = this.plan()!; if (at.x >= 0 && at.y >= 0 && at.x < plan.cols * plan.division && at.y < plan.rows * plan.division) this.placeStation(at); }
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
