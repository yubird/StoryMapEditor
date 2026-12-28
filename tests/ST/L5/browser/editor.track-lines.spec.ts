/**
 * @file 地域と間取りの線路の連続描画、接続、履歴と保存後の復元を確認する。
 * @see [地域・間取りの線路編集](../../../../docs/specs/L5/editor.track-lines.md)
 */
import { downloadWork, openSavedWork, openFixture } from '../../../helpers/editor-workspace.ts';
import { saved as saveDocument, readSavedModel } from '../../../helpers/region-editor.ts';
import { pngPath } from '../../../helpers/evidence.ts';
/** 地域の線路の下書き全体を確定する。@param page 画面 @returns 完了 */
async function applyTracks(page:Page):Promise<void>{await page.locator('[data-action=tracks-apply]').click();}
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';
import { test, expect, type Page } from '@playwright/test';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { canvasPoint, enterFloorplan, selectFacility, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import type { MapDocument } from '../../../../src/models/map.ts';

/** セル中央をクリックする。@param page 画面 @param x 分割列 @param y 分割行 @param shift 選択するか @returns 完了 */
async function click(page: Page, x: number, y: number, shift = false): Promise<void> { const p = await canvasPoint(page, { x: (x + .5) / 4, y: (y + .5) / 4 }); await page.locator('#map-canvas').click({ position: p, modifiers: shift ? ['Shift'] : [] }); }
/** 保存結果を編集モデルへ戻す。@param page 画面 @returns 文書 */
async function saved(page: Page): Promise<MapDocument> {
  return test.step('線路データを保存して取得', /** 保存結果を待つ。@param なし @returns 文書 */ () => saveDocument(page));
}
/** 地域・間取りで共通の連続描画・分岐・伸縮・削除・再読込を確認する。@param page 画面 @param mode 編集モード @returns 完了 */
async function workflow(page: Page, mode: 'map' | 'plan'): Promise<void> {
  const doc = createDocument(32, 32), facility = addFacility(doc, 1, 1); facility.floorplan = createFloorplan(doc, facility, false);
  await page.goto('/'); await openFixture(page, doc, 'tracks.smepkg'); await enterRegionFromWorld(page);
  if (mode === 'plan') { await selectFacility(page, facility); await enterFloorplan(page); await page.locator('#stage').evaluate(/** 左上へ表示する。@param stage 領域 @returns なし */ (stage, margin) => stage.scrollTo(margin, margin), VIEW_MARGIN); }
  await page.getByRole('button', { name: '線路', exact: true }).click();
  await click(page, 12, 12); await click(page, 12, 12); await expect(page.locator('#toast')).toContainText('別の分割セル');
  await click(page, 28, 12); await click(page, 36, 20); await click(page, 48, 20); await page.keyboard.press('Enter');
  if(mode==='map')await applyTracks(page);
  let result = await saved(page), surface = mode === 'map' ? result : result.facilities[0].floorplan!; expect(surface.trackLines).toHaveLength(3);
  if(mode==='map')await page.locator('#map-tools [data-tool=track]').click();
  await click(page, 20, 12); await click(page, 20, 28); await page.keyboard.press('Enter');
  if(mode==='map')await applyTracks(page);
  result = await saved(page); surface = mode === 'map' ? result : result.facilities[0].floorplan!; expect(surface.trackLines).toHaveLength(4); expect(surface.trackLines![3].startConnection).toEqual({ trackId: surface.trackLines![0].id });
  if(mode==='map')await page.locator('#map-tools [data-tool=track]').click();
  await click(page, 14, 12); await click(page, 24, 12); await expect(page.locator('#toast')).toContainText('重ね'); await page.keyboard.press('Escape');
  await click(page, 24, 12, true); await expect(page.locator('#selection-info')).toHaveText('線路');
  const from = await canvasPoint(page, { x: 28.5 / 4, y: 12.5 / 4 }), to = await canvasPoint(page, { x: 30.5 / 4, y: 12.5 / 4 }), box = (await page.locator('#map-canvas').boundingBox())!;
  await page.mouse.move(box.x + from.x, box.y + from.y); await page.mouse.down(); await page.mouse.move(box.x + to.x, box.y + to.y, { steps: 5 }); await page.mouse.up();
  if(mode==='map')await applyTracks(page);
  result = await saved(page); surface = mode === 'map' ? result : result.facilities[0].floorplan!; expect(surface.trackLines![0].end).toEqual({ X: 7, Y: 3, SX: 2, SY: 0 });
  if(mode==='map')await page.locator('#map-tools [data-tool=track]').click();
  await click(page, 24, 12, true); await page.keyboard.press('Delete');if(mode==='map')await applyTracks(page); await page.getByRole('button', { name: '戻す', exact: true }).click();
  const savedWork = await test.step('再読込する線路の作品を保存', /** 保存結果を渡す。@param なし @returns 作品のバイト列 */ () => downloadWork(page));
  result = await readSavedModel(savedWork); surface = mode === 'map' ? result : result.facilities[0].floorplan!; expect(surface.trackLines).toHaveLength(4);
  await page.screenshot({ path: pngPath(`track-lines-${mode}.png`) });
  await openSavedWork(page, savedWork, 'roundtrip.smepkg');
  await enterRegionFromWorld(page);
  const restored = await saved(page); expect(restored.trackLines).toEqual(result.trackLines); expect(restored.facilities[0].floorplan!.trackLines).toEqual(result.facilities[0].floorplan!.trackLines);
}
test('地域で線路を連続描画・分岐・伸縮・削除Undo・保存往復', /** 地域の操作を検証する。@param fixture 画面 @returns 完了 */ async ({ page }) => workflow(page, 'map'));
test('間取りで線路を連続描画・分岐・伸縮・削除Undo・保存往復', /** 間取りの操作を検証する。@param fixture 画面 @returns 完了 */ async ({ page }) => workflow(page, 'plan'));

/** 駅の辺中央への接続と、駅削除後の中央への復帰を確認する。@param page 画面 @param mode モード @returns 完了 */
async function stationConnection(page: Page, mode: 'map' | 'plan'): Promise<void> {
  const doc = createDocument(32, 32), facility = addFacility(doc, 1, 1); facility.floorplan = createFloorplan(doc, facility, false);
  const plan = facility.floorplan, station = mode === 'map' ? addFacility(doc, 8, 8, 'station') : addFacility({ ...plan, facilities: plan.stations }, 8, 8, 'station', 'floorplan');
  await page.goto('/'); await openFixture(page, doc, 'station.smepkg'); await enterRegionFromWorld(page);
  if (mode === 'plan') { await selectFacility(page, facility); await enterFloorplan(page); await page.locator('#stage').evaluate(/** 左上を表示する。@param stage 領域 @returns なし */ (stage, margin) => stage.scrollTo(margin, margin), VIEW_MARGIN); }
  await page.getByRole('button', { name: '線路', exact: true }).click(); await click(page, 20, 33);
  const edge = await canvasPoint(page, { x: 32 / 4, y: 33.5 / 4 }); await page.locator('#map-canvas').click({ position: edge }); await page.keyboard.press('Enter');
  if(mode==='map')await applyTracks(page);
  let result = await saved(page), surface = mode === 'map' ? result : result.facilities[0].floorplan!;
  expect(surface.trackLines![0].endConnection).toEqual({ stationId: station.id });
  await page.getByRole('button', { name: '選択', exact: true }).click(); await click(page, 34, 34); await page.keyboard.press('Delete');
  result = await saved(page); surface = mode === 'map' ? result : result.facilities[0].floorplan!; expect(surface.trackLines![0].endConnection).toBeUndefined();
}
test('地域の駅外周へ接続し駅削除で接続を解除する', /** 地域の駅接続を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => stationConnection(page, 'map'));
test('間取りの駅外周へ接続し駅削除で接続を解除する', /** 間取りの駅接続を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => stationConnection(page, 'plan'));

/** 地域の施設へ接続し、保存・再読込で参照を保持する。@param fixture 画面 @returns 完了 */
async function facilityConnection({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(32, 32), facility = addFacility(doc, 8, 8);
  await page.goto('/'); await openFixture(page, doc, 'facility.smepkg'); await enterRegionFromWorld(page);
  await page.getByRole('button', { name: '線路', exact: true }).click(); await click(page, 20, 33);
  const edge = await canvasPoint(page, { x: 32 / 4, y: 33.5 / 4 }); await page.locator('#map-canvas').click({ position: edge }); await page.keyboard.press('Enter');
  await applyTracks(page);
  const savedWork = await test.step('再読込する線路の作品を保存', /** 保存結果を渡す。@param なし @returns 作品のバイト列 */ () => downloadWork(page));
  const result = await readSavedModel(savedWork); expect(result.trackLines![0].endConnection).toEqual({ facilityId: facility.id });
  await openSavedWork(page, savedWork, 'facility-roundtrip.smepkg');
  await enterRegionFromWorld(page);
  expect((await saved(page)).trackLines).toEqual(result.trackLines);
}
test('地域の施設外周へ線路を接続し保存・再読込する', facilityConnection);

/** 施設配置の制約と、線路に重なる地形編集・線路消去の履歴を確認する。@param fixture 画面 @returns 完了 */
async function placeAndPaintNearTracks({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(32, 32);
  addFacility(doc, 11, 8, 'station');
  doc.trackLines = [{ id: 'approach', start: { X: 5, Y: 8, SX: 0, SY: 1 }, end: { X: 7, Y: 8, SX: 3, SY: 1 } }];
  await page.goto('/');
  await openFixture(page, doc, 'placement.smepkg');
  await enterRegionFromWorld(page);

  const undo = page.getByRole('button', { name: '戻す', exact: true });
  await page.getByRole('button', { name: '施設', exact: true }).click();
  await click(page, 24, 33);
  await expect(page.locator('#toast')).toContainText('線路は施設・駅の内部');
  await click(page, 44, 34);
  await expect(page.locator('#toast')).toContainText('駅が他の施設と重なる');
  await expect(undo).toBeDisabled();
  await click(page, 32, 34); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  const placed = await saved(page);
  expect(placed.facilities).toHaveLength(2);
  expect(placed.trackLines![0].endConnection).toEqual({ facilityId: placed.facilities[1].id });

  await page.getByRole('button', { name: '森林・林', exact: true }).click();
  await page.locator('#brush-size').fill('1');
  await click(page, 24, 33);
  const painted = await saved(page);
  expect(painted.paint['24,33']).toBe('forest');
  expect(painted.trackLines).toEqual(placed.trackLines);
  await undo.click();
  const unpainted = await saved(page);
  expect(unpainted.paint['24,33']).toBeUndefined();
  expect(unpainted.trackLines).toEqual(placed.trackLines);

  await page.getByRole('button', { name: '消しゴム', exact: true }).click();
  await expect(page.locator('[data-erase-target=tracks]')).toHaveCount(0);
  await click(page, 24, 33);
  expect((await saved(page)).trackLines).toEqual(placed.trackLines);
  await page.locator('#map-tools [data-tool=track]').click();
  await click(page,24,33,true);await page.keyboard.press('Delete');await applyTracks(page);
  expect((await saved(page)).trackLines).toEqual([]);
  await undo.click();
  expect((await saved(page)).trackLines).toEqual(placed.trackLines);
}
test('地域の新規施設は駅・線路への重なりを拒否し、地形の塗りや線路消去を個別に戻せる', placeAndPaintNearTracks);

/** Enterの一括確定と右クリック・Escapeによる作成中の全区間取消を確認する。@param page 画面 @param mode モード @returns 完了 */
async function rightClickCancel(page: Page, mode: 'map' | 'plan'): Promise<void> {
  const doc = createDocument(32, 32), facility = addFacility(doc, 1, 1); facility.floorplan = createFloorplan(doc, facility, false);
  await page.goto('/'); await openFixture(page, doc, 'cancel.smepkg'); await enterRegionFromWorld(page);
  if (mode === 'plan') { await selectFacility(page, facility); await enterFloorplan(page); await page.locator('#stage').evaluate(/** 左上を表示する。@param stage 領域 @returns なし */ (stage, margin) => stage.scrollTo(margin, margin), VIEW_MARGIN); }
  const tool = page.getByRole('button', { name: '線路', exact: true }); await tool.click();
  await click(page, 12, 12); await cancelAt(20, 20);
  await click(page, 12, 24); await click(page, 28, 24); await page.keyboard.press('Enter');
  await click(page, 12, 36); await click(page, 20, 36); await click(page, 28, 40); await cancelAt(36, 44);
  await click(page, 40, 40); await click(page, 48, 44); await page.keyboard.press('Escape'); await expect(page.locator(mode === 'map' ? '#map-tools [data-tool=track]' : '#plan-tools [data-plan-tool=track]')).toHaveClass(/active/);
  if(mode==='map')await applyTracks(page);else await page.keyboard.press('Escape'); await expect(page.getByRole('button', { name: '選択', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await tool.click();
  await click(page, 40, 32); await click(page, 48, 32); await click(page, 52, 36); await page.keyboard.press('Enter');
  if(mode==='map')await applyTracks(page);
  let result = await saved(page), surface = mode === 'map' ? result : result.facilities[0].floorplan!;
  expect(surface.trackLines).toHaveLength(3); expect(surface.trackLines![0].start).toEqual({ X: 3, Y: 6, SX: 0, SY: 0 }); expect(surface.trackLines![1].start).toEqual({ X: 10, Y: 8, SX: 0, SY: 0 });
  await page.getByRole('button', { name: '戻す', exact: true }).click(); result = await saved(page); surface = mode === 'map' ? result : result.facilities[0].floorplan!; expect(surface.trackLines).toHaveLength(1);
  /** 仮線の終点へ移動して右クリックする。@param x 分割列 @param y 分割行 @returns 完了 */
  async function cancelAt(x: number, y: number): Promise<void> { const at = await canvasPoint(page, { x: (x + .5) / 4, y: (y + .5) / 4 }); await page.locator('#map-canvas').hover({ position: at }); await page.locator('#map-canvas').click({ position: at, button: 'right' }); await expect(page.locator('#context')).toBeHidden(); await expect(page.locator(mode === 'map' ? '#map-tools [data-tool=track]' : '#plan-tools [data-plan-tool=track]')).toHaveClass(/active/); }
}
test('地域の線路をEnterで一括確定し右クリック・Escapeで作成中の全区間を取消', /** 地域の確定と取消を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => rightClickCancel(page, 'map'));
test('間取りの線路をEnterで一括確定し右クリック・Escapeで作成中の全区間を取消', /** 間取りの確定と取消を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => rightClickCancel(page, 'plan'));

/** 駅内部への作成・貫通・伸縮と、駅を既存線路へ重ねる移動を拒否する。@param page 画面 @param mode モード @returns 完了 */
async function stationRestrictions(page: Page, mode: 'map' | 'plan'): Promise<void> {
  const doc = createDocument(32, 32), facility = addFacility(doc, 1, 1); facility.floorplan = createFloorplan(doc, facility, false);
  const plan = facility.floorplan, station = mode === 'map' ? addFacility(doc, 8, 8, 'station') : addFacility({ ...plan, facilities: plan.stations }, 8, 8, 'station', 'floorplan');
  await page.goto('/'); await openFixture(page, doc, 'station-limits.smepkg'); await enterRegionFromWorld(page);
  if (mode === 'plan') { await selectFacility(page, facility); await enterFloorplan(page); await page.locator('#stage').evaluate(/** 左上を表示する。@param stage 領域 @param margin 余白 @returns なし */ (stage, margin) => stage.scrollTo(margin, margin), VIEW_MARGIN); }
  await page.getByRole('button', { name: '線路', exact: true }).click();
  for (const [start, end] of [[[20, 33], [34, 33]], [[20, 33], [40, 33]], [[34, 33], [20, 33]]] as const) {
    await click(page, start[0], start[1]); await click(page, end[0], end[1]); await expect(page.locator('#toast')).toContainText('駅'); await page.keyboard.press('Escape');
  }
  let result = await saved(page), surface = mode === 'map' ? result : result.facilities[0].floorplan!; expect(surface.trackLines).toHaveLength(0);
  await click(page, 20, 33); const edge = await canvasPoint(page, { x: 32 / 4, y: 33.5 / 4 }); await page.locator('#map-canvas').click({ position: edge }); await page.keyboard.press('Enter');
  if(mode==='map')await applyTracks(page);
  result = await saved(page); surface = mode === 'map' ? result : result.facilities[0].floorplan!; const connected = structuredClone(surface.trackLines![0]); expect(connected.endConnection).toEqual({ stationId: station.id });
  if(mode==='map')await page.locator('#map-tools [data-tool=track]').click();
  await click(page, 24, 33, true); await drag({ x: 32, y: 33.5 }, { x: 34.5, y: 33.5 }); await expect(page.locator('#toast')).toContainText('駅');
  result = await saved(page); surface = mode === 'map' ? result : result.facilities[0].floorplan!; expect(surface.trackLines![0]).toEqual(connected);
  await page.getByRole('button', { name: '選択', exact: true }).click(); await drag({ x: 34.5, y: 32.5 }, { x: 26.5, y: 32.5 }); await expect(page.locator('#toast')).toContainText('駅');
  result = await saved(page); expect(mode === 'map' ? result.facilities[1].origin : result.facilities[0].floorplan!.stations[0].origin).toEqual(station.origin);
  /** 分割セル座標で2点間をドラッグする。@param from 始点 @param to 終点 @returns 完了 */
  async function drag(from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> { const box = (await page.locator('#map-canvas').boundingBox())!, a = await canvasPoint(page, { x: from.x / 4, y: from.y / 4 }), b = await canvasPoint(page, { x: to.x / 4, y: to.y / 4 }); await page.mouse.move(box.x + a.x, box.y + a.y); await page.mouse.down(); await page.mouse.move(box.x + b.x, box.y + b.y, { steps: 8 }); await page.mouse.up(); }
}
test('地域の駅内部への線路作成・貫通・伸縮と駅の重ね移動を拒否', /** 地域の駅制約を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => stationRestrictions(page, 'map'));
test('間取りの駅内部への線路作成・貫通・伸縮と駅の重ね移動を拒否', /** 間取りの駅制約を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => stationRestrictions(page, 'plan'));

/** 隣接中の駅を動かしても接続を維持し、Undoで復元する。@param page 画面 @param mode モード @returns 完了 */
async function movedStationDisconnect(page: Page, mode: 'map' | 'plan'): Promise<void> {
  const doc = createDocument(32, 32), facility = addFacility(doc, 1, 1); facility.floorplan = createFloorplan(doc, facility, false);
  const plan = facility.floorplan, station = mode === 'map' ? addFacility(doc, 8, 8, 'station') : addFacility({ ...plan, facilities: plan.stations }, 8, 8, 'station', 'floorplan');
  await page.goto('/'); await openFixture(page, doc, 'station-move.smepkg'); await enterRegionFromWorld(page);
  if (mode === 'plan') { await selectFacility(page, facility); await enterFloorplan(page); await page.locator('#stage').evaluate(/** 左上を表示する。@param stage 領域 @param margin 余白 @returns なし */ (stage, margin) => stage.scrollTo(margin, margin), VIEW_MARGIN); }
  await page.getByRole('button', { name: '線路', exact: true }).click(); await click(page, 20, 33); await click(page, 31, 33); await page.keyboard.press('Enter');
  if(mode==='map')await applyTracks(page);
  let result = await saved(page), surface = mode === 'map' ? result : result.facilities[0].floorplan!;
  expect(surface.trackLines![0].end).toEqual({ X: 7, Y: 8, SX: 3, SY: 1 }); expect(surface.trackLines![0].endConnection).toEqual({ stationId: station.id });
  await page.getByRole('button', { name: '選択', exact: true }).click();
  const box = (await page.locator('#map-canvas').boundingBox())!, from = await canvasPoint(page, { x: 34.5 / 4, y: 32.5 / 4 }), to = await canvasPoint(page, { x: 34.5 / 4, y: 33.5 / 4 });
  await page.mouse.move(box.x + from.x, box.y + from.y); await page.mouse.down(); await page.mouse.move(box.x + to.x, box.y + to.y, { steps: 8 }); await page.mouse.up();
  result = await saved(page); surface = mode === 'map' ? result : result.facilities[0].floorplan!;
  expect(mode === 'map' ? result.facilities[1].origin : result.facilities[0].floorplan!.stations[0].origin).toEqual({ X: 8, Y: 8, SX: 0, SY: 1 });
  expect(surface.trackLines![0].endConnection).toEqual({ stationId: station.id });
  await page.getByRole('button', { name: '戻す', exact: true }).click(); result = await saved(page); surface = mode === 'map' ? result : result.facilities[0].floorplan!; expect(surface.trackLines![0].endConnection).toEqual({ stationId: station.id });
}
test('地域の駅を隣接状態で動かしても接続を維持しUndoで復元', /** 地域の駅移動を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => movedStationDisconnect(page, 'map'));
test('間取りの駅を隣接状態で動かしても接続を維持しUndoで復元', /** 間取りの駅移動を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => movedStationDisconnect(page, 'plan'));

/** 駅を線路端点へ近づける・離す操作で接続とUndoを確認する。@param page 画面 @param mode モード @param operation 移動または形状編集 @returns 完了 */
async function stationApproach(page: Page, mode: 'map' | 'plan', operation: 'move' | 'shape'): Promise<void> {
  const doc = createDocument(32, 32), facility = addFacility(doc, 1, 1); facility.floorplan = createFloorplan(doc, facility, false);
  const plan = facility.floorplan, station = mode === 'map' ? addFacility(doc, operation === 'move' ? 9 : 8, 8, 'station') : addFacility({ ...plan, facilities: plan.stations }, operation === 'move' ? 9 : 8, 8, 'station', 'floorplan');
  if (operation === 'shape') { station.origin.SX = 1; station.label.SX += 1; }
  const surface = mode === 'map' ? doc : plan; surface.trackLines = [{ id: 'approach', start: { X: 5, Y: 8, SX: 0, SY: 1 }, end: { X: 7, Y: 8, SX: 3, SY: 1 } }];
  await page.goto('/'); await openFixture(page, doc, 'approach.smepkg'); await enterRegionFromWorld(page);
  if (mode === 'plan') { await selectFacility(page, facility); await enterFloorplan(page); await page.locator('#stage').evaluate(/** 左上を表示する。@param stage 領域 @param margin 余白 @returns なし */ (stage, margin) => stage.scrollTo(margin, margin), VIEW_MARGIN); }
  await page.getByRole('button', { name: '選択', exact: true }).click();
  if (operation === 'move') await drag(38.5, 32.5, 34.5, 32.5);
  else {
    await click(page, 35, 32); await page.getByRole('button', { name: '形状を変更', exact: true }).click(); await page.locator('#brush-size').fill('1'); await click(page, 32, 33); await page.getByRole('button', { name: '形状を確定', exact: true }).click();
  }
  let result = await saved(page), actual = mode === 'map' ? result : result.facilities[0].floorplan!;
  expect(actual.trackLines![0].endConnection).toEqual({ stationId: station.id });
  await page.getByRole('button', { name: '戻す', exact: true }).click(); result = await saved(page); actual = mode === 'map' ? result : result.facilities[0].floorplan!; expect(actual.trackLines![0].endConnection).toBeUndefined();
  await page.getByRole('button', { name: 'やり直す', exact: true }).click(); result = await saved(page); actual = mode === 'map' ? result : result.facilities[0].floorplan!; expect(actual.trackLines![0].endConnection).toEqual({ stationId: station.id });
  if (operation === 'move') await drag(34.5, 32.5, 38.5, 32.5);
  else { await click(page, 35, 32); await page.getByRole('button', { name: '形状を変更', exact: true }).click(); await page.locator('#brush-size').fill('1'); await page.getByRole('group', { name: '形状変更パレット' }).getByRole('button', { name: '消しゴム', exact: true }).click(); await click(page, 32, 33); await page.getByRole('button', { name: '形状を確定', exact: true }).click(); }
  result = await saved(page); actual = mode === 'map' ? result : result.facilities[0].floorplan!; expect(actual.trackLines![0].endConnection).toBeUndefined();
  /** 分割セル座標で駅をドラッグする。@param x1 始点X @param y1 始点Y @param x2 終点X @param y2 終点Y @returns 完了 */
  async function drag(x1: number, y1: number, x2: number, y2: number): Promise<void> { const box = (await page.locator('#map-canvas').boundingBox())!, a = await canvasPoint(page, { x: x1 / 4, y: y1 / 4 }), b = await canvasPoint(page, { x: x2 / 4, y: y2 / 4 }); await page.mouse.move(box.x + a.x, box.y + a.y); await page.mouse.down(); await page.mouse.move(box.x + b.x, box.y + b.y, { steps: 8 }); await page.mouse.up(); }
}
test('地域で駅を移動して線路に近づけると接続しUndo・Redoに対応', /** 地域の駅移動を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => stationApproach(page, 'map', 'move'));
test('間取りで駅を移動して線路に近づけると接続しUndo・Redoに対応', /** 間取りの駅移動を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => stationApproach(page, 'plan', 'move'));
test('地域で駅の形を広げて線路に近づけると接続しUndo・Redoに対応', /** 地域の駅形状を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => stationApproach(page, 'map', 'shape'));
test('間取りで駅の形を広げて線路に近づけると接続しUndo・Redoに対応', /** 間取りの駅形状を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => stationApproach(page, 'plan', 'shape'));
