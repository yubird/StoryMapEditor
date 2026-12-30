/**
 * @file 地下への階段と梯子の出口で許可する床や外周壁と、通行を妨げる配置を区別する。
 * @see [階段・梯子の配置](../../../docs/specs/L5/editor.connections.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan } from '../../../src/features/floorplan/document.ts';
import { basementExitCells, installConnection, validateLevels } from '../../../src/features/floorplan/levels.ts';
import { validateLocalConstruction } from '../../../src/features/floorplan/local-validation.ts';
import { makeObject } from '../../../src/features/placed-assets/objects.ts';
import { parseMapModel } from '../../../src/features/persistence/map-reader.ts';
import { bounds, point, rectangle } from '../../../src/utils/grid.ts';
import type { LevelConnection, PlanWall } from '../../../src/features/floorplan/model.ts';

/** 地下につながる階段または梯子を設置する。@param kind 接続種類 @returns 文書と1階 */
function setup(kind: 'stairs' | 'ladder') {
 const doc = createDocument(), facility = addFacility(doc, 2, 2), root = createFloorplan(doc, facility, false); facility.floorplan = root; root.entrances = []; root.site = rectangle({x:0,y:0},{x:63,y:63}); for(const at of root.site)root.floors[at]='wood';
 const c: LevelConnection = {id:'exit', kind, stairKind:'steep', width:1, direction:'right', sourceLevel:1, target:0, origin:{x:4,y:4}, previousFloors:{}, ...(kind === 'ladder' ? {parentWallId:'parent'} : {})};
 if(kind === 'ladder') root.walls.push({id:'parent',kind:'wall',start:point(16,16,4),end:point(16,20,4)});
 installConnection(root,c);return {doc,root,c};
}
/** 四辺の壁と床を許し、出口の内部に壁・家具・柱を置けないことを検証する。@param なし @returns なし */
function exits(): void {
 for(const kind of ['stairs','ladder'] as const){
  const {doc,root,c}=setup(kind), plan=root.basement!, cells=basementExitCells(c,4), b=bounds(cells);
  for(const at of cells)plan.floors[at]='stone';
  /** 境界座標から壁を作る。@param id ID @param ax 始点X @param ay 始点Y @param bx 終点X @param by 終点Y @returns 壁 */
  const wall=(id:string,ax:number,ay:number,bx:number,by:number):PlanWall=>({id,kind:'wall',start:point(ax,ay,4),end:point(bx,by,4)});
  plan.walls=[wall('top',b.x,b.y,b.x+b.width,b.y),wall('bottom',b.x,b.y+b.height,b.x+b.width,b.y+b.height),wall('right',b.x+b.width,b.y,b.x+b.width,b.y+b.height)];
  validateLevels(root); assert.deepEqual(parseMapModel(JSON.stringify(doc)),doc);
  const before=structuredClone(root);plan.walls.push(wall('inside',b.x+1,b.y,b.x+1,b.y+b.height));
  assert.throws(/** 内部を横切る壁を拒否する。@param なし @returns なし */()=>validateLevels(root),/重な|出口内/);
  assert.throws(/** 局所検証でも内部の壁を拒否する。@param なし @returns 検証結果 */()=>validateLocalConstruction(root,before,0,{walls:['inside']}),/重な|出口内/);plan.walls.pop();
  const item=makeObject('furniture',b.x/4,b.y/4,4);plan.objects.push(item);assert.throws(/** 家具を拒否する。@param なし @returns なし */()=>validateLevels(root),/重な|出口/);assert.throws(/** 局所検証でも家具を拒否する。@param なし @returns 検証結果 */()=>validateLocalConstruction(root,before,0,{objects:[item.id]}),/重な|出口/);plan.objects.pop();
  plan.pillars=[{id:'pillar',origin:point(b.x,b.y,4),width:1,height:1}];assert.throws(/** 柱を拒否する。@param なし @returns なし */()=>validateLevels(root),/出口|柱/);assert.throws(/** 局所検証でも柱を拒否する。@param なし @returns 検証結果 */()=>validateLocalConstruction(root,before,0,{pillars:['pillar']}),/出口|柱/);
 }
}
test('地下の階段・梯子の出口は床と外周壁を許し内部の壁・設置物を拒否する',exits);
