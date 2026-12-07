import {floorplanOverview} from '../../../src/features/mcp/floorplan-overview.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {structureDocument} from '../../helpers/structure.ts';
import {buildingLabelCenter,buildingAt,confirmedBuildingSelection,detectBuilding,updateBuilding,validateBuildingOverlap,reviewEditedBuildings,type PlanBuilding} from '../../../src/features/floorplan/buildings.ts';
import {selectStructure} from '../../../src/features/floorplan/structure-selection.ts';
import {deleteBuildingLevel,placeStructure,deleteStructure} from '../../../src/features/floorplan/structure-edit.ts';
import {parseMapModel} from '../../../src/features/persistence/files.ts';
import {installConnection} from '../../../src/features/floorplan/levels.ts';
import {floorAt} from '../../../src/features/floorplan/floors.ts';
import {addPlanEdge,deletePlanLines,makeFixture} from '../../../src/features/floorplan/document.ts';
import {duplicatePlaced} from '../../../src/features/placed-assets/duplicate.ts';
import {removeLayout} from '../../../src/features/floorplan/connection-layout.ts';
import type {StructureSelection} from '../../../src/features/floorplan/structure-selection.ts';
import type {Floorplan} from '../../../src/features/floorplan/model.ts';
/** 1階の指定床から建物を登録する。@param root 1階 @param id 建物ID @param x 列 @param y 行 @returns 登録建物 */
function register(root:Floorplan,id='A',x=10,y=10):PlanBuilding{const building:PlanBuilding={id,name:id,subtitle:'補足',anchor:{x,y},label:{x,y},selection:selectStructure(root,1,{x,y})!,needsReview:false,fontSize:12};root.buildings??=[];root.buildings.push(building);return building;}
/** 保存情報と確認待ち状態を保持する。@param なし @returns なし */
function persistence():void{const doc=structureDocument(),root=doc.facilities[0].floorplan!,building=register(root);building.needsReview=true;assert.deepEqual(parseMapModel(JSON.stringify(doc)).facilities[0].floorplan!.buildings,root.buildings);assert.throws(/** 古い範囲を拒否する。@param なし @returns 範囲 */()=>confirmedBuildingSelection(building),/更新/);}
test('建物名・補足・表示位置・確認待ちと範囲を保存往復する',persistence);
/** 構造の変更だけを検知して通知を一度にする。@param なし @returns なし */
function editing():void{const before=structureDocument(),root=before.facilities[0].floorplan!;register(root);register(root,'B',62,10);const after=structuredClone(before),next=after.facilities[0].floorplan!;next.floors['10,10']='stone';assert.equal(reviewEditedBuildings(before,after),true);assert.equal(next.buildings![0].needsReview,true);assert.equal(next.buildings![1].needsReview,false);assert.equal(reviewEditedBuildings(after,structuredClone(after)),false);assert.equal(root.buildings![0].needsReview,false);}
test('編集範囲に関係する建物だけ確認待ちにする',editing);
/** 接続撤去で切れた地下を1階からの更新で除く。@param なし @returns なし */
function detach():void{const root=structureDocument().facilities[0].floorplan!,building=register(root);removeLayout(root,root.connections![2]);building.needsReview=true;assert.equal(buildingAt(root,0,{x:22,y:26})?.id,'A');updateBuilding(root,'A');assert.equal(building.needsReview,false);assert.equal(building.selection.levels[0].floors.length,0);assert.equal(buildingAt(root,0,{x:22,y:26}),undefined);assert.ok(root.basement!.floors['22,26']);assert.deepEqual(detectBuilding(root,building),building.selection);}
test('地下から登録を選べても再検出は1階基準で孤立地下を登録から外す',detach);
/** 他建物との接続は明示的な併合まで拒否する。@param なし @returns なし */
function merging():void{const root=structureDocument().facilities[0].floorplan!;register(root);register(root,'B',62,10);for(let x=32;x<60;x++)root.floors[`${x},10`]='wood';const original=structuredClone(root.buildings);assert.throws(/** 併合なしの更新を拒否する。@param なし @returns なし */()=>updateBuilding(root,'A'),/接続/);assert.deepEqual(root.buildings,original);updateBuilding(root,'A',['B']);assert.equal(root.buildings!.length,1);assert.equal(root.buildings![0].name,'A');assert.ok(root.buildings![0].selection.levels[1].floors.includes('62,10'));}
test('接続する登録済み建物は明示的な併合でだけ統合する',merging);
/** 別階の平面重複を拒否し登録名と移動先を保持する。@param なし @returns なし */
function placement():void{const root=structureDocument().facilities[0].floorplan!,building=register(root),selection=building.selection;const moved=placeStructure(root,selection,{x:48,y:48},false);assert.deepEqual(moved.buildings![0].anchor,{x:58,y:58});assert.equal(moved.buildings![0].name,'A');assert.deepEqual(detectBuilding(moved,moved.buildings![0]),moved.buildings![0].selection);const copied=placeStructure(root,selection,{x:48,y:48},true);assert.equal(copied.buildings!.length,2);assert.notEqual(copied.buildings![0].id,copied.buildings![1].id);const removed=deleteStructure(root,selection);assert.equal(removed.buildings!.length,0);const candidate=structuredClone(selection);assert.throws(/** 同一投影の別登録を拒否する。@param なし @returns なし */()=>validateBuildingOverlap(root,candidate),/重な/);}
test('建物の移動コピー削除は登録情報を追従し平面重複を拒否する',placement);
/** 孤立した地下を1階の空き敷地に移す。@param なし @returns なし */
function groundMove():void{const root=structureDocument().facilities[0].floorplan!;removeLayout(root,root.connections![2]);const selection=selectStructure(root,0,{x:22,y:26})!;assert.throws(/** 既存の景観との衝突を拒否する。@param なし @returns 配置結果 */()=>placeStructure(root,selection,{x:64,y:64},false,false,true),/景観/);const next=placeStructure(root,selection,{x:64,y:40},false,false,true);assert.equal(next.floors['86,66'],'earth');assert.equal(next.basement!.floors['22,26'],undefined);assert.equal(next.basement!.site.length,0);}
test('孤立した地下構造を1階の空いた敷地へ移動する',groundMove);

/** 複数棟がある同じ階から一棟だけ削除する。@param なし @returns なし */
function buildingLevelDeletion():void{
 const root=structureDocument().facilities[0].floorplan!;register(root);
 installConnection(root,{id:'separate-up',kind:'ladder',stairKind:'steep',width:.5,direction:'right',sourceLevel:1,target:2,origin:{x:15,y:3},parentWallId:'separate-left',previousFloors:{}});
 const upper=floorAt(root,2)!;for(let y=8;y<16;y++)for(let x=60;x<68;x++)if(!upper.floors[`${x},${y}`])upper.floors[`${x},${y}`]='stone';register(root,'B',62,10);
 const other=structuredClone(root.buildings![1]),top=deleteBuildingLevel(root,'A',3),next=deleteBuildingLevel(top,'A',2);assert.equal(next.buildings!.length,2);assert.deepEqual(next.buildings![1],other);assert.equal(floorAt(next,2)!.floors['62,10'],'stone');assert.equal(floorAt(next,2)!.floors['10,10'],undefined);assert.equal(root.upperFloors!.length,2);
}
test('一棟の最上層だけ削除して同じ階の別棟を保持する',buildingLevelDeletion);
/** 分割・行列変更で基準位置と古い登録範囲を一緒に変換する。@param なし @returns なし */
function gridChanges():void{const doc=structureDocument(),root=doc.facilities[0].floorplan!;register(root);addPlanEdge(root,'left',1);assert.equal(root.buildings![0].anchor.x,14);assert.equal(root.buildings![0].needsReview,false);assert.ok(root.buildings![0].selection.levels[1].floors.includes('14,10'));doc.facilities[0].floorplan=root;assert.doesNotThrow(/** 保存往復する。@param なし @returns 文書 */()=>parseMapModel(JSON.stringify(doc)));}
test('行列追加は建物の基準位置・登録範囲・名称を追従して確認済みを維持する',gridChanges);

/** 地域マップの施設コピーでも建物登録の参照を独立させる。@param なし @returns なし */
function facilityCopy():void{const doc=structureDocument(),source=doc.facilities[0];register(source.floorplan!);const copy=duplicatePlaced(source,doc.division,doc.division,{x:20,y:20}),building=copy.floorplan!.buildings![0];assert.notEqual(building.id,source.floorplan!.buildings![0].id);assert.deepEqual(detectBuilding(copy.floorplan!,building),building.selection);assert.notEqual(building.selection.levels[1].walls[0],source.floorplan!.buildings![0].selection.levels[1].walls[0]);}
test('施設の複製でも建物IDと登録範囲の参照を独立させる',facilityCopy);

/** 角だけの接触を除き、壁へ重なる柱を含める。@param なし @returns なし */
function contactBoundaries():void{
 const root=structureDocument().facilities[0].floorplan!;root.connections=[];delete root.basement;root.upperFloors=[];root.rooms=[];root.objects=[];root.labels=[];root.walls=[];root.pillars=[];root.floors={'10,10':'wood','11,11':'stone'};
 assert.deepEqual(selectStructure(root,1,{x:10,y:10})!.levels[1].floors,['10,10']);
 root.floors={'8,8':'wood'};root.walls=[{id:'end',kind:'wall',start:{X:1,Y:2,SX:0,SY:0},end:{X:2,Y:2,SX:0,SY:0}}];root.pillars=[{id:'corner',origin:{X:2,Y:2,SX:0,SY:0},width:1,height:1}];
 assert.deepEqual(selectStructure(root,1,{x:5,y:8},'end')!.levels[1].pillars,[]);
 root.pillars=[{id:'embedded',origin:{X:1,Y:1,SX:3.5,SY:3.5},width:1,height:1}];for(const at of ['7,7','8,7','7,8'] as const)root.floors[at]='wood';
 assert.deepEqual(selectStructure(root,1,{x:5,y:8},'end')!.levels[1].pillars,['embedded']);
}
test('床材の角と壁端の柱の角は接続せず壁に重なる柱を含める',contactBoundaries);

/** 地下の掘削範囲だけの編集でも所属範囲を確認待ちにする。@param なし @returns なし */
function excavationReview():void{const before=structureDocument();register(before.facilities[0].floorplan!);register(before.facilities[0].floorplan!,'B',62,10);const after=structuredClone(before);after.facilities[0].floorplan!.basement!.site.push('32,24');assert.equal(reviewEditedBuildings(before,after),true);assert.equal(after.facilities[0].floorplan!.buildings![0].needsReview,true);assert.equal(after.facilities[0].floorplan!.buildings![1].needsReview,false);}
test('地下の掘削だけの拡張も関係する建物だけ確認待ちにする',excavationReview);

/** 凹形・穴・階段穴を避けて名称の中央を求める。@param なし @returns なし */
function labelCenters():void{
 const root=structureDocument().facilities[0].floorplan!;root.rooms=[];root.walls=[];root.pillars=[];
 const shape=['0,0','1,0','2,0','0,1','2,1','0,2','1,2','2,2'] as const;
 const selection:StructureSelection={levels:{1:{floors:[...shape],walls:[],pillars:[],objects:[],rooms:[],labels:[],site:[]}},connections:[],count:shape.length};
 root.floors={};for(const value of shape)root.floors[value]='wood';let at=buildingLabelCenter(root,selection);assert.ok(root.floors[`${Math.floor(at.x)},${Math.floor(at.y)}`]);assert.equal((at.x-1.5)**2+(at.y-1.5)**2,1);
 root.floors['1,0']='hole';at=buildingLabelCenter(root,selection);assert.notEqual(root.floors[`${Math.floor(at.x)},${Math.floor(at.y)}`],'hole');
 const uShape=['0,0','0,1','0,2','1,2','2,2','2,1','2,0'] as const;root.floors={};for(const value of uShape)root.floors[value]='wood';selection.levels[1].floors=[...uShape];at=buildingLabelCenter(root,selection);assert.ok(root.floors[`${Math.floor(at.x)},${Math.floor(at.y)}`]);
 root.floors={'5,7':'wood'};selection.levels[1].floors=['5,7'];assert.deepEqual(buildingLabelCenter(root,selection),{x:5.5,y:7.5});
}
test('建物名の中央はコの字・中庭・階段穴を避け一セルにも対応する',labelCenters);

/** 空白行列の追加削除では全建物の確認状態と移動後の登録範囲を保持する。@param なし @returns なし */
function blankResizeReview():void{
 const before=structureDocument(),root=before.facilities[0].floorplan!;register(root);register(root,'B',62,10);
 for(const edge of ['left','right','top','bottom'] as const){const after=structuredClone(before),next=after.facilities[0].floorplan!;next.buildings![1].needsReview=true;addPlanEdge(next,edge,2);assert.equal(reviewEditedBuildings(before,after),false);assert.equal(next.buildings![0].needsReview,false);assert.equal(next.buildings![1].needsReview,true);assert.deepEqual(detectBuilding(next,next.buildings![0]),next.buildings![0].selection);
 const expanded=structuredClone(after),axis=edge==='left'||edge==='right'?'x':'y',start=edge==='left'||edge==='top'?0:(axis==='x'?next.cols:next.rows)-2;deletePlanLines(next,axis,start,start+1);assert.equal(reviewEditedBuildings(expanded,after),false);assert.equal(next.buildings![0].needsReview,false);assert.equal(next.buildings![1].needsReview,true);assert.deepEqual(next.buildings![0],root.buildings![0]);}
}
test('空白の描画域を四辺で追加削除しても建物は要確認にならず既存の要確認も保持する',blankResizeReview);

/** 塀とその戸だけの編集は接する建物を要確認にせず、壁への変更は検知する。@param なし @returns なし */
function fenceReview():void{const before=structureDocument(),root=before.facilities[0].floorplan!;root.walls.push({id:'fence',kind:'fence',start:{X:8,Y:2,SX:0,SY:0},end:{X:15,Y:2,SX:0,SY:0}});register(root);for(const action of ['move','delete','gate']as const){const after=structuredClone(before),plan=after.facilities[0].floorplan!;if(action==='move')plan.walls.at(-1)!.end.X++;if(action==='delete')plan.walls.pop();if(action==='gate')plan.fixtures.push(makeFixture(plan.walls.at(-1)!,4,'door',1,4));assert.equal(reviewEditedBuildings(before,after),false);assert.equal(plan.buildings![0].needsReview,false);}const after=structuredClone(before);after.facilities[0].floorplan!.walls.at(-1)!.kind='wall';assert.equal(reviewEditedBuildings(before,after),true);}
test('塀と塀上の戸の編集は建物を要確認にせず壁への変更は検知する',fenceReview);

/** 塀でつながる登録建物同士を独立したまま再探索し保存する。@param なし @returns なし */
function fenceRegistration():void{
 const doc=structureDocument(),root=doc.facilities[0].floorplan!;root.walls.push({id:'bridge-fence',kind:'fence',start:{X:8,Y:2,SX:0,SY:0},end:{X:15,Y:2,SX:0,SY:0}});const first=register(root),second=register(root,'B',62,10);validateBuildingOverlap(root,second.selection,new Set([second.id]));const original=structuredClone(root.buildings);first.needsReview=true;second.needsReview=true;updateBuilding(root,'A');updateBuilding(root,'B');assert.deepEqual(root.buildings,original);assert.deepEqual(parseMapModel(JSON.stringify(doc)).facilities[0].floorplan!.buildings,original);assert.equal(first.selection.levels[1].walls.includes('bridge-fence'),false);assert.equal(second.selection.levels[1].walls.includes('bridge-fence'),false);
}
test('塀だけで接続する二棟は登録・範囲更新で併合せず保存できる',fenceRegistration);

/** 登録時の階・部屋IDを地下や上階からも追えることを確かめる。@param なし @returns なし */
function registeredOverview():void {
  const root=structureDocument().facilities[0].floorplan!,main=register(root),annex=register(root,'別棟',62,10);
  main.needsReview=true;
  const upper=root.upperFloors![0],upperRoom=upper.rooms[0];
  upperRoom.name=root.rooms[0].name;
  upper.rooms.push({...upperRoom,id:'unassigned',name:'未所属'});
  main.selection.levels[2].rooms.push('削除済み');
  const diagram={workId:'work',mode:'floorplan' as const,facilityId:'facility',floorNumber:2};
  const overview=floorplanOverview(root,diagram);
  const [a,b]=overview.buildings;
  assert.equal(overview.site.shape,undefined);
  assert.equal(a.needsReview,true);
  for (const [number,plan] of [[0,root.basement!],[1,root],[2,upper]] as const) {
    const floor=a.floors.find(/** 階の明細を探す。@param row 明細 @returns 一致するか */ row=>row.number===number)!;
    assert.deepEqual(floor.diagram,{...diagram,floorNumber:number});
    assert.equal(floor.rooms[0].id,plan.rooms[0].id);
  }
  assert.deepEqual(a.floors.find(/** 上階を探す。@param row 明細 @returns 2階か */ row=>row.number===2)?.rooms.at(-1),{id:'削除済み',name:null});
  assert.equal(b.id,annex.id);
  assert.deepEqual(b.floors.map(/** 登録階だけを列挙する。@param row 階 @returns 階番号 */ row=>row.number),[1]);
  assert.equal(overview.floors.find(/** 上階を探す。@param row 明細 @returns 2階か */ row=>row.number===2)?.unassignedRooms[0].id,'unassigned');
}
test('MCPの建物一覧は地下・上階・別棟の登録時の部屋IDと未所属を区別する',registeredOverview);
