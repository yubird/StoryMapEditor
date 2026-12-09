import { pngPath } from '../../../helpers/evidence.ts';
import { refreshPlanEntrances } from '../../../../src/features/floorplan/entrances.ts';
import { test, expect, type Page } from '@playwright/test';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { point, key } from '../../../../src/utils/grid.ts';
import { saved, load, openPlan } from '../../../helpers/editor-workspace.ts';

/** 壁・塀の色・黒輪郭・接続角・未接続端と厚み属性の排除を確認する。@param fixture 画面 @returns 完了 */
async function wallAppearance({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan;
  for (let y = 0; y < 24; y++) for (let x = 0; x < 28; x++) plan.site.push(key(x, y));
  plan.walls = [{ id: 'h', kind: 'wall', start: point(4, 4, 4), end: point(16, 4, 4) }, { id: 'v', kind: 'wall', start: point(16, 4, 4), end: point(16, 12, 4) }, { id: 'f', kind: 'fence', start: point(4, 12, 4), end: point(12, 12, 4) }];
  refreshPlanEntrances(plan); await load(page, doc); await openPlan(page);
  await expect.poll(/** 描画完了を待って壁色を読む。@param なし @returns RGBA */ async () => wallPixel(page, 110, 64)).toEqual([111, 159, 201, 255]); expect(await wallPixel(page, 110, 61)).toEqual([23, 27, 32, 255]);
  expect(await wallPixel(page, 100, 128)).toEqual([220, 170, 101, 255]); expect(await wallPixel(page, 64, 128)).toEqual([23, 27, 32, 255]);
  expect(await wallPixel(page, 64, 64)).toEqual([23, 27, 32, 255]); expect(await wallPixel(page, 160, 64)).toEqual([111, 159, 201, 255]); expect(await wallPixel(page, 162, 61)).toEqual([23, 27, 32, 255]);
  await page.screenshot({ path: pngPath('wall-fence-outline.png') });
  const result = (await saved(page)).facilities[0].floorplan!; expect(JSON.stringify(result.walls)).not.toContain('thickness');
  await page.locator('#map-canvas').click({ position: { x: 110, y: 64 } }); await expect(page.locator('#selection-info')).toContainText('壁'); await expect(page.locator('[data-action=plan-thickness]')).toHaveCount(0);
}

/** 任意位置の色を読む。@param page 画面 @param x 画素X @param y 画素Y @returns RGBA */
async function wallPixel(page: Page, x: number, y: number): Promise<number[]> { return page.locator('#map-canvas').evaluate(readWallPixel, { x, y }); }

/** 高密度画面も考慮して指定画素を取得する。@param element キャンバス @param at 画素位置 @returns RGBA */
function readWallPixel(element: Element, at: { x: number; y: number }): number[] { return Array.from((element as HTMLCanvasElement).getContext('2d')!.getImageData(at.x * window.devicePixelRatio, at.y * window.devicePixelRatio, 1, 1).data); }

test('壁と塀の色を区別・黒輪郭・接続角補完・未接続端・厚み設定なし', wallAppearance);
