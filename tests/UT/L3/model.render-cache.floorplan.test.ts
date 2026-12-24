/**
 * @file 間取りの編集や履歴操作に応じて壁端と部屋の輪郭を更新し、地域索引や敷地を再利用する条件を確認する。
 * @see [描画キャッシュ・共通寸法](../../../docs/specs/L4/ui.render-cache.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { invalidateFloorplanRendering, planShape, planWallGeometry } from '../../../src/features/floorplan/render-cache.ts';
import { point } from '../../../src/utils/grid.ts';
import type { PlanWall } from '../../../src/features/floorplan/model.ts';
import { createDocument,addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan } from '../../../src/features/floorplan/document.ts';
import { mapBlocks,reuseMapBlocks } from '../../../src/features/canvas/map-blocks.ts';
import { History } from '../../../src/features/history/history.ts';
import { syncUpperSites } from '../../../src/features/floorplan/floors.ts';

/** T字・途中接続・逆向きの壁でも接続端を保存する。@param なし @returns なし */
function wallJunctions(): void {
  const horizontal: PlanWall = { id: 'h', kind: 'wall', start: point(0, 4, 4), end: point(12, 4, 4) };
  const vertical: PlanWall = { id: 'v', kind: 'wall', start: point(6, 4, 4), end: point(6, 0, 4) };
  const continuation: PlanWall = { id: 'next', kind: 'wall', start: point(20, 4, 4), end: point(12, 4, 4) };
  const walls = [horizontal, vertical, continuation], geometry = planWallGeometry(walls, 4);
  assert.equal(geometry.get(vertical)!.connectedStart, true); assert.equal(geometry.get(vertical)!.junctionStart, true);
  assert.equal(geometry.get(horizontal)!.connectedStart, false); assert.equal(geometry.get(horizontal)!.connectedEnd, true);
  assert.equal(geometry.get(horizontal)!.junctionEnd, false); assert.equal(geometry.get(continuation)!.connectedEnd, true);
  assert.equal(planWallGeometry(walls, 4), geometry);
  vertical.start = point(7, 5, 4); vertical.end = point(7, 8, 4); invalidateFloorplanRendering();
  assert.equal(planWallGeometry(walls, 4).get(vertical)!.connectedStart, false);
}

/** 凹形の室名を室内へ置き、同じ長さのセル変更後も更新できる。@param なし @returns なし */
function concaveRoom(): void {
  const cells: import('../../../src/models/map.ts').CellKey[] = ['0,0', '1,0', '2,0', '0,1', '0,2'];
  const before = planShape(cells); assert(cells.includes(`${before.anchor.x},${before.anchor.y}`)); assert.equal(planShape(cells), before);
  cells[0] = '5,5'; invalidateFloorplanRendering(); const after = planShape(cells);
  assert.equal(after.area.width, 6); assert.notEqual(after, before); assert.equal(after.edges.length, 16);
}
test('間取りの壁端キャッシュはT字・連続壁・逆向きと編集後の無効化に対応する', wallJunctions);
test('凹形の部屋の名称位置と同数セル編集後の輪郭を更新する', concaveRoom);

/** 間取りだけの復元で索引を共有し、地域の塗りや施設変更では共有しない。@param なし @returns なし */
function regionHistory():void{
  const doc=createDocument(64,64),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,false);facility.floorplan=plan;doc.paint['0,0']='water';const index=mapBlocks(doc),history=new History(),before=structuredClone(doc);
  plan.floors['0,0']='wood';history.record(before,doc);const undo=history.undo(doc);assert.equal(reuseMapBlocks(doc,undo),true);assert.equal(mapBlocks(undo),index);const redo=history.redo(undo);assert.equal(reuseMapBlocks(undo,redo),true);assert.equal(mapBlocks(redo),index);
  const changed={...redo,paint:{...redo.paint,'0,0':'forest' as const}};assert.equal(reuseMapBlocks(redo,changed),false);assert.notEqual(mapBlocks(changed),index);
  const moved={...redo,facilities:[{...redo.facilities[0],origin:point(16,16,4)}]};assert.equal(reuseMapBlocks(redo,moved),false);
}
test('間取りだけのUndo／Redoで地域索引を継承し、地域自体の変更は拒否する',regionHistory);

/** 上階のブラシ確定時に未変更の敷地参照を保ち、実際の敷地変更だけ同期する。@param なし @returns なし */
function upperSiteIdentity():void{
  const doc=createDocument(32,32),root=createFloorplan(doc,addFacility(doc,1,1),false);root.site=['0,0'];const upper=structuredClone(root);upper.level='2階';root.upperFloors=[upper];const previous=upper.site;
  syncUpperSites(root);assert.equal(upper.site,previous);root.site.push('1,0');syncUpperSites(root);assert.notEqual(upper.site,previous);assert.deepEqual(upper.site,root.site);
}
test('上階の通常ブラシでは敷地参照を保ち、敷地変更時だけ同期する',upperSiteIdentity);
