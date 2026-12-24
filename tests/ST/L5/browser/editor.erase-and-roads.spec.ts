/**
 * @file 共通消しゴムが選択対象だけを消し、敷地や建具の制約を守ることを確認する。
 * @see [地域・間取りの基本編集](../../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import { pngPath } from '../../../helpers/evidence.ts';
import { makeTestFixture as makeFixture } from '../../../helpers/package-codec.ts';
import { refreshPlanEntrances } from '../../../../src/features/floorplan/entrances.ts';
import { test, expect, type Page } from '@playwright/test';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { point, key } from '../../../../src/utils/grid.ts';
import { saved, load, openPlan, eraser } from '../../../helpers/editor-workspace.ts';

/** 共通消しゴムの複数対象と線路線の消去・保持・Undoを確認する。@param fixture 画面 @returns 完了 */
async function eraserMap({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(); for (let y = 8; y < 12; y++) for (let x = 8; x < 12; x++) { doc.paint[key(x, y)] = 'road'; doc.stairs[key(x, y)] = 'horizontal'; }
  doc.trackLines = [{ id: 'line', start: { X: 2, Y: 2, SX: 0, SY: 0 }, end: { X: 2, Y: 2, SX: 3, SY: 0 } }];
  await load(page, doc); await eraser(page, ['tracks', 'stairs']); await page.locator('#map-canvas').click({ position: { x: 108, y: 108 } });
  let result = await saved(page); expect(result.paint).toEqual(doc.paint); expect(result.trackLines).toEqual([]); expect(result.stairs).toEqual({});
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(await saved(page)).toEqual(doc);
  await page.getByRole('button', { name: '選択', exact: true }).click(); await page.getByRole('button', { name: '消しゴム', exact: true }).click(); await expect(page.locator('[data-erase-target=tracks]').getByRole('switch')).toBeChecked(); await expect(page.locator('[data-erase-target=terrain]').getByRole('switch')).not.toBeChecked();
  await eraser(page, []); await page.locator('#map-canvas').click({ position: { x: 100, y: 100 } }); expect(await saved(page)).toEqual(doc);
  await eraser(page, ['road', 'tracks', 'stairs']); await page.locator('#brush-size').fill('1'); await page.locator('#map-canvas').click({ position: { x: 100, y: 100 } }); result = await saved(page); expect(Object.keys(result.paint)).toHaveLength(15); expect(result.trackLines).toHaveLength(0); expect(Object.keys(result.stairs)).toHaveLength(15);
  await page.screenshot({ path: pngPath('phase3-eraser-map.png') });
}

test('共通消しゴムの複数対象・対象保持・空選択・1セル消去とUndo', eraserMap);

/** 間取りの消しゴムで建具を即時削除し、複合消去後の敷地制約を守る。@param fixture 画面 @returns 完了 */
async function eraserPlan({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan;
  for (let y = 4; y < 16; y++) for (let x = 4; x < 28; x++) plan.site.push(key(x, y));
  const wall = { id: 'reverse', kind: 'wall' as const, start: point(24, 4, 4), end: point(4, 4, 4) }; plan.walls = [wall]; plan.fixtures = [makeFixture(wall, 4, 'window', 10, 4)]; plan.floors['12,4'] = 'wood';
  refreshPlanEntrances(plan); await load(page, doc); await openPlan(page); const original = (await saved(page)).facilities[0].floorplan!; await eraser(page, ['walls']); await page.locator('#map-canvas').click({ position: { x: 132, y: 68 }, modifiers: ['Shift'] });
  await expect(page.getByRole('dialog')).toBeHidden(); expect((await saved(page)).facilities[0].floorplan!.fixtures).toHaveLength(0);await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan).toEqual(original);
  await eraser(page, ['site']); await page.locator('#map-canvas').click({ position: { x: 132, y: 68 }, modifiers: ['Shift'] }); await expect(page.locator('#toast')).toContainText('消去範囲'); expect((await saved(page)).facilities[0].floorplan).toEqual(original);
  await eraser(page, ['site', 'floors', 'walls']); await page.locator('#map-canvas').click({ position: { x: 132, y: 68 }, modifiers: ['Shift'] }); await expect(page.getByRole('dialog')).toBeHidden();
  const result = (await saved(page)).facilities[0].floorplan!; expect(result.fixtures).toHaveLength(0); expect(result.walls).toHaveLength(2); expect(result.floors['12,4']).toBeUndefined(); expect(result.site).not.toContain('12,4');
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(original); await page.screenshot({ path: pngPath('phase3-eraser-plan.png') });
}

test('共通消しゴムの建具即時削除・敷地拒否・複合消去・一括Undo', eraserPlan);
