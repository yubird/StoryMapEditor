/**
 * @file 部屋を隣接階の同じ位置に複製できる条件と元の部屋の保持を確認する。
 * @see [隣接階への部屋コピーの判定](../../../docs/specs/L3/model.copy-room-between-levels.md)
 */
import { enclosure } from '../../helpers/structure.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {roomLevelCopyDocument} from '../../helpers/room-level-copy.ts';
import {adjacentRoomCopyLevels,copyRoomsToLevel} from '../../../src/features/floorplan/room-level-copy.ts';
import {floorAt} from '../../../src/features/floorplan/floors.ts';
import {installConnection,validateLevels} from '../../../src/features/floorplan/levels.ts';
import {parseMapModel} from '../../../src/features/persistence/map-reader.ts';
import {point,rectangle,position} from '../../../src/utils/grid.ts';
/** 階段で直接接続した隣の地上階だけを候補にする。@param なし @returns なし */
function adjacent():void{const root=roomLevelCopyDocument().facilities[0].floorplan!;assert.deepEqual(adjacentRoomCopyLevels(root,1),[2]);assert.deepEqual(adjacentRoomCopyLevels(root,2),[1,3]);assert.deepEqual(adjacentRoomCopyLevels(root,3),[2]);assert.deepEqual(adjacentRoomCopyLevels(root,0),[]);assert.deepEqual(adjacentRoomCopyLevels(roomLevelCopyDocument(true).facilities[0].floorplan!,1),[]);for(const target of [0,1,3,4])assert.throws(/** 不正なコピー先を拒否する。@param なし @returns コピー結果 */()=>copyRoomsToLevel(root,1,target,[root.rooms[0].id]),/隣の地上階/);}
/** 部屋群と付随情報を同じ位置へコピーし、接続・元部屋を保持する。@param なし @returns なし */
function upperCopy():void{
 const doc=roomLevelCopyDocument(),source=doc.facilities[0].floorplan!,before=structuredClone(source),ids=source.rooms.map(/** IDを取る。@param room 部屋 @returns ID */room=>room.id),copied=copyRoomsToLevel(source,1,2,ids),target=floorAt(copied.root,2)!;assert.deepEqual(source,before);assert.equal(target.rooms.length,2);assert.deepEqual(target.rooms.map(/** 名前を取る。@param room 部屋 @returns 名前 */room=>room.name),['左室','右室']);assert.deepEqual(target.rooms[0].cells,source.rooms[0].cells);assert.deepEqual(position(target.rooms[0].label!,4),position(source.rooms[0].label!,4));assert.equal(target.fixtures.length,2);assert.equal(target.objects.length,1);assert.equal(target.labels!.length,1);assert.equal(target.pillars!.length,1);assert.equal(target.walls.length,source.walls.length);assert.deepEqual(copied.root.connections,source.connections);assert.notEqual(target.rooms[0].id,source.rooms[0].id);assert.notEqual(target.objects[0].id,source.objects[0].id);assert.notEqual(target.walls[0].id,source.walls[0].id);assert.deepEqual(target.objects[0].origin,source.objects[0].origin);assert.deepEqual(copied.ids,target.rooms.map(/** IDを取る。@param room 部屋 @returns ID */room=>room.id));doc.facilities[0].floorplan=copied.root;assert.doesNotThrow(/** 保存往復を確認する。@param なし @returns 文書 */()=>parseMapModel(JSON.stringify(doc)));assert.throws(/** 二重コピーを拒否する。@param なし @returns コピー結果 */()=>copyRoomsToLevel(copied.root,1,2,ids),/床材|重な/);
}
/** 上階から下の隣接地上階へもコピーできる。@param なし @returns なし */
function lowerCopy():void{const root=roomLevelCopyDocument().facilities[0].floorplan!,copied=copyRoomsToLevel(root,1,2,root.rooms.map(/** IDを取る。@param room 部屋 @returns ID */room=>room.id));const next=copied.root;next.walls=[];next.fixtures=[];next.rooms=[];next.objects=[];next.pillars=[];next.labels=[];for(const value of rectangle({x:8,y:8},{x:23,y:15}))delete next.floors[value];const result=copyRoomsToLevel(next,2,1,copied.ids);assert.equal(result.root.rooms.length,2);assert.equal(result.root.floors['9,9'],'tatami');assert.deepEqual(floorAt(result.root,2),floorAt(next,2));validateLevels(result.root);}
/** 壁・床・階段・出口・梯子に重なる候補を元データ無変更で拒否する。@param なし @returns なし */
function collisions():void{
 for(const obstacle of ['floor','wall','stairs','exit','ladder']){
  const root=roomLevelCopyDocument().facilities[0].floorplan!,target=floorAt(root,2)!;
  if(obstacle==='floor')target.floors['10,10']='wood';
  if(obstacle==='wall')target.walls.push({id:'obstacle',kind:'wall',start:point(12,8,4),end:point(12,16,4)});
  if(obstacle==='stairs'){for(const value of rectangle({x:10,y:10},{x:21,y:13}))target.floors[value]='wood';installConnection(root,{id:'overlap',kind:'stairs',stairKind:'steep',width:1,direction:'right',sourceLevel:2,target:3,origin:{x:2.5,y:2.5},previousFloors:{}});}
  if(obstacle==='exit'){for(const value of rectangle({x:0,y:10},{x:7,y:13}))root.floors[value]='wood';installConnection(root,{id:'exit-overlap',kind:'stairs',stairKind:'steep',width:1,direction:'right',sourceLevel:1,target:2,origin:{x:0,y:2.5},previousFloors:{}});}
  if(obstacle==='ladder'){for(const value of rectangle({x:16,y:10},{x:17,y:11}))target.floors[value]='wood';target.walls.push({id:'parent',kind:'wall',start:point(16,8,4),end:point(16,16,4)});installConnection(root,{id:'ladder-overlap',kind:'ladder',stairKind:'steep',width:.5,direction:'right',parentWallId:'parent',sourceLevel:2,target:3,origin:{x:4,y:2.5},previousFloors:{}});}
  const before=structuredClone(root);assert.throws(/** 障害物との衝突を拒否する。@param なし @returns コピー結果 */()=>copyRoomsToLevel(root,1,2,root.rooms.map(/** IDを取る。@param room 部屋 @returns ID */room=>room.id)),/床材|内部|階段・梯子|通路|重な/);assert.deepEqual(root,before);
 }
}
test('部屋の階層コピーは階段で直接接続した隣の地上階のみ',adjacent);
test('複数部屋の同座標階層コピーは情報と元部屋と接続を保持して保存できる',upperCopy);
test('上階から隣の下階への同座標コピーも可能',lowerCopy);
test('コピー先の床・壁・階段・出口・梯子を壊さず拒否する',collisions);

test('隣接階コピーで天井灯の直上階を検証し設置設定を複製する', /** コピー先の上階の床の有無で結果を比較する。@param なし @returns なし */ () => {
  const root=roomLevelCopyDocument().facilities[0].floorplan!, ids=[root.rooms[0].id];
  root.lights=[{id:crypto.randomUUID(),name:'天井灯',surface:'天井',watts:20,edges:[],insets:{},cell:{x:12,y:12}}];
  const third = floorAt(root,3)!;
  assert.equal(floorAt(copyRoomsToLevel(root,1,2,ids).root,2)!.lights!.length,1);
  enclosure(third,'third-room',10,10,15,15);
  const before = structuredClone(root);
  assert.throws(/** 上階に床がない部屋へ移す。@param なし @returns 配置結果 */ () => copyRoomsToLevel(root,1,2,ids),/直上階/);
  assert.deepEqual(root,before);
  floorAt(root,3)!.floors['12,12']='wood';
  const result=copyRoomsToLevel(root,1,2,ids), copied=floorAt(result.root,2)!.lights!;
  assert.equal(copied.length,1);
  assert.notEqual(copied[0].id,root.lights[0].id);
  assert.deepEqual({...copied[0],id:root.lights[0].id},{...root.lights[0],height:220});
});
