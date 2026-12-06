import { selectChoice } from '../../../helpers/dropdown.ts';
import { enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, type Page } from '@playwright/test';
import { createDocument } from '../../../../src/features/map/document.ts';
import { chooseErase, startMap, clickCell, confirm, saved, dragCells } from '../../../helpers/region-editor.ts';

/** ブラシサイズ・Shift優先・消去と名称範囲への共通適用を検証する。@param fixture 画面 @returns 検証完了 */
async function brushWorkflow({ page }: { page: Page }): Promise<void> {
  await startMap(page); const slider = page.getByRole('slider', { name: 'ブラシサイズ' });
  await expect(slider).toBeHidden(); await page.getByRole('button', { name: '水域', exact: true }).click(); await clickCell(page, 5, 5);
  await slider.fill('2'); await clickCell(page, 8, 8);
  await slider.fill('1'); await clickCell(page, 12, 12);
  await slider.fill('4'); await clickCell(page, 16, 16, ['Shift']);
  await expect(page.locator('#toast')).toContainText('閉じた範囲');
  expect((await saved(page)).paint['16,16']).toBeUndefined();
  await clickCell(page, 16, 16);
  const painted = await saved(page); expect(Object.keys(painted.paint)).toHaveLength(37);
  expect(painted.paint['4,4']).toBe('water'); expect(painted.paint['7,7']).toBe('water');
  expect(painted.paint['8,8']).toBe('water'); expect(painted.paint['9,9']).toBe('water'); expect(painted.paint['10,10']).toBeUndefined();
  expect(painted.paint['12,12']).toBe('water'); expect(painted.paint['13,12']).toBeUndefined(); expect(painted.paint['17,16']).toBe('water');
  await slider.fill('2'); await chooseErase(page, 'terrain'); await clickCell(page, 4, 4);
  await page.getByRole('button', { name: '名称範囲を置く', exact: true }).click(); await clickCell(page, 20, 20);
  await page.getByRole('dialog').locator('input[name=name]').fill('範囲'); await confirm(page);
  await page.getByRole('button', { name: '形状を変更', exact: true }).click();
  const palette = page.getByRole('group', { name: '形状変更パレット' });
  await palette.getByRole('button', { name: '消しゴム', exact: true }).click(); await slider.fill('4'); await clickCell(page, 21, 21);
  await palette.getByRole('button', { name: 'フリー', exact: true }).click(); await slider.fill('2'); await clickCell(page, 20, 20); await slider.fill('1'); await clickCell(page, 24, 24);
  await page.getByRole('button', { name: '形状を確定', exact: true }).click();
  const edited = await saved(page); expect(Object.keys(edited.paint)).toHaveLength(33); expect(edited.paint['4,4']).toBeUndefined(); expect(edited.paint['6,4']).toBe('water');
  expect(edited.labels[0].cells.sort()).toEqual(['20,20', '20,21', '21,20', '21,21', '24,24']);
  await page.getByRole('button', { name: '水域', exact: true }).click(); await slider.focus(); await slider.press('End'); await expect(slider).toHaveValue('8');
}

test('ブラシ1・2・4分割、Shiftで開放範囲を拒否、消去・名称範囲', brushWorkflow);

/** 段差の範囲指定・下地・向き・消去・履歴と保存を検証する。@param fixture 画面 @returns 検証完了 */
async function stairsWorkflow({ page }: { page: Page }): Promise<void> {
  const source = createDocument(16, 16, 4);
  for (let y = 8; y <= 11; y++) for (let x = 8; x <= 23; x++) source.paint[`${x},${y}`] = x < 12 ? 'road' : x < 16 ? 'street' : x < 20 ? 'stone' : 'water';
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'steps.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(source)) });
  await enterRegionFromWorld(page);
  await page.getByRole('button', { name: '段差', exact: true }).click();
  await dragCells(page, [8, 8], [23, 11]);
  let doc = await saved(page); expect(Object.keys(doc.stairs)).toHaveLength(48); expect(doc.stairs['11,11']).toBe('horizontal'); expect(doc.stairs['19,11']).toBe('horizontal'); expect(doc.stairs['20,8']).toBeUndefined(); expect(doc.paint).toEqual(source.paint);
  await selectChoice(page.locator('#stairs-direction'), 'vertical'); await dragCells(page, [15, 11], [12, 8]);
  doc = await saved(page); expect(doc.stairs['12,8']).toBe('vertical'); expect(doc.stairs['15,11']).toBe('vertical'); expect(doc.stairs['8,8']).toBe('horizontal');
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).stairs['12,8']).toBe('horizontal');
  await page.getByRole('button', { name: 'やり直す', exact: true }).click(); expect((await saved(page)).stairs['12,8']).toBe('vertical');
  await chooseErase(page, 'stairs'); await page.locator('#brush-size').fill('4'); await clickCell(page, 9, 9);
  expect(Object.keys((await saved(page)).stairs)).toHaveLength(32);
  const restored = await saved(page); await page.locator('#file').setInputFiles({ name: 'steps.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(restored)) });
  await enterRegionFromWorld(page); expect(await saved(page)).toEqual(restored);
}

test('段差の四角形指定・方向・下地・消去・保存・履歴', stairsWorkflow);
