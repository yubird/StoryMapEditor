/**
 * @file 配置要素の拡縮中だけアンカーにセル単位の寸法を表示することを確認する。
 * @see [地域・間取りの基本編集](../../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import { pngPath } from '../../../helpers/evidence.ts';
import { selectFacility, enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { makeObject } from '../../../../src/features/placed-assets/objects.ts';
import type { MapDocument } from '../../../../src/models/map.ts';
import { rectangle } from '../../../../src/utils/grid.ts';

/** 文書を読み込む。@param page 画面 @param doc 文書 @returns 完了 */
async function load(page: Page, doc: MapDocument): Promise<void> {
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'resize.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) });
  await enterRegionFromWorld(page);
}
/** アンカーを操作中に表示し、確定後に消えることを確認する。@param page 画面 @param inclusive セル中心まで広げる操作か @returns 完了 */
async function resize(page: Page, inclusive: boolean): Promise<void> {
  const box = (await page.locator('#map-canvas').boundingBox())!;
  await page.mouse.move(box.x + 32 + 3 * 32, box.y + 32 + 3 * 32); await page.mouse.down();
  await expect(page.locator('#resize-size')).toHaveText('1.0 × 1.0');
  await page.mouse.move(box.x + 32 + (8 + (inclusive ? 16.5 : 17)) * 8, box.y + 32 + (8 + (inclusive ? 7.5 : 8)) * 8, { steps: 5 });
  await expect(page.locator('#resize-size')).toHaveText('4.1 × 2.0'); await expect(page.locator('#resize-size')).toBeVisible();
  await page.screenshot({ path: pngPath('resize-size.png') }); await page.mouse.up(); await expect(page.locator('#resize-size')).toBeHidden();
}
/** 地域の施設・駅のアンカー寸法を確認する。@param fixture 画面 @returns 完了 */
async function mapSizes({ page }: { page: Page }): Promise<void> {
  for (const kind of ['facility', 'station'] as const) {
    const doc = createDocument(); const facility = addFacility(doc, 2, 2, kind);
    await load(page, doc); await selectFacility(page, facility, doc.division); await resize(page, true);
  }
}
test('施設・地域の駅のアンカー操作中に基準セルと分割セル数を表示', mapSizes);
/** 間取りの家具・景観・駅のアンカー寸法を確認する。@param fixture 画面 @returns 完了 */
async function planSizes({ page }: { page: Page }): Promise<void> {
  for (const kind of ['furniture', 'landscape', 'station'] as const) {
    const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan; plan.entrances = [];
    plan.site = rectangle({ x: 0, y: 0 }, { x: 63, y: 63 }); if (kind === 'furniture') for (const cell of plan.site) plan.floors[cell] = 'wood';
    if (kind === 'station') {
      const stationDoc = createDocument(); plan.stations.push(addFacility(stationDoc, 2, 2, 'station'));
    } else plan.objects.push(makeObject(kind, 2, 2, 4));
    await load(page, doc); await selectFacility(page, facility, doc.division); await enterFloorplan(page);
    await page.locator('#map-canvas').click({ position: { x: 32 + 2.5 * 32, y: 32 + 2.5 * 32 } }); await resize(page, kind === 'station');
  }
}
test('家具・景観・間取りの駅のアンカー寸法表示と終了時の解除', planSizes);
