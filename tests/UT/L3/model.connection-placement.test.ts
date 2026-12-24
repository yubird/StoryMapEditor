/**
 * @file 階段と梯子の初期位置を分割セルや壁の端に合わせる条件を確認する。
 * @see [階段・梯子の配置](../../../docs/specs/L5/editor.connections.md)
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {centeredConnectionOrigin} from '../../../src/features/floorplan/connection-placement.ts';
import {point} from '../../../src/utils/grid.ts';
/** 進行方向の軸は維持し、幅方向は開始位置の中央に合わせる。@param なし @returns なし */
function stairs():void{for(const direction of ['left','right','top','bottom'] as const){const horizontal=direction==='left'||direction==='right';assert.deepEqual(centeredConnectionOrigin({x:5.25,y:5.25},.5,direction,4),horizontal?{x:5.25,y:5}:{x:5,y:5.25});}assert.deepEqual(centeredConnectionOrigin({x:5.125,y:5.125},.25,'right',4),{x:5.25,y:5});for(const n of [4]){const p=centeredConnectionOrigin({x:5.3,y:5.3},1,'bottom',n);assert.ok(Number.isInteger(p.x*n)&&Number.isInteger(p.y*n));}}
test('階段は四方向とも初期幅の中央から分割セル刻みで配置する',stairs);
/** 梯子は壁上のクリック位置を幅中央にし、端では壁の範囲に収める。@param なし @returns なし */
function ladders():void{const vertical={id:'wall',kind:'wall' as const,start:point(8,8,4),end:point(8,40,4)};assert.deepEqual(centeredConnectionOrigin({x:2,y:5},1,'right',4,vertical),{x:2,y:4.5});assert.deepEqual(centeredConnectionOrigin({x:2,y:2},1,'left',4,vertical),{x:2,y:2});assert.deepEqual(centeredConnectionOrigin({x:2,y:10},1,'right',4,vertical),{x:2,y:9});const horizontal={...vertical,start:point(8,8,4),end:point(40,8,4)};assert.deepEqual(centeredConnectionOrigin({x:5,y:2},1,'top',4,horizontal),{x:4.5,y:2});}
test('梯子は壁上の初期幅中央から配置し、両端では取り付け範囲内へ収める',ladders);
