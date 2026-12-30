/**
 * @file 地形と床材の塗りつぶしで、予告・確定・取消と作図の再開が一致することを確認する。
 * @see [ブラシの塗りつぶしと名前付きパレット](../../../../docs/specs/L5/editor.brush-fill-and-palettes.md)
 */
import { savedProject, load } from '../../../helpers/editor-workspace.ts';
import { enterFloorplan, selectFacility, resetStage } from '../../../helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { parseMapModel } from '../../../../src/features/persistence/map-reader.ts';
import { key, rectangle } from '../../../../src/utils/grid.ts';
import { clickCell } from '../../../helpers/region-editor.ts';

/** 地域と間取りの塗りつぶし・未閉塞拒否・Undoを確認する。@param fixture 画面 @returns 完了 */
async function fills({ page }: { page: Page }): Promise<void> {
  for (const mode of ['map', 'terrain', 'floor'] as const) {
    const floor = mode !== 'map';
    const doc = createDocument(16, 16), facility = addFacility(doc, 2, 2); facility.floorplan = createFloorplan(doc, facility, false); const view = floor ? facility.floorplan : doc;
    for (let i = 20; i <= 28; i++) { view.paint[key(i, 20)] = 'forest'; view.paint[key(i, 28)] = 'forest'; view.paint[key(20, i)] = 'forest'; view.paint[key(28, i)] = 'forest'; } view.paint['24,24'] = 'water';
    if (mode === 'floor') { facility.floorplan.entrances = []; facility.floorplan.site = rectangle({ x: 0, y: 0 }, { x: 47, y: 47 }); for (const value of Object.keys(view.paint)) if (value !== '24,24') facility.floorplan.floors[value as `${number},${number}`] = 'wood'; view.paint = {}; }
    await load(page, doc); if (floor) { await selectFacility(page, facility); await enterFloorplan(page); }
    const forest = page.getByRole('button', { name: mode === 'floor' ? '板張り' : '森林', exact: true }); await forest.hover(); await page.mouse.down(); await expect(page.getByRole('menu', { name: 'ブラシの描き方' })).toBeVisible(); await page.mouse.up(); await page.getByRole('menuitemradio', { name: '塗りつぶし' }).click(); await resetStage(page);
    await clickCell(page, mode === 'terrain' ? 23 : 24, mode === 'terrain' ? 23 : 24); const result = parseMapModel(JSON.stringify(await savedProject(page))), paint = mode === 'floor' ? result.facilities[0].floorplan!.floors : floor ? result.facilities[0].floorplan!.paint : result.paint; expect(Object.keys(paint)).toHaveLength(floor ? 81 : 33); expect(paint['24,24']).toBe(mode === 'floor' ? 'wood' : mode === 'terrain' ? 'water' : 'forest'); expect(paint['23,23']).toBe(mode === 'floor' ? 'wood' : floor ? 'forest' : undefined);
    await clickCell(page, 40, 40);
    if (floor) {
      await expect(page.locator('#toast')).toContainText('閉じた範囲');
    } else {
      const outer = parseMapModel(JSON.stringify(await savedProject(page))).paint;
      expect(outer['0,0']).toBe('forest');
      expect(outer['63,63']).toBe('forest');
      expect(outer['8,8']).toBeUndefined();
      expect(outer['23,23']).toBeUndefined();
      await page.getByRole('button', { name: '戻す', exact: true }).click();
    }
    expect(parseMapModel(JSON.stringify(await savedProject(page)))).toEqual(result);
    await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(parseMapModel(JSON.stringify(await savedProject(page)))).toEqual(doc);
    await page.getByRole('button', { name: 'やり直す', exact: true }).click(); expect(parseMapModel(JSON.stringify(await savedProject(page)))).toEqual(result);
  }
}
test('地域の地形の置換と端までの塗りつぶし、間取りの開放拒否とUndo／Redo', fills);

test('通常とShiftの塗りつぶしはクリック前に内側だけを表示し、元の描き方を保持する', /** 描き方ごとの候補・適用範囲・Undoを確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = createDocument(16, 16);
  for (let i = 8; i <= 12; i++) {
    doc.paint[key(i, 8)] = doc.paint[key(i, 12)] = 'road';
    doc.paint[key(8, i)] = doc.paint[key(12, i)] = 'road';
  }
  await load(page, doc);
  await resetStage(page);
  const canvas = page.locator('#map-canvas'), forest = page.getByRole('button', { name: '森林', exact: true });
  /** 内側の別セルと囲いの外の中心色を読む。@param なし @returns 内外の画素 */
  async function colors(): Promise<number[]> {
    return canvas.evaluate(/** 表示倍率に合わせて画素を取得する。@param node キャンバス @returns 緑成分 */ node => {
      const canvas = node as HTMLCanvasElement, ctx = canvas.getContext('2d')!, scale = canvas.width / canvas.clientWidth;
      return [11, 14].map(/** 分割セル中央を読む。@param col 列 @returns 緑成分 */ col =>
        ctx.getImageData((32 + (col + .5) * 8) * scale, 116 * scale, 1, 1).data[1]);
    });
  }
  // スクロール後に内外の空白セルが同じ下地色で描かれるのを待つ。
  await expect.poll(colors).toEqual([254, 254]);
  const blank = await colors();
  for (const mode of ['フリー', '直線', 'ペン曲線', '矩形', '塗りつぶし']) {
    await forest.press('ArrowDown');
    await page.getByRole('menuitemradio', { name: mode, exact: true }).click();
    await canvas.hover({ position: { x: 116, y: 116 } });
    if (mode !== '塗りつぶし') {
      await expect.poll(colors).toEqual(blank);
      await page.keyboard.down('Shift');
    }
    await expect.poll(colors).not.toEqual(blank);
    expect((await colors())[1]).toBe(blank[1]);
    if (mode !== '塗りつぶし') {
      await page.keyboard.up('Shift');
      await expect.poll(colors).toEqual(blank);
      await page.keyboard.down('Shift');
    }
    await page.mouse.down();
    await page.mouse.up();
    await page.keyboard.up('Shift');
    const result = parseMapModel(JSON.stringify(await savedProject(page)));
    const expected = { ...doc.paint };
    for (const at of rectangle({ x: 9, y: 9 }, { x: 11, y: 11 })) expected[at] = 'forest';
    expect(result.paint).toEqual(expected);
    await page.getByRole('button', { name: '戻す', exact: true }).click();
    expect(parseMapModel(JSON.stringify(await savedProject(page))).paint).toEqual(doc.paint);
    await forest.press('ArrowDown');
    await expect(page.getByRole('menuitemradio', { name: mode, exact: true })).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');
  }
});

test('直線の始点とペンの未確定パスはShift塗りつぶし後に続けられる', /** 塗りつぶしと作図を別々に確定しUndoできることを確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = createDocument(16, 16);
  for (let i = 8; i <= 12; i++) {
    doc.paint[key(i, 8)] = doc.paint[key(i, 12)] = 'road';
    doc.paint[key(8, i)] = doc.paint[key(12, i)] = 'road';
  }
  for (const mode of ['直線', 'ペン曲線']) {
    await load(page, doc);
    await resetStage(page);
    await page.getByRole('button', { name: '森林', exact: true }).press('ArrowDown');
    await page.getByRole('menuitemradio', { name: mode, exact: true }).click();
    await page.locator('#brush-size').fill('1');
    await clickCell(page, 3, 4);
    await clickCell(page, 10, 10, ['Shift']);
    await clickCell(page, 6, 4);
    if (mode === 'ペン曲線') await page.keyboard.press('Enter');
    const both = parseMapModel(JSON.stringify(await savedProject(page)));
    expect(both.paint['4,4']).toBe('forest');
    expect(both.paint['10,10']).toBe('forest');
    await page.getByRole('button', { name: '戻す', exact: true }).click();
    const filled = parseMapModel(JSON.stringify(await savedProject(page)));
    expect(filled.paint['4,4']).toBeUndefined();
    expect(filled.paint['10,10']).toBe('forest');
  }
});
