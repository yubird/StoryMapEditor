/**
 * @file 階段や梯子の占有範囲を保ったまま壁厚に合わせて表示幅を調整することを確認する。
 * @see [階段・梯子の配置](../../../docs/specs/L5/editor.connections.md)
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {connectionDisplayBounds} from '../../../src/features/floorplan/connection-display.ts';
import {layoutBounds,layoutCells} from '../../../src/features/floorplan/connection-layout.ts';
import {CANVAS_METRICS} from '../../../src/features/canvas/metrics.ts';
import {point} from '../../../src/utils/grid.ts';
import type {LevelConnection,PlanWall} from '../../../src/features/floorplan/model.ts';
/** 分割数に依存しない接触壁を作る。@param n 分割数 @param a 始点m @param b 終点m @returns 壁 */
function wall(n:number,a:number[],b:number[]):PlanWall{return{id:crypto.randomUUID(),kind:'wall',start:point(a[0]*n,a[1]*n,n),end:point(b[0]*n,b[1]*n,n)};}
/** 全方向と分割で、接する辺だけ狭まり配置範囲が変わらないことを確認する。@param なし @returns なし */
function stairSides():void{const half=CANVAS_METRICS.wall.thicknessMeters/2;for(const n of [4])for(const direction of ['left','right','top','bottom'] as const){const c:LevelConnection={id:'stairs',kind:'stairs',stairKind:'steep',width:1,direction,sourceLevel:1,target:2,origin:{x:4,y:4},previousFloors:{}},before=structuredClone(c),cells=layoutCells(c,n),b=layoutBounds(c),horizontal=direction==='left'||direction==='right',first=horizontal?wall(n,[b.x,b.y],[b.x+b.width,b.y]):wall(n,[b.x,b.y],[b.x,b.y+b.height]),second=horizontal?wall(n,[b.x,b.y+b.height],[b.x+b.width,b.y+b.height]):wall(n,[b.x+b.width,b.y],[b.x+b.width,b.y+b.height]);assert.deepEqual(connectionDisplayBounds(c,[],n),b);const one=connectionDisplayBounds(c,[first],n),both=connectionDisplayBounds(c,[first,second],n);assert.equal(horizontal?one.height:one.width,1-half);assert.equal(horizontal?both.height:both.width,1-half*2);assert.equal(horizontal?both.width:both.height,2);assert.deepEqual(c,before);assert.deepEqual(layoutCells(c,n),cells);}}
test('階段の表示だけを接する片側・両側の壁厚分狭め、全方向・4分割で配置セルを保つ',stairSides);
/** 梯子の取り付け辺と側面を狭め、反対端は配置範囲に維持する。@param なし @returns なし */
function ladderCorners():void{const half=CANVAS_METRICS.wall.thicknessMeters/2;for(const direction of ['left','right','top','bottom'] as const){const c:LevelConnection={id:'ladder',kind:'ladder',stairKind:'steep',width:.25,direction,sourceLevel:1,target:2,origin:{x:4,y:4},previousFloors:{}},b=layoutBounds(c),horizontal=direction==='left'||direction==='right',contact=horizontal?wall(4,[4,b.y],[4,b.y+b.height]):wall(4,[b.x,4],[b.x+b.width,4]),side=horizontal?wall(4,[b.x,b.y],[b.x+b.width,b.y]):wall(4,[b.x,b.y],[b.x,b.y+b.height]),r=connectionDisplayBounds(c,[contact,side],4);assert.equal(r.width,.25-half);assert.equal(r.height,.25-half);if(direction==='right')assert.equal(r.x+r.width,b.x+b.width);if(direction==='left')assert.equal(r.x,b.x);if(direction==='bottom')assert.equal(r.y+r.height,b.y+b.height);if(direction==='top')assert.equal(r.y,b.y);assert.ok(r.width>0&&r.height>0);}}
test('角の最小幅梯子も壁厚分だけ表示を狭め、奥行きの反対端をセル境界に保つ',ladderCorners);
