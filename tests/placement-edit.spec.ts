import { test, expect, type Page } from '@playwright/test';
import { gzipSync, gunzipSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import { createDocument, addFacility } from '../src/features/map/document.ts';
import { createFloorplan } from '../src/features/floorplan/document.ts';
import { landscape } from '../src/features/floorplan/environment.ts';
import { parseDocument } from '../src/features/persistence/files.ts';
import { VIEW_MARGIN } from '../src/features/canvas/viewport.ts';
import type { MapDocument } from '../src/models/map.ts';
/** 保存文書を読む。@param page 画面 @returns 文書 */
async function saved(page: Page): Promise<MapDocument> { const waiting = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click(); return parseDocument(gunzipSync(await readFile((await (await waiting).path())!)).toString()); }
/** 新規作成手順に依存せず、両モードで駅のアンカーとブラシを検証する。@param fixture 画面 @returns 完了 */
async function editStations({ page }: { page: Page }): Promise<void> {
  for (const floor of [false, true]) {
    const doc = createDocument(), parent = addFacility(doc, 2, 2), plan = createFloorplan(doc, parent, false); parent.floorplan = plan; plan.entrances = [];
    const surface = floor ? landscape(plan) : doc;
    surface.tracks['16,16'] = { kind: 'single' }; const station = addFacility(surface, 4, 4, 'station');
    await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'station.storymap', mimeType: 'application/x-storymap', buffer: gzipSync(JSON.stringify(doc)) }); await expect(page.locator('#status')).toContainText('読み込みました');
    if (floor) { await page.locator('#objects').selectOption(`facility:${parent.id}`); await page.getByRole('button', { name: '間取りの編集', exact: true }).click(); }
    await page.locator('#stage').evaluate(/** 原点を表示する。@param stage 領域 @param margin 余白 @returns なし */ (stage, margin) => { stage.scrollLeft = margin; stage.scrollTop = margin; }, VIEW_MARGIN);
    const canvas = page.locator('#map-canvas'), box = (await canvas.boundingBox())!;
    await canvas.click({ position: { x: 32 + 17.5 * 8, y: 32 + 17.5 * 8 } });
    await page.mouse.move(box.x + 32 + 20 * 8, box.y + 32 + 20 * 8); await page.mouse.down(); await page.mouse.move(box.x + 32 + 21.1 * 8, box.y + 32 + 21.1 * 8, { steps: 3 }); await page.mouse.up();
    let result = await saved(page); expect((floor ? result.facilities[0].floorplan!.stations[0] : result.facilities[1]).cells).toHaveLength(36);
    await page.getByRole('button', { name: 'ブラシで形状を変更', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: 'ブラシ編集を開始', exact: true }).click(); await page.locator('#brush-size').fill('1');
    await canvas.click({ position: { x: 32 + 22.5 * 8, y: 32 + 18.5 * 8 } });
    result = await saved(page); expect((floor ? result.facilities[0].floorplan!.stations[0] : result.facilities[1]).cells).toHaveLength(37);
    await page.getByRole('button', { name: '戻す', exact: true }).click(); result = await saved(page); expect((floor ? result.facilities[0].floorplan!.stations[0] : result.facilities[1]).cells).toHaveLength(36);
  }
}
test('地域・間取りの駅：禁止セル取得後のアンカー・ブラシ・Undo', editStations);
