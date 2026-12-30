/**
 * @file 形状編集の開始時に求めた禁止セルが施設と駅の配置制約に一致することを確認する。
 * @see [設置物](../../../docs/specs/L5/editor.placements.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createPlacementCheck, placementError, stationsError } from '../../../src/features/placed-assets/facility-placement.ts';
import { point, rectangle } from '../../../src/utils/grid.ts';
/** 有効な編集開始状態で、移動・拡縮候補の可否を従来検証と比較する。@param なし @returns なし */
function equivalent(): void {
  const doc = createDocument(16, 16), building = addFacility(doc, 8, 8);
  doc.trackLines = [{ id: 'rail', start: point(0, 24, 4), end: point(63, 24, 4) }];
  const station = addFacility(doc, 3, 3, 'station'), second = addFacility(doc, 10, 3, 'station');
  assert.equal(stationsError(doc), undefined);
  for (const target of [building, station, second]) {
    const check = createPlacementCheck(doc, target);
    for (let y = -1; y < 65; y += 3) for (let x = -1; x < 65; x += 3) {
      const candidate = { ...target, origin: point(x, y, 4) };
      assert.equal(Boolean(check(candidate)), Boolean(placementError(doc, candidate)), `${target.kind}:${x},${y}`);
    }
    for (const size of [1, 4, 12, 32, 60]) {
      const candidate = { ...target, cells: rectangle({ x: 0, y: 0 }, { x: size, y: size }) };
      assert.equal(Boolean(check(candidate)), Boolean(placementError(doc, candidate)));
    }
  }
  const other = addFacility(doc, 9, 9), check = createPlacementCheck(doc, building);
  assert.equal(check({ ...building, origin: other.origin }), undefined, '一般施設同士は従来通り重なり可');
  assert.ok(check({ ...building, origin: station.origin }), '施設を駅に重ねられない');
  assert.equal(createPlacementCheck(doc, station)(station), undefined, '対象自身を除外する');
  const oldStationOrigin = station.origin; station.origin = point(48, 12, 4);
  assert.ok(check({ ...building, origin: oldStationOrigin }), '操作中は取得済み集合を再利用する');
  const next = createPlacementCheck(doc, building);
  assert.equal(next({ ...building, origin: oldStationOrigin }), undefined, '次の操作では禁止セルを取り直す');
  assert.ok(next({ ...building, origin: station.origin }));
}
test('編集開始時の禁止セル照合は従来の施設・駅制約と一致する', equivalent);
