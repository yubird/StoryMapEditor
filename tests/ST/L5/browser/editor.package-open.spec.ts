/**
 * @file 地域・間取りの再入場と明示保存で、未保存の編集と未表示部分を保持することを確認する。
 * @see [作業領域](../../../../docs/specs/L2/io.workspace.md)
 */
import { selectChoice } from '../../../helpers/dropdown.ts';
import { test, expect, type Page } from '@playwright/test';
import { addFacility } from '../../../../src/features/map/document.ts';
import { parseMapModel } from '../../../../src/features/persistence/map-reader.ts';
import { packageFixture } from '../../../helpers/package.ts';
import { decodeFixture, encodeFixture } from '../../../helpers/package-codec.ts';
import { enterFloorplan, requestFloorplan, returnToMap, enterRegionFromWorld, selectFacility, canvasPoint } from '../../../helpers/canvas.ts';
import type { MapDocument } from '../../../../src/models/map.ts';
import { applyPalette } from '../../../../src/features/palette/palette.ts';
import { openPackage } from '../../../helpers/package-open.ts';

/** 敷地を一箇所追加して未保存変更を作る。@param page 画面 @param x 基準セル X @returns 完了 */
async function editSite(page: Page, x = 1): Promise<void> {
  await page.getByRole('button', { name: '敷地', exact: true }).click();
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: x + .5, y: 1.5 }) });
  await expect(page.locator('#undo').getByRole('button')).toBeEnabled();
}

/** 画面から保存したファイルを再読込する。@param page 画面 @returns 最後に保存した地域文書 */
async function savedDocument(page: Page): Promise<MapDocument> {
  const content = await page.evaluate(/** 最後の保存内容を取得する。@param なし @returns バイト列 */ () => Array.from(window.packageSaveState!.contents.at(-1)!));
  return parseMapModel((await decodeFixture(Buffer.from(content))).toString());
}

test('明示保存の取消・失敗後も編集を保持して間取り・地域・ワールドを往復する', /** 遷移時に保存せず再入場後に変更を保存できることを確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(), facility = doc.facilities[0]; await openPackage(page, doc);
  await selectFacility(page, facility); await enterFloorplan(page); await editSite(page);
  for (const outcome of ['cancel', 'fail'] as const) {
    await page.evaluate(/** 明示保存の結果を設定する。@param value 保存結果 @returns なし */ value => { window.packageSaveState!.outcome = value; }, outcome);
    await page.locator('[data-action=save]').first().click();
    await expect(page.locator('#loading-dialog')).toBeHidden();
    if (outcome === 'fail') await expect(page.locator('#toast')).toContainText('テスト用の保存失敗');
    await expect(page.locator('#undo').getByRole('button')).toBeEnabled();
  }
  await returnToMap(page);
  await page.locator('[data-action=world-back]').click();
  await expect(page.locator('.world-view')).toBeVisible();
  await page.evaluate(/** 退避があれば不要な検証済み地域の読込を検出する。@param なし @returns 完了 */ async () => {
    const path = '/src/modes/world/region-validation.ts';
    const { WorldRegionValidation } = await import(/* @vite-ignore */ path);
    WorldRegionValidation.prototype.preparedRegion =
      /** 退避以外の経路を使ったら再入場を失敗させる。@param なし @returns 例外 */
      async function (): Promise<never> { throw new Error('退避済みの地域で検証済みデータを読みました。'); };
  });
  await enterRegionFromWorld(page); await selectFacility(page, facility); await enterFloorplan(page);
  await page.evaluate(/** 保存を成功にする。@param なし @returns なし */ () => { window.packageSaveState!.outcome = 'save'; });
  await page.locator('[data-action=save]').first().click(); await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
  const saved = await savedDocument(page); expect(saved.facilities[0].floorplan!.site.length).toBeGreaterThan(facility.floorplan!.site.length);
  expect(saved.facilities[1].floorplan!.objects[0].name).toBe('棚');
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
    await expect(editor.locator('[data-palette-id=used] .fixture-preset-name')).toHaveText('使用色');
    await page.locator('.extension-panel-rail [data-panel=palette]').click();
  }
  expect(await page.evaluate(/** 保存回数を返す。@param なし @returns 保存回数 */ () => window.packageSaveState!.contents.length)).toBe(0);
});

test('再編集と未表示の間取りを含む地域保存', /** 保存後のアンロードと再取得を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(), facility = doc.facilities[0]; await openPackage(page, doc);
  await selectFacility(page, facility); await enterFloorplan(page); await editSite(page);
  await returnToMap(page); await expect(page.locator('#map-tools')).toBeVisible();
  expect(await page.evaluate(/** 自動保存回数を取得する。@param なし @returns 回数 */ () => window.packageSaveState!.contents.length)).toBe(0);
  await page.locator('[data-action=save]').first().click(); await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
  const first = await savedDocument(page); expect(first.facilities[0].floorplan!.site.length).toBeGreaterThan(facility.floorplan!.site.length);
  await selectFacility(page, facility); await enterFloorplan(page); await editSite(page, 3);
  await returnToMap(page); await expect(page.locator('#map-tools')).toBeVisible();
  await page.locator('[data-action=save]').first().click(); await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
  const saved = await savedDocument(page); expect(saved.facilities[0].floorplan!.site.length).toBeGreaterThan(first.facilities[0].floorplan!.site.length); expect(saved.facilities[1].floorplan).toEqual(first.facilities[1].floorplan);
  await selectFacility(page, doc.facilities[1]); await enterFloorplan(page); await expect(page.locator('#map-name')).toContainText('第二施設');
});

test('未保存の初回間取りへの再入場と明示保存', /** 新規間取りの保存状態を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(), facility = addFacility(doc, 12, 10); facility.name = '新規施設'; await openPackage(page, doc);
  await selectFacility(page, facility); await requestFloorplan(page); await selectChoice(page.getByRole('dialog').getByRole('combobox', { includeHidden: true }), '引き継がない'); await page.getByRole('dialog').getByRole('button', { name: '作成', exact: true }).click();
  await returnToMap(page); await expect(page.locator('#map-tools')).toBeVisible();
  await selectFacility(page, facility); await enterFloorplan(page); await expect(page.locator('#map-name')).toContainText('新規施設');
  await page.locator('[data-action=save]').first().click(); await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
  expect((await savedDocument(page)).facilities[2].floorplan).toBeDefined();
});

test('間取りのパレット編集と入場前の地域編集を保持する', /** 共有項目の保持を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(), facility = doc.facilities[0]; applyPalette(doc, 'map', facility, 'standard'); await openPackage(page, doc);
  await selectChoice(page.locator('#north'), 'right'); await selectFacility(page, facility); await enterFloorplan(page);
  await page.getByRole('button', { name: 'カラーパレット', exact: true }).click(); const editor = page.locator('.palette-editor');
  await editor.locator('[data-palette-id=custom] .fixture-preset-name').click();
  await editor.getByRole('button', { name: '編集', exact: true }).click();
  const color = editor.locator('input[name=color]');
  await color.fill('#fedcba');
  await editor.getByRole('button', { name: '確定', exact: true }).click();
  await returnToMap(page); await expect(page.locator('#map-tools')).toBeVisible();
  await selectFacility(page, doc.facilities[1]); await enterFloorplan(page); await returnToMap(page);
  await page.locator('[data-action=save]').first().click(); await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
  const saved = await savedDocument(page); expect(saved.north).toBe('right'); expect(saved.palettes).toEqual({ map: doc.palettes.map, floorplan: [doc.palettes.floorplan[0], { ...doc.palettes.floorplan[1], color: '#fedcba' }] }); expect(saved.facilities[0].paletteId).toBe('standard'); expect(saved.facilities[0].fillColor).toBe(facility.fillColor); expect(saved.facilities[1].floorplan!.objects[0].color).toBe('#fedcba');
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
