/**
 * @file 図面の座標変換、施設選択と地域・間取り・階の移動を補助する。
 * @see [fixtureと補助処理](../../docs/test-and-specification.md#fixtureと補助処理)
 */
import { dropdownFor } from './dropdown.ts';
import { expect, type Page } from '@playwright/test';
import type { Cell, Facility, MapDocument } from '../../src/models/map.ts';
import { cell, position } from '../../src/utils/grid.ts';
import { CANVAS_METRICS, canvasOrigin, cellPixels } from '../../src/features/canvas/metrics.ts';
import { VIEW_MARGIN } from '../../src/features/canvas/viewport.ts';

/** パンくずの一覧から階を選ぶ。@param page 画面 @param level 選ぶ階 @returns 完了 */
export async function switchFloor(page: Page, level: string): Promise<void> {
  await page.locator('.level-breadcrumb [slot=trigger]').click();
  await page.locator('#floor-levels').getByRole('menuitem', { name: level, exact: true }).click();
  await expect(page.locator('.level-breadcrumb [slot=trigger]')).toHaveText(level);
  await expect(page.locator('#floor-levels').getByRole('menu')).toBeHidden();
}

/** 現在の倍率とスクロールを考慮したキャンバス内位置を返す。@param page 画面 @param at 基準セル座標 @returns CSS画素の位置 */
export async function canvasPoint(page: Page, at: Cell): Promise<Cell> {
  const zoom = Number((await page.locator('#zoom').locator('input').inputValue()).replace('%', '')) / 100;
  const scroll = await page.locator('#stage').evaluate(
    /** スクロール位置を読む。@param stage 表示領域 @returns 位置 */
    stage => ({ x: stage.scrollLeft, y: stage.scrollTop })
  ), origin = canvasOrigin(scroll), scale = cellPixels(zoom);
  return { x: origin.x + at.x * scale, y: origin.y + at.y * scale };
}
/** 対象を選択ツールの右クリックで選び、画面位置を維持する。@param page 画面 @param at 対象の基準セル座標 @returns 完了 */
export async function selectCanvasAt(page: Page, at: Cell): Promise<void> {
  const stage = page.locator('#stage'), scroll = await stage.evaluate(
    /** 元の表示位置を保持する。@param element 表示領域 @returns 位置 */
    element => ({ x: element.scrollLeft, y: element.scrollTop })
  ), zoom = Number((await page.locator('#zoom').locator('input').inputValue()).replace('%', '')) / 100;
  await stage.evaluate(
    /** 対象を表示中央へ移す。@param element 表示領域 @param target 対象と倍率 @returns なし */
    (element, target) => element.scrollTo(target.inset + target.x * target.scale - element.clientWidth / 2, target.inset + target.y * target.scale - element.clientHeight / 2),
    { x: at.x, y: at.y, scale: cellPixels(zoom), inset: CANVAS_METRICS.viewMarginPx + CANVAS_METRICS.rulerPx }
  );
  const point = await canvasPoint(page, at); await page.locator('#map-canvas').click({ position: point, button: 'right' });
  await page.locator('#zoom').click();
  await stage.evaluate(
    /** 選択を維持して表示を戻す。@param element 表示領域 @param original 元の位置 @returns なし */
    (element, original) => element.scrollTo(original.x, original.y), scroll
  );
}
/** 地域マップの施設または駅を実形状の内側で選択する。@param page 画面 @param facility 対象 @param division 分割数 @returns 完了 */
export async function selectFacility(page: Page, facility: Facility, division = 4): Promise<void> {
  const origin = position(facility.origin, division), local = cell(facility.cells[0]);
  await selectCanvasAt(page, { x: (origin.x + local.x + .5) / division, y: (origin.y + local.y + .5) / division });
  await expect(page.locator('#selection-actions').locator('[data-action=object-name]')).toBeVisible();
}
/** 選択済み施設の間取りへ入り、履歴破棄の確認があれば承認する。@param page 画面 @returns 完了 */
export async function enterFloorplan(page: Page): Promise<void> {
  await requestFloorplan(page); await expect(page.locator('#plan-tools')).toBeVisible();
}
/** 地域へ戻り、履歴破棄の確認があれば承認する。@param page 画面 @returns 完了 */
export async function returnToMap(page: Page): Promise<void> {
  await page.locator('[data-action=map-back]').click(); await finishModeChange(page, '#map-tools');
}
/** 切替先か確認ダイアログを待ってモード切替を完了する。@param page 画面 @param target 切替先のツール @returns 完了 */
async function finishModeChange(page: Page, target: string): Promise<void> {
  const confirmation = page.getByRole('button', { name: '履歴を破棄して切り替える', exact: true });
  await expect.poll(
    /** 切替完了か確認待ちを調べる。@param なし @returns 次へ進めるか */
    async () => await page.locator(target).isVisible() || await confirmation.isVisible()
  ).toBe(true);
  if (await confirmation.isVisible()) await confirmation.click();
  await expect(page.locator(target)).toBeVisible();
}

/** 間取りの編集を要求し、モード変更確認を経て既存間取りまたは初回作成画面を開く。@param page 画面 @returns 完了 */
export async function requestFloorplan(page: Page): Promise<void> {
  await page.locator('#selection-actions').getByRole('button', { name: '間取りを編集', exact: true }).click();
  const confirmation = page.getByRole('button', { name: '履歴を破棄して切り替える', exact: true }), inherit = page.getByRole('dialog').locator('select[name=inherit]'), creation = dropdownFor(inherit).or(inherit).filter({ visible: true });
  await expect.poll(
    /** 切替先または確認・作成画面を待つ。@param なし @returns 開いたか */
    async () => await page.locator('#plan-tools').isVisible() || await confirmation.isVisible() || await creation.isVisible()
  ).toBe(true);
  if (await confirmation.isVisible()) await confirmation.click();
  await expect.poll(
    /** モード確認後の画面を待つ。@param なし @returns 切替先か作成画面か */
    async () => await page.locator('#plan-tools').isVisible() || await creation.isVisible()
  ).toBe(true);
}

/** 作品を開いた後のワールド画面から対象地域へ入る。@param page 画面 @returns 完了 */
export async function enterRegionFromWorld(page: Page): Promise<void> {
  const canvas = page.getByLabel('ワールド表示キャンバス');
  await expect(canvas).toBeVisible();
  const offset = VIEW_MARGIN, stage = page.locator('.world-stage'); await stage.evaluate(/** 試験用地域ポイントを表示範囲に戻す。@param element 表示領域 @param margin スクロール位置 @returns なし */ (element, margin) => element.scrollTo(margin, margin), offset);
  await expect.poll(/** ワールドのスクロール位置を確認する。@param なし @returns 左上位置 */ () => stage.evaluate(/** 左上位置を読む。@param element 表示領域 @returns 座標 */ element => [element.scrollLeft, element.scrollTop])).toEqual([offset, offset]);
  const box = (await canvas.boundingBox())!;
  const zoom = Number((await page.locator('.world-zoom').locator('input').inputValue()).replace('%', '')) / 100, scale = 16 * zoom;
  await page.mouse.click(box.x + CANVAS_METRICS.rulerPx + VIEW_MARGIN - offset + 2.5 * scale, box.y + CANVAS_METRICS.rulerPx + VIEW_MARGIN - offset + 2.5 * scale);
  const openBtn = page.getByRole('button', { name: '地域を編集', exact: true });
  await expect(openBtn).toBeEnabled({ timeout: 30000 });
  await openBtn.click();
  await expect(page.locator('#map-canvas')).toBeVisible({ timeout: 30000 });
}

/** 開いた作品の最初の地域に入り、文書の先頭施設を選択して間取りに入る。
 * @param page 画面
 * @param doc 施設の位置と分割数を参照する文書
 * @returns 間取りへの入場完了
 */
export async function enterFirstFloorplan(page: Page, doc: MapDocument): Promise<void> {
  await enterRegionFromWorld(page);
  await selectFacility(page, doc.facilities[0], doc.division);
  await enterFloorplan(page);
}

/** 最初の間取りに入り、階操作の座標を表示原点に合わせる。
 * @param page 画面
 * @param doc 施設の位置と分割数を参照する文書
 * @returns 表示位置の設定完了
 */
export async function enterFirstFloorplanAtOrigin(page: Page, doc: MapDocument): Promise<void> {
  await enterFirstFloorplan(page, doc);
  await resetStage(page);
}

/** 分割セルの操作に合わせて図面の原点を表示する。@param page 画面 @returns スクロール完了 */
export async function resetStage(page: Page): Promise<void> {
  await page.locator('#stage').evaluate(
    /** 原点を表示する。@param stage スクロール領域 @param margin 余白 @returns なし */
    (stage, margin) => stage.scrollTo(margin, margin), CANVAS_METRICS.viewMarginPx);
}

/** 修飾キーの状態を保ったまま図面の分割交点をクリックする。@param page 画面 @param x 列 @param y 行 @returns 完了 */
export async function clickSubdivision(page: Page, x: number, y: number): Promise<void> {
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: x / 4, y: y / 4 }) });
}

/** 基準セル座標で指定した位置の間をドラッグする。@param page 画面 @param a 始点 @param b 終点 @returns 完了 */
export async function dragBetweenCells(page: Page, a: number[], b: number[]): Promise<void> {
  const from = await canvasPoint(page, { x: a[0], y: a[1] });
  const to = await canvasPoint(page, { x: b[0], y: b[1] });
  const box = (await page.locator('#map-canvas').boundingBox())!;
  await page.mouse.move(box.x + from.x, box.y + from.y);
  await page.mouse.down();
  await page.mouse.move(box.x + to.x, box.y + to.y, { steps: 8 });
  await page.mouse.up();
}
