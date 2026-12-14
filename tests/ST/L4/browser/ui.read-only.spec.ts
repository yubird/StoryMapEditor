import { test, expect, type Locator, type Page } from '@playwright/test';
import { createPackageZip } from '../../../../src/features/persistence/package-zip.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { addFacility, createDocument, initialFacility } from '../../../../src/features/map/document.ts';
import { center, rectangle } from '../../../../src/utils/grid.ts';
import { canvasPoint } from '../../../helpers/canvas.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { clickWorld, sampleWorkFiles, worldCell } from '../../../helpers/world-editor.ts';

test('閲覧専用で未設定のシナリオ構成を確認する', /** 未設定でも編集画面と同じ項目を表示し、閲覧だけできることを確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { files } = await sampleWorkFiles(), encoder = new TextEncoder();
  const world = JSON.parse(new TextDecoder().decode(files.get('world.json')));
  world.scenarioLayers = [];
  files.set('world.json', encoder.encode(JSON.stringify(world)));
  files.set('comments.json', encoder.encode(JSON.stringify({ scenarioItems: [], comments: [] })));
  const blob = await createPackageZip(files);
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.locator('#empty-map').getByRole('button', { name: '作品を閲覧専用で開く', exact: true }).click();
  await (await chooser).setFiles({ name: 'work.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
  await page.locator('.extension-panel-rail').getByRole('button', { name: 'シナリオ構成', exact: true }).click();
  const scenario = page.getByRole('dialog', { name: 'シナリオ構成' });
  await expect(scenario.locator('.dialog-note')).toContainText('シナリオ構成は未設定です。');
  const name = scenario.getByLabel('第1層の名称');
  await expect(name).toBeVisible();
  await expect(name).toHaveValue('');
  await expect(name).toBeDisabled();
  await expect(scenario.getByLabel('第1層の型', { exact: true })).toBeDisabled();
  await expect(scenario.getByRole('switch', { name: '第2層を追加', exact: true })).toBeDisabled();
  await expect(scenario.getByRole('switch', { name: '第3層を追加', exact: true })).toBeDisabled();
  await expect(scenario.getByLabel('第2層の名称')).toBeHidden();
  await expect(scenario.getByRole('button', { name: '確定' })).toHaveCount(0);
  await page.locator('.extension-panel-rail').getByRole('button', { name: 'シナリオ構成', exact: true }).click();
  await expect(scenario).toHaveCount(0);
});

test('閲覧専用では3図面の矩形選択を右上の三角形で表示する', /** 実際の描画で三角形と右下の領域を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 950 });
  const doc = createDocument(32, 32), facility = addFacility(doc, 4, 4), plan = createFloorplan(doc, facility, false);
  facility.name = '矩形の施設'; facility.floorplan = plan; plan.entrances = [];
  addFacility(doc, 7, 4, 'station').name = '地域の駅';
  plan.stations.push({ ...initialFacility(plan.division, 4, 4, 'station', 'floorplan'), name: '間取りの駅' });
  const cells = rectangle({ x: 40, y: 16 }, { x: 47, y: 23 });
  doc.labels.push({ id: 'region-range', name: '地域の範囲', cells, label: center(cells, doc.division), fontSize: 12 });
  plan.labels = [{ id: 'plan-range', name: '間取りの範囲', cells: rectangle({ x: 24, y: 16 }, { x: 31, y: 23 }), label: { X: 9, Y: 6, SX: 2, SY: 0 }, fontSize: 12 }];
  const work = await WorkPackage.open(new Blob([await encodeFixture(JSON.stringify(doc))])), world = work.drawingBase();
  world.regions[0].position = { X: 8, Y: 12, SX: 0, SY: 0 };
  world.drawing.labels.push({ id: 'world-range', name: 'ワールドの範囲', cells: rectangle({ x: 5, y: 4 }, { x: 7, y: 6 }), label: { X: 6, Y: 5, SX: 0, SY: 0 }, fontSize: 10 });
  await openReadOnly(page, await work.encodeWorld(world, '2026-11-28T00:00:00Z'));

  await clickWorld(page, 6, 5);
  await expect(page.locator('.world-selection')).toContainText('ワールドの範囲');
  const worldCanvas = page.getByLabel('ワールド表示キャンバス'), box = (await worldCanvas.boundingBox())!;
  const a = await worldCell(page, 7.5, 3.5), b = await worldCell(page, 7.5, 6.5);
  await expectTriangle(worldCanvas, { x: a.x - box.x, y: a.y - box.y }, b.y - box.y, [45, 114, 82]);
  await clickWorld(page, 8, 12);
  await expect(page.getByRole('button', { name: '地域を閲覧', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: '地域を閲覧', exact: true }).click();
  await expect(page.locator('#map-tools')).toBeVisible();
  await expect(page.locator('#loading-dialog')).toBeHidden();
  await expectLocalCorner(page, '地域の駅', 7, 4, 1);
  await expectLocalCorner(page, '地域の範囲', 10, 4, 2);
  await expectLocalCorner(page, '矩形の施設', 4, 4, 1);
  await page.getByRole('button', { name: '間取りを閲覧', exact: true }).click();
  await expect(page.locator('#plan-tools')).toBeVisible();
  await expect(page.locator('#loading-dialog')).toBeHidden();
  await expectLocalCorner(page, '間取りの駅', 4, 4, 1, [44, 118, 83]);
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 9.5, y: 6 }) });
  await expect(page.locator('#selection-info')).toContainText('間取りの範囲');
  await expectLocalCorner(page, '間取りの範囲', 6, 4, 2);
});

test('閲覧専用でコメントと目印を選択し一覧ジャンプ後に解除する', /** マーカーを直接選び、別の場所やEscapeで選択が外れることを確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 950 });
  const { files } = await sampleWorkFiles();
  await openReadOnly(page, await createPackageZip(files));
  const worldInfo = page.locator('.world-selection'), localInfo = page.locator('#selection-info');
  const regionCenter = await worldCell(page, 8, 12);
  await page.mouse.click(regionCenter.x + 13, regionCenter.y + 13);
  await expect(worldInfo).toContainText('地域を訪れる。');
  await clickWorld(page, 12, 8);
  await expect(worldInfo).toContainText('関所');
  await expect(worldInfo).toContainText('北方への入口');
  await page.keyboard.press('Escape');
  await expect(worldInfo).toContainText('選択されていません');

  await page.locator('.extension-panel-rail').getByRole('button', { name: 'コメント一覧', exact: true }).click();
  await jump('地域を訪れる。');
  await expect(worldInfo).toContainText('地域を訪れる。');
  await page.keyboard.press('Escape');
  await expect(worldInfo).toContainText('選択されていません');
  await jump('地域を訪れる。');
  await clickWorld(page, 8, 12);
  await expect(worldInfo).not.toContainText('地域を訪れる。');
  await page.getByRole('button', { name: '地域を閲覧', exact: true }).click();
  await expect(page.locator('#map-tools')).toBeVisible();
  await expect(page.locator('#loading-dialog')).toBeHidden();
  const canvas = page.locator('#map-canvas');
  await canvas.click({ position: await canvasPoint(page, { x: 2.3, y: 12.375 }) });
  await expect(localInfo).toContainText('章全体に関わる場所。');
  await expect(page.getByRole('button', { name: 'コメントを編集', exact: true })).toHaveCount(0);
  await canvas.click({ position: { x: 16, y: 96 } });
  await expect(localInfo).not.toContainText('章全体に関わる場所。');
  await canvas.click({ position: await canvasPoint(page, { x: 2.3, y: 12.375 }) });
  await expect(localInfo).toContainText('章全体に関わる場所。');
  await canvas.click({ position: await canvasPoint(page, { x: 7.5, y: 12.5 }) });
  await expect(localInfo).not.toContainText('章全体に関わる場所。');
  await page.locator('#map-tools').getByRole('button', { name: '計測', exact: true }).click();
  await jump('章全体に関わる場所。');
  await expect(localInfo).toContainText('章全体に関わる場所。');
  await page.keyboard.press('Escape');
  await expect(localInfo).not.toContainText('章全体に関わる場所。');

  await jump('家の中の場面。');
  await expect(page.locator('#plan-tools')).toBeVisible();
  await expect(localInfo).toContainText('家の中の場面。');
  await page.keyboard.press('Escape');
  await expect(localInfo).not.toContainText('家の中の場面。');
  await canvas.click({ position: await canvasPoint(page, { x: 2.3, y: 3.125 }) });
  await expect(localInfo).toContainText('家の中の場面。');
  await canvas.click({ position: await canvasPoint(page, { x: 7.5, y: 3.5 }) });
  await expect(localInfo).not.toContainText('家の中の場面。');

  /** 一覧から指定されたコメントへ移動する。@param memo コメントのメモ @returns 完了 */
  async function jump(memo: string): Promise<void> {
    await page.locator('.comment-list-row').filter({ hasText: memo }).getByRole('button', { name: '位置に移動', exact: true }).click();
  }
});

/** 作品を閲覧専用として開く。@param page 画面 @param blob 作品 @returns 完了 */
async function openReadOnly(page: Page, blob: Blob): Promise<void> {
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.locator('#empty-map').getByRole('button', { name: '作品を閲覧専用で開く', exact: true }).click();
  await (await chooser).setFiles({ name: 'readonly.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
}

/** 地域または間取りの矩形を選び、選択表示を調べる。@param page 画面 @param name 選択対象名 @param x 左端の列 @param y 上端の行 @param size 矩形の辺長 @param color 描画色 @returns 完了 */
async function expectLocalCorner(page: Page, name: string, x: number, y: number, size: number, color = [45, 114, 82]): Promise<void> {
  const canvas = page.locator('#map-canvas');
  await canvas.click({ position: await canvasPoint(page, { x: x + .5, y: y + .5 }) });
  await expect(page.locator('#selection-info')).toContainText(name);
  const corner = await canvasPoint(page, { x: x + size, y }), bottom = await canvasPoint(page, { x, y: y + size });
  await expectTriangle(canvas, corner, bottom.y, color);
}

/** 右上の三角形内外と右下の色を実画素で確認する。@param canvas 描画面 @param upper 右上隅 @param bottom 下端 @param color 選択色 @returns 完了 */
async function expectTriangle(canvas: Locator, upper: { x: number; y: number }, bottom: number, color: number[]): Promise<void> {
  await expect.poll(/** 三角形の内側・斜辺の外側・旧ガイド位置の色を得る。@param なし @returns 3か所の色 */ () => canvas.evaluate(
    /** キャンバスのCSS座標を画像の画素に換算して読む。@param element 描画面 @param points 調べる座標 @returns RGB一覧 */ (element: HTMLCanvasElement, points) => {
      const ctx = element.getContext('2d')!, ratio = ctx.getTransform().a;
      return points.map(/** 指定位置のRGBを読む。@param point CSS座標 @returns RGB */ ([x, y]) => [...ctx.getImageData(Math.floor(x * ratio), Math.floor(y * ratio), 1, 1).data].slice(0, 3));
    }, [[upper.x - 2, upper.y + 2], [upper.x - 8, upper.y + 8], [upper.x + 2, bottom + 2]]
  )).toEqual([color, expect.not.arrayContaining(color), expect.not.arrayContaining(color)]);
}
