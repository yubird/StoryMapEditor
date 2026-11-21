import { expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';

/** 作品サンプルのファイルを読み込む。@param なし @returns 地域IDとファイル一覧 */
export async function sampleWorkFiles(): Promise<{ region: string; paths: string[]; files: Map<string, Uint8Array<ArrayBuffer>> }> {
  const root = new URL('../../formats/smepkg/v7.0/sample_smepkg/', import.meta.url), region = '20000000-0000-4000-8000-000000000001', plan = '10000000-0000-4000-8000-000000000001';
  const paths = ['manifest.json', 'world.json', 'palettes.json', 'comments.json', 'fixture-presets.json', `regions/${region}/region.json`, `regions/${region}/thumbnail.png`, `regions/${region}/floorplans/${plan}.json`];
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  for (const path of paths) files.set(path, new Uint8Array(await readFile(new URL(path, root))));
  return { region, paths, files };
}

/** 新規ワールドを作成する。@param page 画面 @param cols 列数 @returns 完了 */
export async function beginWorld(page: Page, cols = 256): Promise<void> {
  await page.goto('/'); await page.locator('#empty-map').getByRole('button', { name: '新規作成', exact: true }).click();
  const dialog = page.getByRole('dialog'); await dialog.getByLabel('作品名').fill('編集テスト'); await dialog.getByLabel('列数').fill(String(cols)); await dialog.getByRole('button', { name: '作成' }).click();
  await expect(page.locator('.world-tools')).toBeVisible();
}

/** セルの中心の画面位置を返す。@param page 画面 @param x 基準列 @param y 基準行 @returns 画面座標 */
export async function worldCell(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
  const box = (await page.getByLabel('ワールド表示キャンバス').boundingBox())!;
  const scroll = await page.locator('.world-stage').evaluate(/** スクロール位置を取得する。@param stage 表示枠 @returns オフセット */ stage => ({ x: stage.scrollLeft, y: stage.scrollTop }));
  return { x: box.x + 512 + (x + .5) * 16 - scroll.x, y: box.y + 512 + (y + .5) * 16 - scroll.y };
}

/** 基準セルをクリックする。@param page 画面 @param x 列 @param y 行 @returns 完了 */
export async function clickWorld(page: Page, x: number, y: number): Promise<void> { const p = await worldCell(page, x, y); await page.mouse.click(p.x, p.y); }

/** 基準セル間をドラッグする。@param page 画面 @param start 始点 @param end 終点 @returns 完了 */
export async function dragWorld(page: Page, start: [number, number], end: [number, number]): Promise<void> {
  const a = await worldCell(page, ...start), b = await worldCell(page, ...end); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 12 }); await page.mouse.up();
}
