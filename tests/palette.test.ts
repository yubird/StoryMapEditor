import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../src/features/map/document.ts';
import { createFloorplan } from '../src/features/floorplan/document.ts';
import { makeObject } from '../src/features/placed-assets/objects.ts';
import { applyPalette, editPalette, paletteJSON } from '../src/features/palette/palette.ts';
import { parseDocument } from '../src/features/persistence/files.ts';
import { rectangle } from '../src/utils/grid.ts';

/** モード別の参照、全使用箇所への変更、上限、旧色破棄と保存を検証する。@param なし @returns なし */
function palettes(): void {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan; plan.entrances = []; plan.site = rectangle({ x: 0, y: 0 }, { x: 31, y: 31 });
  const a = makeObject('landscape', 2, 2, 4), b = makeObject('landscape', 4, 2, 4); plan.objects.push(a, b);
  const id = editPalette(doc, 'floorplan', { name: '庭の色', color: '#123456' }); applyPalette(doc, 'floorplan', a, id); applyPalette(doc, 'floorplan', b, id); applyPalette(doc, 'map', facility, 'standard');
  editPalette(doc, 'floorplan', { name: '庭園', color: '#abcdef' }, id); assert.equal(a.color, '#abcdef'); assert.equal(b.color, '#abcdef'); assert.equal(facility.fillColor, '#86ab70');
  const saved = JSON.parse(paletteJSON(doc)); assert.equal(saved.facilities[0].floorplan.objects[0].color, undefined); assert.equal(saved.facilities[0].floorplan.objects[0].paletteId, id); assert.equal(saved.objectColors, undefined);
  assert.deepEqual(parseDocument(JSON.stringify(saved)), doc);
  for (let i = 2; i < 20; i++) editPalette(doc, 'floorplan', { name: `色${i}`, color: '#112233' });
  assert.throws(/** 上限を超えて追加する。@param なし @returns 色ID */ () => editPalette(doc, 'floorplan', { name: '超過', color: '#445566' }), /20色/);
  editPalette(doc, 'floorplan', { name: '変更', color: '#445566' }, id); assert.equal(a.color, '#445566');
  const old = JSON.parse(JSON.stringify(doc)); delete old.palettes; old.objectColors = ['#aaaaaa'];
  const loaded = parseDocument(JSON.stringify(old)); assert.equal(loaded.facilities[0].floorplan!.objects[0].color, '#86ab70'); assert.deepEqual(loaded.objectColors, []); assert.equal(loaded.facilities[0].fillColor, undefined);
  const invalid = JSON.parse(paletteJSON(doc)); invalid.facilities[0].floorplan.objects[0].paletteId = 'missing';
  assert.throws(/** 不正参照を読む。@param なし @returns 文書 */ () => parseDocument(JSON.stringify(invalid)), /パレット/);
}
test('名前付きパレットのモード分離・連動・20色・参照保存・旧色破棄', palettes);
