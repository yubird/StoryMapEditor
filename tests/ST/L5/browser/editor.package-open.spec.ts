import { selectChoice } from '../../../helpers/dropdown.ts';
import { test, expect, type Page } from '@playwright/test';
import { addFacility } from '../../../../src/features/map/document.ts';
import { parseMapModel } from '../../../../src/features/persistence/files.ts';
import { packageFixture } from '../../../helpers/package.ts';
import { decodeFixture, encodeFixture } from '../../../helpers/package-codec.ts';
import { enterFloorplan, requestFloorplan, selectFacility, canvasPoint } from '../../../helpers/canvas.ts';
import type { MapDocument } from '../../../../src/models/map.ts';
import { applyPalette } from '../../../../src/features/palette/palette.ts';
import { openPackage } from '../../../helpers/package-open.ts';

/** 敷地を一箇所追加して未保存変更を作る。@param page 画面 @param x 基準セル X @returns 完了 */
async function editSite(page: Page, x = 1): Promise<void> {
  await page.getByRole('button', { name: '敷地を塗る', exact: true }).click();
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: x + .5, y: 1.5 }) });
  await expect(page.locator('#undo').getByRole('button')).toBeEnabled();
}

/** 戻る際の保存・破棄を選択する。@param page 画面 @param choice 選択内容 @returns 完了 */
async function leaveChoice(page: Page, choice: '保存して戻る' | '変更を破棄して戻る'): Promise<void> {
  await page.locator('[data-action=map-back]').click();
  const dialog = page.locator('dialog:modal'); await expect(dialog).toContainText('間取りの編集を保存しますか');
  await selectChoice(dialog.getByRole('combobox', { includeHidden: true }), choice); await dialog.getByRole('button', { name: '実行', exact: true }).click();
}

/** 画面から保存したファイルを再読込する。@param page 画面 @returns 最後に保存した地域文書 */
async function savedDocument(page: Page): Promise<MapDocument> {
  const content = await page.evaluate(/** 最後の保存内容を取得する。@param なし @returns バイト列 */ () => Array.from(window.packageSaveState!.contents.at(-1)!));
  return parseMapModel((await decodeFixture(Buffer.from(content))).toString());
}

test('間取りから戻る際のキャンセル・保存取消・保存失敗・破棄と再読込', /** 戻る処理の各分岐を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(), facility = doc.facilities[0]; await openPackage(page, doc);
  await selectFacility(page, facility); await enterFloorplan(page); await editSite(page);
  await page.locator('[data-action=map-back]').click(); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(page.locator('#plan-tools')).toBeVisible(); await expect(page.locator('#undo').getByRole('button')).toBeEnabled();
  await page.evaluate(/** 保存を取消にする。@param なし @returns なし */ () => { window.packageSaveState!.outcome = 'cancel'; });
  await leaveChoice(page, '保存して戻る'); await expect(page.locator('#loading-dialog')).toBeHidden(); await expect(page.locator('#plan-tools')).toBeVisible(); await expect(page.locator('#undo').getByRole('button')).toBeEnabled();
  await page.evaluate(/** 保存を失敗にする。@param なし @returns なし */ () => { window.packageSaveState!.outcome = 'fail'; });
  await leaveChoice(page, '保存して戻る'); await expect(page.locator('#toast')).toContainText('テスト用の保存失敗'); await expect(page.locator('#plan-tools')).toBeVisible(); await expect(page.locator('#loading-dialog')).toBeHidden();
  await leaveChoice(page, '変更を破棄して戻る'); await expect(page.locator('#map-tools')).toBeVisible(); await expect(page.locator('#undo').getByRole('button')).toBeDisabled();
  await selectFacility(page, facility); await enterFloorplan(page);
  await page.evaluate(/** 保存を成功にする。@param なし @returns なし */ () => { window.packageSaveState!.outcome = 'save'; });
  await page.locator('[data-action=save]').first().click(); await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
  const saved = await savedDocument(page); expect(saved.facilities[0].floorplan!.site).toEqual(facility.floorplan!.site); expect(saved.facilities[1].floorplan!.objects[0].name).toBe('棚');
  await page.locator('[data-action=map-back]').click(); await expect(page.locator('#map-tools')).toBeVisible();
});

test('共有パレット削除の保存取消・失敗では編集と履歴を保持する', /** 削除確定時の保存失敗を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(), facility = doc.facilities[0]; doc.palettes.map.push({ id: 'used', name: '使用色', color: '#123456' }); applyPalette(doc, 'map', facility, 'used');
  await openPackage(page, doc); await page.getByRole('button', { name: '水域', exact: true }).click();
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 1.5, y: 1.5 }) }); await expect(page.locator('#undo').getByRole('button')).toBeEnabled();
  for (const outcome of ['cancel', 'fail'] as const) {
    await page.evaluate(/** 保存結果を設定する。@param value 保存結果 @returns なし */ value => { window.packageSaveState!.outcome = value; }, outcome);
    await page.getByRole('button', { name: 'カラーパレット', exact: true }).click();
    await page.locator('.palette-editor').getByRole('button', { name: '使用色を削除', exact: true }).click();
    await page.getByRole('dialog').filter({ hasText: '使用中の色を削除' }).getByRole('button', { name: '削除', exact: true }).click();
    await page.locator('.palette-editor').getByRole('button', { name: '確定', exact: true }).click();
    await page.getByRole('dialog').filter({ hasText: '色の削除を保存' }).getByRole('button', { name: '保存する', exact: true }).click();
    await expect(page.locator('#loading-dialog')).toBeHidden(); await expect(page.locator('#undo').getByRole('button')).toBeEnabled();
    const editor = page.locator('.palette-editor');
    if (outcome === 'fail') await expect(editor.getByRole('status')).toContainText('テスト用の保存失敗');
    await expect(editor.getByRole('button', { name: '確定', exact: true })).toBeEnabled();
    await editor.getByRole('button', { name: 'キャンセル', exact: true }).click();
    await expect(editor.locator('[data-palette-id=used] input[name=name]')).toHaveValue('使用色');
    await page.locator('.extension-panel-rail [data-panel=palette]').click();
  }
  expect(await page.evaluate(/** 保存回数を返す。@param なし @returns 保存回数 */ () => window.packageSaveState!.contents.length)).toBe(0);
});

test('保存して戻る・再編集の破棄・未表示の間取りを含む地域保存', /** 保存後のアンロードと再取得を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(), facility = doc.facilities[0]; await openPackage(page, doc);
  await selectFacility(page, facility); await enterFloorplan(page); await editSite(page);
  await leaveChoice(page, '保存して戻る'); await expect(page.locator('#map-tools')).toBeVisible();
  const first = await savedDocument(page); expect(first.facilities[0].floorplan!.site.length).toBeGreaterThan(facility.floorplan!.site.length);
  await selectFacility(page, facility); await enterFloorplan(page); await editSite(page, 3);
  await leaveChoice(page, '変更を破棄して戻る'); await expect(page.locator('#map-tools')).toBeVisible();
  await page.locator('[data-action=save]').first().click(); await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
  const saved = await savedDocument(page); expect(saved.facilities[0].floorplan).toEqual(first.facilities[0].floorplan); expect(saved.facilities[1].floorplan).toEqual(first.facilities[1].floorplan);
  await selectFacility(page, doc.facilities[1]); await enterFloorplan(page); await expect(page.locator('#map-name')).toContainText('第二施設');
});

test('初回間取りの破棄と保存・再入場', /** 新規間取りの保存状態を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(), facility = addFacility(doc, 12, 10); facility.name = '新規施設'; await openPackage(page, doc);
  await selectFacility(page, facility); await requestFloorplan(page); await selectChoice(page.getByRole('dialog').getByRole('combobox', { includeHidden: true }), '引き継がない'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await leaveChoice(page, '変更を破棄して戻る'); await expect(page.locator('#map-tools')).toBeVisible();
  await selectFacility(page, facility); await requestFloorplan(page); await expect(page.getByRole('dialog')).toContainText('間取りを作成'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await leaveChoice(page, '保存して戻る'); await expect(page.locator('#map-tools')).toBeVisible();
  await selectFacility(page, facility); await enterFloorplan(page); await expect(page.locator('#map-name')).toContainText('新規施設');
  expect((await savedDocument(page)).facilities[2].floorplan).toBeDefined();
});

test('間取りでのパレット取り込みを破棄すると地域の色も戻り、入場前の地域編集は残る', /** 共有項目の破棄範囲を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(), facility = doc.facilities[0]; applyPalette(doc, 'map', facility, 'standard'); await openPackage(page, doc);
  await selectChoice(page.locator('#north'), 'right'); await selectFacility(page, facility); await enterFloorplan(page);
  await page.getByRole('button', { name: 'カラーパレット', exact: true }).click(); const editor = page.locator('.palette-editor'); await editor.getByRole('button', { name: 'インポート', exact: true }).click();
  const chooser = page.waitForEvent('filechooser'); await page.getByRole('button', { name: 'ファイルを選んで取り込む', exact: true }).click();
  const incoming = { format: 'StoryMapEditorPalette', version: 1, palettes: { map: [{ id: 'standard', name: '標準色', color: '#86ab70' }, { id: 'new-map', name: '追加色', color: '#abcdef' }], floorplan: [{ id: 'standard', name: '標準色', color: '#86ab70' }, { id: 'custom', name: '試験色', color: '#fedcba' }] } };
  await (await chooser).setFiles({ name: 'test.smepalette', mimeType: 'application/x-storymap-palette', buffer: Buffer.from(JSON.stringify(incoming)) }); await expect(editor).toContainText('test.smepaletteを取り込みました'); await editor.getByRole('button', { name: '確定', exact: true }).click();
  await leaveChoice(page, '変更を破棄して戻る'); await expect(page.locator('#map-tools')).toBeVisible();
  await page.locator('[data-action=save]').first().click(); await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
  const saved = await savedDocument(page); expect(saved.north).toBe('right'); expect(saved.palettes).toEqual(doc.palettes); expect(saved.facilities[0].paletteId).toBe('standard'); expect(saved.facilities[0].fillColor).toBe(facility.fillColor); expect(saved.facilities[1].floorplan!.objects[0].color).toBe('#123456');
});

test('未表示の間取りを持つ施設をコピーして独立した間取りとして保存する', /** 遅延読み込みとコピーの参照分離を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(); await openPackage(page, doc); await selectFacility(page, doc.facilities[0]);
  await expect(page.locator('#selection-actions [data-action=floorplan]')).toBeEnabled();
  await page.locator('#map-canvas').focus(); await page.keyboard.press('ControlOrMeta+c'); await expect(page.locator('#status')).toContainText('コピーしました'); await page.keyboard.press('ControlOrMeta+v');
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 12.5, y: 12.5 }) }); await expect(page.locator('#status')).toContainText('複製しました');
  await page.locator('[data-action=save]').first().click(); await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
  const saved = await savedDocument(page); expect(saved.facilities).toHaveLength(3); expect(saved.facilities[2].floorplan!.objects[0].name).toBe('机'); expect(saved.facilities[2].floorplan!.id).not.toBe(saved.facilities[0].floorplan!.id); expect(saved.facilities[2].floorplan!.objects[0].id).not.toBe(saved.facilities[0].floorplan!.objects[0].id);
});

test('間取りの変更を全てUndoすると戻る確認と未保存状態を残さない', /** Undoで入場時に戻った場合を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(); await openPackage(page, doc); await selectFacility(page, doc.facilities[0]); await enterFloorplan(page); await editSite(page); await page.locator('#undo').click();
  await page.locator('[data-action=map-back]').click(); await expect(page.locator('#map-tools')).toBeVisible();
  await page.locator('[data-action=world-back]').click(); await expect(page.locator('.world-view')).toBeVisible();
  await page.locator('#file').setInputFiles({ name: 'again.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) });
  await expect(page.locator('.world-view')).toBeVisible(); await expect(page.getByRole('dialog')).toHaveCount(0);
});
