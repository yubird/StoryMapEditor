/**
 * @file 階段の出口や内部で窓と通行を妨げる配置を区別する条件を確認する。
 * @see [階段・梯子の配置](../../../docs/specs/L5/editor.connections.md)
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDocument,addFacility} from '../../../src/features/map/document.ts';
import {createFloorplan,makeFixture} from '../../../src/features/floorplan/document.ts';
import {installConnection,removeConnection,canPlaceConnection,validateLevels} from '../../../src/features/floorplan/levels.ts';
import {layoutBounds,layoutCells} from '../../../src/features/floorplan/connection-layout.ts';
import {fixturesBlockCells} from '../../../src/features/floorplan/fixture-collision.ts';
import {validateLocalConstruction} from '../../../src/features/floorplan/local-validation.ts';
import {parseMapModel} from '../../../src/features/persistence/map-reader.ts';
import {makeObject} from '../../../src/features/placed-assets/objects.ts';
import {point,rectangle} from '../../../src/utils/grid.ts';
import type {LevelConnection,PlanWall} from '../../../src/features/floorplan/model.ts';
/** 四方向・全分割の階段出口外周に窓を許し、専有物と戸を拒否する。@param なし @returns なし */
function outerWindows():void {
 for(const n of [4] as const)for(const direction of ['left','right','top','bottom']as const){
  const doc=createDocument(),facility=addFacility(doc,2,2),initial=createFloorplan(doc,facility,false);initial.entrances=[];initial.site=rectangle({x:0,y:0},{x:63,y:63});for(const value of initial.site)initial.floors[value]='wood';const root=initial;facility.floorplan=root;
  const c:LevelConnection={id:'stairs',kind:'stairs',stairKind:'standard',length:3,width:1,direction,sourceLevel:1,target:2,origin:{x:6,y:6},previousFloors:{}};installConnection(root,c);const target=root.upperFloors![0],b=layoutBounds(c,true),vertical=direction==='left'||direction==='right',x=direction==='right'?b.x+b.width:b.x,y=direction==='bottom'?b.y+b.height:b.y,wall:PlanWall={id:'exit-wall',kind:'wall',start:point(x*n,y*n,n),end:point((x+(vertical?0:1))*n,(y+(vertical?1:0))*n,n)};target.walls.push(wall);const before=structuredClone(root);target.fixtures.push(makeFixture(wall,n,'window',0,n));
  assert.doesNotThrow(/** 全体検証で外周窓を許す。@param なし @returns なし */()=>validateLevels(root));assert.doesNotThrow(/** 局所検証でも外周窓を許す。@param なし @returns 検証結果 */()=>validateLocalConstruction(root,before,2,{walls:[wall.id]}));assert.doesNotThrow(/** 保存再読込を許す。@param なし @returns 文書 */()=>parseMapModel(JSON.stringify(doc)));assert.equal(fixturesBlockCells(target,new Set(layoutCells(c,n,true)),true),false);assert.equal(fixturesBlockCells(target,new Set(layoutCells(c,n,true)),false),true);
  target.objects.push(makeObject('furniture',b.x,b.y,n));assert.throws(/** 出口の家具は拒否する。@param なし @returns なし */()=>validateLevels(root),/重な/);target.objects.pop();const ladder:LevelConnection={...c,id:'ladder',kind:'ladder',sourceLevel:2,target:3,parentWallId:wall.id,origin:{x,y},direction:direction==='left'?'right':direction==='right'?'left':direction==='top'?'bottom':'top'};delete ladder.length;assert.equal(canPlaceConnection(root,ladder),false);
  target.fixtures=[makeFixture(wall,n,'door',0,n)];assert.throws(/** 戸は従来どおり拒否する。@param なし @returns なし */()=>validateLevels(root),/重な/);target.fixtures=[makeFixture(wall,n,'window',0,n)];removeConnection(root,c.id);assert.equal(canPlaceConnection(root,c),true);installConnection(root,c);validateLevels(root);
 }
}
/** 使用範囲の両側にセルがある窓は内部の遮蔽物として拒否する。@param なし @returns なし */
function internalWindow():void {const doc=createDocument(),root=createFloorplan(doc,addFacility(doc,2,2),false),wall:PlanWall={id:'inner',kind:'wall',start:point(12,8,4),end:point(12,12,4)};root.walls=[wall];root.fixtures=[makeFixture(wall,4,'window',0,4)];assert.equal(fixturesBlockCells(root,new Set(rectangle({x:8,y:8},{x:15,y:11})),true),true);}
test('階段出口の外周窓は全方向・4分割で設置・局所検証・保存でき家具と梯子は拒否する',outerWindows);
test('階段内部を横切る窓は許可しない',internalWindow);
