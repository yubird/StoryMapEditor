import { test, expect } from '@playwright/test';
import { createPackageZip } from '../../../../src/features/persistence/package-zip.ts';
import { sampleWorkFiles } from '../../../helpers/world-editor.ts';

test('閲覧専用で未設定のシナリオ構成を確認する', /** 未設定の構成で入力を生成せず閉じられることを確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { files } = await sampleWorkFiles(), encoder = new TextEncoder();
  const world = JSON.parse(new TextDecoder().decode(files.get('world.json')));
  world.scenarioLayers = [];
  files.set('world.json', encoder.encode(JSON.stringify(world)));
  files.set('comments.json', encoder.encode(JSON.stringify({ scenarioItems: [], comments: [] })));
  const blob = await createPackageZip(files);
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.locator('#empty-map').getByRole('button', { name: '作品を閲覧専用で開く', exact: true }).click();
  await (await chooser).setFiles({ name: 'work.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
  await page.locator('.world-header').getByRole('button', { name: 'シナリオ構成', exact: true }).click();
  const scenario = page.getByRole('dialog', { name: 'シナリオ構成' });
  await expect(scenario.getByText('シナリオ構成は未設定です。')).toBeVisible();
  await expect(scenario.locator('input, select')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(scenario).toHaveCount(0);
});
