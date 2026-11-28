import { enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { selectFacility } from '../../../helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture, decodeFixture } from '../../../helpers/package-codec.ts';
import { readFile } from 'node:fs/promises';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { landscape } from '../../../../src/features/floorplan/environment.ts';
import { parseMapModel } from '../../../../src/features/persistence/files.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';
import type { MapDocument } from '../../../../src/models/map.ts';
/** 保存文書を読む。@param page 画面 @returns 文書 */
async function saved(page: Page): Promise<MapDocument> { const waiting = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click(); return parseMapModel((await decodeFixture(await readFile((await (await waiting).path())!))).toString()); }
/** 新規作成手順に依存せず、両モードで駅のアンカーとブラシを検証する。@param fixture 画面 @returns 完了 */
async function editStations({ page }: { page: Page }): Promise<void> {
  for (const floor of [false, true]) {
    const doc = createDocument(), parent = addFacility(doc, 2, 2), plan = createFloorplan(doc, parent, false); parent.floorplan = plan; plan.entrances = [];
    const surface = floor ? landscape(plan) : doc;
    addFacility(surface, 4, 4, 'station');
    await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'station.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) }); await enterRegionFromWorld(page);
    if (floor) { await selectFacility(page, parent); await enterFloorplan(page); }
    await page.locator('#stage').evaluate(/** 原点を表示する。@param stage 領域 @param margin 余白 @returns なし */ (stage, margin) => { stage.scrollLeft = margin; stage.scrollTop = margin; }, VIEW_MARGIN);
    const canvas = page.locator('#map-canvas'), box = (await canvas.boundingBox())!;
    await canvas.click({ position: { x: 32 + 17.5 * 8, y: 32 + 17.5 * 8 } });
    await page.mouse.move(box.x + 32 + 20 * 8, box.y + 32 + 20 * 8); await page.mouse.down(); await page.mouse.move(box.x + 32 + 21.1 * 8, box.y + 32 + 21.1 * 8, { steps: 3 }); await page.mouse.up();
    let result = await saved(page); expect((floor ? result.facilities[0].floorplan!.stations[0] : result.facilities[1]).cells).toHaveLength(36);
    await page.getByRole('button', { name: '形状を変更', exact: true }).click(); await page.locator('#brush-size').fill('1');
    await canvas.click({ position: { x: 32 + 22.5 * 8, y: 32 + 18.5 * 8 } });
    result = await saved(page); expect((floor ? result.facilities[0].floorplan!.stations[0] : result.facilities[1]).cells).toHaveLength(36);
    await page.getByRole('button', { name: '形状を確定', exact: true }).click();
    result = await saved(page); expect((floor ? result.facilities[0].floorplan!.stations[0] : result.facilities[1]).cells).toHaveLength(37);
    await page.getByRole('button', { name: '戻す', exact: true }).click(); result = await saved(page); expect((floor ? result.facilities[0].floorplan!.stations[0] : result.facilities[1]).cells).toHaveLength(36);
  }
}
test('地域・間取りの駅：禁止セル取得後のアンカー・ブラシ・Undo', editStations);
