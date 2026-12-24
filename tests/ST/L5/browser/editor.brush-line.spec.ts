/**
 * @file 地域と間取りでブラシの描き方を切り替え、入力途中の取消と一操作の履歴を確認する。
 * @see [ブラシ操作](../../../../docs/specs/L5/editor.brush.md)
 * @see [描き方の選択](../../../../docs/specs/L5/editor.pen-brush.md)
 */
import { saved } from '../../../helpers/editor-workspace.ts';
import { pngPath } from '../../../helpers/evidence.ts';
import { selectFacility, enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';
import { CANVAS_METRICS } from '../../../../src/features/canvas/metrics.ts';
import { startMap } from '../../../helpers/region-editor.ts';

/** パレットの長押しで描き方を選ぶ。@param page 画面 @param mode 描き方 @returns 完了 */
async function mode(page: Page, mode: string): Promise<void> {
  const button = page.getByRole('button', { name: '森林・林', exact: true });
  await button.hover(); await expect(page.getByRole('tooltip')).toContainText('森林・林');
  await page.mouse.down(); await expect(page.getByRole('menu', { name: 'ブラシの描き方' })).toBeVisible(); await page.mouse.up();
  await page.getByRole('menuitemradio', { name: mode, exact: true }).click();
  await expect(page.locator('#tool-tooltip')).toBeHidden();
}
/** 両モードの直線プレビュー・取消・確定・履歴・フリーへの復帰を確認する。@param fixture 画面 @returns 完了 */
async function lines({ page }: { page: Page }): Promise<void> {
  for (const planMode of [false, true]) {
    const doc = createDocument(), facility = addFacility(doc, 2, 2); facility.floorplan = createFloorplan(doc, facility, false);
    await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'line.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) });
    await enterRegionFromWorld(page);
    if (planMode) { await selectFacility(page, facility, doc.division); await enterFloorplan(page); }
    await page.getByRole('button', { name: '森林・林', exact: true }).click();
    await expect(page.locator('#map-canvas')).toHaveAttribute('data-brush-mode', 'free');
    await mode(page, '直線'); await page.locator('#brush-size').fill('1');
    const area = (await page.locator('.workspace .map-area').boundingBox())!, controls = (await page.locator('#brush-controls').boundingBox())!;
    expect(controls.y - area.y).toBeCloseTo(CANVAS_METRICS.rulerPx + 12, 0);
    await page.locator('#stage').evaluate(
      /** 原点へ戻す。@param stage 領域 @param margin 余白 @returns なし */
      (stage, margin) => { stage.scrollLeft = margin; stage.scrollTop = margin; }, VIEW_MARGIN);
    const box = (await page.locator('#map-canvas').boundingBox())!;
    const ax = box.x + 32 + 40.5 * 8, ay = box.y + 32 + 40.5 * 8, bx = ax + 6 * 8, by = ay + 3 * 8;
    await page.mouse.click(ax, ay); await page.mouse.move(bx, by);
    // 保存しても予定線は文書に含まれない。
    expect(await saved(page)).toEqual(doc);
    // 保存で予定線が破棄されるため、取消の対象となる線を改めて開始する。
    await page.mouse.click(ax, ay); await page.mouse.move(bx, by);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: '森林・林', exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect(await saved(page)).toEqual(doc);
    await page.mouse.click(ax, ay); await page.mouse.move(bx, by);
    await page.screenshot({ path: pngPath(`brush-line-${planMode ? 'plan' : 'map'}-preview.png`) });
    await page.mouse.click(bx, by);
    const result = await saved(page); const paint = planMode ? result.facilities[0].floorplan!.paint : result.paint;
    expect(Object.keys(paint)).toHaveLength(7); expect(paint['40,40']).toBe('forest'); expect(paint['46,43']).toBe('forest'); expect(paint['43,42']).toBe('forest');
    await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(await saved(page)).toEqual(doc);
    await page.getByRole('button', { name: 'やり直す', exact: true }).click(); expect(await saved(page)).toEqual(result);
    await mode(page, 'フリー');
    await expect(page.locator('#map-canvas')).toHaveAttribute('data-brush-mode', 'free');
    const undo = page.getByRole('button', { name: '戻す', exact: true });
    const redo = page.getByRole('button', { name: 'やり直す', exact: true });
    /** 連続した25セルを通り、ポインタを押したままにする。@param なし @returns 移動完了 */
    async function stroke(): Promise<void> {
      await page.mouse.move(ax - 12 * 8, ay + 8 * 8);
      await page.mouse.down();
      await page.mouse.move(ax + 12 * 8, ay + 8 * 8, { steps: 12 });
    }
    await stroke();
    await page.mouse.up();
    const painted = await saved(page);
    const cells = planMode ? painted.facilities[0].floorplan!.paint : painted.paint;
    expect(Object.keys(cells)).toHaveLength(7 + 25);
    for (let x = 28; x <= 52; x++) expect(cells[`${x},48`]).toBe('forest');
    await undo.click();
    expect(await saved(page)).toEqual(result);
    await stroke();
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(redo).toBeEnabled();
    expect(await saved(page)).toEqual(result);
    await redo.click();
    expect(await saved(page)).toEqual(painted);
  }
}
test('ブラシ長押しの直線選択・斜めプレビュー・取消・確定・Undo／Redo・フリー復帰', lines);

test('ブラシの長押しメニューは一重の枠で浮かびキーボードでも選択できる', /** グループの外周、接合部の角、キーボード操作を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  await startMap(page);
  const trigger = page.locator('#map-tools [data-tool=forest]').getByRole('button');
  const menu = page.getByRole('menu', { name: 'ブラシの描き方' });
  await trigger.hover();
  await expect(page.getByRole('tooltip').locator('.tool-tooltip-detail')).toHaveText('長押し / ↓');
  await page.mouse.down();
  await expect(menu).toBeVisible();
  await page.mouse.up();

  await expect(menu).toHaveJSProperty('tagName', 'WA-BUTTON-GROUP');
  await expect(menu).toHaveAttribute('orientation', 'vertical');
  await expect(menu).toHaveCSS('position', 'fixed');
  const choices = menu.getByRole('menuitemradio');
  const names = ['フリー', '直線', 'ペン曲線', '塗りつぶし', '矩形'];
  await expect(choices).toHaveCount(names.length);
  for (const [i, name] of names.entries()) await expect(choices.nth(i)).toHaveAccessibleName(name);
  const bounds = (await menu.boundingBox())!;
  const first = (await choices.first().boundingBox())!, last = (await choices.last().boundingBox())!;
  expect(first.x).toBe(bounds.x);
  expect(first.y).toBe(bounds.y);
  expect(first.width).toBe(bounds.width);
  expect(last.y + last.height).toBe(bounds.y + bounds.height);
  for (let i = 0; i < names.length - 1; i++) {
    const upper = choices.nth(i), lower = choices.nth(i + 1);
    for (const corner of ['left', 'right']) {
      await expect(upper).toHaveCSS(`border-bottom-${corner}-radius`, '0px');
      await expect(lower).toHaveCSS(`border-top-${corner}-radius`, '0px');
    }
    const a = (await upper.boundingBox())!, b = (await lower.boundingBox())!;
    expect(b.x).toBe(a.x);
    expect(b.y).toBeLessThanOrEqual(a.y + a.height);
  }
  await expect(choices.first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(choices.nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(page.locator('#tool-tooltip')).toBeHidden();
  await expect(page.locator('#map-canvas')).toHaveAttribute('data-brush-mode', 'line');

  await trigger.press('ArrowDown');
  await expect(choices.nth(1)).toBeFocused();
  await expect(choices.nth(1)).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowUp');
  await expect(choices.first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
});
