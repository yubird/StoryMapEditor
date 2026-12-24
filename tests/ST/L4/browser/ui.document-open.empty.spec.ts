/**
 * @file 新規作成を取り消すと未作成のまま残り、作成を確定すると初期縮尺で地域を開けることを確認する。
 * @see [作品を開く・閉じる](../../../../docs/specs/L4/ui.document-open.md)
 */
import { pngPath } from '../../../helpers/evidence.ts';
import { test, expect, type Page } from '@playwright/test';
import { confirm } from '../../../helpers/floorplan-editor.ts';

/** 未作成状態は編集できず、キャンセルでも領域を生成しない。@param fixture 画面 @returns 検証完了 */
async function emptyWorkflow({ page }: { page: Page }): Promise<void> {
  await page.goto('/'); await expect(page.locator('#map-canvas')).toBeHidden(); await page.screenshot({ path: pngPath('empty-map.png') }); await expect(page.getByRole('button', { name: '保存', exact: true })).toBeDisabled();
  await page.locator('.header-actions').getByRole('button', { name: '新規作成', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click(); await expect(page.locator('#map-canvas')).toBeHidden();
  await page.locator('#empty-map').getByRole('button', { name: '新規作成', exact: true }).click();
  await page.getByRole('dialog').getByLabel('作品名').fill('試験ワールド'); await page.getByRole('dialog').getByRole('button', { name: '作成', exact: true }).click();
  await page.getByRole('button', { name: '地域', exact: true }).click();
  const box = (await page.getByLabel('ワールド表示キャンバス').boundingBox())!;
  await page.mouse.click(box.x + 32 + 2.5 * 16, box.y + 32 + 2.5 * 16);
  await page.getByRole('dialog').getByLabel('地域名').fill('試験地域'); await confirm(page); await page.getByRole('button', { name: '地域を編集', exact: true }).click();
  await expect(page.locator('#map-info > div').filter({ has: page.getByText('基準セル', { exact: true }) }).locator('dd')).toHaveText('8 m'); await expect(page.locator('#map-canvas')).toBeVisible();
  await page.screenshot({ path: pngPath('region-map-created.png') });
}

test('起動時はマップ未作成、作成取消と縮尺選択', emptyWorkflow);
