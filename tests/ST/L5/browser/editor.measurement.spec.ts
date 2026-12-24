/**
 * @file 地域と間取りで指定した交点間の距離を計測できることを確認する。
 * @see [地域・間取りの基本編集](../../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import { test, expect, type Page } from '@playwright/test';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { canvasPoint, selectFacility, enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';

/** 計測線の描画ラベルを記録する。@param なし @returns なし */
function captureLabels(): void {
  const original = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth): void {
    if (text.includes('分割セル /')) (window as unknown as { measured: string }).measured = text;
    if (maxWidth === undefined) original.call(this, text, x, y); else original.call(this, text, x, y, maxWidth);
  };
}
/** 指定座標間をドラッグする。@param page 画面 @param from 始点 @param to 終点 @returns 完了 */
async function drag(page: Page, from: {x:number;y:number}, to: {x:number;y:number}): Promise<void> {
  const box = (await page.locator('#map-canvas').boundingBox())!, a = await canvasPoint(page, from), b = await canvasPoint(page, to);
  await page.mouse.move(box.x+a.x,box.y+a.y); await page.mouse.down(); await page.mouse.move(box.x+b.x,box.y+b.y); await page.mouse.up();
}
/** 両モードで交点へ吸着した直線距離を表示し、編集履歴を増やさない。@param fixture 画面 @returns 完了 */
async function measure({page}: {page:Page}): Promise<void> {
  const doc=createDocument(32,32), facility=addFacility(doc,4,4); facility.floorplan=createFloorplan(doc,facility,false);
  await page.addInitScript(captureLabels); await page.goto('/');
  await page.locator('#file').setInputFiles({name:'measure.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});
  await enterRegionFromWorld(page);
  await expect(page.locator('#map-tools .section').filter({has:page.getByRole('heading',{name:'操作',exact:true})}).getByRole('button',{name:'計測',exact:true})).toBeVisible();
  await expect(page.locator('#map-tools [data-action=measure] svg path[d="M17 3l4 4l-14 14l-4 -4l14 -14"]')).toHaveCount(1);
  await page.getByRole('button',{name:'計測',exact:true}).click(); await drag(page,{x:2.02,y:2.02},{x:2.77,y:3.02});
  await expect.poll(async () => page.evaluate(() => (window as unknown as {measured:string}).measured)).toBe('5 分割セル / 10 m');
  await expect(page.locator('#undo').getByRole('button')).toBeDisabled(); await page.keyboard.press('Escape');
  await expect(page.locator('#map-tools [data-action=measure]')).toHaveClass(/active/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#map-tools [data-tool=select]')).toHaveClass(/active/);
  await selectFacility(page,facility,doc.division); await enterFloorplan(page);
  await expect(page.locator('#plan-tools .section').filter({has:page.getByRole('heading',{name:'操作',exact:true})}).getByRole('button',{name:'計測',exact:true})).toBeVisible();
  await expect(page.locator('#plan-tools [data-action=measure] svg path[d="M17 3l4 4l-14 14l-4 -4l14 -14"]')).toHaveCount(1);
  await page.getByRole('button',{name:'計測',exact:true}).click(); await drag(page,{x:2.02,y:2.02},{x:2.77,y:3.02});
  await expect.poll(async () => page.evaluate(() => (window as unknown as {measured:string}).measured)).toBe('5 分割セル / 1.25 m');
  await expect(page.locator('#undo').getByRole('button')).toBeDisabled();
}
test('地域と間取りで交点間を計測する', measure);
