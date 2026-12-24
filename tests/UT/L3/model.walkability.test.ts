/**
 * @file 床材を保存し、廃止済みの通行指定や素材を拒否することを確認する。
 * @see [地域・間取りの基本編集](../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import { refreshPlanEntrances } from '../../../src/features/floorplan/entrances.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan } from '../../../src/features/floorplan/document.ts';
import { parseFloorplan } from '../../../src/features/floorplan/persistence.ts';

/** 9.0の各階で廃止項目を拒否し、敷地・床材を独立に保存する。@param なし @returns なし */
function persistence(): void {
  const doc = createDocument(), plan = createFloorplan(doc, addFacility(doc, 1, 1), false);
  plan.site = ['2,2']; plan.floors['2,2'] = 'stone'; refreshPlanEntrances(plan);
  assert.deepEqual(parseFloorplan(plan), plan);
  for (const cells of [[], ['2,2'], ['3,2'], ['2,2','2,2']]) {
    assert.throws(/** 旧形式の通行指定を読む。@param なし @returns 間取り */ () => parseFloorplan({ ...plan, walkable: cells }), /通行可能域/);
  }
  assert.throws(/** 旧床素材を読む。@param なし @returns 間取り */ () => parseFloorplan({ ...plan, floors: { '2,2': 'corridor' } }));
}
test('床材の保存と廃止した通行指定・廊下素材の拒否', persistence);
