import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../src/features/map/document.ts';
import { createFloorplan } from '../src/features/floorplan/document.ts';
import { makeObject } from '../src/features/placed-assets/objects.ts';
import { applyPalette } from '../src/features/palette/palette.ts';
import { decodePaletteSet, encodePaletteSet, importPaletteSet, PALETTE_MAX_BYTES } from '../src/features/palette/file.ts';
import { History } from '../src/features/history/history.ts';

/** 単独セットの両モード保存・検証・再割当・一括履歴を確認する。@param なし @returns 完了 */
async function paletteFiles(): Promise<void> {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan;
  const item = makeObject('landscape', 2, 2, 4); plan.objects.push(item);
  doc.palettes.map.push({ id: 'old', name: '地域色', color: '#123456' }); doc.palettes.floorplan.push({ id: 'old', name: '間取り色', color: '#654321' });
  applyPalette(doc, 'map', facility, 'old'); applyPalette(doc, 'floorplan', item, 'old');
  const source = createDocument().palettes; source.map[0].name = '住居'; source.map[0].color = '#112233'; source.floorplan[0].color = '#445566'; source.map.push({ id: 'old', name: '新地域色', color: '#abcdef' });
  const blob = encodePaletteSet(source), decoded = await decodePaletteSet(blob); assert.equal(decoded.map[0].name, '標準色'); assert.equal(decoded.floorplan[0].name, '標準色'); assert.equal(decoded.map[1].name, '新地域色'); assert.notEqual(decoded.map[1].id, 'old'); assert.equal(decoded.floorplan[0].color, '#445566');
  const before = structuredClone(doc), history = new History(); importPaletteSet(doc, decoded); history.record(before, doc);
  assert.equal(facility.paletteId, 'standard'); assert.equal(facility.fillColor, '#112233'); assert.equal(item.paletteId, 'standard'); assert.equal(item.color, '#445566');
  const undone = history.undo(doc); assert.deepEqual(undone, before); assert.deepEqual(history.redo(undone), doc);
  await assert.rejects(decodePaletteSet(new Blob(['bad'])), /JSON/);
  await assert.rejects(decodePaletteSet(new Blob([JSON.stringify({ format: 'StoryMapEditorPalette', version: 2, palettes: source })])), /対応していない/);
  const invalid = JSON.parse(await blob.text()); invalid.palettes.map[0].color = 'red'; await assert.rejects(decodePaletteSet(new Blob([JSON.stringify(invalid)])), /不正/);
  await assert.rejects(decodePaletteSet(new Blob([new Uint8Array(PALETTE_MAX_BYTES + 1)])), /大きすぎ/);
}
test('smepaletteの両モード保存・不正ファイル拒否・標準色への再割当・Undo／Redo', paletteFiles);
