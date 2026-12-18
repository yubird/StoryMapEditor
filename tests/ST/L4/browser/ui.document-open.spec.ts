import { selectChoice } from '../../../helpers/dropdown.ts';
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createPackageZip } from '../../../../src/features/persistence/package-zip.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { selectFacility, enterFloorplan } from '../../../helpers/canvas.ts';
import { canvasPoint } from '../../../helpers/canvas.ts';
import { sampleWorkFiles, beginWorld, clickWorld } from '../../../helpers/world-editor.ts';

for (const mode of ['region', 'floorplan', 'readonly', 'readonly-floorplan'] as const) {
  test(`${mode}から作品を開くとき編集状態に応じて確認する`, /** 現在の画面からの作品切替を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
    const { region, files } = await sampleWorkFiles(), original = await createPackageZip(files), work = await WorkPackage.open(original), facility = (await work.loadRegion(region)).document.facilities.find(/** 間取り付き施設を探す。@param item 施設 @returns 対象か */ item => !!item.floorplanId)!;
    const nextFiles = new Map(files), world = JSON.parse(new TextDecoder().decode(nextFiles.get('world.json'))); world.worldInfo.name = '切替先'; nextFiles.set('world.json', new TextEncoder().encode(JSON.stringify(world))); const next = Buffer.from(await (await createPackageZip(nextFiles)).arrayBuffer());
    const readOnly = mode.startsWith('readonly');
    await page.goto('/'); const initial = page.waitForEvent('filechooser'); await page.locator('#empty-map').getByRole('button', { name: readOnly ? '作品を閲覧専用で開く' : '作品を開く', exact: true }).click(); await (await initial).setFiles({ name: 'old.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await original.arrayBuffer()) });
    await clickWorld(page, 8, 12); const openRegion = page.getByRole('button', { name: readOnly ? '地域を閲覧' : '地域を編集', exact: true }); await expect(openRegion).toBeEnabled();
    if (mode === 'region') { await page.locator('.world-toolbar').getByRole('button', { name: '拡大' }).click(); await page.locator('.world-stage').evaluate(/** 地域に入る前の表示位置を変更する。@param node 表示枠 @returns なし */ node => node.scrollTo(80, 90)); }
    const worldView = await page.locator('.world-stage').evaluate(/** ワールドの表示位置を記録する。@param node 表示枠 @returns 位置 */ node => ({ left: node.scrollLeft, top: node.scrollTop }));
    await openRegion.click(); await expect(page.locator('#map-tools')).toBeVisible();
    if (mode === 'floorplan') { await selectFacility(page, facility); await enterFloorplan(page); await page.locator('#plan-tools [data-action=comment-tool]').click(); await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 1.125, y: 1.125 }) }); await page.getByRole('dialog').getByLabel('章（整数）').fill('3'); await page.getByRole('dialog').getByLabel('話（整数）').fill('4'); await page.getByRole('dialog').getByRole('button', { name: '作成' }).click(); }
    else if (mode === 'region') await selectChoice(page.locator('#north'), 'right');
    if (mode === 'readonly-floorplan') { await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 2.5, y: 2.5 }) }); await page.getByRole('button', { name: '間取りを閲覧', exact: true }).click(); await expect(page.locator('#plan-tools')).toBeVisible(); }
    const chooser = page.waitForEvent('filechooser'); await page.locator('.shell .header').getByRole('button', { name: readOnly ? '作品を閲覧専用で開く' : '作品を開く', exact: true }).click(); await (await chooser).setFiles({ name: 'next.smepkg', mimeType: 'application/x-smepkg', buffer: next });
    if (!readOnly) {
      const dialog = page.locator('dialog:modal').filter({ has: page.getByRole('heading', { name: '作品を開く', exact: true }) });
      await expect(dialog).toHaveCSS('outline-style', 'none');
      await expect(dialog.locator('select')).toHaveCount(0);
      await expect(dialog.getByRole('button', { name: 'キャンセル', exact: true })).toBeFocused();
      await expect(dialog.locator('.dialog-actions wa-button')).toHaveText(['保存せず開く', 'キャンセル', '保存して開く']);
      const download = mode === 'region' ? page.waitForEvent('download') : null; await dialog.getByRole('button', { name: mode === 'region' ? '保存して開く' : '保存せず開く' }).click(); if (download) { const saved = await WorkPackage.open(new Blob([new Uint8Array(await readFile((await (await download).path())!))])); expect((await saved.loadRegion(region)).document.north).toBe('right'); expect(saved.drawingBase().viewport).toEqual({ zoom: 1.25, ...worldView }); }
    }
    await expect(page.locator('.world-name')).toHaveText('切替先'); await expect(page.locator('.world-view')).toHaveClass(readOnly ? /world-read-only/ : /^world-view$/);
  });
}

test('未保存のワールドを閉じる際に取消と保存を選べる', /** 閉じる確認の取消と保存を検証する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page); await page.getByRole('button', { name: '森林・林', exact: true }).click(); await clickWorld(page, 2, 2);
  await page.locator('.world-header').getByRole('button', { name: '新規作成' }).click(); await expect(page.getByRole('dialog')).toBeVisible(); await page.keyboard.press('Escape');
  await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
  await page.locator('.world-header').getByRole('button', { name: '新規作成' }).click();
  const saved = page.waitForEvent('download'); await page.getByRole('dialog').getByRole('button', { name: '保存して作成' }).click(); await saved;
  await expect(page.getByRole('dialog').getByLabel('作品名')).toBeVisible(); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル' }).click(); await expect(page.locator('#empty-map')).toBeVisible();
});
