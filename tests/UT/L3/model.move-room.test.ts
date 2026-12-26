/**
 * @file 部屋群の移動・鏡面コピーで相対位置と付随情報を保ち、不正配置では変更を残さないことを確認する。
 * @see [部屋群の配置判定とモデル更新](../../../docs/specs/L3/model.move-room.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomGroupDocument } from '../../helpers/room-group.ts';
import { placeRoomGroup, roomGroupContents } from '../../../src/features/floorplan/room-group.ts';
import { position } from '../../../src/utils/grid.ts';
import { parseFloorplan } from '../../../src/features/floorplan/persistence.ts';
import { setObjectSize, objectBounds, objectCells, objectLabelPosition } from '../../../src/features/placed-assets/objects.ts';
/** 左右反転で共有壁・建具・家具・柱・名称をコピーして保存できる。@param なし @returns なし */
function horizontalCopy():void {
 const source=roomGroupDocument().facilities[0].floorplan!,before=structuredClone(source),ids=source.rooms.map(/** IDを取る。@param room 部屋 @returns ID */ room=>room.id),{plan}=placeRoomGroup(source,ids,{x:4,y:8},{axis:'x',value:32},true,true,false);
 assert.deepEqual(source,before);assert.equal(plan.rooms.length,4);assert.equal(plan.fixtures.length,4);assert.equal(plan.walls.length,source.walls.length*2);assert.equal(new Set(plan.walls.map(/** IDを取る。@param wall 壁 @returns ID */ wall=>wall.id)).size,plan.walls.length);
 assert.equal(plan.floors['59,16'],'tatami');assert.equal(plan.floors['44,16'],'wood');assert.equal(plan.rooms[2].name,'左室');assert.equal(plan.rooms[2].subtitle,'補足');assert.equal(plan.rooms[2].writing,'vertical');assert.deepEqual(position(plan.rooms[2].label!,4),{x:56,y:20});
 assert.deepEqual(position(plan.pillars![1].origin,4),{x:45,y:17});assert.deepEqual(position(plan.labels![1].label,4),{x:46,y:22.5});assert.deepEqual(plan.labels![1].cells,['46,22','45,22']);
 assert.deepEqual(objectLabelPosition(plan.objects[1],4),{x:58,y:17.5});assert.deepEqual(new Set(objectCells(plan.objects[1],4)),new Set(['57,17','58,17','56,17','57,18','58,18']));
 const door=plan.fixtures[3],wall=plan.walls.find(/** 親壁を取る。@param item 壁 @returns 親か */ item=>item.id===door.parentId)!;const a=position(wall.start,4),b=position(door.start,4);assert.deepEqual({x:a.x+b.x,y:a.y+b.y},{x:52,y:23});
 assert.doesNotThrow(/** 保存形式を検証する。@param なし @returns 解析済み間取り */ ()=>parseFloorplan(JSON.parse(JSON.stringify(plan))));
}
/** 上下反転移動でID保持・元範囲撤去・保存を確認する。@param なし @returns なし */
function verticalMove():void {const source=roomGroupDocument().facilities[0].floorplan!,ids=source.rooms.map(/** IDを取る。@param room 部屋 @returns ID */ room=>room.id),{plan}=placeRoomGroup(source,ids,{x:0,y:0},{axis:'y',value:24},false,true,false);assert.deepEqual(plan.rooms.map(/** IDを取る。@param room 部屋 @returns ID */ room=>room.id),ids);assert.equal(plan.floors['8,8'],undefined);assert.equal(plan.floors['8,39'],'tatami');assert.equal(plan.fixtures.length,2);assert.deepEqual(position(plan.pillars![0].origin,4),{x:22,y:37});assert.doesNotThrow(/** 再読込を検証する。@param なし @returns 間取り */ ()=>parseFloorplan(JSON.parse(JSON.stringify(plan))));}
/** 通常複数移動と重複・範囲外・名称境界の拒否で元を保護する。@param なし @returns なし */
function validation():void {const source=roomGroupDocument().facilities[0].floorplan!,ids=source.rooms.map(/** IDを取る。@param room 部屋 @returns ID */ room=>room.id),before=structuredClone(source);const moved=placeRoomGroup(source,ids,{x:24,y:24},null,false,true,false).plan;assert.equal(moved.rooms.length,2);assert.equal(moved.floors['32,32'],'tatami');assert.throws(/** 元床との衝突を検証する。@param なし @returns 配置結果 */ ()=>placeRoomGroup(source,ids,{x:1,y:0},null,true,true,false),/床/);assert.throws(/** 敷地外を検証する。@param なし @returns 配置結果 */ ()=>placeRoomGroup(source,ids,{x:-40,y:0},null,true,true,false),/敷地外/);assert.deepEqual(source,before);source.labels![0].cells.push('30,30');assert.throws(/** 範囲をまたぐ名称を拒否する。@param なし @returns 抽出内容 */ ()=>roomGroupContents(source,ids,{x:24,y:0},null,true,true),/名称範囲/);}
test('左右鏡面コピーは部屋群と付随情報を保持して再読込できる',horizontalCopy);
test('上下鏡面移動はIDを維持して元の内容を撤去する',verticalMove);
test('部屋群の通常移動と不正配置の原子性',validation);
/** 離れた部屋の相対位置を維持し、選択外の部屋を残す。@param なし @returns なし */
function disconnected():void {
 const source=roomGroupDocument().facilities[0].floorplan!;
 for(const [id,ax,ay,bx,by]of [['a',8,40,16,40],['b',16,40,16,48],['c',16,48,8,48],['d',8,48,8,40]]as[string,number,number,number,number][])source.walls.push({id,kind:'wall',start:{X:ax/4,Y:ay/4,SX:0,SY:0},end:{X:bx/4,Y:by/4,SX:0,SY:0}});
 const remote={id:'remote',name:'別棟',cells:[] as `${number},${number}`[]};for(let y=40;y<48;y++)for(let x=8;x<16;x++)remote.cells.push(`${x},${y}`);source.rooms.push(remote);
 const {plan}=placeRoomGroup(source,[source.rooms[0].id,'remote'],{x:40,y:0},null,true,true,false);assert.equal(plan.rooms.length,5);assert.ok(plan.rooms[3].cells.includes('48,8'));assert.ok(plan.rooms[4].cells.includes('48,40'));assert.deepEqual(plan.rooms[1],source.rooms[1]);assert.doesNotThrow(/** 離れた部屋の保存を検証する。@param なし @returns 間取り */()=>parseFloorplan(JSON.parse(JSON.stringify(plan))));
}
/** 接続を含む部屋の一括処理は元を変更せず拒否する。@param なし @returns なし */
function connectionRejection():void {const source=roomGroupDocument().facilities[0].floorplan!;source.connections=[{id:'stairs',kind:'stairs',stairKind:'steep',width:1,direction:'right',sourceLevel:1,target:2,origin:{x:2.5,y:2.5},previousFloors:{}}];const before=structuredClone(source);assert.throws(/** 接続の同伴を拒否する。@param なし @returns 抽出内容 */()=>roomGroupContents(source,[source.rooms[0].id],{x:24,y:24},null,true,true),/階段・梯子/);assert.deepEqual(source,before);}
test('離れた部屋も相対位置と部屋登録を保持して一括コピーする',disconnected);
test('階段・梯子を含む部屋群の処理を拒否する',connectionRejection);

test('共有壁の壁灯を設置側の部屋だけに同伴し、鏡面と移動先の制約を適用する', /** 設置側・ID・失敗時の原状維持を調べる。@param なし @returns なし */ () => {
  const plan = roomGroupDocument().facilities[0].floorplan!, ids = [plan.rooms[0].id];
  const wall = {id:crypto.randomUUID(), name:'壁灯',surface:'壁・塀' as const,height:140,watts:5};
  plan.lights = [{...wall,cell:{x:15,y:9},edges:['right'],insets:{right:.375}},
    {...wall,id:crypto.randomUUID(),cell:{x:16,y:9},edges:['left'],insets:{left:.375}}];
  const before = structuredClone(plan);
  const copied = placeRoomGroup(plan,ids,{x:0,y:8},{axis:'x',value:32},true,true,false).plan;
  assert.equal(copied.lights!.length,3);
  const light=copied.lights![2];
  assert.deepEqual(light.cell,{x:48,y:17}); assert.deepEqual(light.edges,['left']);
  assert.equal(light.insets.left,.375); assert.notEqual(light.id,wall.id);
  const moved=placeRoomGroup(plan,ids,{x:32,y:0},null,false,true,false).plan;
  assert.equal(moved.lights!.length,2); assert.equal(moved.lights![1].id,wall.id);
  assert.deepEqual(plan,before);
  plan.paint['47,9']='water';
  assert.throws(/** 水域へ移す。@param なし @returns 配置候補 */ () => placeRoomGroup(plan,ids,{x:32,y:0},null,false,true,false),/水域/);
  assert.deepEqual(plan.lights,before.lights);
});

test('端数付き家具の左右・上下反転で実寸の端と名称位置を鏡映する',
  /** 切り上げた相対セルの余白は右下に維持する。@param なし @returns なし */
  () => {
    const source=roomGroupDocument().facilities[0].floorplan!;
    setObjectSize(source.objects[0],1.25,1.625);
    const ids=source.rooms.map(/** IDを取る。@param room 部屋 @returns ID */room=>room.id);
    for(const axis of ['x','y'] as const){
      const {plan}=placeRoomGroup(source,ids,{x:0,y:0},{axis,value:32},true,true,false);
      const copy=plan.objects[1];
      assert.deepEqual(objectBounds(copy,4),{x:axis==='x'?53.25:9.5,y:axis==='y'?53.375:9,width:1.25,height:1.625});
      assert.deepEqual(objectLabelPosition(copy,4),{x:axis==='x'?54:10,y:axis==='y'?54.5:9.5});
      assert.deepEqual(copy.rectTrim,source.objects[0].rectTrim);
    }
  });
