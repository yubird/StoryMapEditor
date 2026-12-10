import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan, makeFixture } from '../../../src/features/floorplan/document.ts';
import { defaultPresets } from '../../../src/features/fixture-presets/model.ts';
import { serializeFixtureFloorplan } from '../../../src/features/fixture-presets/serialization.ts';
import { parseMapModel } from '../../../src/features/persistence/files.ts';
import { point } from '../../../src/utils/grid.ts';

/** 標準設定を持つ戸と窓を配置した文書を作る。@param なし @returns 検証文書 */
function fixtureDocument() {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, true), presets = defaultPresets(); facility.floorplan = plan;
  plan.walls = [{ id: 'wall', kind: 'wall', start: point(4, 8, 4), end: point(28, 8, 4) }, { id: 'fence', kind: 'fence', start: point(4, 16, 4), end: point(28, 16, 4) }];
  const door = makeFixture(plan.walls[0], 4, 'door', 0, 4), window = makeFixture(plan.walls[0], 4, 'window', 8, 4), gate = makeFixture(plan.walls[1], 4, 'door', 0, 4);
  for (const item of [door, gate]) { item.configuration = structuredClone(presets.doors[0].configuration); item.bodyState = 'closed'; }
  window.configuration = structuredClone(presets.windows[0].configuration); window.bodyState = 'closed'; window.shutters = true; window.shutterState = 'open';
  plan.fixtures = [door, window, gate]; return { doc, plan };
}

/** 建具の構成・状態を編集モデルから保存用形式へ保持する。@param なし @returns なし */
function settings(): void {
  const { doc, plan } = fixtureDocument(), restored = parseMapModel(JSON.stringify(doc));
  assert.deepEqual(restored.facilities[0].floorplan!.fixtures, plan.fixtures);
  const saved = serializeFixtureFloorplan({ floorplan: plan }), fixtures = (saved.floorplan as { fixtures: Record<string, unknown>[] }).fixtures;
  assert.deepEqual(fixtures[0].configuration, defaultPresets().doors[0].configuration); assert.deepEqual(fixtures[1].configuration, defaultPresets().windows[0].configuration);
  assert.equal(fixtures[1].shutters, true); assert.equal(fixtures[1].shutterState, 'open');
  for (const item of fixtures) { assert.equal('materialId' in item, false); assert.equal('fixtureVersion' in item, false); }
}

/** 不正な開口、雨戸状態、旧形式識別子と旧門を拒否する。@param なし @returns なし */
function invalid(): void {
  const { doc, plan } = fixtureDocument();
  plan.floors['14,8'] = 'wood';
  for (const mutate of [
    /** 窓の上端を天井より上にする。@param fixture 建具 @returns なし */ (fixture: any) => { fixture.configuration.sillHeightCm = 170; },
    /** 雨戸なしに開状態を指定する。@param fixture 建具 @returns なし */ (fixture: any) => { fixture.shutters = false; },
    /** 旧形式の個別版を追加する。@param fixture 建具 @returns なし */ (fixture: any) => { fixture.fixtureVersion = 1; },
    /** 廃止された門の種類を指定する。@param fixture 建具 @returns なし */ (fixture: any) => { fixture.kind = 'gate'; },
  ]) {
    const raw = structuredClone(doc); mutate(raw.facilities[0].floorplan!.fixtures[1]);
    assert.throws(/** 不正な文書を検証する。@param なし @returns 検証結果 */ () => parseMapModel(JSON.stringify(raw)));
  }
}
test('建具の標準設定と開閉状態を保存用データに保持する', settings);
test('建具の不正な開口・状態と旧識別子を拒否する', invalid);
