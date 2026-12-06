import { setSwitch } from '../../../helpers/switch.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { returnToMap, enterFloorplan, selectFacility, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { SITE_LIMIT_MESSAGE } from '../../../../src/features/floorplan/site-limits.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { recenterFacility } from '../../../../src/features/map/document.ts';
import { rectangle } from '../../../../src/utils/grid.ts';
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture, decodeFixture } from '../../../helpers/package-codec.ts';
import { readFile } from 'node:fs/promises';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { key, point } from '../../../../src/utils/grid.ts';

/** 表示中の入力を確定する。@param page 画面 @returns 完了 */
async function confirm(page: Page): Promise<void> { await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click(); }
/** 入力ファイルを開く。@param page 画面 @param doc 文書 @returns 完了 */
async function load(page: Page, doc: ReturnType<typeof createDocument>): Promise<void> {
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'phase7.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) }); await enterRegionFromWorld(page);
}
/** 最大長方形を作成し、全体表示・実寸表示・保存を確認する。@param fixture 画面 @returns 完了 */
async function maximum({ page }: { page: Page }): Promise<void> {
  await page.goto('/'); await page.locator('.header-actions').getByRole('button', { name: '新規作成', exact: true }).click();
  await page.getByRole('dialog').getByLabel('作品名').fill('試験ワールド'); await page.getByRole('dialog').getByRole('button', { name: '作成', exact: true }).click();
  await page.getByRole('button', { name: '地域', exact: true }).click();
  const box = (await page.getByLabel('ワールド表示キャンバス').boundingBox())!;
  await page.mouse.click(box.x + 32 + 2.5 * 16, box.y + 32 + 2.5 * 16);
  await expect(page.getByRole('dialog').locator('[name=meters]')).toHaveCount(0);
  await expect(page.getByRole('dialog').locator('input[name=cols]')).toHaveValue('128'); await expect(page.getByRole('dialog').locator('input[name=rows]')).toHaveValue('128');
  await expect(page.getByRole('dialog')).toContainText('1024m × 1024m');
  await page.getByRole('dialog').getByLabel('地域名').fill('広域地域');
  await page.getByRole('dialog').locator('input[name=cols]').fill('2048'); await page.getByRole('dialog').locator('input[name=rows]').fill('1024');
  await expect(page.getByRole('dialog')).toContainText('16384m × 8192m'); await confirm(page);
  await page.getByRole('button', { name: '地域を編集', exact: true }).click();
  await page.locator('.shell').getByRole('button', { name: '全体表示', exact: true }).click();
  await expect(page.locator('#map-info > div').filter({ has: page.getByText('基準セル', { exact: true }) }).locator('dd')).toHaveText('8 m'); await expect(page.locator('#map-info')).toContainText('16384 m × 8192 m');
  const zoom = Number((await page.locator('#zoom').locator('input').inputValue()).replace('%', '')); expect(zoom).toBeLessThan(2); expect(zoom).toBeGreaterThan(0);
  await page.screenshot({ path: 'test-results/wide-region-maximum.png' });
  const waiting = page.waitForEvent('download'); await page.locator('.shell').getByRole('button', { name: '保存', exact: true }).click(); const file = await waiting;
  const work = await WorkPackage.open(new Blob([new Uint8Array(await readFile((await file.path())!))]));
  const doc = (await work.loadRegion(work.regions[0].id)).document; expect(doc.cols).toBe(2048); expect(doc.rows).toBe(1024); expect(doc.paint).toEqual({});
}
test('地域マップの最大長方形・8m固定・全体表示・保存', maximum);

/** 広い塗りと画面外の施設を読み込み、パン・ズーム・ブラシ編集と履歴を確認する。@param fixture 画面 @returns 完了 */
async function broadPaint({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(2048, 2048);
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) doc.paint[key(x, y)] = x < 256 ? 'forest' : 'water';
  const facility = addFacility(doc, 1024, 1024); facility.name = '広域中央'; doc.trackLines = [{ id: 'wide-rail', start: point(8, 8, 4), end: point(12, 8, 4) }]; doc.stairs['12,8'] = 'vertical'; doc.paint['12,8'] = 'road';
  await load(page, doc);
  await page.getByRole('button', { name: '水域', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 36, y: 36 } });
  /** 原点の描画色を読む。@param なし @returns RGB */
  function originColor(): number[] { const canvas = document.querySelector<HTMLCanvasElement>('#map-canvas')!, ratio = canvas.width / canvas.clientWidth; return Array.from(canvas.getContext('2d')!.getImageData(36 * ratio, 36 * ratio, 1, 1).data).slice(0, 3); }
  expect(await page.evaluate(originColor)).toEqual([180, 198, 231]); await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(await page.evaluate(originColor)).toEqual([226, 239, 217]);
  await page.getByRole('button', { name: 'やり直す', exact: true }).click(); await expect.poll(/** 再描画完了後の画素を確認する。@param なし @returns RGB */ async () => page.evaluate(originColor)).toEqual([180, 198, 231]);
  await page.getByRole('button', { name: '全体表示', exact: true }).click(); await page.getByRole('button', { name: '拡大', exact: true }).click(); await page.getByRole('button', { name: '縮小', exact: true }).click();
  await page.screenshot({ path: 'test-results/phase7-wide-paint.png' });
  /** スクロールを大きく移動して戻し、内容キャッシュの再利用を確認する。@param なし @returns なし */
  function panRoundtrip(): void { const stage = document.querySelector<HTMLElement>('#stage')!; stage.scrollTo(10000, 10000); stage.scrollTo(480, 480); }
  await page.evaluate(panRoundtrip);
  await expect(page.locator('#map-canvas')).toBeVisible(); await expect(page.locator('#toast.error')).toHaveCount(0);
  const waiting = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click(); const saved = JSON.parse((await decodeFixture(await readFile((await (await waiting).path())!))).toString());
  expect(saved.trackLines).toEqual(doc.trackLines);
}
test('広域マップの26万セル塗り・施設・軌道・階段・全体表示とパン', broadPaint);

/** 地域の出力方法と概観PNGの寸法を確認する。@param fixture 画面 @returns 完了 */
async function output({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(16, 16); doc.paint['0,0'] = 'water'; await load(page, doc);
  const dialog = page.getByRole('dialog', {name:'PNG出力'});
  for (const includeSummary of [false, true]) {
    await page.getByRole('button', {name:'PNG出力', exact:true}).click();
    const mode = dialog.locator('select[name=mode]');
    await expect(mode.locator('option')).toHaveText(['全体の概観','現在の表示範囲','選択物を中央']);
    await expect(dialog.locator('[name=x], [name=y], [name=endX], [name=endY]')).toHaveCount(0);
    const summary = dialog.getByRole('switch', {name:'描画範囲の概要を含める'});
    await expect(summary).not.toBeChecked();
    await setSwitch(summary,includeSummary);
    const waiting = page.waitForEvent('download');
    await confirm(page);
    const file = await waiting;
    expect(file.suggestedFilename()).toMatch(/\.png$/);
    const png = await readFile((await file.path())!);
    expect(png.subarray(1,4).toString()).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(512);
    expect(png.readUInt32BE(20)).toBe(includeSummary ? 560 : 512);
  }
}
test('地域の出力方法3種と概観PNGの画素寸法', output);

/** 超過の通知・ホバー・復帰・履歴・初回引き継ぎ無効を検証する。@param fixture 画面 @returns 完了 */
async function siteLimitWorkflow({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(), facility = addFacility(doc, 1, 1);
  facility.cells = rectangle({ x: 0, y: 0 }, { x: 126, y: 0 }); recenterFacility(facility, doc.division);
  await load(page, doc);
  await page.getByRole('button', { name: '縮小', exact: true }).click(); await page.getByRole('button', { name: '縮小', exact: true }).click();
  /** 通常の左上表示位置へ戻す。@param なし @returns なし */
  function resetScroll(): void { document.querySelector<HTMLElement>('#stage')!.scrollTo(480, 480); }
  await page.evaluate(resetScroll);
  await selectFacility(page, facility); await page.getByRole('button', { name: '形状を変更', exact: true }).click();
  await page.locator('#brush-size').fill('1');
  const location = { x: 32 + (4 + 127.5) * 5.12, y: 32 + 4.5 * 5.12 };
  await page.locator('#map-canvas').click({ position: location });
  await page.getByRole('button', { name: '形状を確定', exact: true }).click();
  await expect(page.locator('#toast')).toHaveText(SITE_LIMIT_MESSAGE);
  const marker = page.locator('.site-warning:not(.plan-validation)'); await expect(marker).toHaveCount(1); await marker.hover(); await expect(marker.getByRole('tooltip')).toBeVisible(); await expect(marker.getByRole('tooltip')).toHaveText(SITE_LIMIT_MESSAGE); await page.screenshot({ path: 'test-results/site-limit-warning.png' });
  await page.getByRole('button', { name: '形状を変更', exact: true }).click();
  await page.getByRole('group', { name: '形状変更パレット' }).getByRole('button', { name: '消しゴム', exact: true }).click();
  await page.locator('#map-canvas').click({ position: location });
  await page.getByRole('button', { name: '形状を確定', exact: true }).click(); await expect(marker).toHaveCount(0);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); await expect(marker).toHaveCount(1);
  await selectFacility(page, facility); await page.getByRole('button', { name: '間取りを編集', exact: true }).click();
  await page.getByRole('button', { name: '履歴を破棄して切り替える', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText(SITE_LIMIT_MESSAGE);
  await expect(page.getByRole('dialog').locator('[name=inherit]')).toHaveValue('引き継がない');
  await expect(page.getByRole('dialog').locator('[name=inherit] option[value="引き継ぐ"]')).toHaveJSProperty('disabled', true);
  await confirm(page); await expect(page.locator('#map-info')).toContainText('16 × 16'); await expect(marker).toBeHidden();
  await returnToMap(page); await expect(marker).toBeVisible();
  await selectFacility(page, facility); await enterFloorplan(page);
  await expect(page.getByRole('dialog')).toHaveCount(0); await expect(page.locator('#map-info')).toContainText('16 × 16');
}
test('施設超過警告マーク・ホバー・上限内復帰・Undo・引き継ぎ選択不可', siteLimitWorkflow);

/** ワールドの表示範囲を通常入口から出力する。@param fixture 画面 @returns 完了 */
async function worldPNG({page}:{page:Page}):Promise<void> {
  await page.clock.setFixedTime(new Date(2027,0,3,12));
  await page.goto('/');
  await page.locator('#file').setInputFiles({name:'world.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(createDocument()))});
  const stage = page.locator('.world-stage');
  await expect(stage).toBeVisible();
  const size = await stage.evaluate(/** 定規を除く画素寸法を求める。@param el 表示領域 @returns 幅と高さ */ el => [el.clientWidth-32,el.clientHeight-32]);
  await page.locator('.world-header').getByRole('button',{name:'PNG出力',exact:true}).click();
  const dialog = page.getByRole('dialog',{name:'PNG出力'});
  await selectChoice(dialog.locator('[name=mode]'),'現在の表示範囲');
  const waiting = page.waitForEvent('download'); await confirm(page);
  const download = await waiting;
  expect(download.suggestedFilename()).toBe('2027-01-03_試験ワールド.png');
  const bytes = await readFile((await download.path())!);
  expect([bytes.readUInt32BE(16),bytes.readUInt32BE(20)]).toEqual(size);
}
test('ワールドの現在の表示範囲を画面と同じ寸法のPNGで出力',worldPNG);
