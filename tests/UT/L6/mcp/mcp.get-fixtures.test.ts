import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getFixtures } from '../../../../src/features/mcp/fixtures.ts';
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
