import { test, expect } from '@playwright/test';
import { createPackageZip } from '../../../../src/features/persistence/package-zip.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import type { Page } from '@playwright/test';
import { selectFacility, enterFloorplan } from '../../../helpers/canvas.ts';
import { sampleWorkFiles, beginWorld, clickWorld } from '../../../helpers/world-editor.ts';

/** 上部操作のアイコンと名称の表示を確認する。@param page 画面 @param selector 対象ヘッダー @returns 完了 */
async function expectHeaderIcons(page: Page, selector: string): Promise<void> {
  for (const [name, icon] of [['カラーパレット', 'palette'], ['シナリオ構成', 'book'], ['コメント一覧', 'message']]) {
    const button = page.locator(selector).getByRole('button', { name, exact: true }); await expect(button).toHaveAttribute('data-icon', icon); await expect(button.locator('svg')).toBeVisible(); await expect(button).toHaveCSS('width', '36px'); await expect(button).toHaveCSS('height', '36px'); await button.hover(); await expect(page.getByRole('tooltip')).toContainText(name);
  }
}

test('三つのモードで共通パレットを開き現在のタブだけ編集する', /** モードごとのタブと実際の共有色を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { region, files } = await sampleWorkFiles(), blob = await createPackageZip(files), work = await WorkPackage.open(blob), document = (await work.loadRegion(region)).document;
  const facility = document.facilities.find(/** 間取りを持つ施設を選ぶ。@param item 施設 @returns 間取りがあるか */ item => !!item.floorplanId)!;
  await page.goto('/'); const chooser = page.waitForEvent('filechooser'); await page.locator('#empty-map').getByRole('button', { name: '作品を開く', exact: true }).click();
  await (await chooser).setFiles({ name: 'work.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
  await expect(page.locator('.world-header').getByRole('button', { name: 'ワールドを閉じる' })).toHaveCount(0);
  await expectHeaderIcons(page, '.world-header');
  await page.locator('.world-header').getByRole('button', { name: 'カラーパレット' }).click();
  let dialog = page.locator('.palette-editor:visible'); await expect(dialog.getByRole('tab', { name: 'ワールド' })).toHaveAttribute('aria-selected', 'true');
  expect(await dialog.evaluate(/** モーダル表示か判定する。@param element パレット @returns モーダルか */ element => element.matches(':modal'))).toBe(false);
  const zoom = await page.locator('.world-zoom').textContent(); await page.locator('.world-toolbar').getByRole('button', { name: '拡大' }).click(); expect(await page.locator('.world-zoom').textContent()).not.toBe(zoom);
  await page.locator('.world-toolbar').getByRole('button', { name: '縮小' }).click();
  await dialog.getByRole('button', { name: '色を追加' }).click(); await dialog.locator('.palette-row').last().locator('[name=name]').fill('ワールド色');
  await dialog.getByRole('tab', { name: '地域', exact: true }).click(); await expect(dialog.getByRole('button', { name: '色を追加' })).toBeDisabled(); await expect(dialog.locator('.palette-row')).toHaveCount(2);
  await dialog.getByRole('tab', { name: '間取り', exact: true }).click(); await expect(dialog.getByRole('button', { name: '色を追加' })).toBeDisabled(); await dialog.getByRole('button', { name: '確定' }).click();
  await clickWorld(page, 8, 12); await expect(page.getByRole('button', { name: '地域を編集' })).toBeEnabled(); await page.getByRole('button', { name: '地域を編集' }).click();
  await expect(page.locator('#map-tools .section h3')).toHaveText(['操作','地形','通行','設置物','名称範囲']); await expect(page.locator('#map-tools [data-action=comment-tool]')).toHaveAttribute('data-icon','message-circle');
  await expectHeaderIcons(page, '.shell .header');
  await expect(page.locator('#named-palette-panel').getByRole('button', { name: 'カラーパレットを表示' })).toHaveCount(0);
  await page.locator('.shell .header').getByRole('button', { name: 'カラーパレット' }).click(); dialog = page.locator('.palette-editor:visible');
  await expect(dialog.getByRole('tab', { name: '地域', exact: true })).toHaveAttribute('aria-selected', 'true'); await expect(dialog.getByRole('button', { name: '色を追加' })).toBeEnabled();
  await dialog.getByRole('tab', { name: 'ワールド' }).click(); await expect(dialog.locator('.palette-row').last().locator('[name=name]')).toHaveValue('ワールド色'); await expect(dialog.getByRole('button', { name: '色を追加' })).toBeDisabled(); await dialog.getByRole('button', { name: 'キャンセル' }).click();
  await selectFacility(page, facility); await enterFloorplan(page); await expect(page.locator('#plan-tools .section h3')).toHaveText(['操作','地形','通行','建築','床材','設置物','名称範囲']); await expect(page.locator('#plan-tools [data-action=comment-tool]')).toHaveAttribute('data-icon','message-circle'); await expectHeaderIcons(page, '.shell .header'); await page.locator('.shell .header').getByRole('button', { name: 'カラーパレット' }).click(); dialog = page.locator('.palette-editor:visible');
  await expect(dialog.getByRole('tab', { name: '間取り', exact: true })).toHaveAttribute('aria-selected', 'true'); await expect(dialog.getByRole('button', { name: '色を追加' })).toBeEnabled();
  await dialog.getByRole('tab', { name: 'ワールド' }).click(); await expect(dialog.locator('.palette-row').last().locator('[name=name]')).toHaveValue('ワールド色'); await expect(dialog.getByRole('button', { name: '色を追加' })).toBeDisabled(); await dialog.getByRole('button', { name: 'キャンセル' }).click();
});

test('ワールドの共通アイコンパレットと描画域右上のブラシ操作', /** 選択ツールと表示位置の関係を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page);
  const panel = page.locator('.world-brush-controls'), tools = page.locator('.world-tools');
  await expect(tools.getByRole('button', { name: '石垣', exact: true })).toHaveCount(0);
  await expect(panel).toBeHidden();
  for (const button of await tools.locator('[data-world-tool]').all()) { await expect(button).toHaveClass(/icon-tool/); await expect(button.locator('svg')).toHaveCount(1); }
  for (const button of await tools.locator('[data-world-command=name-make], [data-world-command=name-clear]').all()) { await expect(button).toHaveClass(/icon-tool/); await expect(button.locator('svg')).toHaveCount(1); }
  await tools.getByRole('button', { name: '森林・林', exact: true }).hover(); await expect(page.getByRole('tooltip')).toContainText('森林・林');
  await tools.getByRole('button', { name: '森林・林', exact: true }).click(); await expect(panel).toBeVisible();
  await expect(panel.locator('.world-active-tool')).toHaveText('森林・林 · フリー'); await expect(panel.getByRole('group', { name: '消去対象' })).toBeHidden();
  await panel.getByRole('slider', { name: 'ブラシサイズ' }).fill('3'); await expect(panel.locator('.world-brush-info')).toHaveText('3 × 3セル（6 km × 6 km）');
  const area = (await page.locator('.world-map-area').boundingBox())!, box = (await panel.boundingBox())!;
  expect(area.x + area.width - box.x - box.width).toBeCloseTo(22, 0); expect(box.y - area.y).toBeCloseTo(12, 0);
  await tools.getByRole('button', { name: '消しゴム', exact: true }).click(); await expect(panel.getByRole('group', { name: '消去対象' })).toBeVisible();
  for (const name of ['選択', '四角形で範囲選択', '計測']) { await tools.getByRole('button', { name, exact: true }).click(); await expect(panel).toBeHidden(); }
  await page.setViewportSize({ width: 1000, height: 720 }); await tools.getByRole('button', { name: '水域', exact: true }).click(); await expect(panel).toBeVisible();
  const narrowArea = (await page.locator('.world-map-area').boundingBox())!, narrowPanel = (await panel.boundingBox())!;
  expect(narrowArea.x + narrowArea.width - narrowPanel.x - narrowPanel.width).toBeCloseTo(22, 0);
});

test('ワールドのパレットは共通グループ順と指定アイコンを表示する', /** グループ順とコメントを確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page);
  await expect(page.locator('.world-tools .section h3')).toHaveText(['操作','地形','設置物','名称範囲']);
  await expect(page.locator('.world-tools [data-world-tool=comment]')).toHaveAttribute('data-icon', 'message-circle'); await expect(page.locator('.world-tools [data-world-tool=comment] svg')).toBeVisible();
  await expect(page.locator('.world-tools [data-world-tool=stone]')).toHaveCount(0);
  for (const name of ['街道', 'その他の道', '隧道を設置', '軌道を描く', '軌道を再接続', 'ルート探索']) await expect(page.locator('.world-tools').getByRole('button', { name, exact: true })).toHaveCount(0);
});
