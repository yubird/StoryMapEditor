/**
 * @file 地域の座標・ラベル位置を保存往復で保ち、不正な分割数や旧表現・必須項目の欠落を拒否することを確認する。
 * @see [編集モデル](../../../docs/specs/L3/model.document.md)
 * @see [保存・読み込みと互換処理](../../../docs/specs/L1/io.package-file.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan } from '../../../src/features/floorplan/document.ts';
import { installConnection } from '../../../src/features/floorplan/levels.ts';
import { parseMapModel, validateFixedDivision } from '../../../src/features/persistence/map-reader.ts';
import { rectangle, center, key, point } from '../../../src/utils/grid.ts';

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

/** 地域と各階で4以外の保存値を拒否する。@param なし @returns なし */
function fixedDivision(): void {
  const doc = createDocument(), facility = addFacility(doc, 2, 2); facility.floorplan = createFloorplan(doc, facility, false);
  assert.doesNotThrow(/** 4分割を読み込む。@param なし @returns 文書 */ () => validateFixedDivision(parseMapModel(JSON.stringify(doc))));
  for (const division of [1, 2] as const) {
    const map = structuredClone(doc); map.division = division;
    assert.throws(/** 地域の旧分割を読み込む。@param なし @returns 文書 */ () => validateFixedDivision(map), /分割/);
    const plan = structuredClone(doc); plan.facilities[0].floorplan!.division = division;
    assert.throws(/** 間取りの旧分割を読み込む。@param なし @returns 文書 */ () => validateFixedDivision(plan), /分割/);
    const upper = structuredClone(doc); upper.facilities[0].floorplan!.upperFloors = [{ ...structuredClone(upper.facilities[0].floorplan!), level: '2階', division }];
    assert.throws(/** 上階の旧分割を読み込む。@param なし @returns なし */ () => validateFixedDivision(upper), /分割/);
  }
}
test('地域と間取りの保存データは4分割のみ受理する', fixedDivision);

/** 保存・再読込と不正入力拒否を確認する。@param なし @returns なし */
function persistence(): void {
  const doc = createDocument(), f = addFacility(doc, 3, 4); f.cells.push('-1,0');
  doc.labels.push({ id: 'label', name: '<script>川</script>', cells: [key(3, 4)], label: center(['3,4'], 4), fontSize: 18 });
  assert.deepEqual(parseMapModel(JSON.stringify(doc)), doc); const invalid = structuredClone(doc); invalid.facilities[0].origin.X = 5000; assert.throws(bad, /不正/);
  /** 範囲外の保存データを読む。@param なし @returns なし */
  function bad(): void { parseMapModel(JSON.stringify(invalid)); }
}
/** ラベル位置が保存で維持されることを確認する。@param なし @returns なし */
function preserveLabelPosition(): void {
  const doc = createDocument(), f = addFacility(doc, 2, 2); f.label = point(9, 9, 4);
  assert.deepEqual(parseMapModel(JSON.stringify(doc)).facilities[0].label, f.label);
}
test('保存形式を検証し復元する', persistence);
test('保存で手動ラベル位置を維持する', preserveLabelPosition);
