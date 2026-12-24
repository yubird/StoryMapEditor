/**
 * @file MCPで複数の建具を指定順に取得し、開口幅や開放段、素材と雨戸の情報を区別できることを確認する。
 * @see [MCPの建具照会](../../../../docs/specs/L6/mcp/mcp.get-place.md#建具の照会)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixtureSummary, getFixtures } from '../../../../src/features/mcp/fixtures.ts';
import { addFacility, createDocument } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { point } from '../../../../src/utils/grid.ts';
import { makeTestFixture } from '../../../helpers/package-codec.ts';

/** 異なる10件を逆順に照会し、幅5mの襖も開口全幅と代表意匠で返すことを確認する。@param なし @returns なし */
function fixtureBatch(): void {
  const doc = createDocument(), plan = createFloorplan(doc, addFacility(doc, 2, 2), false);
  const wall = { id: 'wall', kind: 'wall' as const, start: point(4, 4, 4), end: point(60, 4, 4) };
  plan.walls.push(wall);
  const fixture = makeTestFixture(wall, 4, 'door', 0, 20);
  fixture.sourcePresetName = '客間の襖';
  fixture.configuration = { sillHeightCm: 0, openingHeightCm: 180, treatment: 'materials', segments: [{ materialId: 'fusuma', heightCm: 180 }], handle: { id: 'round', side: 'left' } };
  plan.fixtures.push(fixture);
  for (let i = 0; i < 9; i++) plan.fixtures.push(makeTestFixture(wall, 4, 'window', 20 + i * 4, 4));
  const ids = plan.fixtures.map(/** 建具IDを取り出す。@param item 建具 @returns ID */ item => item.id).reverse();
  const { fixtures } = getFixtures(plan, ids);
  assert.deepEqual(fixtures.map(/** 返却順を調べる。@param item 明細 @returns ID */ item => item.id), ids);
  assert.equal(fixtures[0].handle, null);
  const detail = fixtures[9];
  assert.equal(detail.widthMeters, 5);
  assert.deepEqual(detail.start, { x: 1, y: 1 });
  assert.deepEqual(detail.end, { x: 6, y: 1 });
  assert.equal(detail.sourcePresetName, '客間の襖');
  assert.deepEqual(detail.handle, { id: 'round', name: '丸引手', previewSide: 'left' });
  assert.equal(detail.segments?.[0].name, '襖紙');
  assert.equal('panelCount' in detail, false);
}
test('異なる建具10件を指定順で返し、幅5mの襖は開口全幅と代表意匠で扱う', fixtureBatch);

test('素通しと開放段を区別し素材の基準値と雨戸機構を返す', /** 一括照会で開閉項目の廃止を検証する。@param なし @returns なし */ () => {
  const doc = createDocument(), plan = createFloorplan(doc, addFacility(doc, 2, 2), false);
  const wall = { id: 'wall', kind: 'wall' as const, start: point(4, 4, 4), end: point(32, 4, 4) };
  plan.walls.push(wall);
  for (const materialId of [null, 'open', 'shoji', 'awning-board', 'fusuma', 'fusuma-mountain'] as const) {
    const window = makeTestFixture(wall, 4, 'window', plan.fixtures.length * 4, 4);
    window.configuration = materialId ? { sillHeightCm: 80, openingHeightCm: 60, treatment: 'materials', segments: [{ materialId, heightCm: 60 }] }
      : { sillHeightCm: 80, openingHeightCm: 60, treatment: 'opening' };
    window.shutters = materialId === null;
    plan.fixtures.push(window);
  }
  const ids = plan.fixtures.map(/** IDを取得する。@param item 建具 @returns ID */ item => item.id);
  const { fixtures, fixtureReferenceNote } = getFixtures(plan, ids);
  assert.deepEqual(fixtureSummary(plan.fixtures[0], fixtures[0].start, fixtures[0].end).materials, []);
  assert.deepEqual(fixtures[0].segments, []);
  assert.equal(fixtures[0].shutters, true);
  assert.equal(fixtures[1].shutters, false);
  assert.equal(fixtures[1].segments[0].materialId, 'open');
  assert.equal(fixtures[1].segments[0].heightCm, 60);
  assert.deepEqual(fixtures.slice(2).map(/** 基準値を抽出する。@param item 明細 @returns 素材名と参考値 */ item => {
    const s = item.segments[0];
    return [s.name, s.lightTransmission, s.lightDiffusion, s.windTransmission];
  }), [['障子', .4, 'high', 0], ['突き上げ板', .5, 'none', .5], ['襖紙', 0, 'none', 0], ['遠山の襖紙', 0, 'none', 0]]);
  assert.match(fixtureReferenceNote, /素通し/);
  for (const item of fixtures) for (const key of ['bodyState', 'shutterState']) assert.equal(key in item, false);
});
