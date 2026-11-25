import { selectFacility, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { refreshPlanEntrances } from '../../../../src/features/floorplan/entrances.ts';
import { rectangle } from '../../../../src/utils/grid.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';

/** スクロール位置を取得する。@param page 画面 @returns 位置 */
async function scroll(page: Page): Promise<{ left: number; top: number }> { return page.locator('#stage').evaluate(read); }
/** ステージの位置を読む。@param stage ステージ @returns 位置 */
function read(stage: HTMLElement): { left: number; top: number } { return { left: stage.scrollLeft, top: stage.scrollTop }; }
/** 地域で任意の位置へスクロールする。@param stage ステージ @returns なし */
function pan(stage: HTMLElement): void { stage.scrollTo(850, 900); }
/** 主入口が表示中心へ来ることを検証する。@param page 画面 @param entrance 主入口 @returns 完了 */
async function centered(page: Page, entrance: { x: number | null; y: number | null }): Promise<void> {
  const actual = await scroll(page), size = await page.locator('#stage').boundingBox();
  expect(Math.abs(VIEW_MARGIN + 32 + entrance.x! * 32 - actual.left - size!.width / 2)).toBeLessThanOrEqual(1);
  expect(Math.abs(VIEW_MARGIN + 32 + entrance.y! * 32 - actual.top - size!.height / 2)).toBeLessThanOrEqual(1);
}
/** 主入口へ移動し、間取りで表示を変えても地域の位置と倍率を復元する。@param fixture 画面 @returns 完了 */
async function roundtrip({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(128, 128), facility = addFacility(doc, 20, 20), plan = createFloorplan(doc, facility, false);
  facility.name = '長船屋'; facility.floorplan = plan; plan.cols = 128; plan.rows = 128;
  plan.site = rectangle({ x: 280, y: 280 }, { x: 399, y: 399 }); refreshPlanEntrances(plan);
  const entrance = plan.entrances[0]; expect(entrance.number).toBe(1); expect(entrance.x).not.toBeNull();
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'viewport.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) }); await enterRegionFromWorld(page);
  await page.getByRole('button', { name: '拡大', exact: true }).click(); await page.locator('#stage').evaluate(pan); const original = await scroll(page); await expect(page.locator('#zoom')).toHaveText('125%');
  for (let i = 0; i < 2; i++) {
    const x = VIEW_MARGIN + 32 + 20.5 * 40 - original.left, y = VIEW_MARGIN + 32 + 20.5 * 40 - original.top;
    await page.locator('#map-canvas').click({ button: 'right', position: { x, y } }); await page.locator('#context').getByRole('button', { name: '間取りの編集', exact: true }).click();
    await expect(page.locator('#map-name')).toContainText('1階'); await expect(page.locator('#zoom')).toHaveText('100%'); await centered(page, entrance);
    await page.getByRole('button', { name: '縮小', exact: true }).click(); await page.locator('#stage').evaluate(pan);
    await page.locator('[data-action=map-back]').click(); await expect(page.locator('#zoom')).toHaveText('125%'); expect(await scroll(page)).toEqual(original);
  }
  // 地域にいる時のパンくずクリックも表示を変えない。
  await page.locator('[data-action=map-back]').click(); expect(await scroll(page)).toEqual(original);
}
test('間取りは主入口を表示し、地域へ戻るたびに元のズームとスクロールを復元する', roundtrip);

/** モードへ入るたびに履歴が区切られ、非表示の編集へ戻れないことを確認する。@param fixture 画面 @returns 完了 */
async function historyBoundary({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(64, 64), facility = addFacility(doc, 4, 4);
  facility.id = 'boundary'; facility.floorplan = createFloorplan(doc, facility, false); facility.floorplan.entrances = [];
  facility.floorplan.site = rectangle({ x: 0, y: 0 }, { x: 63, y: 63 });
  await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'boundary.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) });
  await enterRegionFromWorld(page);
  await page.getByRole('button', { name: '土', exact: true }).click();
  await page.locator('#map-canvas').click({ position: { x: 100, y: 100 } });
  await expect(page.locator('#undo')).toBeEnabled();
  await selectFacility(page, facility, doc.division);
  await page.locator('#selection-actions').getByRole('button', { name: '間取りの編集', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('履歴は破棄されます');
  await page.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(page.locator('#undo')).toBeEnabled(); await expect(page.locator('#map-name')).not.toContainText('1階');
  await page.locator('#selection-actions').getByRole('button', { name: '間取りの編集', exact: true }).click();
  await page.getByRole('button', { name: '履歴を破棄して切り替える', exact: true }).click();
  await expect(page.locator('#undo')).toBeDisabled(); await expect(page.locator('#redo')).toBeDisabled();
  await page.getByRole('button', { name: '壁を描く', exact: true }).click();
  const canvas = await page.locator('#map-canvas').boundingBox();
  await page.mouse.move(canvas!.x + 100, canvas!.y + 100); await page.mouse.down();
  await page.mouse.move(canvas!.x + 200, canvas!.y + 100); await page.mouse.up();
  await expect(page.locator('#undo')).toBeEnabled(); await page.locator('#undo').click();
  await expect(page.locator('#undo')).toBeDisabled(); await expect(page.locator('#redo')).toBeEnabled();
  // キーボードから追加でUndoしても地域の履歴には届かない。
  await page.keyboard.press('ControlOrMeta+z'); await expect(page.locator('#redo')).toBeEnabled();
  // 未保存変更が残る状態で、戻る確認の取消と履歴境界を確認する。
  await page.locator('#redo').click(); await expect(page.locator('#undo')).toBeEnabled();
  await page.locator('[data-action=map-back]').click();
  await expect(page.getByRole('dialog')).toContainText('間取りの編集を保存しますか');
  await page.keyboard.press('Escape');
  await expect(page.locator('#map-name')).toContainText('1階'); await expect(page.locator('#undo')).toBeEnabled();
  await page.locator('[data-action=map-back]').click();
  await page.getByRole('dialog').getByRole('combobox', { name: '地域マップへ戻る前の操作' }).selectOption('変更を破棄して戻る');
  await page.getByRole('button', { name: '実行', exact: true }).click();
  await expect(page.locator('#undo')).toBeDisabled(); await expect(page.locator('#redo')).toBeDisabled();
  await page.getByRole('button', { name: '土', exact: true }).click();
  await page.locator('#map-canvas').click({ position: { x: 200, y: 100 } });
  await expect(page.locator('#undo')).toBeEnabled(); await page.locator('#undo').click();
  await expect(page.locator('#undo')).toBeDisabled(); await expect(page.locator('#redo')).toBeEnabled();
  await selectFacility(page, facility, doc.division);
  await page.locator('#selection-actions').getByRole('button', { name: '間取りの編集', exact: true }).click();
  await page.getByRole('button', { name: '履歴を破棄して切り替える', exact: true }).click();
  await expect(page.locator('#undo')).toBeDisabled(); await expect(page.locator('#redo')).toBeDisabled();
}
test('地域と間取りへ入った時点をUndo／Redoの境界にする', historyBoundary);
