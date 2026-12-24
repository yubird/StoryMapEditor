/**
 * @file モード別のツールと設定の表示、図面外へのパンとポインタ位置を基準にしたズームを確認する。
 * @see [モード一覧](../../../../docs/specs/L4/ui.modes.md)
 */
import { pngPath } from '../../../helpers/evidence.ts';
import { test, expect, type Page } from '@playwright/test';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { saved, load, openPlan, eraser } from '../../../helpers/editor-workspace.ts';

/** 表示移動とズームが文書座標を変えず、ブラシ設定が必要時のみ出る。@param fixture 画面 @returns 完了 */
async function navigation({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(); addFacility(doc, 2, 2); doc.facilities[0].floorplan = createFloorplan(doc, doc.facilities[0], false);
  await load(page, doc); await expect(page.locator('#brush-controls')).toBeHidden();
  const palette = page.locator('#map-tools'), tools = palette.locator('[data-palette-tool]:visible');
  expect(await tools.count()).toBeGreaterThan(0); await expect(tools.locator('svg')).toHaveCount(await tools.count());
  await expect(palette.locator('[data-tool=earth]')).toHaveAttribute('data-tooltip', '土');
  await expect(palette.locator('h3').filter({ hasText: '設置物' }).locator('..').locator('[data-tool=facility][draggable=true]')).toHaveCount(1);
  await expect(palette.locator('h3').filter({ hasText: '通行' }).locator('..').locator('[data-tool=station][draggable=true]')).toHaveCount(1);
  for (const mode of ['map', 'plan']) {
    if (mode === 'plan') { await load(page, doc); await page.getByRole('button', { name: '選択', exact: true }).click(); await openPlan(page); await expect(page.getByRole('button', { name: '段差', exact: true })).toBeVisible(); await eraser(page, ['terrain']); await expect(page.locator('[data-erase-target=stairs]')).toHaveCount(1); } else await expect(page.getByRole('button', { name: '段差', exact: true })).toBeVisible();
    const baseline = await saved(page, true), box = (await page.locator('#map-canvas').boundingBox())!;
    await page.getByRole('button', { name: '水域', exact: true }).click(); await expect(page.locator('#brush-controls')).toBeVisible();
    await page.keyboard.down('Alt'); await page.mouse.move(box.x + 200, box.y + 200); await page.mouse.down(); await page.mouse.move(box.x + 320, box.y + 300, { steps: 5 }); await page.mouse.up(); await page.keyboard.up('Alt');
    const afterPan = await saved(page, true), position = await page.locator('#stage').evaluate(/** 現在の表示位置を取得する。@param stage 表示領域 @returns スクロール位置 */ stage => ({ left: stage.scrollLeft, top: stage.scrollTop }));
    expect({ ...afterPan, viewport: baseline.viewport }).toEqual(baseline);
    if (mode === 'map') { expect(afterPan.viewport).toEqual({ ...position, zoom: baseline.viewport!.zoom }); expect(afterPan.viewport).not.toEqual(baseline.viewport); }
    else expect(afterPan.viewport).toEqual(baseline.viewport);
    const coords = { x: box.x + 188, y: box.y + 168 }; await page.mouse.move(coords.x, coords.y); const before = await page.locator('#coordinates').textContent();
    await page.keyboard.down('Meta'); await page.mouse.wheel(0, -100); await page.keyboard.up('Meta'); await expect(page.locator('#zoom').locator('input')).not.toHaveValue('100');
    await page.mouse.move(coords.x + 1, coords.y); await page.mouse.move(coords.x, coords.y); await expect(page.locator('#coordinates')).toHaveText(before!);
    await page.mouse.click(coords.x, coords.y); const edited = await saved(page), paint = mode === 'map' ? edited.paint : edited.facilities[0].floorplan!.paint; expect(paint['4,4']).toBe('water');
    await page.getByRole('button', { name: '選択', exact: true }).click(); await expect(page.locator('#brush-controls')).toBeHidden();
  }
  await page.screenshot({ path: pngPath('phase3-navigation.png') });
}

test('アイコン・配置グループ・条件付き設定・両モードの範囲外パンとポインタ基準ズーム', navigation);
