import { exceedsSiteLimit, newlyExceedsSiteLimit } from '../../../src/features/floorplan/site-limits.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addEdge, addFacility, createDocument, recenterFacility } from '../../../src/features/map/document.ts';
import { createFloorplan, addPlanEdge, deletePlanLine } from '../../../src/features/floorplan/document.ts';
import { parseMapModel } from '../../../src/features/persistence/files.ts';
import { MapBlocks, mapBlocks } from '../../../src/features/canvas/map-blocks.ts';
import { paintTerrain, paintStairs } from '../../../src/features/brush/stairs.ts';
import { hasTrackCell } from '../../../src/features/track/geometry.ts';
import { History } from '../../../src/features/history/history.ts';
import { exportTiles, validateExportArea } from '../../../src/features/export/map-png.ts';
import { pngArchive } from '../../../src/features/export/zip.ts';
import { key, point, rectangle } from '../../../src/utils/grid.ts';

/** 最大サイズ・4分割・モード固有の上限と現保存形式を検証する。@param なし @returns なし */
function limits(): void {
  for (const division of [4] as const) {
    const doc = createDocument(2048, 2048, division); assert.equal(doc.cellMeters, 8); assert.equal(doc.cols * doc.cellMeters, 16384); assert.equal(Object.keys(doc.paint).length, 0);
    doc.paint[key(2048 * division - 1, 2048 * division - 1)] = 'gravel'; assert.deepEqual(parseMapModel(JSON.stringify(doc)), doc);
    const plan = createFloorplan(doc, addFacility(doc, 0, 0), false, division);
    assert.equal(plan.cellMeters, 1);
    /** 間取りの上限を超える追加を拒否する。@param なし @returns なし */
    function tooLargePlan(): void { addPlanEdge(plan, 'right', 241); }
    assert.throws(tooLargePlan, /256/);
  }
  const doc = createDocument(2047, 16); addEdge(doc, 'right', 1);
  /** 地域の上限を超える追加を拒否する。@param なし @returns なし */
  function tooLargeMap(): void { addEdge(doc, 'right', 1); }
  assert.throws(tooLargeMap, /追加数/);
  const raw = JSON.parse(JSON.stringify(doc)); raw.cellMeters = 5;
  /** 旧縮尺を拒否する。@param なし @returns なし */
  function oldScale(): void { parseMapModel(JSON.stringify(raw)); }
  assert.throws(oldScale, /縮尺/); raw.cellMeters = 8; raw.version = 3;
  assert.throws(oldScale, /保存形式/);
}
test('地域マップの8m固定・最大2048行列・間取り256上限・旧保存拒否', limits);

/** 4分割で凹凸・穴・負の相対位置を正確に実寸換算する。@param なし @returns なし */
function inherit(): void {
  for (const mapDivision of [4] as const) for (const planDivision of [4] as const) {
    const doc = createDocument(50, 50, mapDivision), facility = addFacility(doc, 3, 3);
    facility.cells = ['-1,0', '0,0', '2,0', '0,1']; facility.entrances = [{ x: .5 / mapDivision, y: 2 / mapDivision, side: 'bottom', automatic: false }];
    const plan = createFloorplan(doc, facility, true, planDivision), ratio = 8 / mapDivision * planDivision;
    assert.equal(plan.site.length, 4 * ratio ** 2);
    assert.equal(plan.cols, 4 * 8 / mapDivision + 2); assert.equal(plan.rows, 2 * 8 / mapDivision + 2);
    const site = new Set(plan.site); assert.ok(site.has(key(planDivision, planDivision))); assert.ok(!site.has(key(planDivision + 2 * ratio, planDivision)));
    assert.equal(plan.entrances[0].side, 'bottom');
  }
}
test('マップ・間取りの4分割で8m施設形状を保持', inherit);

/** ブロック境界・セル変更・全体変更を索引へ反映し、画面外を列挙しない。@param なし @returns なし */
function blockUpdates(): void {
  const doc = createDocument(2048, 2048, 4); doc.paint['127,0'] = 'road'; doc.paint['128,0'] = 'water'; doc.paint['8191,8191'] = 'forest';
  const index = mapBlocks(doc), area = { x: 0, y: 0, width: 31, height: 31 };
  assert.equal(index.blocks.size, 3); const first = [...index.visible(area)][0]; assert.equal(first.paint['127,0'], 'road'); assert.equal([...index.visible(area)].length, 1);
  paintTerrain(doc, '127,0', 'stone'); paintStairs(doc, '127,0', 'horizontal'); doc.trackLines = [{ id: 'rail', start: point(127, 0, 4), end: point(128, 0, 4) }];
  assert.equal(first.paint['127,0'], 'stone'); assert.equal(first.stairs['127,0'], 'horizontal'); assert.equal(hasTrackCell(doc, '127,0'), true);
  paintTerrain(doc, '127,0', 'water'); assert.equal(first.stairs['127,0'], undefined);
  const before = structuredClone(doc); paintTerrain(doc, '8191,8191'); assert.equal(index.blocks.size, 2);
  const ledger = new History(); ledger.record(before, doc); const undo = ledger.undo(doc); assert.equal([...mapBlocks(undo).visible({ x: 2047, y: 2047, width: 1, height: 1 })].length, 1);
  assert.equal(mapBlocks(createDocument(2048, 2048)).blocks.size, 0);
}
test('ブロックの直接取得・変更地形と軌道と階段・消去・Undo復元', blockUpdates);

/** ブロックを跨ぐ施設と範囲は重複せず、移動・消去にも追従する。@param なし @returns なし */
function assets(): void {
  const doc = createDocument(2048, 2048), facility = addFacility(doc, 31, 31); facility.cells.push('4,0');
  const index = new MapBlocks(doc), area = { x: 30, y: 30, width: 40, height: 40 }; assert.equal(index.view(area).facilities.length, 1);
  facility.origin = point(4000, 4000, 4); facility.label = point(4000, 4000, 4); assert.equal(index.view(area).facilities.length, 0);
  assert.equal(index.view({ x: 999, y: 999, width: 10, height: 10 }).facilities.length, 1); doc.facilities = [];
  assert.equal(index.view({ x: 999, y: 999, width: 10, height: 10 }).facilities.length, 0);
}
test('複数ブロックの施設ID参照・重複除外・移動前後・消去', assets);

/** 差分履歴は無関係な間取りを複製せず、復元値を編集されても再現できる。@param なし @returns なし */
function deltaHistory(): void {
  const doc = createDocument(), facility = addFacility(doc, 2, 2); facility.floorplan = createFloorplan(doc, facility, true);
  const before = structuredClone(doc), ledger = new History(), plan = facility.floorplan; doc.name = '広域'; ledger.record(before, doc);
  const undo = ledger.undo(doc); assert.equal(undo.name, before.name); assert.equal(undo.facilities[0].floorplan, plan);
  const redo = ledger.redo(undo); assert.equal(redo.name, '広域'); assert.equal(redo.facilities[0].floorplan, plan);
  const snapshot = structuredClone(redo); redo.facilities[0].floorplan!.floors['4,4'] = 'wood'; ledger.record(snapshot, redo);
  const restored = ledger.undo(redo); assert.equal(restored.facilities[0].floorplan!.floors['4,4'], undefined); restored.facilities[0].floorplan!.floors['4,4'] = 'stone';
  assert.equal(ledger.redo(restored).facilities[0].floorplan!.floors['4,4'], 'wood');
}
test('差分履歴で未変更の間取りを共有し、変更された床材を独立復元', deltaHistory);

/** 詳細分割は端を欠落させず、ZIPのヘッダ・格納サイズ・UTF8名を確認する。@param なし @returns 完了 */
async function exportData(): Promise<void> {
  const doc = createDocument(2048, 2048), tiles = [...exportTiles({ x: 0, y: 0, width: 2048, height: 2048 })];
  assert.equal(tiles.length, 324); assert.deepEqual(tiles.at(-1), { x: 2040, y: 2040, width: 8, height: 8 });
  for (const area of tiles) validateExportArea(doc, area);
  /** 描画領域を超える指定を拒否する。@param なし @returns なし */
  function outside(): void { validateExportArea(doc, { x: 2047, y: 0, width: 2, height: 1 }); }
  assert.throws(outside, /外/);
  const zip = await pngArchive([{ name: '地図.png', bytes: new Uint8Array([1, 2, 3]) }]).arrayBuffer(), view = new DataView(zip);
  assert.equal(view.getUint32(0, true), 0x04034b50); assert.equal(view.getUint32(18, true), 3); assert.equal(view.getUint32(zip.byteLength - 22, true), 0x06054b50);
}
test('最大サイズの詳細PNG分割範囲・端の保持・ZIP格納', exportData);

/** 初期サイズ・最小敷地・四辺余白・保存・上限拒否を確認する。@param なし @returns なし */
function initialSizes(): void {
  const doc = createDocument(); assert.equal(doc.cols, 128); assert.equal(doc.rows, 128);
  const facility = addFacility(doc, 2, 2), inherited = createFloorplan(doc, facility, true);
  assert.equal(inherited.cols, 10); assert.equal(inherited.rows, 10);
  facility.cells = ['0,0']; recenterFacility(facility, doc.division);
  const small = createFloorplan(doc, facility, true); assert.equal(small.cols, 4); assert.equal(small.rows, 4);
  facility.floorplan = small; assert.deepEqual(parseMapModel(JSON.stringify(doc)), doc);
  const blank = createFloorplan(doc, facility, false); assert.equal(blank.cols, 16); assert.equal(blank.rows, 16); assert.equal(blank.site.length, 0);
  while (blank.cols > 4) deletePlanLine(blank, 'x', blank.cols - 1);
  /** 最小基準セル数を下回る削除を拒否する。@param なし @returns なし */
  function belowMinimum(): void { deletePlanLine(blank, 'x', 0); }
  assert.throws(belowMinimum, /4未満/);
  facility.cells = rectangle({ x: 0, y: 0 }, { x: 126, y: 0 }); recenterFacility(facility, doc.division);
  const largest = createFloorplan(doc, facility, true); assert.equal(largest.cols, 256); assert.equal(largest.rows, 4);
  facility.cells.push('127,0'); recenterFacility(facility, doc.division); const before = JSON.stringify(doc);
  /** 四辺の余白まで含めると上限を超える敷地を拒否する。@param なし @returns なし */
  function beyondMargin(): void { createFloorplan(doc, facility, true); }
  assert.throws(beyondMargin, /四辺1m.*上限256/); assert.equal(JSON.stringify(doc), before);
}
test('地域128・空白間取り16・引き継ぎ10と4・四辺余白を含む上限254m', initialSizes);

/** 4分割の敷地上限と、超過状態への遷移だけを検出する。@param なし @returns なし */
function siteWarnings(): void {
  for (const division of [4] as const) {
    const doc = createDocument(128, 128, division), facility = addFacility(doc, 0, 0);
    const maximum = Math.floor(254 / (8 / division));
    facility.cells = rectangle({ x: -2, y: -1 }, { x: maximum - 3, y: -1 });
    assert.equal(exceedsSiteLimit(doc, facility), false);
    const before = structuredClone(doc); facility.cells.push(key(maximum - 2, -1));
    assert.equal(exceedsSiteLimit(doc, facility), true); assert.equal(newlyExceedsSiteLimit(before, doc), true);
    assert.equal(newlyExceedsSiteLimit(doc, structuredClone(doc)), false);
    assert.equal(newlyExceedsSiteLimit(doc, before), false);
    facility.cells = rectangle({ x: 0, y: 0 }, { x: 0, y: maximum });
    assert.equal(exceedsSiteLimit(doc, facility), true);
  }
}
test('施設外接寸法の上限・負座標・高さ超過・超過中は再通知なし', siteWarnings);
