import { setSwitch } from '../../../helpers/switch.ts';
import { refreshPlanEntrances } from '../../../../src/features/floorplan/entrances.ts';
import { test, expect, type Page } from '@playwright/test';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { key } from '../../../../src/utils/grid.ts';
import { saved, load, openPlan, eraser } from '../../../helpers/editor-workspace.ts';

/** 石敷きと独立した通行指定の塗り・条件付き表示・消去・Undoを確認する。@param fixture 画面 @returns 完了 */
async function walkableWorkflow({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan;
  for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) { plan.site.push(key(x, y)); plan.paint[key(x, y)] = 'earth'; }
  refreshPlanEntrances(plan); await load(page, doc); await openPlan(page);
  await expect(page.getByRole('button', { name: '廊下', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '石敷き', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 76, y: 76 } });
  const normal = await sample(page);
  await page.getByRole('button', { name: '通行可能域を設定', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 76, y: 76 } });
  const painted = (await saved(page)).facilities[0].floorplan!; expect(painted.walkable).toHaveLength(16); expect(painted.floors['5,5']).toBe('stone'); expect(painted.paint).toEqual(plan.paint);
  expect(await sample(page)).not.toEqual(normal);
  await page.getByRole('button', { name: '板張り', exact: true }).click(); expect(await sample(page)).toEqual(normal);
  await page.locator('#map-canvas').click({ position: { x: 76, y: 76 } }); expect((await saved(page)).facilities[0].floorplan!.walkable).toEqual(painted.walkable);
  await page.getByRole('button', { name: '通行可能域を設定', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 148, y: 148 } }); await expect(page.locator('#toast')).toContainText('敷地外'); expect((await saved(page)).facilities[0].floorplan!.walkable).toEqual(painted.walkable);
  await eraser(page, []); const withoutOverlay = await sample(page); await setSwitch(page.locator('[data-erase-target=walkable]').getByRole('switch'), true); await expect.poll(/** 選択後に通行表示が現れるまで待つ。@param なし @returns 表示画素 */()=>sample(page)).not.toEqual(withoutOverlay);
  await setSwitch(page.locator('[data-erase-target=walkable]').getByRole('switch'), false); await expect.poll(/** 選択解除後に通行表示が消えるまで待つ。@param なし @returns 表示画素 */()=>sample(page)).toEqual(withoutOverlay);
  await setSwitch(page.locator('[data-erase-target=walkable]').getByRole('switch'), true); await page.locator('#map-canvas').click({ position: { x: 76, y: 76 } }); let result = (await saved(page)).facilities[0].floorplan!; expect(result.walkable).toEqual([]); expect(result.floors['5,5']).toBe('wood'); expect(result.paint).toEqual(plan.paint);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); result = (await saved(page)).facilities[0].floorplan!; expect(result.walkable).toEqual(painted.walkable);
  await load(page, await saved(page)); await openPlan(page); await page.getByRole('button', { name: '通行可能域を設定', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan!.walkable).toEqual(painted.walkable);
}

/** 色表示を確認するため方眼・壁以外の画素を取得する。@param page 画面 @returns RGBA */
async function sample(page: Page): Promise<number[]> { return page.locator('#map-canvas').evaluate(readPixel); }

/** 固定位置の描画画素を読む。@param element キャンバス @returns RGBA */
function readPixel(element: Element): number[] { const canvas = element as HTMLCanvasElement, ratio = window.devicePixelRatio; return Array.from(canvas.getContext('2d')!.getImageData(76 * ratio, 76 * ratio, 1, 1).data); }

test('石敷き・通行ツール選択中だけ色表示・床材独立・敷地外拒否・消去と保存', walkableWorkflow);

test('通行ブラシのドラッグは重複なく塗り、取消・Undo／Redoで復元する', /** 連続塗りと履歴・取消を検証する。@param fixture 画面 @returns 完了 */ async ({page}) => {
  const doc=createDocument(),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,false);facility.floorplan=plan;
  for(let y=4;y<12;y++)for(let x=4;x<16;x++)plan.site.push(key(x,y));plan.walkable=[key(4,4)];refreshPlanEntrances(plan);await load(page,doc);await openPlan(page);
  await page.getByRole('button',{name:'通行可能域を設定',exact:true}).click();await page.locator('#brush-size').fill('1');const box=(await page.locator('#map-canvas').boundingBox())!;
  await page.mouse.move(box.x+68,box.y+68);await page.mouse.down();await page.mouse.move(box.x+100,box.y+68,{steps:4});await page.mouse.up();const painted=(await saved(page)).facilities[0].floorplan!.walkable;expect(new Set(painted).size).toBe(painted.length);for(let x=4;x<=8;x++)expect(painted).toContain(key(x,4));
  await page.locator('#undo').click();expect((await saved(page)).facilities[0].floorplan!.walkable).toEqual([key(4,4)]);await page.locator('#redo').click();expect((await saved(page)).facilities[0].floorplan!.walkable).toEqual(painted);
  await page.mouse.move(box.x+68,box.y+76);await page.mouse.down();await page.mouse.move(box.x+100,box.y+76,{steps:4});await page.keyboard.press('Escape');await page.mouse.up();expect((await saved(page)).facilities[0].floorplan!.walkable).toEqual(painted);
});

test('通行可能域の矩形はドラッグ中に表示し、取消・下地の検証・確定・履歴に対応する', /** 矩形の処理を通常の間取り編集から検証する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false);
  facility.floorplan = plan;
  for (let y = 4; y < 16; y++) for (let x = 4; x < 16; x++) plan.site.push(key(x, y));
  refreshPlanEntrances(plan);
  await load(page, doc); await openPlan(page);
  const tool = page.getByRole('button', { name: '通行可能域を設定', exact: true });
  await tool.press('ArrowDown');
  await page.getByRole('menuitemradio', { name: '矩形', exact: true }).click();
  const box = (await page.locator('#map-canvas').boundingBox())!;
  const start = { x: box.x + 68, y: box.y + 68 }, end = { x: box.x + 100, y: box.y + 84 };
  const before = await sample(page);
  await page.mouse.move(start.x, start.y); await page.mouse.down(); await page.mouse.move(end.x, end.y);
  expect(await sample(page)).not.toEqual(before);
  await page.keyboard.press('Escape'); await page.mouse.up();
  expect((await saved(page)).facilities[0].floorplan!.walkable).toEqual([]);

  await page.mouse.move(start.x, start.y); await page.mouse.down(); await page.mouse.move(end.x + 80, end.y); await page.mouse.up();
  await expect(page.locator('#toast')).toContainText('通行可能域を設定できない下地');
  expect((await saved(page)).facilities[0].floorplan!.walkable).toEqual([]);

  await page.mouse.move(start.x, start.y); await page.mouse.down(); await page.mouse.move(end.x, end.y); await page.mouse.up();
  const painted = (await saved(page)).facilities[0].floorplan!.walkable;
  expect(new Set(painted).size).toBe(15);
  for (let y = 4; y <= 6; y++) for (let x = 4; x <= 8; x++) expect(painted).toContain(key(x, y));
  await page.locator('#undo').click();
  expect((await saved(page)).facilities[0].floorplan!.walkable).toEqual([]);
  await page.locator('#redo').click();
  expect((await saved(page)).facilities[0].floorplan!.walkable).toEqual(painted);
});
