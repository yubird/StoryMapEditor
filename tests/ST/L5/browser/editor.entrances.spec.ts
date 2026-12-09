import { pngPath } from '../../../helpers/evidence.ts';
import { setSwitch } from '../../../helpers/switch.ts';
import { enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { canvasPoint } from '../../../helpers/canvas.ts';
import { inheritPlanEntrances } from '../../../../src/features/floorplan/entrances.ts';
import { sortFixtureMasks, decodeFixture, encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import type { MapDocument } from '../../../../src/models/map.ts';
/** 現在のプロジェクトを保存して取得する。@param page 画面 @returns 文書 */
async function saved(page: Page): Promise<MapDocument> {
  const wait = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click(); const file = await wait; const doc: MapDocument = JSON.parse((await decodeFixture(await readFile((await file.path())!))).toString('utf8')); sortFixtureMasks(doc.facilities[0].floorplan!); return doc;
}
/** 出入り口のm座標をドラッグする。@param page 画面 @param a 始点 @param b 終点 @returns 完了 */
async function drag(page: Page, a: { x: number; y: number }, b: { x: number; y: number }): Promise<void> {
  const box = (await page.locator('#map-canvas').boundingBox())!;
  const from = await canvasPoint(page, a), to = await canvasPoint(page, b); await page.mouse.move(box.x + from.x, box.y + from.y); await page.mouse.down(); await page.mouse.move(box.x + to.x, box.y + to.y, { steps: 8 }); await page.mouse.up();
}
/** 同方向移動・主・副指定消去・取消と再取得・Undo・敷地再配置を確認する。@param fixture 画面 @returns 完了 */
async function workflow({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(), facility = addFacility(doc, 2, 2);
  facility.entrances.push({ side: 'bottom', x: .875, y: 1, automatic: false }, { side: 'right', x: 1, y: .5, automatic: false }); facility.floorplan = createFloorplan(doc, facility, true);
  const initial = structuredClone(facility.floorplan); sortFixtureMasks(initial);
  facility.entrances[2] = { side: 'top', x: .5, y: 0, automatic: false };
  const originalMap = structuredClone(facility.entrances), resetPlan = { ...initial, entrances: inheritPlanEntrances(initial, facility) };
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'entrances.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) }); await enterRegionFromWorld(page);
  await page.locator('#map-canvas').click({ position: { x: 110, y: 110 }, button: 'right' }); await enterFloorplan(page);
  expect((await saved(page)).facilities[0].floorplan).toEqual(initial);
  await expect(page.getByRole('button', { name: '引き継いだ接続マークを削除' })).toHaveCount(0);
  const first = initial.entrances[0]; await drag(page, { x: first.x!, y: first.y! }, { x: 2, y: 1 });
  let updated = await saved(page), plan = updated.facilities[0].floorplan!; expect(plan.entrances[0].side).toBe('bottom'); expect(plan.entrances[0].y).toBe(9); expect(plan.entrances[0].x).toBe(2); expect(updated.facilities[0].entrances).toEqual(originalMap);
  await page.getByRole('button', { name: '消しゴム', exact: true }).click();
  await page.locator('#stage').evaluate(/** 原点へ表示を戻す。@param stage 表示領域 @returns なし */ stage => stage.scrollTo(480, 480));
  for (const box of await page.locator('[data-erase-target]').all()) await setSwitch(box.getByRole('switch'), await box.getAttribute('data-erase-target') === 'entrances');
  await expect(page.getByRole('switch', { name: /^出入り口/ })).toHaveCount(1);
  await expect(page.getByRole('switch', { name: '出入り口', exact: true })).toBeChecked();
  const main = plan.entrances[0];
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: main.x!, y: main.y! }), modifiers: ['Shift'] });
  const afterMainErase = (await saved(page)).facilities[0];
  expect(afterMainErase.floorplan!.entrances).toEqual(plan.entrances.slice(1));
  expect(afterMainErase.entrances).toEqual(originalMap);
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  expect((await saved(page)).facilities[0].floorplan!.entrances).toEqual(plan.entrances);
  const second = plan.entrances[1]; await page.locator('#map-canvas').click({ position: { x: 32 + second.x! * 32, y: 32 + second.y! * 32 }, modifiers: ['Shift'] });
  plan = (await saved(page)).facilities[0].floorplan!; expect(plan.entrances.map(
    /** 番号を抽出する。@param e 出入り口 @returns 番号 */
    (e) => e.number)).toEqual([1, 3]); expect(plan.site).toEqual(initial.site);
  await expect(page.getByRole('button', { name: '出入り口を再取得', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '選択', exact: true }).click();
  await page.getByRole('button', { name: '出入り口を再取得', exact: true }).click(); await expect(page.getByRole('dialog')).toContainText('間取りで調整した位置と削除状態は失われ'); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(plan);
  await page.getByRole('button', { name: '出入り口を再取得', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '再取得', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(resetPlan);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(plan);
  await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  await page.getByRole('button', { name: '消しゴム', exact: true }).click();
  const secondaryA = resetPlan.entrances[1], secondaryB = resetPlan.entrances[2];
  await drag(page, { x: secondaryA.x!, y: secondaryA.y! }, { x: secondaryB.x!, y: secondaryB.y! });
  const erased = (await saved(page)).facilities[0].floorplan!; expect(erased.entrances).toEqual([resetPlan.entrances[0]]); expect(erased.site).toEqual(resetPlan.site);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(resetPlan);
  await page.getByRole('button', { name: '選択', exact: true }).click(); await page.screenshot({ path: pngPath('entrances-numbered.png') });
}
test('間取り出入り口の移動・主副の消去・複数副の消去とUndo・再取得・番号表示', workflow);
