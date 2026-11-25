import { selectFacility, enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture, decodeFixture } from '../../../helpers/package-codec.ts';
import { readFile } from 'node:fs/promises';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { makeObject } from '../../../../src/features/placed-assets/objects.ts';
import { applyPalette } from '../../../../src/features/palette/palette.ts';
import { parseMapModel } from '../../../../src/features/persistence/files.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';
import { rectangle, point } from '../../../../src/utils/grid.ts';
import type { MapDocument, NameRange, Facility } from '../../../../src/models/map.ts';
import type { PlanObject } from '../../../../src/features/placed-assets/objects.ts';

/** 文書を保存して取得する。@param page 画面 @returns 文書 */
async function saved(page: Page): Promise<MapDocument> { const pending = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click(); const doc=parseMapModel((await decodeFixture(await readFile((await (await pending).path())!))).toString());delete doc.viewport;return doc; }
/** 指定した分割セルをクリックする。@param page 画面 @param at セル位置 @param shift 追加選択か @returns 完了 */
async function clickCell(page: Page, at: [number, number], shift = false): Promise<void> { await page.locator('#map-canvas').click({ position: { x: 32 + (at[0] + .5) * 8, y: 32 + (at[1] + .5) * 8 }, modifiers: shift ? ['Shift'] : [] }); }
/** 選択後の文書から対象を取得する。@param doc 文書 @param floor 間取りか @returns 一括編集対象の候補 */
function targets(doc: MapDocument, floor: boolean): (NameRange | Facility | PlanObject)[] { return floor ? [...doc.facilities[0].floorplan!.objects, ...doc.facilities[0].floorplan!.labels ?? []] : [...doc.facilities, ...doc.labels]; }
/** 複数選択の種類別に、形状維持・一括文字色・解除・削除とUndoを確認する。@param fixture 画面 @returns 完了 */
async function multiple({ page }: { page: Page }): Promise<void> {
  for (const mode of ['map-labels', 'map-mixed', 'plan-labels', 'plan-mixed', 'plan-furniture'] as const) {
    const floor = mode.startsWith('plan'), mixed = mode.endsWith('mixed') || mode === 'plan-furniture', doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan; plan.entrances = []; plan.site = rectangle({ x: 0, y: 0 }, { x: 63, y: 63 });
    const a: NameRange = { id: 'a', name: '範囲A', cells: rectangle({ x: 16, y: 20 }, { x: 19, y: 23 }), label: point(18, 22, 4), fontSize: 18 }, b: NameRange = { id: 'b', name: '範囲B', cells: rectangle({ x: 32, y: 20 }, { x: 35, y: 23 }), label: point(34, 22, 4), fontSize: 14 };
    if (floor) plan.labels = [a, b]; else doc.labels = [a, b]; applyPalette(doc, floor ? 'floorplan' : 'map', a, 'standard'); applyPalette(doc, floor ? 'floorplan' : 'map', b, 'standard');
    const item = makeObject(mode === 'plan-furniture' ? 'furniture' : 'landscape', 4, 8, 4); if (mode === 'plan-furniture') for (const value of rectangle({ x: 16, y: 32 }, { x: 19, y: 35 })) plan.floors[value] = 'wood'; plan.objects.push(item); if(item.kind==='furniture')doc.objectNames.furniture=[item.name]; applyPalette(doc, 'floorplan', item, 'standard');
    doc.palettes[floor ? 'floorplan' : 'map'].push({ id: 'bulk', name: '一括色', color: '#123456' });
    const first: [number, number] = mixed ? floor ? [18, 34] : [10, 10] : [18, 22], second: [number, number] = [34, 22];
    const firstId = mixed ? floor ? item.id : facility.id : a.id, secondId = b.id;
    await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'multiple.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) }); await enterRegionFromWorld(page);
    if (floor) { await selectFacility(page,facility,doc.division); await enterFloorplan(page); }
    await page.locator('#stage').evaluate(/** 原点へ戻す。@param stage 領域 @param margin 余白 @returns なし */ (stage, margin) => { stage.scrollLeft = margin; stage.scrollTop = margin; }, VIEW_MARGIN);
    await clickCell(page, first); await clickCell(page, second, true); await expect(page.locator('#selection-info')).toHaveText('2件を選択'); expect(await saved(page)).toEqual(doc);
    await expect(page.locator('#selection-actions').getByRole('button', { name: '名称を設定', exact: true })).toHaveCount(0); await expect(page.locator('#selection-actions').getByRole('button', { name: '名称・色・文字方向・サイズ', exact: true })).toHaveCount(0); await expect(page.locator('#selection-actions').getByRole('button', { name: '名称範囲を編集', exact: true })).toHaveCount(0); await expect(page.locator('#selection-actions').getByRole('button', { name: 'ブラシで形状を変更', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: '文字サイズを統一', exact: true }).click(); await page.getByLabel(`フォントサイズ（${floor ? 4 : 8}〜72）`, { exact: true }).fill(floor ? '4' : '24'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    await page.getByRole('button', { name: 'パレットから色を選択', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '一括色', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    const colored = await saved(page); let checked = 0;
    for (const target of targets(colored, floor)) if (target.id === firstId || target.id === secondId) { expect(target.fontSize).toBe(floor ? 4 : 24); expect(target.paletteId).toBe('bulk'); checked++; }
    expect(checked).toBe(2);
    for (const original of targets(doc, floor)) for (const current of targets(colored, floor)) if (original.id === current.id) { expect(current.cells).toEqual(original.cells); expect(current.label).toEqual(original.label); expect(current.name).toBe(original.name); }
    await clickCell(page, second, true); await expect(page.locator('#selection-info')).not.toContainText('2件を選択'); await clickCell(page, second, true); await expect(page.locator('#selection-info')).toHaveText('2件を選択');
    await page.locator('#map-canvas').click({ position: { x: 32 + (first[0] + .5) * 8, y: 32 + (first[1] + .5) * 8 }, button: 'right' });
    await expect(page.locator('#context').getByRole('button', { name: '名称を設定', exact: true })).toHaveCount(0); await page.locator('#context').getByRole('button', { name: '選択した対象を削除', exact: true }).click();
    const deleted = await saved(page); if (mode === 'map-mixed') expect(deleted.facilities).toHaveLength(0); else for (const target of targets(deleted, floor)) { expect(target.id).not.toBe(firstId); expect(target.id).not.toBe(secondId); }
    await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(await saved(page)).toEqual(colored);
    await page.getByRole('button', { name: '戻す', exact: true }).click(); await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(await saved(page)).toEqual(doc);
  }
}
test('名称範囲・施設・景観のShift複数選択と一括文字サイズ・パレット・削除・Undo', multiple);
