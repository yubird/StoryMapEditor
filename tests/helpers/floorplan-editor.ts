/**
 * @file 間取り試験で施設を準備し、描画操作と表示位置を除いた保存結果の照合を補助する。
 */
import { selectChoice } from './dropdown.ts';
import { enterFirstFloorplanAtOrigin, canvasPoint, enterRegionFromWorld } from './canvas.ts';
import { decodeFixture, encodeFixture } from './package-codec.ts';
import { expect, type Page } from '@playwright/test';
import { downloadWork, openFixture } from './editor-workspace.ts';
import { VIEW_MARGIN } from '../../src/features/canvas/viewport.ts';
import { createDocument } from '../../src/features/map/document.ts';
import type { MapDocument } from '../../src/models/map.ts';

/** 入力を確定する。@param page 画面 @returns 完了 */
export async function confirm(page: Page): Promise<void> {
  const dialog = page.getByRole('dialog');
  const creating = await dialog.getByRole('heading', { name: /^(地域|間取り|コメント)を作成$/ }).isVisible();
  await dialog.getByRole('button', { name: creating ? '作成' : '確定', exact: true }).click();
  if (await page.locator('#plan-tools').isVisible()) await page.locator('#stage').evaluate(
    /** 座標指定の操作に合わせて間取りの左上を表示する。@param stage スクロール領域 @param margin 表示余白 @returns なし */
    (stage, margin) => { stage.scrollTo(margin, margin); }, VIEW_MARGIN);
}

/** 分割グリッド交点をクリックする。@param page 画面 @param x 列 @param y 行 @param shift 細かい編集 @returns 完了 */
export async function clickCell(page: Page, x: number, y: number, shift = false): Promise<void> {
  const division = 4, at = await canvasPoint(page, { x: x / division, y: y / division });
  await page.locator('#map-canvas').click({ position: at, modifiers: shift ? ['Shift'] : [] });
}

/** 分割グリッド交点間をドラッグする。@param page 画面 @param a 始点 @param b 終点 @param steps 移動回数 @returns 完了 */
export async function drag(page: Page, a: [number, number], b: [number, number], steps = 8): Promise<void> {
  const box = (await page.locator('#map-canvas').boundingBox())!;
  const division = 4, from = await canvasPoint(page, { x: a[0] / division, y: a[1] / division }), to = await canvasPoint(page, { x: b[0] / division, y: b[1] / division });
  await page.mouse.move(box.x + from.x, box.y + from.y); await page.mouse.down(); await page.mouse.move(box.x + to.x, box.y + to.y, { steps }); await page.mouse.up();
}

/** プロジェクト全体を保存して読む。@param page 画面 @returns 保存文書 */
export async function saved(page: Page): Promise<MapDocument> {
  return readSavedModel(await downloadWork(page));
}

/** 保存した作品を画面の比較用に読む。@param work 作品のバイト列 @returns 比較用の文書 */
export async function readSavedModel(work: Buffer): Promise<MapDocument> {
  const doc = JSON.parse((await decodeFixture(work)).toString('utf8')) as MapDocument;
  delete doc.viewport;
  return doc;
}

/** 開口部のプリセットを用意し、選択した建具へ適用する。@param page 画面 @param kind 戸または窓 @returns 完了 */
export async function applyOpeningPreset(page: Page, kind: 'door' | 'window'): Promise<void> {
  await page.locator('.extension-panel-rail').getByRole('button', { name: '建具設定' }).click();
  const editor = page.getByRole('dialog', { name: '建具設定' }); if (kind === 'window') await editor.getByRole('tab', { name: '窓' }).click();
  if (!await editor.getByRole('button', { name: '試験用開口', exact: true }).count()) {
    await editor.getByRole('button', { name: '追加する' }).click(); await editor.getByRole('textbox', { name: 'プリセット名' }).fill('試験用開口');
    const download = page.waitForEvent('download'); await editor.getByRole('button', { name: '確定', exact: true }).click(); await download;
    await expect(editor.getByRole('button', { name: '試験用開口', exact: true })).toBeVisible();
  }
  await page.locator('.extension-panel-rail').getByRole('button', { name: '建具設定' }).click();
  await page.getByRole('button', { name: '建具を設定', exact: true }).click(); const dialog = page.getByRole('dialog', { name: '建具を設定' });
  await dialog.getByRole('button', { name: '試験用開口', exact: true }).click(); await dialog.getByRole('button', { name: 'プリセットを適用' }).click(); await dialog.getByRole('button', { name: '確定', exact: true }).click();
}

/** 新規マップを作り施設から初回間取りダイアログを開く。@param page 画面 @returns 完了 */
export async function begin(page: Page): Promise<void> {
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'region.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(createDocument())) });
  await enterRegionFromWorld(page);
  await selectChoice(page.locator('#north'), 'right');
  await page.getByRole('button', { name: '街道', exact: true }).click(); await clickCell(page, 8, 12);
  await page.getByRole('button', { name: '施設', exact: true }).click(); await clickCell(page, 8, 8); await confirm(page);
  await page.locator('#map-canvas').click({ position: { x: 32 + 10 * 8, y: 32 + 10 * 8 }, button: 'right' });
  await page.locator('#context').getByRole('button', { name: '間取りを編集', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '履歴を破棄して切り替える', exact: true }).click();
}

/** 閉塞した領域を部屋として登録する。@param page 画面 @param x セルX @param y セルY @param name 部屋名 @returns 完了 */
export async function setRoom(page: Page, x: number, y: number, name: string): Promise<void> {
  await page.locator('#plan-tools').getByRole('button', { name: '部屋', exact: true }).click(); await clickCell(page, x, y); await page.getByRole('button', { name: '部屋として登録', exact: true }).click();
  await page.getByRole('dialog').locator('input[name=name]').fill(name); await confirm(page);
}

/** 雨戸のチェック欄がラベルの左隣にあり、同じ行に並ぶことを確認する。@param page 画面 @returns なし */
export async function expectShutterLayout(page: Page): Promise<void> {
  const control = page.getByRole('dialog', { name: '建具を設定' }).locator('wa-switch');
  const track = (await control.locator('[part=control]').boundingBox())!;
  const label = (await control.locator('[part=label]').boundingBox())!;
  expect(label.x - track.x - track.width).toBeGreaterThanOrEqual(0);
  expect(label.x - track.x - track.width).toBeLessThanOrEqual(16);
  expect(Math.abs(track.y + track.height / 2 - label.y - label.height / 2)).toBeLessThanOrEqual(3);
}

/** 階層編集の試験作品を開き、最初の施設の間取りを左上に合わせる。@param page 画面 @param doc 地域 @returns 表示完了 */
export async function openLevelPlan(page: Page, doc: MapDocument): Promise<void> {
  await page.goto('/');
  await openFixture(page, doc, 'levels.smepkg');
  await enterFirstFloorplanAtOrigin(page, doc);
}

/** 基準セルの左上から縦横に1分割分入った位置をクリックする。@param page 画面 @param x 列 @param y 行 @returns 完了 */
export async function clickLevelCell(page: Page, x: number, y: number): Promise<void> {
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: x + .25, y: y + .25 }) });
}

/** 左上に合わせた間取りの基準交点間をドラッグする。@param page 画面 @param a 始点 @param b 終点 @returns 完了 */
export async function dragLevelCell(page: Page, a: [number, number], b: [number, number]): Promise<void> {
  const box = (await page.locator('#map-canvas').boundingBox())!;
  await page.mouse.move(box.x + 32 + a[0] * 32, box.y + 32 + a[1] * 32);
  await page.mouse.down();
  await page.mouse.move(box.x + 32 + b[0] * 32, box.y + 32 + b[1] * 32, { steps: 6 });
  await page.mouse.up();
}

/** 構造と部屋の移動を分割座標で5ステップに分ける。@param page 画面 @param a 始点 @param b 終点 @returns 完了 */
export async function dragStructure(page: Page, a: [number, number], b: [number, number]): Promise<void> {
  await drag(page, a, b, 5);
}
