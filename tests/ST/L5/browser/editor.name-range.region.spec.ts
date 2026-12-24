/**
 * @file 地域で名称範囲全体と表示名だけを移動し分けられることを確認する。
 * @see [文字表示と行き先の設定](../../../../docs/specs/L5/editor.text-settings.md)
 */
import { pngPath } from '../../../helpers/evidence.ts';
import { test, expect, type Page } from '@playwright/test';
import { startMap, clickCell, confirm, saved, dragCells } from '../../../helpers/region-editor.ts';
import { load } from '../../../helpers/editor-workspace.ts';
import { createDocument } from '../../../../src/features/map/document.ts';
import { point, rectangle } from '../../../../src/utils/grid.ts';

/** 名称範囲の通常移動とCommandによる文字だけの移動・履歴を確認する。@param fixture 画面 @returns 完了 */
async function nameRangeMove({ page }: { page: Page }): Promise<void> {
  const region = createDocument(16, 16);
  region.labels.push({
    id: 'test-range', name: '名称範囲', writing: 'horizontal', fontSize: 20,
    cells: rectangle({ x: 8, y: 8 }, { x: 15, y: 15 }), label: point(10, 10, region.division),
  });
  await load(page, region);
  const initial = await saved(page); await clickCell(page, 8, 8); await expect(page.locator('#selection-info')).toContainText('名称範囲');
  await page.screenshot({ path: pngPath('name-range-selected.png') });
  await dragCells(page, [8, 8], [12, 8]); const moved = await saved(page); expect(moved.labels[0].cells).toEqual(initial.labels[0].cells.map(shiftCell)); expect(moved.labels[0].label.X).toBe(initial.labels[0].label.X + 1);
  /** 移動後のセル位置を求める。@param at 元セル @returns 移動先 */
  function shiftCell(at: string): string { const [x, y] = at.split(',').map(Number); return `${x + 4},${y}`; }
  await dragCells(page, [12, 8], [16, 8], 'Meta'); const relabeled = await saved(page); expect(relabeled.labels[0].cells).toEqual(moved.labels[0].cells); expect(relabeled.labels[0].label.X).toBe(moved.labels[0].label.X + 1);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).labels).toEqual(moved.labels); await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).labels).toEqual(initial.labels);
}

test('名称範囲をクリック選択・通常ドラッグで範囲移動・Commandで名称のみ移動・Undo', nameRangeMove);

test('名称範囲の初期配置は1基準セルをプレビューし名称の取消後に再試行できる', /** 配置のプレビュー・取消・選択と保存を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  await startMap(page);
  const canvas = page.locator('#map-canvas'), position = { x: 32 + 9.5 * 8, y: 32 + 14.5 * 8 };
  /** 候補セル中央の画素を取得する。@param なし @returns RGBA */
  async function pixel(): Promise<number[]> {
    return canvas.evaluate(/** 端末の描画倍率に合わせて色を読む。@param element キャンバス @param at 表示座標 @returns RGBA */ (element, at) => {
      const target = element as HTMLCanvasElement;
      const ratio = target.width / target.clientWidth;
      return Array.from(target.getContext('2d')!.getImageData(at.x * ratio, at.y * ratio, 1, 1).data);
    }, position);
  }
  const before = await pixel();
  await page.getByRole('button', { name: '名称範囲', exact: true }).click();
  await canvas.hover({ position });
  await expect.poll(pixel).not.toEqual(before);
  await clickCell(page, 9, 14);
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  expect((await saved(page)).labels).toHaveLength(0);
  await clickCell(page, 13, 14);
  await page.getByRole('dialog').getByLabel('名称', { exact: true }).fill('新しい範囲');
  await confirm(page);
  await expect(page.locator('#selection-info')).toContainText('名称範囲：新しい範囲');
  const labels = (await saved(page)).labels;
  expect(labels).toHaveLength(1);
  const label = labels[0];
  expect(label.cells).toHaveLength(16);
  expect(label.cells).toContain('12,12');
  expect(label.cells).toContain('15,15');
  expect(label.cells).not.toContain('9,14');
  await canvas.click({ position: { x: 32 + 13.5 * 8, y: 32 + 14.5 * 8 }, button: 'right' });
  await page.locator('#context').getByRole('button', { name: '形状を変更', exact: true }).click();
  const palette = page.getByRole('group', { name: '形状変更パレット' });
  await expect(palette).toBeVisible();
  await clickCell(page, 17, 14);
  expect((await saved(page)).labels[0]).toEqual(label);
  await expect(palette).toBeVisible();
  await page.getByRole('button', { name: '形状編集をキャンセル', exact: true }).click();
  await expect(palette).toBeHidden();
});
