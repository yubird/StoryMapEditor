/**
 * @file 作品パレットの追加上限に標準色も含まれることを確認する。
 * @see [ブラシの塗りつぶしと名前付きパレット](../../../../docs/specs/L5/editor.brush-fill-and-palettes.md)
 */
import { test, expect } from '@playwright/test';

test('作品用パレット編集は標準色込み40色で追加を止める', /** 40色の編集と確定を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await page.goto('/');
  await page.evaluate(/** 作品用の上限で編集画面を開く。@param なし @returns 完了 */ async () => {
    const path = '/src/features/palette/editor.ts', module = await import(/* @vite-ignore */ path);
    const map = [{ id: 'standard', name: '標準色', color: '#86ab70' }];
    for (let i = 1; i < 40; i++) map.push({ id: `color${i}`, name: `色${i}`, color: '#123456' });
    void new module.PaletteEditor().open({ map, floorplan: [map[0]] }, 'map');
  });
  const dialog = page.locator('.palette-editor').last();
  await expect(dialog.getByText('最大40色', { exact: true })).toHaveCount(0);
  await expect(dialog.locator('.palette-row')).toHaveCount(40); await expect(dialog.getByRole('button', { name: '追加する' })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: '編集', exact: true })).toBeDisabled();
  await dialog.locator('.palette-row').last().locator('[data-palette-remove]').click(); await expect(dialog.getByRole('button', { name: '追加する' })).toBeEnabled();
  await dialog.getByRole('button', { name: '追加する' }).click(); await expect(dialog.locator('.palette-row')).toHaveCount(39);
  await dialog.getByRole('button', { name: '確定', exact: true }).click();
  await expect(dialog.locator('.palette-row')).toHaveCount(40);
  await dialog.getByRole('button', { name: '確定', exact: true }).click(); await expect(dialog).not.toBeVisible();
});
