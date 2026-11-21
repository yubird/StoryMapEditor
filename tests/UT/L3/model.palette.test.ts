import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan } from '../../../src/features/floorplan/document.ts';
import { makeObject } from '../../../src/features/placed-assets/objects.ts';
import { applyPalette, editPalette, paletteJSON, replacePalette } from '../../../src/features/palette/palette.ts';
import { parseMapModel } from '../../../src/features/persistence/files.ts';
import { rectangle } from '../../../src/utils/grid.ts';
import { encodePaletteSet, decodePaletteSet } from '../../../src/features/palette/file.ts';

/** モード別の参照、全使用箇所への変更、上限、必須パレット検証と保存を検証する。@param なし @returns なし */
function palettes(): void {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan; plan.entrances = []; plan.site = rectangle({ x: 0, y: 0 }, { x: 31, y: 31 });
  const a = makeObject('landscape', 2, 2, 4), b = makeObject('landscape', 4, 2, 4); plan.objects.push(a, b);
  const id = editPalette(doc, 'floorplan', { name: '庭の色', color: '#123456' }); applyPalette(doc, 'floorplan', a, id); applyPalette(doc, 'floorplan', b, id); applyPalette(doc, 'map', facility, 'standard');
  editPalette(doc, 'floorplan', { name: '庭園', color: '#abcdef' }, id); assert.equal(a.color, '#abcdef'); assert.equal(b.color, '#abcdef'); assert.equal(facility.fillColor, '#86ab70');
  const saved = JSON.parse(paletteJSON(doc)); assert.equal(saved.facilities[0].floorplan.objects[0].color, undefined); assert.equal(saved.facilities[0].floorplan.objects[0].paletteId, id); assert.equal(saved.objectColors, undefined);
  assert.deepEqual(parseMapModel(JSON.stringify(saved)), doc);
  for (let i = 2; i < 20; i++) editPalette(doc, 'floorplan', { name: `色${i}`, color: '#112233' });
  assert.throws(/** 上限を超えて追加する。@param なし @returns 色ID */ () => editPalette(doc, 'floorplan', { name: '超過', color: '#445566' }), /20色/);
  editPalette(doc, 'floorplan', { name: '変更', color: '#445566' }, id); assert.equal(a.color, '#445566');
  const old = JSON.parse(JSON.stringify(doc)); delete old.palettes; old.objectColors = ['#aaaaaa'];
  assert.throws(/** 必須パレットの欠落を拒否する。@param なし @returns モデル */ () => parseMapModel(JSON.stringify(old)), /パレット/);
  const invalid = JSON.parse(paletteJSON(doc)); invalid.facilities[0].floorplan.objects[0].paletteId = 'missing';
  assert.throws(/** 不正参照を読む。@param なし @returns 文書 */ () => parseMapModel(JSON.stringify(invalid)), /パレット/);
}
test('名前付きパレットのモード分離・連動・20色・参照保存・必須パレット検証', palettes);

test('作品の地域読込で40色上限を指定できる', /** 地域用の40色と旧上限を検証する。@param なし @returns なし */ () => {
  const doc = createDocument(16, 16);
  for (let i = 1; i < 40; i++) doc.palettes.map.push({ id: `color${i}`, name: `色${i}`, color: '#123456' });
  const saved = paletteJSON(doc); assert.equal(parseMapModel(saved, 40).palettes.map.length, 40);
  replacePalette(doc, 'map', doc.palettes.map, 40);
  assert.throws(/** 標準色の変更を試す。@param なし @returns 色ID */ () => editPalette(doc, 'map', { name: '標準色', color: '#123456' }, 'standard', 40), /変更/);
  assert.equal(doc.palettes.map[0].color, '#86ab70');
  editPalette(doc, 'map', { name: '変更後', color: '#abcdef' }, 'color39', 40); assert.equal(doc.palettes.map[39].name, '変更後');
  assert.throws(/** 40色を超えて追加する。@param なし @returns 色ID */ () => editPalette(doc, 'map', { name: '追加', color: '#123456' }, undefined, 40), /40/);
  assert.throws(/** 旧上限で読み込む。@param なし @returns 文書 */ () => parseMapModel(saved), /20/);
  doc.palettes.map.push({ id: 'over', name: '超過', color: '#123456' });
  assert.throws(/** 作品の上限を超えて読み込む。@param なし @returns 文書 */ () => parseMapModel(paletteJSON(doc), 40), /40/);
});

test('40色のパレットファイルを往復する', /** 色の上限と書き出しを確認する。@param なし @returns 完了 */ async () => {
  const doc = createDocument(16, 16);
  for (let i = 1; i < 40; i++) doc.palettes.map.push({ id: `color${i}`, name: `色${i}`, color: '#123456' });
  const blob = encodePaletteSet(doc.palettes, 40); assert.deepEqual(await decodePaletteSet(blob, 40), doc.palettes);
  await assert.rejects(decodePaletteSet(blob), /20/);
});
