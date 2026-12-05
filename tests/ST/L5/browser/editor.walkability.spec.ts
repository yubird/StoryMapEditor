import { refreshPlanEntrances } from '../../../../src/features/floorplan/entrances.ts';
import { test, expect, type Page } from '@playwright/test';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { key } from '../../../../src/utils/grid.ts';
import { saved, load, openPlan, eraser } from '../../../helpers/editor-workspace.ts';

/** 旧形式の通行指定を持つ階の床編集・保存・Undoを確認する。@param fixture 画面 @returns 完了 */
async function walkableWorkflow({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan;
  for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) { plan.site.push(key(x, y)); plan.paint[key(x, y)] = 'earth'; }
  plan.walkable = ['5,5'];
  refreshPlanEntrances(plan);
  await load(page, doc);
  await openPlan(page);
  await expect(page.getByRole('button', { name: '通行可能域を設定', exact: true })).toHaveCount(0);
  await eraser(page, []);
  await expect(page.locator('[data-erase-target=walkable]')).toHaveCount(0);
  await page.getByRole('button', { name: '石敷き', exact: true }).click();
  await page.locator('#map-canvas').click({ position: { x: 76, y: 76 } });
  const edited = await saved(page);
  const floor = edited.facilities[0].floorplan!;
  expect(floor.walkable).toEqual([]);
  expect(floor.floors['5,5']).toBe('stone');
  expect(floor.paint).toEqual(plan.paint);
  await page.locator('#undo').click();
  expect((await saved(page)).facilities[0].floorplan!.floors).toEqual({});
  await load(page, edited);
  await openPlan(page);
  expect((await saved(page)).facilities[0].floorplan).toEqual(floor);
}
test('9.0では通行指定を除き床を編集・保存できる', walkableWorkflow);
