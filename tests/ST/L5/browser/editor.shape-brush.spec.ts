/**
 * @file 配置要素の形状変更が確定時だけ反映され、変更後の形に合わせて拡縮できることを確認する。
 * @see [施設形状変更状態](../../../../docs/specs/L5/editor.facility-shape.md)
 * @see [設置物](../../../../docs/specs/L5/editor.placements.md)
 */
import { expect, test, type Page } from '@playwright/test';
import { addFacility, createDocument, facilityCells } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { makeObject } from '../../../../src/features/placed-assets/objects.ts';
import { applyPalette } from '../../../../src/features/palette/palette.ts';
import { key, point, rectangle } from '../../../../src/utils/grid.ts';
import { CANVAS_METRICS } from '../../../../src/features/canvas/metrics.ts';
import type { CellKey, MapDocument } from '../../../../src/models/map.ts';
import { load, openPlan, saved } from '../../../helpers/editor-workspace.ts';
import { clickCell, dragCells, startMap } from '../../../helpers/region-editor.ts';

/** 矩形の右下ガイドを2分割セルぶん拡げる。@param page 画面 @param x ガイドの列 @param y ガイドの行 @returns 完了 */
async function dragCorner(page: Page, x: number, y: number): Promise<void> {
  const box = (await page.locator('#map-canvas').boundingBox())!;
  const left = box.x + 32 + x * 8, top = box.y + 32 + y * 8;
  await page.mouse.move(left, top);
  await page.mouse.down();
  await page.mouse.move(left + 12, top + 12, { steps: 4 });
  await page.mouse.up();
}

interface Target {
  name: string;
  x: number;
  y: number;
  floor: boolean;
  cells(doc: MapDocument): CellKey[];
}

/** 選択と形状の表示に必要な5種類の対象だけを用意する。@param なし @returns 作品と対象 */
function setup(): { doc: MapDocument; targets: Target[] } {
  const doc = createDocument(24, 24), parent = addFacility(doc, 2, 2), plan = createFloorplan(doc, parent, false);
  parent.floorplan = plan;
  plan.cols = 20; plan.rows = 12;
  plan.entrances = [];
  plan.site = rectangle({ x: 0, y: 0 }, { x: 79, y: 47 });
  for (const at of rectangle({ x: 0, y: 0 }, { x: 31, y: 47 })) plan.floors[at] = 'wood';
  doc.labels.push({ id: 'range', name: '名称範囲', cells: rectangle({ x: 16, y: 20 }, { x: 19, y: 23 }), label: point(18, 22, 4), fontSize: 8 });
  addFacility(doc, 7, 5);
  addFacility(doc, 10, 5, 'station');
  for (const [kind, x] of [['furniture', 4], ['landscape', 10]] as const) {
    const item = makeObject(kind, x, 5, 4);
    applyPalette(doc, 'floorplan', item, doc.palettes.floorplan[0].id);
    plan.objects.push(item);
  }
  return { doc, targets: [
    { name: '名称範囲', x: 16, y: 20, floor: false, /** セルを取得する。@param doc 保存文書 @returns 形状 */ cells(doc) { return doc.labels[0].cells; } },
    { name: '施設', x: 28, y: 20, floor: false, /** セルを取得する。@param doc 保存文書 @returns 形状 */ cells(doc) { return doc.facilities[1].cells; } },
    { name: '駅', x: 40, y: 20, floor: false, /** セルを取得する。@param doc 保存文書 @returns 形状 */ cells(doc) { return doc.facilities[2].cells; } },
    { name: '家具', x: 16, y: 20, floor: true, /** セルを取得する。@param doc 保存文書 @returns 形状 */ cells(doc) { return doc.facilities[0].floorplan!.objects[0].cells; } },
    { name: '景観', x: 40, y: 20, floor: true, /** セルを取得する。@param doc 保存文書 @returns 形状 */ cells(doc) { return doc.facilities[0].floorplan!.objects[1].cells; } },
  ] };
}

/** 5種類で矩形・非矩形の境界、編集ボタン、下地に影響しない消去を確認する。@param fixture 画面 @returns 完了 */
async function resizeAfterShape({ page }: { page: Page }): Promise<void> {
  const { doc, targets } = setup();
  await load(page, doc);
  const palette = page.getByRole('group', { name: '形状変更パレット' });
  const settings = page.locator('#brush-controls'), area = page.locator('.workspace .map-area');
  const shape = page.getByRole('button', { name: '形状を変更', exact: true });
  const finish = page.getByRole('button', { name: '形状を確定', exact: true });
  const actions = page.locator('#selection-actions wa-button');
  for (const [i, target] of targets.entries()) {
    if (i === 3) await openPlan(page);
    const { x, y } = target;
    await clickCell(page, x, y);
    await shape.click();
    await expect(palette).toBeVisible();
    const frame = (await area.boundingBox())!, tools = (await palette.boundingBox())!, brush = (await settings.boundingBox())!;
    expect(tools.y - frame.y).toBeCloseTo(CANVAS_METRICS.rulerPx + 12, 0);
    expect(brush.y).toBe(tools.y);
    expect(brush.x).toBeGreaterThan(tools.x + tools.width);
    await expect(page.locator(target.floor ? '#plan-tools' : '#map-tools')).toBeHidden();
    await expect(actions).toHaveText(['形状を確定', '形状編集をキャンセル']);
    await page.locator('#brush-size').fill('1');
    await palette.getByRole('button', { name: '消しゴム', exact: true }).click();
    await clickCell(page, x + 1, y + 1);
    await finish.click();
    await expect(palette).toBeHidden();
    await expect(shape).toBeVisible();
    const carved = await saved(page);
    expect(target.cells(carved), target.name).toHaveLength(15);
    expect(carved.facilities[0].floorplan!.floors).toEqual(doc.facilities[0].floorplan!.floors);
    await dragCorner(page, x + 4, y + 4);
    expect(target.cells(await saved(page)), target.name).toEqual(target.cells(carved));

    await clickCell(page, x, y);
    await shape.click();
    await page.locator('#brush-size').fill('1');
    await clickCell(page, x + 1, y + 1);
    await finish.click();
    expect(target.cells(await saved(page)), target.name).toHaveLength(16);
    await dragCorner(page, x + 4, y + 4);
    expect(target.cells(await saved(page)), target.name).toHaveLength(36);
  }
  await shape.click();
  await page.setViewportSize({ width: 960, height: 720 });
  await page.locator('.workspace .extension-panel-rail [data-panel=comments-list]').click();
  await expect(page.locator('.workspace .comment-list')).toBeVisible();
  const narrowFrame = (await area.boundingBox())!, narrowTools = (await palette.boundingBox())!, narrowBrush = (await settings.boundingBox())!;
  expect(narrowBrush.y - narrowTools.y - narrowTools.height).toBeCloseTo(12, 0);
  expect(narrowBrush.x - narrowFrame.x).toBeGreaterThan(CANVAS_METRICS.rulerPx);
  await expect(settings.getByRole('slider', { name: 'ブラシサイズ' })).toBeInViewport();
}
test('5種類とも形状編集の確定後に現在の矩形だけを右下ガイドで拡縮できる', resizeAfterShape);

test('形状パレットの直線・ペン曲線・塗りつぶしとEscapeは同じ下書きに作用する', /** 下書きの描き方と取消を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  await startMap(page);
  await page.getByRole('button', { name: '名称範囲', exact: true }).click();
  await clickCell(page, 12, 20);
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('名称', { exact: true }).fill('ブラシ範囲');
  await dialog.getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: '形状を変更', exact: true }).click();
  const palette = page.getByRole('group', { name: '形状変更パレット' });
  const tools = [
    ['フリー', 'M3 21v-4'], ['直線', 'M4 19l16 -14'], ['ペン曲線', 'M4 19h1.341'],
    ['塗りつぶし', 'M5 16l1.465'], ['消しゴム', 'M19 20h-10.5'],
  ];
  const buttons = palette.locator('[data-shape-mode]');
  await expect(buttons).toHaveCount(tools.length);
  for (const [index, [name, pathStart]] of tools.entries()) {
    const button = buttons.nth(index);
    await expect(button.getByRole('button')).toHaveAccessibleName(name);
    await expect(button.locator('svg')).toBeVisible();
    await expect(button.locator(`svg path[d^="${pathStart}"]`)).toHaveCount(1);
    await button.getByRole('button').hover();
    await expect(page.getByRole('tooltip')).toHaveText(name);
  }
  await expect(palette.locator('[data-shape-mode=fill] + .shape-palette-separator:has(+ [data-shape-mode=erase])')).toBeVisible();
  await page.locator('#brush-size').fill('1');

  await palette.getByRole('button', { name: '直線', exact: true }).click();
  await clickCell(page, 20, 20); await clickCell(page, 24, 20);
  await clickCell(page, 24, 20); await clickCell(page, 24, 24);
  await clickCell(page, 24, 24); await clickCell(page, 20, 24);
  await clickCell(page, 20, 24); await clickCell(page, 20, 20);
  await clickCell(page, 26, 24);
  await page.keyboard.press('Escape');
  await expect(palette).toBeVisible();
  await palette.getByRole('button', { name: '塗りつぶし', exact: true }).click();
  await clickCell(page, 22, 22);
  await palette.getByRole('button', { name: 'ペン曲線', exact: true }).click();
  await clickCell(page, 28, 20); await clickCell(page, 30, 20);
  await page.keyboard.press('Enter');
  await expect(palette).toBeVisible();
  expect((await saved(page)).labels[0].cells).toHaveLength(16);

  await page.getByRole('button', { name: '形状を確定', exact: true }).click();
  const cells = (await saved(page)).labels[0].cells;
  expect(cells).toHaveLength(16 + 25 + 3);
  expect(cells).toContain('22,22');
  expect(cells).toContain('29,20');
  expect(cells).not.toContain('26,24');

  await page.getByRole('button', { name: '形状を変更', exact: true }).click();
  await page.locator('#brush-size').fill('1');
  await palette.getByRole('button', { name: '消しゴム', exact: true }).click();
  await dragCells(page, [20, 22], [24, 22]);
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  await page.getByRole('button', { name: '形状を確定', exact: true }).click();
  const edited = (await saved(page)).labels[0];
  expect(edited.cells).toHaveLength(cells.length - 5);
  await page.getByRole('button', { name: '形状を変更', exact: true }).click();
  await clickCell(page, 32, 24);
  await page.keyboard.press('Escape');
  await expect(palette).toBeHidden();
  await expect(page.getByRole('button', { name: '形状を変更', exact: true })).toBeVisible();
  await expect(page.locator('#map-canvas')).toBeFocused();
  expect((await saved(page)).labels[0]).toEqual(edited);
});

test('間取りの駅は設置物との重なりを拒否し、名称の取消後も別の位置へ置ける', /** 駅と名称範囲の1基準セル初期配置を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const { doc } = setup();
  await load(page, doc);
  await openPlan(page);
  await page.getByRole('button', { name: '駅', exact: true }).click();
  await clickCell(page, 16, 20);
  await expect(page.locator('#toast')).toContainText('他の設置物・駅と重なる');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await clickCell(page, 24, 24);
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await clickCell(page, 28, 24);
  await dialog.getByLabel('名称', { exact: true }).fill('構内駅');
  await dialog.getByRole('button', { name: '確定', exact: true }).click();
  await expect(page.locator('#selection-info')).toContainText('駅：構内駅');
  const station = (await saved(page)).facilities[0].floorplan!.stations[0];
  expect(station.origin).toEqual(point(28, 24, 4));
  expect(station.cells).toHaveLength(16);

  await page.getByRole('button', { name: '名称範囲', exact: true }).click();
  await clickCell(page, 37, 25);
  await dialog.getByLabel('名称', { exact: true }).fill('駅前広場');
  await dialog.getByRole('button', { name: '確定', exact: true }).click();
  await expect(page.locator('#selection-info')).toContainText('名称範囲：駅前広場');
  const label = (await saved(page)).facilities[0].floorplan!.labels![0];
  expect(label.cells).toEqual(rectangle({ x: 36, y: 24 }, { x: 39, y: 27 }));
});

test('Shift設置は地形・名称範囲・施設が囲む内側を初期形状にする', /** 開放位置と3種類の設置結果を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = createDocument(24, 24);
  const interior = rectangle({ x: 9, y: 13 }, { x: 12, y: 15 });
  for (let x = 9; x <= 12; x++) doc.paint[`${x},12`] = 'road';
  for (let y = 13; y <= 15; y++) doc.paint[`8,${y}`] = 'forest';
  doc.labels.push({ id: 'border', name: '境界', fontSize: 12, label: point(13, 14, 4),
    cells: rectangle({ x: 13, y: 13 }, { x: 13, y: 15 }) });
  addFacility(doc, 2, 4);
  doc.paint['12,16'] = 'road';
  for (const name of ['名称範囲', '施設', '駅']) {
    await load(page, doc);
    await page.getByRole('button', { name, exact: true }).click();
    await clickCell(page, 9, 12, ['Shift']);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await clickCell(page, 10, 14, ['Shift']);
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('名称', { exact: true }).fill('囲いの内側');
    await dialog.getByRole('button', { name: '確定', exact: true }).click();
    const result = await saved(page);
    const cells = name === '名称範囲' ? result.labels.at(-1)!.cells : facilityCells(result.facilities.at(-1)!, result.division);
    expect(cells.sort()).toEqual([...interior].sort());
  }
});

test('地域のShift設置は地図の角までを初期形状にして一度で戻せる', /** 端に接する空白を3種類の配置で選ぶ。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = createDocument(16, 16);
  const corner = rectangle({ x: 0, y: 0 }, { x: 5, y: 3 });
  for (let x = 0; x < 6; x++) doc.paint[key(x, 4)] = 'road';
  for (let y = 0; y < 4; y++) doc.paint[key(6, y)] = 'forest';
  for (const name of ['名称範囲', '施設', '駅']) {
    await load(page, doc);
    await page.getByRole('button', { name, exact: true }).click();
    const canvas = page.locator('#map-canvas');
    /** 通常の1基準セルの外と、境界を越えた空白の赤成分を読む。@param なし @returns 内外の色 */
    async function colors(): Promise<number[]> {
      return canvas.evaluate(/** 予告の着色を比較する。@param node 表示面 @returns 赤成分 */ node => {
        const canvas = node as HTMLCanvasElement, ctx = canvas.getContext('2d')!, scale = canvas.width / canvas.clientWidth;
        return [5, 8].map(/** セル中央を調べる。@param x 列 @returns 赤成分 */ x => ctx.getImageData((32 + (x + .5) * 8) * scale, 52 * scale, 1, 1).data[0]);
      });
    }
    await canvas.hover({ position: { x: 52, y: 52 } });
    await expect.poll(colors).toEqual([255, 255]);
    await page.keyboard.down('Shift');
    await expect.poll(/** 右端まで予告が届くのを待つ。@param なし @returns 内側の赤成分 */ async () => (await colors())[0]).toBeLessThan(200);
    expect((await colors())[1]).toBe(255);
    await page.mouse.down();
    await page.mouse.up();
    await page.keyboard.up('Shift');
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('名称', { exact: true }).fill('角');
    await dialog.getByRole('button', { name: '確定', exact: true }).click();
    const result = await saved(page);
    const cells = name === '名称範囲' ? result.labels[0].cells : facilityCells(result.facilities[0], result.division);
    expect(cells.sort()).toEqual([...corner].sort());
    await page.getByRole('button', { name: '戻す', exact: true }).click();
    expect(await saved(page)).toEqual(doc);
  }
});

test('間取りのShift設置は床材で囲んだ範囲を駅と名称範囲に使う', /** 間取りでの初期形状と保存を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const { doc } = setup(), plan = doc.facilities[0].floorplan!;
  const interior = rectangle({ x: 34, y: 14 }, { x: 38, y: 15 });
  for (const at of rectangle({ x: 33, y: 13 }, { x: 39, y: 16 })) {
    if (!interior.includes(at)) plan.floors[at] = 'wood';
  }
  for (const name of ['名称範囲', '駅']) {
    await load(page, doc);
    await openPlan(page);
    await page.getByRole('button', { name, exact: true }).click();
    await clickCell(page, 35, 15, ['Shift']);
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('名称', { exact: true }).fill('囲まれた範囲');
    await dialog.getByRole('button', { name: '確定', exact: true }).click();
    const result = (await saved(page)).facilities[0].floorplan!;
    const cells = name === '名称範囲' ? result.labels!.at(-1)!.cells : facilityCells(result.stations.at(-1)!, result.division);
    expect(cells.sort()).toEqual([...interior].sort());
  }
});
