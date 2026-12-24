/**
 * @file 地域を開くときに保存済みの表示位置と倍率、または初期表示を適用することを確認する。
 * @see [地域モード](../../../../docs/specs/L5/editor.region.md)
 */
import { selectFacility, enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture, decodeFixture } from '../../../helpers/package-codec.ts';
import { readFile } from 'node:fs/promises';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';

/** 地域表示だけを保存し、間取りからの保存でも復元する。@param fixture 画面 @returns 完了 */
async function savedViewport({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(), facility = addFacility(doc, 2, 2); facility.floorplan = createFloorplan(doc, facility, false);
  for (const floor of [false, true]) {
    await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'old.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) });
    await enterRegionFromWorld(page); await expect(page.locator('#zoom').locator('input')).toHaveValue('100');
    expect(await page.locator('#stage').evaluate(position)).toEqual({ left: VIEW_MARGIN, top: VIEW_MARGIN });
    await page.getByRole('button', { name: '拡大', exact: true }).click();
    await page.locator('#stage').evaluate(scroll, { left: VIEW_MARGIN + 500, top: VIEW_MARGIN + 300 });
    const viewport = { zoom: 1.25, ...await page.locator('#stage').evaluate(position) };
    if (floor) {
      await selectFacility(page, facility, doc.division); await enterFloorplan(page);
      await page.getByRole('button', { name: '縮小', exact: true }).click(); await page.locator('#stage').evaluate(scroll, { left: VIEW_MARGIN + 50, top: VIEW_MARGIN + 80 });
    }
    const pending = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click(); const buffer = await readFile((await (await pending).path())!);
    expect(JSON.parse((await decodeFixture(buffer)).toString()).viewport).toEqual(viewport);
    await page.reload(); await page.locator('#file').setInputFiles({ name: 'saved.smepkg', mimeType: 'application/x-smepkg', buffer });
    await enterRegionFromWorld(page); await expect(page.locator('#zoom').locator('input')).toHaveValue('125'); await expect(page.locator('#map-tools')).toBeVisible();
    expect(await page.locator('#stage').evaluate(position)).toEqual({ left: viewport.left, top: viewport.top });
  }
}
/** 表示位置を取得する。@param stage スクロール領域 @returns 位置 */
function position(stage: HTMLElement): { left: number; top: number } { return { left: stage.scrollLeft, top: stage.scrollTop }; }
/** 指定位置へ移動する。@param stage スクロール領域 @param at 位置 @returns なし */
function scroll(stage: HTMLElement, at: { left: number; top: number }): void { stage.scrollTo(at.left, at.top); }
test('表示位置が省略されたデータは初期位置、保存後は地域位置とズームを復元', savedViewport);
