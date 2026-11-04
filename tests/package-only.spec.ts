import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { PackageStore } from '../src/features/persistence/package-store.ts';
import { packageMapDocument } from '../src/features/persistence/package-file.ts';

/** 新規保存と旧形式拒否で現行文書を維持することを確認する。@param fixture ブラウザ画面 @returns 検証完了 */
async function packageOnly({ page }: { page: import('@playwright/test').Page }): Promise<void> {
  await page.goto('/'); await expect(page.locator('#file')).toHaveAttribute('accept', '.smepkg');
  await page.locator('.header-actions').getByRole('button', { name: '新規作成', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  const pending = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click();
  const download = await pending; expect(download.suggestedFilename()).toMatch(/\.smepkg$/);
  const bytes = await readFile((await download.path())!), store = await PackageStore.open(new Blob([bytes]));
  expect(packageMapDocument(store).name).toBe('新しい地域マップ');
  expect((store.manifest as any).fileInfo.format).toEqual({ formatVersion: 1, subsetVersion: 0 });
  expect((store.region as any).version).toBeUndefined();
  const legacy = gzipSync(JSON.stringify({ version: 4, name: '旧データ' }));
  await page.locator('#file').setInputFiles({ name: 'legacy.storymap', mimeType: 'application/x-storymap', buffer: legacy });
  await expect(page.locator('#toast')).toContainText('開ける保存形式は .smepkg のみ');
  await expect(page.locator('#map-name')).toContainText('新しい地域マップ');
  await page.locator('#file').setInputFiles({ name: 'legacy.smepkg', mimeType: 'application/x-smepkg', buffer: legacy });
  await expect(page.locator('#toast')).toHaveClass('toast error');
  await expect(page.locator('#loading-dialog')).toBeHidden();
  await expect(page.locator('#map-name')).toContainText('新しい地域マップ');
  await page.locator('#file').setInputFiles({ name: download.suggestedFilename(), mimeType: 'application/x-smepkg', buffer: bytes });
  await expect(page.locator('#status')).toHaveText('パッケージを読み込みました。');
}
test('新規保存はsmepkgで、storymapと拡張子を変えたgzipを拒否する', packageOnly);
