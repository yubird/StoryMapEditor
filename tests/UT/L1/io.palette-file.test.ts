import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan } from '../../../src/features/floorplan/document.ts';
import { makeObject } from '../../../src/features/placed-assets/objects.ts';
import { applyPalette } from '../../../src/features/palette/palette.ts';
import { decodePaletteSet, encodePaletteSet, importPaletteSet, PALETTE_MAX_BYTES } from '../../../src/features/palette/file.ts';
import { History } from '../../../src/features/history/history.ts';

/** 単独セットの両モード保存・検証・再割当・一括履歴を確認する。@param なし @returns 完了 */
async function paletteFiles(): Promise<void> {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan;
  const item = makeObject('landscape', 2, 2, 4); plan.objects.push(item);
  doc.palettes.map.push({ id: 'old', name: '地域色', color: '#123456' }); doc.palettes.floorplan.push({ id: 'old', name: '間取り色', color: '#654321' });
  applyPalette(doc, 'map', facility, 'old'); applyPalette(doc, 'floorplan', item, 'old');
  const source = createDocument().palettes; source.map[0].name = '住居'; source.map[0].color = '#112233'; source.floorplan[0].color = '#445566'; source.map.push({ id: 'old', name: '新地域色', color: '#abcdef' });
  const blob = encodePaletteSet(source), decoded = await decodePaletteSet(blob); assert.equal(decoded.map[0].name, '標準色'); assert.equal(decoded.floorplan[0].name, '標準色'); assert.equal(decoded.map[1].name, '新地域色'); assert.equal(decoded.map[1].id, 'old'); assert.equal(decoded.floorplan[0].color, '#445566');
  const before = structuredClone(doc), history = new History(); importPaletteSet(doc, decoded); history.record(before, doc);
  assert.equal(facility.paletteId, 'old'); assert.equal(facility.fillColor, '#abcdef'); assert.equal(item.paletteId, 'standard'); assert.equal(item.color, '#445566');
  const undone = history.undo(doc); assert.deepEqual(undone, before); assert.deepEqual(history.redo(undone), doc);
  await assert.rejects(decodePaletteSet(new Blob(['bad'])), /JSON/);
  await assert.rejects(decodePaletteSet(new Blob([JSON.stringify({ format: 'StoryMapEditorPalette', version: 2, palettes: source })])), /対応していない/);
  const invalid = JSON.parse(await blob.text()); invalid.palettes.map[0].color = 'red'; await assert.rejects(decodePaletteSet(new Blob([JSON.stringify(invalid)])), /不正/);
  await assert.rejects(decodePaletteSet(new Blob([new Uint8Array(PALETTE_MAX_BYTES + 1)])), /大きすぎ/);
}
test('smepaletteの両モード保存・不正ファイル拒否・標準色への再割当・Undo／Redo', paletteFiles);

/** 同じパレットへの色追加と並び替えを取り込んでも両モードの参照が残る。@param なし @returns 完了 */
async function sharedPalette(): Promise<void> {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan;
  const item = makeObject('landscape', 2, 2, 4); plan.objects.push(item);
  for (const scope of ['map', 'floorplan'] as const) doc.palettes[scope].push({ id: 'shared', name: '共通色', color: '#123456' });
  applyPalette(doc, 'map', facility, 'shared'); applyPalette(doc, 'floorplan', item, 'shared');
  const source = structuredClone(doc.palettes);
  for (const scope of ['map', 'floorplan'] as const) source[scope].splice(1, 0, { id: 'added', name: '追加色', color: '#abcdef' });
  const decoded = await decodePaletteSet(encodePaletteSet(source)); assert.deepEqual(decoded, source);
  importPaletteSet(doc, decoded);
  assert.equal(facility.paletteId, 'shared'); assert.equal(facility.fillColor, '#123456'); assert.equal(item.paletteId, 'shared'); assert.equal(item.color, '#123456');
  importPaletteSet(doc, await decodePaletteSet(encodePaletteSet(doc.palettes)));
  assert.equal(facility.paletteId, 'shared'); assert.equal(item.paletteId, 'shared');
}
test('同じパレットの追加・並び替え・再取り込みで両モードの割り当てを維持', sharedPalette);
