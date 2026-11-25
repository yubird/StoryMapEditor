import { enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { selectFacility } from '../../../helpers/canvas.ts';
import { parseMapModel } from '../../../../src/features/persistence/files.ts';
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture, decodeFixture } from '../../../helpers/package-codec.ts';
import { readFile } from 'node:fs/promises';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { key } from '../../../../src/utils/grid.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';
import type { MapDocument } from '../../../../src/models/map.ts';

/** 文書を保存して取得する。@param page 画面 @returns 保存文書 */
async function saved(page: Page): Promise<MapDocument> {
  const pending = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click();
  return parseMapModel((await decodeFixture(await readFile((await (await pending).path())!))).toString());
}
/** 地域と間取りで基準サイズと任意の分割セル数の塗りを検証する。@param fixture 画面 @returns 完了 */
async function brushSizes({ page }: { page: Page }): Promise<void> {
  for (const floorplan of [false, true]) {
    const doc = createDocument(), facility = addFacility(doc, 2, 2);
    facility.floorplan = createFloorplan(doc, facility, false);
    await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'brush.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) });
    await enterRegionFromWorld(page);
    if (floorplan) {
      await selectFacility(page, facility);
      await enterFloorplan(page);
    }
    await page.getByRole('button', { name: '森林・林', exact: true }).click();
    const slider = page.getByRole('slider', { name: 'ブラシサイズ' });
    await expect(slider).toHaveValue('4'); await expect(slider).toHaveAttribute('min', '1'); await expect(slider).toHaveAttribute('max', '8');
    await page.locator('#stage').evaluate(
      /** 原点を表示する。@param stage 領域 @param margin 余白 @returns なし */
      (stage, margin) => { stage.scrollLeft = margin; stage.scrollTop = margin; }, VIEW_MARGIN);
    await slider.fill('5');
    await page.locator('#map-canvas').click({ position: { x: 32 + 10.5 * 32, y: 32 + 10.5 * 32 } });
    let result = await saved(page);
    const paint = floorplan ? result.facilities[0].floorplan!.paint : result.paint;
    expect(Object.keys(paint)).toHaveLength(25);
    for (let y = 40; y < 45; y++) for (let x = 40; x < 45; x++) expect(paint[key(x, y)]).toBe('forest');
    await slider.fill('8');
    await page.locator('#map-canvas').click({ position: { x: 32 + 13.5 * 32, y: 32 + 10.5 * 32 } });
    result = await saved(page);
    const expanded = floorplan ? result.facilities[0].floorplan!.paint : result.paint;
    expect(Object.keys(expanded)).toHaveLength(89);
    for (let y = 39; y < 47; y++) for (let x = 51; x < 59; x++) expect(expanded[key(x, y)]).toBe('forest');
  }
}
test('地域・間取りのブラシは基準セル標準で1〜8分割セルを選び5×5・8×8を塗れる', brushSizes);
