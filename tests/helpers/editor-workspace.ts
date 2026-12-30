/**
 * @file ブラウザ試験で初期作品の生成、作品の保存、比較用の解析と共通操作を扱う。
 * @see [fixtureと補助処理](../../docs/test-and-specification.md#fixtureと補助処理)
 */
import { setSwitch } from './switch.ts';
import { enterFloorplan, enterRegionFromWorld } from './canvas.ts';
import { readPackageModel } from './package.ts';
import { projectJSON } from '../../src/features/persistence/serialization.ts';
import { parseMapModel } from '../../src/features/persistence/map-reader.ts';
import { CANVAS_METRICS } from '../../src/features/canvas/metrics.ts';
import { decodeFixture, encodeFixture } from './package-codec.ts';
import { type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import type { MapDocument } from '../../src/models/map.ts';

/** 保存ボタンで取得した作品をバイト列で返す。@param page 画面 @returns ダウンロードされた作品 */
export async function downloadWork(page: Page) {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  const path = await (await pending).path();
  if (!path) throw new Error('保存した作品を読み取れません。');
  return readFile(path);
}

/** 作品ファイルをそのまま選択する。画面の初期化や地域への入場は呼び出し側が行う。
 * @param page 画面
 * @param buffer 保存した作品のバイト列
 * @param name 選択するファイル名
 * @returns ファイル選択の完了
 */
export async function openSavedWork(page: Page, buffer: Buffer, name = 'saved.smepkg'): Promise<void> {
  await page.locator('#file').setInputFiles({ name, mimeType: 'application/x-smepkg', buffer });
}

/** 初期条件のモデルから試験用作品を生成して選択する。
 * @param page 画面
 * @param doc 初期条件を設定した地域文書
 * @param name 選択するファイル名
 * @returns ファイル選択の完了
 */
export async function openFixture(page: Page, doc: MapDocument, name = 'fixture.smepkg'): Promise<void> {
  await openSavedWork(page, await encodeFixture(JSON.stringify(doc)), name);
}

/** 作品を保存し、表示位置を除いた保存用の表現で比較する。@param page 画面 @returns 比較用の地域文書 */
export async function savedProject(page: Page): Promise<MapDocument> {
  return readSavedProject(await downloadWork(page));
}

/** 保存した地域と間取りを復元し、色参照などを保存用JSONの形で取り出す。@param work 作品のバイト列 @returns 表示位置を除いた地域 */
export async function readSavedProject(work: Buffer<ArrayBuffer>): Promise<MapDocument> {
  const doc = JSON.parse(projectJSON(await readPackageModel(new Blob([work]))));
  delete doc.viewport;
  return doc;
}

/** 保存した作品を比較用に解析する。@param work 作品のバイト列 @param withViewport 表示状態を含めるか @returns 比較用の文書 */
export async function readSavedModel(work: Buffer, withViewport = false): Promise<MapDocument> {
  const doc = parseMapModel((await decodeFixture(work)).toString('utf8'));
  if (!withViewport) delete doc.viewport;
  return doc;
}

/** 保存して文書を取得する。@param page 画面 @param withViewport 表示状態を含めるか @returns 保存文書 */
export async function saved(page: Page, withViewport = false): Promise<MapDocument> {
  return readSavedModel(await downloadWork(page), withViewport);
}

/** 初期条件のモデルから作品を作り地域を開く。@param page 画面 @param doc 文書 @returns 完了 */
export async function load(page: Page, doc: MapDocument): Promise<void> {
  await page.goto('/');
  await openFixture(page, doc);
  await enterRegionFromWorld(page);
}

/** 対象の間取りを開く。@param page 画面 @returns 完了 */
export async function openPlan(page: Page): Promise<void> {
  await page.locator('#map-canvas').click({ position: { x: 110, y: 110 }, button: 'right' }); await enterFloorplan(page);
  await page.locator('#stage').evaluate(/** 固定座標を使う操作のため間取りの左上へ戻す。@param stage 表示領域 @param margin 余白 @returns なし */ (stage, margin) => stage.scrollTo(margin, margin), CANVAS_METRICS.viewMarginPx);
}

/** 消しゴムの対象を複数選択する。@param page 画面 @param targets 対象キー @returns 完了 */
export async function eraser(page: Page, targets: string[]): Promise<void> {
  await page.getByRole('button', { name: '消しゴム', exact: true }).click();
  for (const input of await page.locator('[data-erase-target]').all()) await setSwitch(input.getByRole('switch'), targets.includes((await input.getAttribute('data-erase-target'))!));
}

/** 消しゴムの対象を一つに絞る。@param page 画面 @param target 消去対象 @returns 設定完了 */
export async function chooseErase(page: Page, target: string): Promise<void> {
  await eraser(page, [target]);
}
