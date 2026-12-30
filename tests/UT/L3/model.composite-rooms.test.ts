/**
 * @file 複数の閉じた空間を一室にまとめたときに部屋の構成と名称位置を保てることを確認する。
 * @see [地域・間取りの基本編集](../../../docs/specs/L5/editor.floorplan-editing.md)
 * @see [部屋群の配置判定](../../../docs/specs/L3/model.move-room.md)
 */
import { roomLabelPosition, normalizeRoomLabels } from '../../../src/features/floorplan/room-label.ts';
import { encodePackage } from '../../../src/features/persistence/package-file.ts';
import { readPackageModel } from '../../helpers/package.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan, makeFixture, fixtureOffsets } from '../../../src/features/floorplan/document.ts';
import { detectRoom, selectRoomCells, registerRoomCells, roomMatches } from '../../../src/features/floorplan/rooms.ts';
import { placeRoomGroup } from '../../../src/features/floorplan/room-group.ts';
import { parseMapModel } from '../../../src/features/persistence/map-reader.ts';
import { point, position } from '../../../src/utils/grid.ts';

/** 寝室と押入れ、独立した隣室を持つ間取りを作る。@param なし @returns 文書と各閉塞空間 */
function setup() {
  const doc=createDocument(),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,true);facility.floorplan=plan;plan.entrances=[];
  plan.walls=[
    {id:'top',kind:'wall',start:point(4,4,4),end:point(16,4,4)},
    {id:'right',kind:'wall',start:point(16,4,4),end:point(16,16,4)},
    {id:'bottom',kind:'wall',start:point(16,16,4),end:point(4,16,4)},
    {id:'left',kind:'wall',start:point(4,16,4),end:point(4,4,4)},
    {id:'partition',kind:'wall',start:point(4,8,4),end:point(16,8,4)},
    {id:'neighbor-top',kind:'wall',start:point(20,4,4),end:point(24,4,4)},
    {id:'neighbor-right',kind:'wall',start:point(24,4,4),end:point(24,8,4)},
    {id:'neighbor-bottom',kind:'wall',start:point(24,8,4),end:point(20,8,4)},
    {id:'neighbor-left',kind:'wall',start:point(20,8,4),end:point(20,4,4)},
  ];
  plan.fixtures=[makeFixture(plan.walls[4],4,'door',2,4)];
  const bedroom=detectRoom(plan,{x:6,y:10},false)!.cells,closet=detectRoom(plan,{x:6,y:6},false)!.cells,neighbor=detectRoom(plan,{x:21,y:5},false)!.cells;
  for(const value of bedroom)plan.floors[value]='tatami';for(const value of closet)plan.floors[value]='wood';
  return {doc,plan,bedroom,closet,neighbor};
}
/** 複合部屋の認識・内部壁の移動コピー・補足と文字方向の保持を確認する。@param なし @returns なし */
function composite():void{
  const {doc,plan,bedroom,closet}=setup(),room=registerRoomCells(plan,[...bedroom,...closet],'寝室',undefined,'押入れを含む');room.writing='vertical';room.fontSize=36;room.label=point(10.25,10.75,4);
  assert.equal(roomMatches(plan,room),true);const selected=selectRoomCells(plan,room.cells)!;assert.equal(selected.cells.length,144);
  assert.ok(selected.portions.some(partition));
  /** 内部の仕切り壁を照合する。@param portion 壁区間 @returns 内部壁か */
  function partition(portion:{wallId:string;shared:boolean}):boolean{return portion.wallId==='partition'&&!portion.shared;}
  for(const copy of [false,true]){
    const result=placeRoomGroup(plan, [room.id], {x:0,y:16}, null, copy, true, false),placed=result.plan.rooms.at(-1)!;
    assert.equal(roomMatches(result.plan,placed),true);assert.equal(placed.cells.length,144);assert.equal(placed.subtitle,room.subtitle);assert.equal(placed.writing,'vertical');assert.equal(placed.fontSize,36);assert.deepEqual(position(placed.label!,4),{x:10.25,y:26.75});
    assert.equal(result.plan.fixtures.length,copy?2:1);
    const fixture=result.plan.fixtures.at(-1)!;assert.deepEqual(fixtureOffsets(fixture,4),fixtureOffsets(plan.fixtures[0],4));
    let internal=false;for(const wall of result.plan.walls)if(fixture.parentId===wall.id){assert.equal(wall.start.Y,6);internal=true;}assert.ok(internal);
    const next=structuredClone(doc);next.facilities[0].floorplan=result.plan;assert.deepEqual(parseMapModel(JSON.stringify(next)),next);
  }
  const onlyBedroom=registerRoomCells(plan,bedroom,'寝室',room.id,'');assert.equal(onlyBedroom.id,room.id);assert.equal(onlyBedroom.subtitle,'');assert.equal(onlyBedroom.cells.length,96);
  registerRoomCells(plan,[...bedroom,...closet],'寝室',room.id,'収納付き');assert.equal(plan.rooms.length,1);assert.deepEqual(parseMapModel(JSON.stringify(doc)),doc);
}
/** 重複する別部屋、部分セル、開放範囲を拒否し、内部仕切りの撤去は許可する。@param なし @returns なし */
function rejection():void{
  const {plan,bedroom,closet,neighbor}=setup();const room=registerRoomCells(plan,[...bedroom,...closet],'寝室');registerRoomCells(plan,neighbor,'別室');
  const before=structuredClone(plan);
  /** 別室を含む同面積の部分重複を登録する。@param なし @returns 登録部屋、例外を想定 */
  function overlaps(){return registerRoomCells(plan,[...bedroom,...neighbor],'重複');}
  assert.throws(overlaps,/重なり/);assert.deepEqual(plan,before);
  assert.equal(selectRoomCells(plan,bedroom.slice(1),false),null);
  plan.walls.splice(4,1);assert.equal(roomMatches(plan,room),true);
  plan.walls.splice(0,1);assert.equal(roomMatches(plan,room),false);
}
test('寝室と押入れを一部屋として認識し内部壁・建具と補足を移動コピーする',composite);
test('複合部屋の重複・不完全な選択・外周開放を検証する',rejection);

/** 保存・表示とも小数位置を保持し、未調整位置は名称範囲と同じ中央を基準にする。@param なし @returns 検証完了 */
async function normalizeLabels():Promise<void>{
  const {doc,plan,bedroom,closet}=setup(),room=registerRoomCells(plan,[...bedroom,...closet],'寝室');
  assert.deepEqual(roomLabelPosition(room,4),{x:10,y:10});
  room.label=point(10.75,11.25,4);room.fontSize=42;
  const before=structuredClone(doc),saved=await readPackageModel(await encodePackage(doc, new Map()));
  assert.deepEqual(position(saved.facilities[0].floorplan!.rooms[0].label!,4),{x:10.75,y:11.25});
  assert.equal(saved.facilities[0].floorplan!.rooms[0].fontSize,42);assert.deepEqual(doc,before);
  assert.deepEqual(await readPackageModel(await encodePackage(saved, new Map())),saved);
  const nested=structuredClone(plan);nested.basement={...structuredClone(plan),level:'地下1階'};nested.upperFloors=[{...structuredClone(plan),level:'2階'}];
  const normalized=normalizeRoomLabels(nested);
  for(const floor of [normalized,normalized.basement!,normalized.upperFloors![0]])assert.deepEqual(position(floor.rooms[0].label!,4),{x:10.75,y:11.25});
}
test('部屋の文字位置は名称範囲と同じ中央算出を使い表示・保存時に全階で小数位置を保持',normalizeLabels);


test('部屋の構成変更で原点が移ると手動の名称位置も同じ量だけ移る', /** 初期中央と構成変更後の小数位置を照合する。@param なし @returns なし */ () => {
  const { plan, bedroom, closet } = setup();
  const room = registerRoomCells(plan, bedroom, '寝室');
  assert.deepEqual(position(room.label!, 4), { x: 10, y: 12 });
  room.label = point(9.25, 13.5, 4);
  const joined = registerRoomCells(plan, [...bedroom, ...closet], '寝室', room.id);
  assert.deepEqual(position(joined.label!, 4), { x: 9.25, y: 9.5 });
  assert.deepEqual(position(registerRoomCells(plan, bedroom, '寝室', room.id).label!, 4), { x: 9.25, y: 13.5 });
});
