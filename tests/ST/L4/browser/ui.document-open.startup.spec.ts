import { encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, type Page } from '@playwright/test';
import { createDocument } from '../../../../src/features/map/document.ts';

/** 起動画面の両方の入口を検証する。@param fixture 画面 @returns 検証完了 */
async function startupWorkflow({ page }: { page: Page }): Promise<void> {
  await page.goto('/');
  const empty = page.locator('#empty-map');
  await expect(empty).not.toContainText('8m基準');
  await empty.getByRole('button', { name: '新規作成' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  const chooser = page.waitForEvent('filechooser');
  await empty.getByRole('button', { name: '作品を開く', exact: true }).click();
  await (await chooser).setFiles({ name: 'map.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(createDocument(16, 16, 4))) });
  await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
  await expect(empty).toBeHidden();
}

test('起動画面から新規作成またはデータを開く', startupWorkflow);
