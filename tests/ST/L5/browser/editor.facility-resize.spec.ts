import { selectFacility, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { parseMapModel } from '../../../../src/features/persistence/files.ts';
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture, decodeFixture } from '../../../helpers/package-codec.ts';
import { readFile } from 'node:fs/promises';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { defaultEntrance } from '../../../../src/features/placed-assets/entrances.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';
import type { MapDocument } from '../../../../src/models/map.ts';

/** 保存した地域文書を取得する。@param page 画面 @returns 保存文書 */
async function saved(page: Page): Promise<MapDocument> {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  const download = await pending;
  return parseMapModel((await decodeFixture(await readFile((await download.path())!))).toString());
}
/** 大きなセルでもアンカー中央から施設を拡大でき、履歴に残ることを確認する。@param fixture 画面 @returns 完了 */
async function resizeFacility({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(50, 50), facility = addFacility(doc, 2, 2);
  await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'resize.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) });
  await enterRegionFromWorld(page);
  await selectFacility(page, facility, doc.division);
  await page.locator('#stage').evaluate(
    /** 地域の原点を表示する。@param stage スクロール領域 @param margin 余白 @returns なし */
    (stage, margin) => { stage.scrollLeft = margin; stage.scrollTop = margin; }, VIEW_MARGIN);
  const box = (await page.locator('#map-canvas').boundingBox())!;
  await page.mouse.move(box.x + 32 + 3 * 32, box.y + 32 + 3 * 32);
  await page.mouse.down();
  await page.mouse.move(box.x + 32 + 3.9 * 32, box.y + 32 + 3.9 * 32, { steps: 5 });
  await page.mouse.up();
  expect((await saved(page)).facilities[0].cells).toHaveLength(64);
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  expect((await saved(page)).facilities[0].cells).toEqual(facility.cells);
  await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  expect((await saved(page)).facilities[0].cells).toHaveLength(64);
}
test('施設アンカーの中央をつかんで拡大・Undo・Redo', resizeFacility);

/** 駅・施設の出入り口を個別に追加削除し、0個の保存と再読み込みを確認する。@param fixture 画面 @returns 完了 */
async function editEntrances({ page }: { page: Page }): Promise<void> {
  for (const kind of ['facility', 'station'] as const) {
    const doc = createDocument();
    const facility = addFacility(doc, 2, 2, kind);
    const mainEntrance = defaultEntrance(facility, doc.division);
    await page.goto('/');
    await page.locator('#file').setInputFiles({ name: 'entrances.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) });
    await enterRegionFromWorld(page);
    await selectFacility(page, facility, doc.division);
    await expect(page.locator('#selection-actions wa-button')).toHaveText(['間取りを編集', '表示を設定', '名称を中央に戻す', '色を選択', '形状を変更', '出入り口の設定', kind === 'station' ? '駅を削除' : '施設を削除']);
    if (kind === 'station') expect((await saved(page)).facilities[0].entrances).toEqual([]);
    const dialog = page.getByRole('dialog'), settings = page.getByRole('button', { name: '出入り口の設定', exact: true });
    const add = dialog.getByRole('button', { name: '出入り口を追加', exact: true }), confirm = dialog.getByRole('button', { name: '確定', exact: true });
    await settings.click(); await add.click(); await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
    expect((await saved(page)).facilities[0].entrances).toEqual(facility.entrances);
    await settings.click(); if (kind === 'station') await add.click();
    await add.click(); await confirm.click();
    expect((await saved(page)).facilities[0].entrances).toHaveLength(2);
    await settings.click(); await dialog.getByRole('button', { name: '出入り口2を削除', exact: true }).click(); await confirm.click();
    expect((await saved(page)).facilities[0].entrances).toHaveLength(1);
    await settings.click(); await dialog.getByRole('button', { name: 'メインの出入り口を削除', exact: true }).click(); await confirm.click();
    const empty = await saved(page); expect(empty.facilities[0].entrances).toEqual([]);
    await page.getByRole('button', { name: '戻す', exact: true }).click();
    expect((await saved(page)).facilities[0].entrances).toHaveLength(1);
    await page.getByRole('button', { name: 'やり直す', exact: true }).click();
    expect((await saved(page)).facilities[0].entrances).toEqual([]);
    await page.locator('#file').setInputFiles({ name: 'empty.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(empty)) });
    await enterRegionFromWorld(page);
    await selectFacility(page, facility, doc.division);
    await settings.click(); await add.click(); await confirm.click();
    expect((await saved(page)).facilities[0].entrances).toEqual([mainEntrance]);
    await settings.click(); await add.click(); await confirm.click();
    const pair = (await saved(page)).facilities[0].entrances;
    await settings.click(); await dialog.getByRole('button', { name: 'メインの出入り口を削除', exact: true }).click(); await confirm.click();
    expect((await saved(page)).facilities[0].entrances).toEqual(pair.slice(1));
  }
}
test('駅・施設の出入り口は個別追加削除・0個保存・再追加・Undo／Redoが可能', editEntrances);
