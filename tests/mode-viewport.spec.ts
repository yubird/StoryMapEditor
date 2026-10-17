import { test, expect, type Page } from '@playwright/test';
import { gzipSync } from 'node:zlib';
import { createDocument, addFacility } from '../src/features/map/document.ts';
import { createFloorplan } from '../src/features/floorplan/document.ts';
import { refreshPlanEntrances } from '../src/features/floorplan/entrances.ts';
import { rectangle } from '../src/utils/grid.ts';
import { VIEW_MARGIN } from '../src/features/canvas/viewport.ts';

/** スクロール位置を取得する。@param page 画面 @returns 位置 */
async function scroll(page: Page): Promise<{ left: number; top: number }> { return page.locator('#stage').evaluate(read); }
/** ステージの位置を読む。@param stage ステージ @returns 位置 */
function read(stage: HTMLElement): { left: number; top: number } { return { left: stage.scrollLeft, top: stage.scrollTop }; }
/** 地域で任意の位置へスクロールする。@param stage ステージ @returns なし */
function pan(stage: HTMLElement): void { stage.scrollTo(850, 900); }
/** 主入口が表示中心へ来ることを検証する。@param page 画面 @param entrance 主入口 @returns 完了 */
async function centered(page: Page, entrance: { x: number | null; y: number | null }): Promise<void> {
  const actual = await scroll(page), size = await page.locator('#stage').boundingBox();
  expect(Math.abs(VIEW_MARGIN + 32 + entrance.x! * 32 - actual.left - size!.width / 2)).toBeLessThanOrEqual(1);
  expect(Math.abs(VIEW_MARGIN + 32 + entrance.y! * 32 - actual.top - size!.height / 2)).toBeLessThanOrEqual(1);
}
/** 主入口へ移動し、間取りで表示を変えても地域の位置と倍率を復元する。@param fixture 画面 @returns 完了 */
async function roundtrip({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(128, 128), facility = addFacility(doc, 20, 20), plan = createFloorplan(doc, facility, false);
  facility.name = '長船屋'; facility.floorplan = plan; plan.cols = 128; plan.rows = 128;
  plan.site = rectangle({ x: 280, y: 280 }, { x: 399, y: 399 }); refreshPlanEntrances(plan);
  const entrance = plan.entrances[0]; expect(entrance.number).toBe(1); expect(entrance.x).not.toBeNull();
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'viewport.storymap', mimeType: 'application/x-storymap', buffer: gzipSync(JSON.stringify(doc)) }); await expect(page.locator('#status')).toContainText('読み込みました');
  await page.getByRole('button', { name: '拡大', exact: true }).click(); await page.locator('#stage').evaluate(pan); const original = await scroll(page); await expect(page.locator('#zoom')).toHaveText('125%');
  for (let i = 0; i < 2; i++) {
    const x = VIEW_MARGIN + 32 + 20.5 * 40 - original.left, y = VIEW_MARGIN + 32 + 20.5 * 40 - original.top;
    await page.locator('#map-canvas').click({ button: 'right', position: { x, y } }); await page.locator('#context').getByRole('button', { name: '間取りの編集', exact: true }).click();
    await expect(page.locator('#map-name')).toContainText('1階'); await expect(page.locator('#zoom')).toHaveText('100%'); await centered(page, entrance);
    await page.getByRole('button', { name: '縮小', exact: true }).click(); await page.locator('#stage').evaluate(pan);
    await page.locator('[data-action=map-back]').click(); await expect(page.locator('#zoom')).toHaveText('125%'); expect(await scroll(page)).toEqual(original);
  }
  // 地域にいる時のパンくずクリックも表示を変えない。
  await page.locator('[data-action=map-back]').click(); expect(await scroll(page)).toEqual(original);
}
test('間取りは主入口を表示し、地域へ戻るたびに元のズームとスクロールを復元する', roundtrip);
