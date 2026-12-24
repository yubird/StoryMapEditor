/**
 * @file 壁や塀の端を動かしても範囲内の建具が元の位置に残ることを確認する。
 * @see [地域・間取りの基本編集](../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resizeWallFixtures} from '../../../src/features/floorplan/wall-resize.ts';
import {makeFixture} from '../../../src/features/floorplan/document.ts';
import {point,position} from '../../../src/utils/grid.ts';
/** 四方向の始点変更で建具位置を保ち、短縮・反転を検証する。@param なし @returns なし */
function endpoints():void{for(const [dx,dy]of [[1,0],[-1,0],[0,1],[0,-1]]){const wall={id:'wall',kind:'wall' as const,start:point(20,20,4),end:point(20+dx*16,20+dy*16,4)},fixture=makeFixture(wall,4,'window',6,4),extended={...wall,start:point(20-dx*2,20-dy*2,4)},result=resizeWallFixtures(wall,extended,[fixture],4);assert.equal(result.removed.length,0);const start=position(result.kept[0].start,4);assert.deepEqual(start,{x:dx*8,y:dy*8});assert.deepEqual(fixture.start,point(dx*6,dy*6,4));assert.equal(resizeWallFixtures(wall,{...wall,start:point(20+dx*8,20+dy*8,4)},[fixture],4).removed.length,1);assert.equal(resizeWallFixtures(wall,{...wall,end:point(20+dx*8,20+dy*8,4)},[fixture],4).removed.length,1);assert.equal(resizeWallFixtures(wall,{...wall,start:wall.end,end:wall.start},[fixture],4).removed.length,1);}}
test('壁・塀の両端伸縮は四方向で建具の絶対位置を維持し範囲外だけ削除する',endpoints);
