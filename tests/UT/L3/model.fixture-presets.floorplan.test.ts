/**
 * @file 間取りの建具設定と座標を復元し、不正な建具を拒否することを確認する。
 * @see [戸・窓の配置と設定](../../../docs/specs/L5/editor.fixtures.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseFloorFixtures } from '../../../src/features/fixture-presets/floorplan.ts';

/** v9.0サンプルの間取りを読み込む。@param なし @returns サンプルの階 */
function sampleFloor(): { cols: number; rows: number; division: 4; walls: import('../../../src/features/floorplan/model.ts').PlanWall[]; fixtures: Record<string, unknown>[] } {
  const path = new URL('../../../formats/smepkg/v9.0/sample_smepkg/regions/20000000-0000-4000-8000-000000000001/floorplans/10000000-0000-4000-8000-000000000001.json', import.meta.url);
  const floor = JSON.parse(readFileSync(path, 'utf8')).floorplan;
  for (const item of floor.fixtures) { delete item.bodyState; delete item.shutterState; }
  return floor;
}

/** v9.0のサンプル建具と往復したJSONを検証する。@param なし @returns なし */
function sample(): void {
  const floor = sampleFloor(), parsed = parseFloorFixtures(floor.fixtures, floor);
  assert.deepEqual(parsed, floor.fixtures);
  assert.deepEqual(parseFloorFixtures(JSON.parse(JSON.stringify(parsed)), floor), parsed);
}

/** 建具の旧項目・親・位置・ID・状態の不正を拒否する。@param なし @returns なし */
function invalid(): void {
  const floor = sampleFloor();
  const cases: Array<[Record<string, unknown>[], RegExp]> = [
    [[{ ...floor.fixtures[0], materialId: 'lattice-window' }], /旧形式/],
    [[{ ...floor.fixtures[0], parentId: 'missing' }], /親が不正/],
    [[{ ...floor.fixtures[0], start: { X: 30, Y: 0, SX: 0, SY: 0 } }], /座標|範囲外/],
    [[{ ...floor.fixtures[0], shutters: false, shutterState: 'open' }], /雨戸/],
    [[floor.fixtures[0], { ...floor.fixtures[0], id: 'another' }], /重複/],
    [[floor.fixtures[0], { ...floor.fixtures[0] }], /ID/],
  ];
  for (const [fixtures, expected] of cases) {
    /** 不正な一覧を検証する。@param なし @returns なし */
    function read(): void { parseFloorFixtures(fixtures, floor); }
    assert.throws(read, expected);
  }
}
test('v9.0間取りの建具設定と座標を往復する', sample);
test('v9.0間取りの不正な建具を拒否する', invalid);
