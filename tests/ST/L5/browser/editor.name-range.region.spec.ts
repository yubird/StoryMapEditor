import { test, expect, type Page } from '@playwright/test';
import { startMap, clickCell, confirm, saved, dragCells } from '../../../helpers/region-editor.ts';

/** 名称範囲の通常移動とCommandによる文字だけの移動・履歴を確認する。@param fixture 画面 @returns 完了 */
async function nameRangeMove({ page }: { page: Page }): Promise<void> {
  await startMap(page); await page.getByRole('button', { name: '四角形で範囲選択', exact: true }).click(); await dragCells(page, [8, 8], [15, 15]);
  await page.getByRole('button', { name: '範囲に名称を設定', exact: true }).click(); await page.getByRole('dialog').locator('input[name=name]').fill('名称範囲'); await confirm(page);
  const initial = await saved(page); await clickCell(page, 8, 8); await expect(page.locator('#selection-info')).toContainText('名称範囲');
  await page.screenshot({ path: 'test-results/name-range-selected.png' });
  await dragCells(page, [8, 8], [12, 8]); const moved = await saved(page); expect(moved.labels[0].cells).toEqual(initial.labels[0].cells.map(shiftCell)); expect(moved.labels[0].label.X).toBe(initial.labels[0].label.X + 1);
  /** 移動後のセル位置を求める。@param at 元セル @returns 移動先 */
  function shiftCell(at: string): string { const [x, y] = at.split(',').map(Number); return `${x + 4},${y}`; }
  await dragCells(page, [12, 8], [16, 8], 'Meta'); const relabeled = await saved(page); expect(relabeled.labels[0].cells).toEqual(moved.labels[0].cells); expect(relabeled.labels[0].label.X).toBe(moved.labels[0].label.X + 1);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).labels).toEqual(moved.labels); await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).labels).toEqual(initial.labels);
}

test('名称範囲をクリック選択・通常ドラッグで範囲移動・Commandで名称のみ移動・Undo', nameRangeMove);
