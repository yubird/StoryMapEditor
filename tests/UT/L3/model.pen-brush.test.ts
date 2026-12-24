/**
 * @file ペン曲線をセルに変換した輪郭のつながりと内部の塗り分けを確認する。
 * @see [ブラシのペン曲線モード](../../../docs/specs/L5/editor.pen-brush.md)
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {flattenPen,penFootprint,penHandle,type PenNode} from '../../../src/features/brush/pen-path.ts';
import {enclosedFill} from '../../../src/features/brush/fill.ts';
/** 点をハンドルなしで作る。@param x 横 @param y 縦 @returns 点 */
function node(x:number,y:number):PenNode{return{at:{x,y},handle:{x:0,y:0}};}
/** ハンドル・閉塞・偶奇規則と範囲制限を検証する。@param なし @returns なし */
function geometry():void{
 const a=node(4.5,4.5),b=node(16.5,4.5);a.handle={x:0,y:8};assert.ok(flattenPen([a,b],false).some(curved));
 /** 曲線が直線から離れたか調べる。@param p 点 @returns 離れたか */
 function curved(p:{y:number}):boolean{return p.y>7;}
 const square=[node(4.5,4.5),node(16.5,4.5),node(16.5,16.5),node(4.5,16.5)],line=penFootprint(square,true,false,1,32,32),filled=penFootprint(square,true,true,1,32,32);assert.ok(!line.has('10,10'));assert.ok(filled.has('10,10'));assert.ok(enclosedFill({x:10,y:10},32,32,line.has.bind(line)));const twice=penFootprint([...square,...square],true,true,1,32,32);assert.ok(!twice.has('10,10'));const diagonal=penFootprint([node(2.5,10.5),node(10.5,2.5),node(18.5,10.5),node(10.5,18.5)],true,false,1,32,32);assert.ok(enclosedFill({x:10,y:10},32,32,diagonal.has.bind(diagonal)));assert.ok(!penFootprint(square,false,true,1,32,32).has('10,10'));
}
test('ペンの三次曲線・途切れない閉塞と偶奇塗り',geometry);

/** 全方向の45度制限と長さ保持・解除を確認する。@param なし @returns なし */
function angles():void{for(let degrees=-180;degrees<=180;degrees+=5){const radians=degrees*Math.PI/180,raw={x:10*Math.cos(radians),y:10*Math.sin(radians)},snapped=penHandle(raw,true);assert.ok(Math.abs(Math.hypot(snapped.x,snapped.y)-10)<1e-10);const turns=Math.atan2(snapped.y,snapped.x)/(Math.PI/4);assert.ok(Math.abs(turns-Math.round(turns))<1e-10);assert.deepEqual(penHandle(raw,false),raw);}assert.deepEqual(penHandle({x:0,y:0},true),{x:0,y:0});}
test('Shiftハンドルの45度刻みと長さ保持',angles);
