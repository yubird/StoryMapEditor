/**
 * @file 地域試験の入力操作と保存した作品の比較用モデルの取得を補助する。
 */
import { setSwitch } from './switch.ts';
import { enterRegionFromWorld } from './canvas.ts';
import { decodeFixture, encodeFixture } from './package-codec.ts';
import { type Page } from '@playwright/test';
import { downloadWork } from './editor-workspace.ts';
import { createDocument } from '../../src/features/map/document.ts';
import type { MapDocument } from '../../src/models/map.ts';

/** 共通消しゴムの対象を一つだけ選ぶ。@param page 画面 @param target 消去対象 @returns 設定完了 */
export async function chooseErase(page: Page, target: string): Promise<void> {
  await page.getByRole('button', { name: '消しゴム', exact: true }).click();
  for (const input of await page.locator('[data-erase-target]').all()) await setSwitch(input.getByRole('switch'), (await input.getAttribute('data-erase-target')) === target);
}

/** 起動後に縮尺を選んで地域マップを作成する。@param page 画面 @returns 作成完了 */
export async function startMap(page: Page): Promise<void> { await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'region.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(createDocument())) }); await enterRegionFromWorld(page); }

/** サブガイドセルをクリックする。@param page 画面 @param x 横セル @param y 縦セル @param modifiers 修飾キー @returns 操作完了 */
export async function clickCell(page: Page, x: number, y: number, modifiers: Array<'Shift' | 'Alt' | 'Meta'> = []): Promise<void> {
  await page.locator('#map-canvas').click({ position: { x: 32 + (x + .5) * 8, y: 32 + (y + .5) * 8 }, modifiers });
}

/** ダイアログを確定する。@param page 画面 @returns 操作完了 */
export async function confirm(page: Page): Promise<void> {
  const dialog = page.getByRole('dialog');
  const creating = await dialog.getByRole('heading', { name: /^(地域|間取り|コメント)を作成$/ }).isVisible();
  await dialog.getByRole('button', { name: creating ? '作成' : '確定', exact: true }).click();
}

/** 現在の保存ファイルを取り出す。@param page 画面 @returns 文書 */
export async function saved(page: Page): Promise<MapDocument> {
  return readSavedModel(await downloadWork(page));
}

/** 保存した作品を画面の比較用に読む。@param work 作品のバイト列 @returns 比較用の文書 */
export async function readSavedModel(work: Buffer): Promise<MapDocument> {
  return JSON.parse((await decodeFixture(work)).toString('utf8')) as MapDocument;
}

/** キャンバス内の二点をドラッグする。@param page 画面 @param a 始点セル @param b 終点セル @param modifier 修飾キー @returns 操作完了 */
export async function dragCells(page: Page, a: [number, number], b: [number, number], modifier?: 'Meta'): Promise<void> {
  const box = (await page.locator('#map-canvas').boundingBox())!;
  if (modifier) await page.keyboard.down(modifier);
  await page.mouse.move(box.x + 32 + (a[0] + .5) * 8, box.y + 32 + (a[1] + .5) * 8); await page.mouse.down();
  await page.mouse.move(box.x + 32 + (b[0] + .5) * 8, box.y + 32 + (b[1] + .5) * 8, { steps: 8 }); await page.mouse.up();
  if (modifier) await page.keyboard.up(modifier);
}
