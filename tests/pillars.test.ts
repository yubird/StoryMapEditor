import { restorePillarRoomRanges } from '../src/features/floorplan/pillar-room-compat.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDocument,addFacility} from '../src/features/map/document.ts';
import {createFloorplan,changePlanDivision,addPlanEdge,makeFixture} from '../src/features/floorplan/document.ts';
import {pillarPlacementError,pillarCells,pillarAt,rectangularPillar,validatePillars} from '../src/features/floorplan/pillars.ts';
import {detectRoom,registerRoom,roomMatches} from '../src/features/floorplan/rooms.ts';
import {placeRegisteredRoom} from '../src/features/floorplan/room-placement.ts';
import {canWalkBetween} from '../src/features/floorplan/walkability.ts';
import {canPlaceConnection,validateLevels} from '../src/features/floorplan/levels.ts';
import {parseDocument} from '../src/features/persistence/files.ts';
import {makeObject,objectPlacementError} from '../src/features/placed-assets/objects.ts';
import {snapObject} from '../src/features/placed-assets/object-snap.ts';
import {duplicatePlaced} from '../src/features/placed-assets/duplicate.ts';
import {point,position,rectangle} from '../src/utils/grid.ts';

/** 全面敷地と床を用意する。@param なし @returns 文書と間取り */
function setup(){const doc=createDocument(),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,false);facility.floorplan=plan;plan.entrances=[];plan.site=rectangle({x:0,y:0},{x:63,y:63});for(const at of plan.site)plan.floors[at]='wood';return{doc,plan,facility};}
/** 床条件・矩形・障害物・開口を検証する。@param なし @returns なし */
function placement():void{
 const{plan}=setup(),pillar=rectangularPillar({x:8,y:8},{x:10,y:12},4,'pillar');assert.equal(pillarPlacementError(plan,pillar),null);plan.pillars=[pillar];assert.equal(pillarCells(pillar,4).length,8);assert.equal(pillarAt(plan,{x:9,y:9})?.id,'pillar');assert.equal(pillarAt(plan,{x:10,y:9}),undefined);
 delete plan.floors['8,8'];assert.match(pillarPlacementError(plan,pillar)!,/床材/);plan.floors['8,8']='hole';assert.match(pillarPlacementError(plan,pillar)!,/床材/);plan.floors['8,8']='wood';
 assert.match(pillarPlacementError(plan,{...pillar,id:'overlap'})!,/他の柱/);assert.match(pillarPlacementError(plan,{...pillar,width:1.25})!,/範囲/);
 const item=makeObject('furniture',2,2,4);assert.match(objectPlacementError(plan,item)!,/柱/);plan.objects=[item];assert.match(pillarPlacementError(plan,pillar)!,/家具/);plan.objects=[];
 plan.walls=[{id:'wall',kind:'wall',start:point(4,10,4),end:point(16,10,4)}];plan.fixtures=[makeFixture(plan.walls[0],4,'door',4,2)];assert.match(pillarPlacementError(plan,pillar)!,/戸・窓/);
}
test('柱は床のある矩形だけに設置でき、家具・他の柱・建具と重ならない',placement);
/** 柱は歩行・接続を遮断せず、家具は実外形へ吸着する。@param なし @returns なし */
function collisions():void{
 const{plan}=setup(),pillar=rectangularPillar({x:12,y:8},{x:14,y:16},4,'pillar');plan.pillars=[pillar];plan.walkable=[...plan.site];assert.equal(canWalkBetween(plan,{x:11,y:10},{x:12,y:10}),true);assert.equal(canWalkBetween(plan,{x:10,y:10},{x:11,y:10}),true);
 const connection={id:'ladder',kind:'ladder' as const,stairKind:'standard' as const,width:1 as const,direction:'top' as const,origin:{x:3,y:2},sourceLevel:1,target:2,previousFloors:{}};assert.equal(canPlaceConnection(plan,connection),true);
 const item=makeObject('furniture',4,2,4);item.origin=point(14,8,4);assert.equal(objectPlacementError(plan,item),null);assert.deepEqual(position(snapObject(plan,item,96).origin,4),{x:14,y:8});
 delete plan.floors['12,8'];assert.throws(/** 柱の床削除を拒否する。@param なし @returns なし */()=>validateLevels(plan),/柱/);
}
test('独立柱は通行と接続の障害物にせず、家具が柱表面へ接触できる',collisions);
/** 柱の下を部屋に含め、面積と移動・コピーを維持する。@param なし @returns なし */
function rooms():void{
 const{plan}=setup();plan.floors={};for(const at of rectangle({x:8,y:8},{x:23,y:23}))plan.floors[at]='wood';
 plan.walls=[{id:'top',kind:'wall',start:point(8,8,4),end:point(24,8,4)},{id:'right',kind:'wall',start:point(24,8,4),end:point(24,24,4)},{id:'bottom',kind:'wall',start:point(24,24,4),end:point(8,24,4)},{id:'left-top',kind:'wall',start:point(8,8,4),end:point(8,12,4)},{id:'left-bottom',kind:'wall',start:point(8,16,4),end:point(8,24,4)}];
 assert.equal(detectRoom(plan,{x:16,y:16}),null);plan.walls.push({id:'left-close',kind:'wall',start:point(8,12,4),end:point(8,16,4)});plan.pillars=[rectangularPillar({x:8,y:12},{x:10,y:16},4,'boundary')];const room=registerRoom(plan,{x:16,y:16},'室');assert.equal(room.cells.length,256);assert.equal(detectRoom(plan,{x:8,y:12})!.cells.length,256);assert.equal(roomMatches(plan,room),true);
 const copy=placeRegisteredRoom(plan,room.id,{x:32,y:0},true,true,false).plan;assert.equal(copy.pillars?.length,2);assert.notEqual(copy.pillars![0].id,copy.pillars![1].id);assert.equal(copy.rooms[1].cells.length,256);
 const moved=placeRegisteredRoom(plan,room.id,{x:32,y:0},false,true,false).plan;assert.equal(moved.pillars?.length,1);assert.equal(position(moved.pillars![0].origin,4).x,40);validatePillars(moved);

 plan.pillars!.push(rectangularPillar({x:16.5,y:16.5},{x:17,y:17},4,'inside'));assert.equal(roomMatches(plan,room),true);assert.equal(room.cells.length,256);validateLevels(plan);const internalCopy=placeRegisteredRoom(plan,room.id,{x:32,y:0},true,true,false).plan;assert.equal(internalCopy.pillars!.length,4);assert.equal(internalCopy.rooms[1].cells.length,256);
 const legacy=structuredClone(plan);legacy.rooms[0].cells=legacy.rooms[0].cells.filter(/** 旧実装の柱穴を再現する。@param at セル @returns 残すか */at=>!pillarCells(plan.pillars![1],4).includes(at));assert.equal(legacy.rooms[0].cells.length,255);restorePillarRoomRanges(legacy);assert.equal(legacy.rooms[0].cells.length,256);assert.equal(roomMatches(legacy,legacy.rooms[0]),true);
}
test('柱を部屋範囲に含め、内部柱・境界柱を部屋と移動コピーする',rooms);
/** 保存・旧データ・分割・行列・施設コピーを検証する。@param なし @returns なし */
function persistence():void{
 const{doc,plan,facility}=setup();assert.deepEqual(parseDocument(JSON.stringify(doc)),doc);plan.pillars=[rectangularPillar({x:8,y:8},{x:12,y:12},4,'pillar')];assert.deepEqual(parseDocument(JSON.stringify(doc)),doc);
 const coarse=changePlanDivision(plan,2);assert.equal(coarse.pillars![0].width,2);assert.deepEqual(position(coarse.pillars![0].origin,2),{x:4,y:4});addPlanEdge(coarse,'left',1);assert.equal(position(coarse.pillars![0].origin,2).x,6);
 const copy=duplicatePlaced(facility,4,4,{x:24,y:24});assert.notEqual(copy.floorplan!.pillars![0].id,plan.pillars[0].id);
 const invalid=JSON.parse(JSON.stringify(doc));invalid.facilities[0].floorplan.pillars[0].width=0;assert.throws(/** 不正な柱を拒否する。@param なし @returns 読込結果 */()=>parseDocument(JSON.stringify(invalid)));
}
test('柱の保存往復・省略された旧データ・分割と行列・独立IDの複製',persistence);

/** 半セル座標・寸法の床判定・接触・保存と分割変更を検証する。@param なし @returns なし */
function halfCells():void{
 const{doc,plan}=setup(),pillar=rectangularPillar({x:8.5,y:8.5},{x:10,y:10},4,'half');plan.pillars=[pillar];assert.equal(pillarPlacementError(plan,pillar),null);assert.deepEqual(pillarCells(pillar,4),['8,8','9,8','8,9','9,9']);
 delete plan.floors['8,8'];assert.match(pillarPlacementError(plan,pillar)!,/床材/);plan.floors['8,8']='wood';plan.walkable=[...plan.site];assert.equal(canWalkBetween(plan,{x:7,y:8},{x:8,y:8}),true);
 const item=makeObject('furniture',3,2,4);item.origin=point(10,8.5,4);assert.equal(objectPlacementError(plan,item),null);item.origin=point(9.5,8.5,4);assert.match(objectPlacementError(plan,item)!,/柱/);
 assert.deepEqual(parseDocument(JSON.stringify(doc)),doc);assert.match(pillarPlacementError(plan,{...pillar,origin:point(8.25,8.5,4)})!,/範囲/);
 assert.throws(/** 半セル未満の分割変換を拒否する。@param なし @returns 変換結果 */()=>changePlanDivision(plan,2),/柱/);
 plan.pillars=[rectangularPillar({x:8,y:8},{x:9,y:9},4,'coarse')];const coarse=changePlanDivision(plan,2);assert.equal(coarse.pillars![0].width,.5);assert.equal(pillarPlacementError(coarse,coarse.pillars![0]),null);
}
test('柱は半分割セル刻みの原点と寸法を持ち、交差する全床セル・実形状・保存を検証する',halfCells);
