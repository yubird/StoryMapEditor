/**
 * @file 図面と文字入力欄で全選択の対象が切り替わり、図面の一括削除を取り消せることを確認する。
 * @see [ブラシの塗りつぶしと名前付きパレット](../../../../docs/specs/L5/editor.brush-fill-and-palettes.md)
 */
import { pngPath } from '../../../helpers/evidence.ts';
import { sortFixtureMasks } from '../../../helpers/package-codec.ts';
import { CANVAS_METRICS } from '../../../../src/features/canvas/metrics.ts';
import { test, expect, type Page } from '@playwright/test';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { saved as saveDocument, load } from '../../../helpers/editor-workspace.ts';

/** 保存結果のマスクを比較順にそろえる。@param page 画面 @returns 保存済みモデル */
async function saved(page: Page): ReturnType<typeof saveDocument> {
  const doc = await saveDocument(page);
  for (const facility of doc.facilities) if (facility.floorplan) sortFixtureMasks(facility.floorplan);
  return doc;
}

/** 全選択がUI文字を含まず、両モードの削除・復元と入力欄を区別するか確認する。@param fixture 画面 @returns 検証完了 */
async function selectAllWorkflow({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(), facility = addFacility(doc, 2, 2); doc.paint['4,4'] = 'water'; doc.trackLines = [{ id: 'line', start: { X: 1, Y: 1, SX: 0, SY: 0 }, end: { X: 1, Y: 1, SX: 2, SY: 0 } }];
  const station = addFacility(doc, 6, 6, 'station');
  const plan = createFloorplan(doc, facility, true); facility.floorplan = plan; plan.floors['8,8'] = 'tatami'; sortFixtureMasks(plan);
  await load(page, doc); await page.locator('#browser-edit').click(); await page.locator('#context').getByRole('button', { name: 'すべて選択', exact: true }).click();
  await expect(page.locator('#selection-info')).toHaveText('編集領域内をすべて選択'); expect(await page.evaluate(
    /** 文書テキストの選択を返す。@param なし @returns 選択文字列 */
    () => window.getSelection()?.toString()
  )).toBe(''); expect(await saved(page)).toEqual(doc);
  await page.keyboard.press('Delete'); const cleared = await saved(page); expect(cleared.facilities).toEqual([station]); expect(cleared.paint).toEqual({}); expect(cleared.trackLines).toEqual(doc.trackLines); expect(cleared.cols).toBe(doc.cols);
  await page.keyboard.press('Meta+z'); expect(await saved(page)).toEqual(doc);
  await page.locator('#map-canvas').focus(); await page.keyboard.press('Meta+a'); await page.keyboard.press('Escape'); await expect(page.locator('#selection-info')).not.toHaveText('編集領域内をすべて選択');
  await page.locator('#map-name [data-action=rename]').click(); const input = page.getByRole('dialog').getByLabel('名前', { exact: true }); await input.fill('名称の全選択'); await input.press('Meta+a'); expect(await input.evaluate(
    /** 入力内の選択幅を読む。@param node 入力欄 @returns 選択幅 */
    (node) => (node as HTMLInputElement).selectionEnd! - (node as HTMLInputElement).selectionStart!
  )).toBe(6); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル' }).click();
  await page.getByRole('button', { name: '破棄', exact: true }).click();
  await page.locator('#map-canvas').click({ position: { x: 110, y: 110 }, button: 'right' }); await page.locator('#context').getByRole('button', { name: '間取りを編集' }).click(); await page.getByRole('button', { name: '履歴を破棄して切り替える', exact: true }).click(); await expect(page.locator('#plan-tools')).toBeVisible(); await page.locator('#stage').evaluate(/** 固定座標の操作に向けて原点へ移す。@param stage 表示領域 @param margin 余白 @returns なし */ (stage, margin) => stage.scrollTo(margin, margin), CANVAS_METRICS.viewMarginPx); await page.locator('#map-canvas').focus(); await page.keyboard.press('Meta+a'); await expect(page.locator('#selection-info')).toHaveText('編集領域内をすべて選択'); await page.screenshot({ path: pngPath('select-all.png') });
  await page.keyboard.press('Delete'); const emptyPlan = (await saved(page)).facilities[0].floorplan!; expect(emptyPlan.site).toEqual([]); expect(emptyPlan.floors).toEqual({}); expect(emptyPlan).not.toHaveProperty('walkable'); expect(emptyPlan.cols).toBe(plan.cols); expect(emptyPlan.id).toBe(plan.id);
  await page.keyboard.press('Meta+z'); expect(await saved(page)).toEqual(doc);
  await page.locator('#map-canvas').focus(); await page.keyboard.press('Meta+a'); await page.locator('#map-canvas').click({ position: { x: 90, y: 90 } }); await expect(page.locator('#selection-info')).not.toHaveText('編集領域内をすべて選択');
}

test('編集領域のみ全選択・文字入力優先・解除・両モードの一括削除とUndo', selectAllWorkflow);
