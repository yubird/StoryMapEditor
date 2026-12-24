/**
 * @file 変形した施設と名称範囲の面積が実際の占有範囲に一致することを確認する。
 * @see [地域・間取りの基本編集](../../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import { enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { selectFacility, selectCanvasAt } from '../../../helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { point } from '../../../../src/utils/grid.ts';
/** 凹形の実セル面積を両モードの右ペインで確認する。@param fixture 画面 @returns 完了 */
async function areas({page}:{page:Page}):Promise<void>{
  const doc=createDocument(16,16),facility=addFacility(doc,2,2);facility.cells=['0,0','1,0','0,1'];facility.entrances=[];facility.floorplan=createFloorplan(doc,facility,false);const label={id:'area',name:'凹形',cells:['0,0','1,0','0,1'] as `${number},${number}`[],fontSize:20,label:point(1,1,4)};doc.labels=[label];facility.floorplan.labels=[{...label,id:'plan-area'}];
  await page.goto('/');await page.locator('#file').setInputFiles({name:'area.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await enterRegionFromWorld(page);await selectCanvasAt(page, { x: .125, y: .125 });await expect(page.locator('#selection-details')).toContainText('面積 12㎡');await expect(page.locator('#selection-details')).toContainText('横 4m × 縦 4m（外接）');await selectFacility(page, facility);await expect(page.locator('#selection-details')).toContainText('面積 12㎡（約3.6坪）');await expect(page.locator('#selection-details')).toContainText('横 4m × 縦 4m（外接）');await enterFloorplan(page);await selectCanvasAt(page, { x: .125, y: .125 });await expect(page.locator('#selection-details')).toContainText('面積 0.1875㎡');await expect(page.locator('#selection-details')).toContainText('横 0.5m × 縦 0.5m（外接）');
}
test('変形した施設・名称範囲の実面積を右ペインへ表示',areas);
