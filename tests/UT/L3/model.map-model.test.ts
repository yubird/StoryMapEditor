/**
 * @file 現行の編集モデルを復元し、旧表現や必須項目の欠落を拒否することを確認する。
 * @see [編集モデル](../../../docs/specs/L3/model.document.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan } from '../../../src/features/floorplan/document.ts';
import { installConnection } from '../../../src/features/floorplan/levels.ts';
import { parseMapModel } from '../../../src/features/persistence/files.ts';
import { rectangle } from '../../../src/utils/grid.ts';

/** 現形式の地下接続を往復保存し、旧バージョンと旧接続の補完を拒否する。@param なし @returns なし */
function mapModelRoundtrip(): void {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan;
  plan.entrances = []; plan.site = rectangle({ x: 8, y: 8 }, { x: 11, y: 11 }); for (const at of plan.site) plan.floors[at] = 'wood'; plan.walls=[{id:'mount',kind:'wall',start:{X:2,Y:2,SX:0,SY:0},end:{X:3,Y:2,SX:0,SY:0}}];
  installConnection(plan, { id: 'ladder', parentWallId:'mount', kind: 'ladder', stairKind: 'standard', direction: 'bottom', sourceLevel: 1, target: 0, width: 1, origin: { x: 2, y: 2 }, previousFloors: {} });
  assert.deepEqual(parseMapModel(JSON.stringify(doc)), doc);
  for (const field of ['target', 'sourceLevel', 'width']) {
    const raw = JSON.parse(JSON.stringify(doc));
    if (field === 'target') raw.facilities[0].floorplan.connections[0].target = 'basement';
    else delete raw.facilities[0].floorplan.connections[0][field];
    assert.throws(readOld);
    /** 旧形式または必須項目省略のデータを読む。@param なし @returns なし */
    function readOld(): void { parseMapModel(JSON.stringify(raw)); }
  }
}
test('現モデルを往復し旧地下文字列・接続幅と元階の省略を拒否', mapModelRoundtrip);
