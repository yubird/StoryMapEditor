import { selectFacility } from './helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
import { gzipSync, gunzipSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import { createDocument, addFacility } from '../src/features/map/document.ts';
import { createFloorplan } from '../src/features/floorplan/document.ts';
import { landscape } from '../src/features/floorplan/environment.ts';
import { makeObject } from '../src/features/placed-assets/objects.ts';
import { applyPalette } from '../src/features/palette/palette.ts';
import { parseDocument } from '../src/features/persistence/files.ts';
import { VIEW_MARGIN } from '../src/features/canvas/viewport.ts';
import { key, point, position, rectangle } from '../src/utils/grid.ts';
import type { MapDocument, NameRange } from '../src/models/map.ts';

/** 保存結果を読む。@param page 画面 @returns 文書 */
async function saved(page: Page): Promise<MapDocument> { const pending = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click(); const doc = parseDocument(gunzipSync(await readFile((await (await pending).path())!)).toString()); delete doc.viewport; return doc; }
/** Shiftを使わず1分割セルずつ移動でき、Undoできることを確認する。@param fixture 画面 @returns 完了 */
async function moving({ page }: { page: Page }): Promise<void> {
  for (const mode of ['map-facility', 'map-station', 'map-label', 'plan-furniture', 'plan-landscape', 'plan-station', 'plan-label']) {
    const floor = mode.startsWith('plan'), labelMode = mode.endsWith('label'), doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan; plan.entrances = []; plan.site = rectangle({ x: 0, y: 0 }, { x: 63, y: 63 });
    const label: NameRange = { id: 'label', name: '範囲', cells: rectangle({ x: 16, y: 16 }, { x: 19, y: 19 }), label: point(18, 18, 4), fontSize: 18 }; applyPalette(doc, floor ? 'floorplan' : 'map', label, 'standard');
    if (labelMode) { if (floor) plan.labels = [label]; else doc.labels = [label]; }
    if (mode === 'map-station') { facility.kind = 'station'; for (let y = 8; y < 16; y++) for (let x = 8; x < 16; x++) doc.tracks[key(x, y)] = { kind: 'single' }; }
    if (mode === 'plan-station') { for (let y = 16; y < 24; y++) for (let x = 16; x < 24; x++) plan.tracks[key(x, y)] = { kind: 'single' }; addFacility(landscape(plan), 4, 4, 'station', 'floorplan'); }
    if (mode === 'plan-furniture' || mode === 'plan-landscape') { const item = makeObject(mode === 'plan-furniture' ? 'furniture' : 'landscape', 4, 4, 4); applyPalette(doc, 'floorplan', item, 'standard'); plan.objects.push(item); if(item.kind==='furniture')doc.objectNames.furniture=[item.name]; if (item.kind === 'furniture') for (const value of plan.site) plan.floors[value] = 'wood'; }
    await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'move.storymap', mimeType: 'application/x-storymap', buffer: gzipSync(JSON.stringify(doc)) }); await expect(page.locator('#status')).toContainText('読み込みました');
    if (floor) { await selectFacility(page, facility); await page.getByRole('button', { name: '間取りの編集', exact: true }).click(); }
    await page.locator('#stage').evaluate(/** 原点へ戻す。@param stage 領域 @param margin 余白 @returns なし */ (stage, margin) => { stage.scrollLeft = margin; stage.scrollTop = margin; }, VIEW_MARGIN);
    const box = (await page.locator('#map-canvas').boundingBox())!, start = labelMode ? 18.5 : floor ? 17.2 : 9.2;
    await page.mouse.move(box.x + 32 + start * 8, box.y + 32 + start * 8); await page.mouse.down(); await page.mouse.move(box.x + 32 + (start + 1) * 8, box.y + 32 + (start + 1) * 8, { steps: 4 }); await page.mouse.up();
    const result = await saved(page);
    if (labelMode) { const moved = floor ? result.facilities[0].floorplan!.labels![0] : result.labels[0]; expect(moved.cells).toContain('17,17'); expect(moved.cells).toContain('20,20'); expect(position(moved.label, 4)).toEqual({ x: 19, y: 19 }); }
    else { const moved = !floor ? result.facilities[0] : mode === 'plan-station' ? result.facilities[0].floorplan!.stations[0] : result.facilities[0].floorplan!.objects[0]; expect(position(moved.origin, 4)).toEqual(floor ? { x: 17, y: 17 } : { x: 9, y: 9 }); }
    await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(await saved(page)).toEqual(doc);
  }
}
test('Shiftなしで施設・駅・家具・景観・名称範囲を1分割セル移動・Undo', moving);
