/**
 * @file 家具や景観の配置、吸着、形状と保存後の名称・座標を確認する。
 * @see [家具・景観・駅と光源](../../../../docs/specs/L5/editor.placed-objects.md)
 */
import { saved, readSavedModel, downloadWork, openSavedWork, openFixture } from '../../../helpers/editor-workspace.ts';
import { pngPath } from '../../../helpers/evidence.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { setSwitch } from '../../../helpers/switch.ts';
import { enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import {canvasPoint} from '../../../helpers/canvas.ts';
import {position} from '../../../../src/utils/grid.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';
import { applyPalette } from '../../../../src/features/palette/palette.ts';
import { test, expect, type Page } from '@playwright/test';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { makeObject } from '../../../../src/features/placed-assets/objects.ts';
import { key, point } from '../../../../src/utils/grid.ts';
import type { MapDocument } from '../../../../src/models/map.ts';

/** 床材と屋外を含む文書を作る。@param なし @returns 文書 */
function documentWithPlan(): MapDocument { const doc = createDocument(); for (const color of ['#b17443', '#599653', '#777777', '#888888', '#b88c65']) doc.palettes.floorplan.push({ id: color.slice(1), name: `テスト色${color}`, color }); const f = addFacility(doc, 2, 2), plan = createFloorplan(doc, f, false); f.floorplan = plan; plan.entrances = []; for (let y = 4; y < 48; y++) for (let x = 4; x < 48; x++) { plan.site.push(key(x, y)); if (x < 28) plan.floors[key(x, y)] = 'wood'; } return doc; }
/** 文書を読み込んで間取りを開く。@param page 画面 @param doc 文書 @returns 完了 */
async function open(page: Page, doc: MapDocument): Promise<void> {
  for (const item of doc.facilities[0].floorplan?.objects ?? []) {
    let id = doc.palettes.floorplan[0].id;
    for (const entry of doc.palettes.floorplan) if (entry.color === item.color) id = entry.id;
    applyPalette(doc, 'floorplan', item, id);
  }
  await page.goto('/');
  await openFixture(page, doc, 'objects.smepkg');
  await enterObjectPlan(page);
}
/** 選択した作品の施設を右クリックして開く。@param page 画面 @returns 入場完了 */
async function enterObjectPlan(page: Page): Promise<void> {
  await enterRegionFromWorld(page);
  await page.locator('#map-canvas').click({ position: { x: 110, y: 110 }, button: 'right' });
  await enterFloorplan(page);
}
/** 基準セルをクリックする。@param page 画面 @param x 列 @param y 行 @returns 完了 */
async function clickCell(page: Page, x: number, y: number): Promise<void> { await page.locator('#map-canvas').click({ position: { x: 32 + (x + .5) * 32, y: 32 + (y + .5) * 32 } }); }
/** 設置物を入力して確定する。@param page 画面 @param name 名称 @param color 色 @returns 完了 */
async function configure(page: Page, name: string, color: string): Promise<void> {
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('幅（m）', { exact: true })).toHaveCount(0);
  await expect(dialog.getByLabel('奥行き（m）', { exact: true })).toHaveCount(0);
  await dialog.getByLabel('名称', { exact: true }).fill(name);
  await dialog.getByRole('button', { name: `テスト色${color}`, exact: true }).click();
  await dialog.getByRole('button', { name: '確定', exact: true }).click();
}
/** 家具・景観の配置、名称候補・色履歴、保存と履歴を検証する。@param fixture 画面 @returns 完了 */
async function workflow({ page }: { page: Page }): Promise<void> {
  await open(page, documentWithPlan());
  await page.getByRole('button', { name: '家具', exact: true }).click(); await clickCell(page, 3, 3); await configure(page, '長いテーブル名称', '#b17443');
  let doc = await saved(page); expect(doc.facilities[0].floorplan!.objects).toHaveLength(1); expect(doc.objectNames.furniture).toEqual(['長いテーブル名称']); expect(doc.facilities[0].floorplan!.objects[0].cells).toHaveLength(16);
  await drag(page, [4.5, 4.5], [5.5, 4.5]);
  expect((await saved(page)).facilities[0].floorplan!.objects[0].cells).toHaveLength(32);
  await page.getByRole('button', { name: '家具', exact: true }).click(); await clickCell(page, 3, 5); await page.getByLabel('名称', { exact: true }).click(); await expect(page.getByRole('option', { name: '長いテーブル名称' })).toBeVisible(); await page.keyboard.press('Escape'); await selectChoice(page.getByLabel('文字方向', { exact: true }), '縦書き'); await configure(page, '長いテーブル名称', '#b17443');
  await page.getByRole('button', { name: '景観', exact: true }).click(); await clickCell(page, 8, 3); await configure(page, '植え込み', '#599653');
  const savedWork = await downloadWork(page);
  doc = await readSavedModel(savedWork); expect(doc.objectNames.landscape).toEqual(['植え込み']); expect(doc.objectNames.furniture).toHaveLength(1); expect(doc.objectColors).toEqual([]); expect(doc.facilities[0].floorplan!.objects[1].writing).toBe('vertical'); expect(doc.facilities[0].floorplan!.objects[2].cells).toHaveLength(16);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan!.objects).toHaveLength(2); await page.getByRole('button', { name: 'やり直す', exact: true }).click(); expect(await saved(page)).toEqual(doc);
  await page.screenshot({ path: pngPath('placed-objects.png') }); const wait = page.waitForEvent('download'); await page.getByRole('button', { name: 'PNG出力' }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click(); expect((await wait).suggestedFilename()).toMatch(/^\d{4}-\d{2}-\d{2}_試験ワールド_新しい地域マップ_施設\.png$/);
  await page.goto('/');
  await openSavedWork(page, savedWork, 'objects.smepkg');
  await enterObjectPlan(page);
  expect(await saved(page)).toEqual(doc);
}
test('家具・景観のサイズ名称色・名称の補完候補・縦書き・保存PNG・Undo／Redo', workflow);
/** 段付き家具の名称を中央に戻し、表示できる座標の保存とUndoを確認する。@param fixture ブラウザ @returns 完了 */
async function centerSteppedName({ page }: { page: Page }): Promise<void> {
  const doc = documentWithPlan(), item = makeObject('furniture', 3, 3, 4);
  item.name = '机'; item.fontSize = 12;
  item.cells = ['1,0','0,1','1,1','0,2','1,2','0,3','1,3','2,3','0,4','1,4','2,4'];
  item.label = point(1.5, 4, 4);
  doc.facilities[0].floorplan!.objects.push(item);
  await open(page, doc);
  await page.locator('#map-canvas').click({position: await canvasPoint(page, {x:3.25, y:3.5})});
  await page.getByRole('button', {name:'名称を中央に戻す', exact:true}).click();
  const stored = (await saved(page)).facilities[0].floorplan!.objects[0];
  const at = position(stored.label, 4);
  expect(at.x).toBeGreaterThan(.75);
  expect(at.x).toBeLessThan(1.25);
  expect(at.y).toBe(2.5);
  await page.getByRole('button', {name:'戻す', exact:true}).click();
  expect((await saved(page)).facilities[0].floorplan!.objects[0].label).toEqual(item.label);
}
test('段付き家具の名称を中央に戻して保存・Undoできる', centerSteppedName);

/** ブラシ形状・移動・消去と下地破壊の取消を確認する。@param fixture 画面 @returns 完了 */
async function editing({ page }: { page: Page }): Promise<void> {
  const initial = documentWithPlan(), plan = initial.facilities[0].floorplan!, item = makeObject('furniture', 3, 3, 4); item.name = '机'; plan.objects.push(item); await open(page, initial);
  await clickCell(page, 3, 3); await page.getByRole('button', { name: '形状を変更', exact: true }).click(); await expect(page.getByRole('slider', { name: 'ブラシサイズ' })).toBeVisible(); await expect(page.locator('#brush-size')).toHaveValue('4'); await clickCell(page, 4, 3); await page.getByRole('button', { name: '形状を確定', exact: true }).click(); let doc = await saved(page); expect(doc.facilities[0].floorplan!.objects[0]).not.toHaveProperty('brushed'); expect(doc.facilities[0].floorplan!.objects[0].cells).toHaveLength(32);
  await page.getByRole('button', { name: '形状を変更', exact: true }).click(); await page.getByRole('group', { name: '形状変更パレット' }).getByRole('button', { name: '消しゴム', exact: true }).click(); await clickCell(page, 4, 3); await page.getByRole('button', { name: '形状を確定', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan!.objects[0].cells).toHaveLength(16);
  await page.getByRole('button', { name: '消しゴム', exact: true }).click(); for (const box of await page.locator('[data-erase-target]').all()) await setSwitch(box.getByRole('switch'), await box.getAttribute('data-erase-target') === 'floors'); await clickCell(page, 3, 3); await expect(page.locator('#toast')).toContainText('床材'); doc = await saved(page); expect(doc.facilities[0].floorplan!.floors['12,12']).toBe('wood');
  for (const box of await page.locator('[data-erase-target]').all()) await setSwitch(box.getByRole('switch'), await box.getAttribute('data-erase-target') === 'objects'); await clickCell(page, 3, 3); expect((await saved(page)).facilities[0].floorplan!.objects).toHaveLength(0); await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan!.objects).toHaveLength(1);
  await page.getByRole('button', { name: '家具', exact: true }).click(); await clickCell(page, 8, 3); await expect(page.locator('#toast')).toContainText('床材'); await expect(page.getByRole('dialog')).toHaveCount(0);
  const status = page.locator('#status'); await expect(status).toContainText('床材');
  await page.getByRole('button', { name: '景観', exact: true }).click(); await expect(status).toBeEmpty();
  await clickCell(page, 2, 3); await expect(status).toContainText('屋外'); await page.getByRole('button', { name: '水域', exact: true }).click(); await clickCell(page, 8, 3); await page.getByRole('button', { name: '景観', exact: true }).click(); await clickCell(page, 8, 3); await expect(page.locator('#toast')).toContainText('水域');
  await page.getByRole('button', { name: '砂利', exact: true }).click(); await clickCell(page, 8, 3); await page.getByRole('button', { name: '景観', exact: true }).click(); await clickCell(page, 8, 3); await configure(page, '庭石', '#777777'); expect((await saved(page)).facilities[0].floorplan!.paint['34,14']).toBe('gravel');
}
test('家具の形状ブラシ・消去・床破壊取消、景観の水域拒否と砂利', editing);

/** キャンバス上をドラッグする。@param page 画面 @param a 始点（基準セル） @param b 終点（基準セル） @returns 完了 */
async function drag(page: Page, a: [number, number], b: [number, number]): Promise<void> { const box = (await page.locator('#map-canvas').boundingBox())!; await page.mouse.move(box.x + 32 + a[0] * 32, box.y + 32 + a[1] * 32); await page.mouse.down(); await page.mouse.move(box.x + 32 + b[0] * 32, box.y + 32 + b[1] * 32, { steps: 8 }); await page.mouse.up(); }
/** 移動・アンカー・名称の独立移動とパレットのドロップを確認する。@param fixture 画面 @returns 完了 */
async function moving({ page }: { page: Page }): Promise<void> {
  const doc = documentWithPlan(), item = makeObject('furniture', 2, 2, 4); item.name = '椅子'; doc.facilities[0].floorplan!.objects.push(item); await open(page, doc);
  await drag(page, [2.5, 2.5], [3.5, 2.5]); let result = (await saved(page)).facilities[0].floorplan!.objects[0]; expect(result.origin.X).toBe(3); expect(result.origin.Y).toBe(2);
  await drag(page, [4, 3], [5, 3.5]); result = (await saved(page)).facilities[0].floorplan!.objects[0]; expect(result.cells).toHaveLength(48);
  await page.keyboard.down('Meta'); await drag(page, [3.5, 2.5], [4, 2.75]); await page.keyboard.up('Meta'); const movedLabel = (await saved(page)).facilities[0].floorplan!.objects[0]; expect(movedLabel.cells).toEqual(result.cells); expect(movedLabel.origin).toEqual(result.origin); expect(movedLabel.label).not.toEqual(result.label);
  await page.getByRole('button', { name: '表示を設定', exact: true }).click();
  const dialog = page.getByRole('dialog'), name = dialog.getByLabel('名称', { exact: true });
  await name.click();
  await expect(dialog.getByRole('option')).toHaveText(['椅子']);
  await expect(name).toHaveAttribute('aria-expanded', 'true');
  await expect(dialog.getByLabel('幅（m）')).toHaveCount(0);
  await expect(dialog.locator('.name-history')).toHaveCount(0);
  await name.fill('腰掛け'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click(); expect((await saved(page)).facilities[0].floorplan!.objects[0].label).toEqual(movedLabel.label);
  const canvas = page.locator('#map-canvas'); await page.locator('#plan-landscape-palette').dragTo(canvas, { targetPosition: { x: 32 + 8.5 * 32, y: 32 + 5.5 * 32 } }); await expect(page.getByRole('dialog')).toContainText('景観を設置'); await configure(page, '石灯籠', '#888888'); expect((await saved(page)).facilities[0].floorplan!.objects).toHaveLength(2);
}
test('家具の移動・矩形アンカー・名称だけ移動・景観パレットからのドロップ', moving);

/** 景観は水域、家具は床のない帯を移動プレビューで越え、離した位置だけ検証する。@param fixture 画面 @returns 完了 */
async function dropValidation({ page }: { page: Page }): Promise<void> {
  const doc = documentWithPlan(), plan = doc.facilities[0].floorplan!, landscape = makeObject('landscape', 8, 2, 4), furniture = makeObject('furniture', 3, 2, 4); landscape.name = '洗い場'; furniture.name = '机'; plan.objects.push(landscape, furniture);
  for (let y = 16; y < 28; y++) for (let x = 4; x < 48; x++) { delete plan.floors[key(x, y)]; plan.paint[key(x, y)] = 'water'; }
  await open(page, doc);
  const canvas = page.locator('#map-canvas'), box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + 32 + 8.5 * 32, box.y + 32 + 2.5 * 32); await page.mouse.down(); await page.mouse.move(box.x + 32 + 8.5 * 32, box.y + 32 + 5.5 * 32, { steps: 8 });
  const previewColor = await canvas.evaluate(
    /** 移動途中の水域上で設置物の塗り色を読む。@param element キャンバス @returns RGB */
    (element: HTMLCanvasElement) => { const ratio = element.width / element.getBoundingClientRect().width; return Array.from(element.getContext('2d')!.getImageData(Math.round((32 + 8.125 * 32) * ratio), Math.round((32 + 5.125 * 32) * ratio), 1, 1).data).slice(0, 3); });
  expect(previewColor).toEqual([134, 171, 112]);
  await page.mouse.move(box.x + 32 + 8.5 * 32, box.y + 32 + 8.5 * 32, { steps: 8 }); await page.mouse.up(); const moved = await saved(page); expect(moved.facilities[0].floorplan!.objects[0].origin.Y).toBe(8);
  await drag(page, [8.5, 8.5], [8.5, 5.5]); await expect(page.locator('#toast')).toContainText('水域'); expect(await saved(page)).toEqual(moved);
  await drag(page, [3.5, 2.5], [3.5, 8.5]); const furnitureMoved = await saved(page); expect(furnitureMoved.facilities[0].floorplan!.objects[1].origin.Y).toBe(8);
  await drag(page, [3.5, 8.5], [3.5, 5.5]); await expect(page.locator('#toast')).toContainText('床材'); expect(await saved(page)).toEqual(furnitureMoved);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(await saved(page)).toEqual(moved); await page.getByRole('button', { name: 'やり直す', exact: true }).click(); expect(await saved(page)).toEqual(furnitureMoved);
}
test('水域・床なしを越える移動プレビュー、ドロップ判定・不正配置取消・Undo／Redo', dropValidation);

/** 家具・景観をコピーし、制約を守った独立複製と履歴を確認する。@param fixture 画面 @returns 完了 */
async function copyingObjects({ page }: { page: Page }): Promise<void> {
  const doc = documentWithPlan(), plan = doc.facilities[0].floorplan!, furniture = makeObject('furniture', 3, 3, 4), garden = makeObject('landscape', 8, 3, 4); furniture.name = '机'; furniture.writing = 'vertical'; garden.name = '庭石'; plan.objects.push(furniture, garden); doc.objectNames.furniture=['机']; await open(page, doc);
  await clickCell(page, 3, 3); await page.keyboard.press('Meta+c'); await expect(page.locator('#status')).toContainText('コピーしました'); await page.keyboard.press('Meta+v'); await expect(page.locator('#status')).toContainText('貼り付け先'); await clickCell(page, 8, 5); await expect(page.locator('#toast')).toContainText('床材'); expect(await saved(page)).toEqual(doc);
  await page.keyboard.press('Meta+v'); await clickCell(page, 5, 5); let result = await saved(page); expect(result.facilities[0].floorplan!.objects).toHaveLength(3); const copy = result.facilities[0].floorplan!.objects[2]; expect(copy.id).not.toBe(furniture.id); expect(copy.cells).toEqual(furniture.cells); expect(copy.writing).toBe('vertical'); expect(copy).not.toHaveProperty('brushed'); expect(copy.origin.X).toBe(5); expect(copy.name).toBe('机');
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(await saved(page)).toEqual(doc); await page.getByRole('button', { name: 'やり直す', exact: true }).click(); expect(await saved(page)).toEqual(result);
  await clickCell(page, 8, 3); await page.getByRole('button', { name: '編集', exact: true }).click(); await page.locator('#context').getByRole('button', { name: 'コピー', exact: true }).click(); await page.getByRole('button', { name: '編集', exact: true }).click(); await page.locator('#context').getByRole('button', { name: 'ペースト', exact: true }).click(); await clickCell(page, 8, 6); result = await saved(page); expect(result.facilities[0].floorplan!.objects).toHaveLength(4); expect(result.facilities[0].floorplan!.objects[3].name).toBe('庭石');
  await page.keyboard.press('Meta+v'); await page.keyboard.press('Escape'); await clickCell(page, 8, 8); expect(await saved(page)).toEqual(result);
}
test('家具・景観のコピーとペースト、独立ID・配置制約・取消・Undo／Redo', copyingObjects);

/** 施設は間取りも独立複製し、重複配置を拒否する。@param fixture 画面 @returns 完了 */
async function copyingFacilities({ page }: { page: Page }): Promise<void> {
  const doc = documentWithPlan(); for (const item of doc.facilities[0].floorplan?.objects ?? []) { let id = doc.palettes.floorplan[0].id; for (const entry of doc.palettes.floorplan) if (entry.color === item.color) id = entry.id; applyPalette(doc, 'floorplan', item, id); } await page.goto('/'); await openFixture(page, doc, 'copy.smepkg'); await enterRegionFromWorld(page);
  await clickCell(page, 2, 2); await expect(page.locator('#selection-actions [data-action=floorplan]')).toBeEnabled(); await page.keyboard.press('Meta+c'); await expect(page.locator('#status')).toContainText('コピーしました'); await page.keyboard.press('Meta+v'); await clickCell(page, 2, 2); await expect(page.locator('#toast')).toContainText('重ならない'); expect(await saved(page)).toEqual(doc); await page.keyboard.press('Meta+v'); await clickCell(page, 6, 2);
  const result = await saved(page); expect(result.facilities).toHaveLength(2); expect(result.facilities[1].id).not.toBe(result.facilities[0].id); expect(result.facilities[1].floorplan!.id).not.toBe(result.facilities[0].floorplan!.id); expect(result.facilities[1].floorplan!.floors).toEqual(result.facilities[0].floorplan!.floors);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(await saved(page)).toEqual(doc);
}
test('施設のコピーとペーストは間取りを独立複製し、重複拒否とUndo', copyingFacilities);

/** 家具・景観の形状ブラシで基準・半分・分割セルと選択サイズ消去を確認する。@param fixture 画面 @returns 完了 */
async function shapeBrushSizes({ page }: { page: Page }): Promise<void> {
  for (const kind of ['furniture', 'landscape'] as const) {
    const doc = documentWithPlan(), plan = doc.facilities[0].floorplan!; if (kind === 'landscape') plan.floors = {};
    plan.objects.push(makeObject(kind, 3, 3, 4)); await open(page, doc); await clickCell(page, 3, 3);
    await page.getByRole('button', { name: '形状を変更', exact: true }).click();
    const slider = page.getByRole('slider', { name: 'ブラシサイズ' }); await expect(slider).toHaveValue('4');
    const palette = page.getByRole('group', { name: '形状変更パレット' });
    const finish = page.getByRole('button', { name: '形状を確定', exact: true });
    const shape = page.getByRole('button', { name: '形状を変更', exact: true });
    const free = palette.getByRole('button', { name: 'フリー', exact: true });
    const erase = palette.getByRole('button', { name: '消しゴム', exact: true });
    const added = await saved(page);
    await clickCell(page, 4, 3);
    expect((await saved(page)).facilities[0].floorplan!.objects).toEqual(added.facilities[0].floorplan!.objects);
    await finish.click();
    expect((await saved(page)).facilities[0].floorplan!.objects[0].cells).toHaveLength(32);
    await shape.click();
    await erase.click(); await clickCell(page, 4, 3);
    await free.click(); await slider.fill('2'); await clickCell(page, 4, 3); await finish.click();
    expect((await saved(page)).facilities[0].floorplan!.objects[0].cells).toHaveLength(20);
    await shape.click();
    await slider.fill('1'); await clickCell(page, 5, 3); await finish.click();
    expect((await saved(page)).facilities[0].floorplan!.objects[0].cells).toHaveLength(21);
    await shape.click();
    await erase.click(); await slider.fill('1'); await clickCell(page, 5, 3);
    await slider.fill('2'); await clickCell(page, 4, 3); await finish.click();
    expect((await saved(page)).facilities[0].floorplan!.objects[0].cells).toHaveLength(16);
    await page.screenshot({ path: pngPath(`shape-brush-${kind}.png`) });
  }
}
test('家具と景観の形状ブラシは基準セル標準・1／2／4サイズ・選択サイズ消去', shapeBrushSizes);

/** 家具・景観を壁へ吸着させ、小数原点と相対名位置を保存・編集・履歴で維持する。@param fixture 画面 @returns 完了 */
async function wallSnapping({ page }: { page: Page }): Promise<void> {
  for (const kind of ['furniture', 'landscape'] as const) {
    const doc = documentWithPlan(), plan = doc.facilities[0].floorplan!; if (kind === 'landscape') plan.floors = {};
    const item = makeObject(kind, 4, 3, 4); item.name = kind === 'furniture' ? '机' : '植木'; plan.objects.push(item);
    plan.walls = [{ id: 'snap-wall', kind: 'wall', start: { X: 3, Y: 2, SX: 0, SY: 0 }, end: { X: 3, Y: 6, SX: 0, SY: 0 } }];
    await open(page, doc); await drag(page, [4.5, 3.5], [3.5, 3.5]); let loaded = await saved(page), snapped = loaded.facilities[0].floorplan!.objects[0];
    expect(snapped.origin).toEqual({ X: 3, Y: 3, SX: .375, SY: 0 }); expect(snapped.label).toEqual(item.label); expect(snapped.cells).toEqual(item.cells);
    await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan!.objects[0].origin).toEqual(item.origin);
    await page.getByRole('button', { name: 'やり直す', exact: true }).click();
    await page.keyboard.down('Meta'); await drag(page, [3.5, 3.5], [3.75, 3.75]); await page.keyboard.up('Meta');
    const manualLabel = (await saved(page)).facilities[0].floorplan!.objects[0].label; expect(manualLabel).not.toEqual(item.label);
    await drag(page, [4.09375, 4], [4.59375, 4.25]); snapped = (await saved(page)).facilities[0].floorplan!.objects[0];
    expect(snapped.cells).toHaveLength(30); expect(snapped.label).toEqual(manualLabel); expect(snapped.origin.SX).toBe(.375);
    await page.getByRole('button', { name: '形状を変更', exact: true }).click(); await page.locator('#brush-size').fill('1'); await page.locator('#brush-size').dispatchEvent('input'); await clickCell(page, 5, 3); await page.getByRole('button', { name: '形状を確定', exact: true }).click();
    const savedWork = await downloadWork(page);
    loaded = await readSavedModel(savedWork); snapped = loaded.facilities[0].floorplan!.objects[0]; expect(snapped.label).toEqual(manualLabel); expect(snapped.cells.length).toBeGreaterThan(30);
    for (const at of snapped.cells) expect(at).toMatch(/^\d+,\d+$/);
    await page.goto('/');
    await openSavedWork(page, savedWork, 'objects.smepkg');
    await enterObjectPlan(page);
    expect((await saved(page)).facilities[0].floorplan!.objects[0]).toEqual(snapped);
    await clickCell(page, 3, 3); await page.getByRole('button', { name: '名称を中央に戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan!.objects[0].label).not.toEqual(manualLabel);
    await page.locator('#map-canvas').screenshot({ path: pngPath(`wall-snap-${kind}.png`) });
  }
}
test('家具・景観の壁表面スナップ・相対名位置・小数原点のサイズと形状編集・保存と履歴', wallSnapping);

/** 指定倍率のキャンバスを基準セル座標でドラッグする。@param page 画面 @param scale 1mの画素数 @param a 開始基準セル座標 @param b 終了基準セル座標 @param size 操作中の寸法表示の期待値 @returns 完了 */
async function scaledDrag(page: Page, scale: number, a: [number, number], b: [number, number],size?:string): Promise<void> {
  const box = (await page.locator('#map-canvas').boundingBox())!, scroll = await page.locator('#stage').evaluate(
    /** 現在の表示原点を求める。@param element スクロール領域 @returns スクロール位置 */
    element => ({ x: element.scrollLeft, y: element.scrollTop })
  ), ox = box.x + 32 + VIEW_MARGIN - scroll.x, oy = box.y + 32 + VIEW_MARGIN - scroll.y;
  await page.mouse.move(ox + a[0] * scale, oy + a[1] * scale); await page.mouse.down(); await page.mouse.move(ox + b[0] * scale, oy + b[1] * scale, { steps: 8 });
  if(size)await expect(page.locator('#resize-size')).toHaveText(size);
  await page.mouse.up();
}
test('300%で柱の半セル位置に家具を新規配置し、L字の内角を別の柱に合わせて保存する',
  /** 実際のクリックとドラッグ、履歴、保存再読込を通して原点と形状を比較する。@param context 画面 @returns 完了 */
  async ({page}) => {
    const doc=documentWithPlan(), plan=doc.facilities[0].floorplan!;
    plan.pillars=[
      {id:'upper',origin:point(12.5,12.5,4),width:1,height:1},
      {id:'lower',origin:point(12.5,20.5,4),width:1,height:1},
    ];
    const desk=makeObject('furniture',5,5,4);
    desk.name='L字机';
    desk.cells=desk.cells.filter(/** 左上を切り欠く。@param at 相対セル @returns 机に残すセルか */ at=>at!=='0,0');
    plan.objects.push(desk);
    await open(page,doc);
    for (let i=0;i<5;i++) await page.getByRole('button',{name:'拡大',exact:true}).click();
    await expect(page.locator('#zoom').locator('input')).toHaveValue('300');
    await page.locator('#stage').evaluate(
      /** 操作範囲を画面に入れる。@param stage スクロール領域 @returns なし */
      stage=>stage.scrollTo(480,480));
    await page.getByRole('button',{name:'家具',exact:true}).click();
    await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:3.6,y:3.1})});
    await configure(page,'棚','#b17443');
    expect((await saved(page)).facilities[0].floorplan!.objects[1].origin).toEqual(point(13.5,12,4));
    await scaledDrag(page,96,[5.5,5.5],[3.5,5.5]);
    const moved=(await saved(page)).facilities[0].floorplan!.objects;
    expect(moved[0]).toMatchObject({origin:point(12.5,20.5,4),cells:desk.cells,label:desk.label});
    await page.getByRole('button',{name:'戻す',exact:true}).click();
    expect((await saved(page)).facilities[0].floorplan!.objects[0].origin).toEqual(desk.origin);
    await page.getByRole('button',{name:'やり直す',exact:true}).click();
    const work=await downloadWork(page);
    await page.goto('/');
    await openSavedWork(page,work,'objects.smepkg');
    await enterObjectPlan(page);
    const reopened=(await saved(page)).facilities[0].floorplan!;
    expect(reopened.objects).toEqual(moved);
    expect(reopened.pillars).toEqual(plan.pillars);
  });

/** 300%で一度動かしてから壁へ戻し、平行移動と再吸着がキャンセルされないことを確認する。@param fixture 画面 @returns 完了 */
async function zoomedWallSnapping({ page }: { page: Page }): Promise<void> {
  for (const kind of ['furniture', 'landscape'] as const) {
    const doc = documentWithPlan(), plan = doc.facilities[0].floorplan!; if (kind === 'landscape') plan.floors = {};
    const item = makeObject(kind, 4, 3, 4); item.name = kind === 'furniture' ? '机' : '植木'; plan.objects.push(item);
    plan.walls = [{ id: 'wall', kind: 'wall', start: { X: 3, Y: 2, SX: 0, SY: 0 }, end: { X: 3, Y: 7, SX: 0, SY: 0 } }];
    await open(page, doc); for (let i = 0; i < 5; i++) await page.getByRole('button', { name: '拡大', exact: true }).click(); await expect(page.locator('#zoom').locator('input')).toHaveValue('300');
    await page.locator('#stage').evaluate(
      /** ズーム後も対象を画面内に保つ。@param element スクロール領域 @returns なし */
      element => element.scrollTo(480, 480)
    );
    await scaledDrag(page, 96, [4.5, 3.5], [3.5, 3.5]); let result = (await saved(page)).facilities[0].floorplan!.objects[0]; expect(result.origin).toEqual({ X: 3, Y: 3, SX: .375, SY: 0 });
    await scaledDrag(page, 96, [3.5, 3.5], [3.5, 4.5]); result = (await saved(page)).facilities[0].floorplan!.objects[0]; expect(result.origin).toEqual({ X: 3, Y: 4, SX: .375, SY: 0 });
    await scaledDrag(page, 96, [3.5, 4.5], [4.5, 4.5]); result = (await saved(page)).facilities[0].floorplan!.objects[0]; expect(result.origin).toEqual({ X: 4, Y: 4, SX: 0, SY: 0 });
    await scaledDrag(page, 96, [4.5, 4.5], [3.5, 4.5]); result = (await saved(page)).facilities[0].floorplan!.objects[0]; expect(result.origin).toEqual({ X: 3, Y: 4, SX: .375, SY: 0 }); expect(result.label).toEqual(item.label);
  }
}
test('300%表示でも家具・景観を壁へ再吸着し、壁沿い移動と離脱を修飾キーなしで行える', zoomedWallSnapping);

/** 拡大した壁の中心から8px離れた描画内側を選択できる。@param fixture 画面 @returns 完了 */
async function wallEdgeSelection({ page }: { page: Page }): Promise<void> {
  const doc = documentWithPlan(), plan = doc.facilities[0].floorplan!;
  plan.walls = [{ id: 'wall-edge', kind: 'wall', start: { X: 3, Y: 2, SX: 0, SY: 0 }, end: { X: 3, Y: 7, SX: 0, SY: 0 } }];
  await open(page, doc); for (let i = 0; i < 5; i++) await page.getByRole('button', { name: '拡大', exact: true }).click(); await expect(page.locator('#zoom').locator('input')).toHaveValue('300');
  await page.locator('#stage').evaluate(
    /** 対象の壁を表示領域に入れる。@param element スクロール領域 @returns なし */
    element => element.scrollTo(480, 480)
  );
  await page.locator('#map-canvas').click({ position: { x: 32 + 3 * 96 + 8, y: 32 + 4 * 96 } });
  await expect(page.locator('#selection-info')).toHaveText('壁');
  await expect(page.locator('#selection-details')).toContainText('5m');
  await expect(page.getByRole('button', { name: '壁を削除', exact: true })).toBeVisible();
}
test('300%の壁は中心から7pxを越える描画内側もクリックで選択できる', wallEdgeSelection);

/** 同種の設置物を壁沿いに寄せ、コピー・保存・Undoでも接触と名前を維持する。@param fixture 画面 @returns 完了 */
async function neighboringObjects({ page }: { page: Page }): Promise<void> {
  for (const kind of ['furniture','landscape'] as const) for (const scale of [32,96]) {
    const doc=documentWithPlan(),plan=doc.facilities[0].floorplan!;
    for (const at of plan.site) { if(kind==='furniture')plan.floors[at]='wood';else delete plan.floors[at]; }
    const target=makeObject(kind,3,3,4),item=makeObject(kind,6,3,4);target.name=kind==='furniture'?'姿見':'植木';item.name=kind==='furniture'?'箪笥':'庭石';
    target.origin={X:3,Y:3,SX:.375,SY:.375};target.cells=[];for(let y=0;y<4;y++)for(let x=0;x<8;x++)target.cells.push(`${x},${y}`);item.origin={X:6,Y:3,SX:0,SY:.375};plan.objects.push(target,item);
    plan.walls=[{id:'left',kind:'wall',start:{X:3,Y:2,SX:0,SY:0},end:{X:3,Y:6,SX:0,SY:0}},{id:'top',kind:'wall',start:{X:2,Y:3,SX:0,SY:0},end:{X:10,Y:3,SX:0,SY:0}}];
    await open(page,doc);if(scale===96)for(let i=0;i<5;i++)await page.getByRole('button',{name:'拡大',exact:true}).click();
    await page.locator('#stage').evaluate(/** 対象を表示する。@param stage 表示領域 @returns なし */ stage=>stage.scrollTo(480,480));
    await scaledDrag(page,scale,[6.5,3.5],[5.5,3.5]);let result=await saved(page),snapped=result.facilities[0].floorplan!.objects[1];expect(snapped.origin).toEqual({X:5,Y:3,SX:.375,SY:.375});expect(snapped.label).toEqual(item.label);expect(snapped.cells).toEqual(item.cells);
    await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan!.objects[1].origin).toEqual(item.origin);await page.getByRole('button',{name:'やり直す',exact:true}).click();
    await scaledDrag(page,scale,[5.5,3.5],[5.5,3.5]);await page.keyboard.press('Meta+c');await page.keyboard.press('Meta+v');const canvas=page.locator('#map-canvas'),box=(await canvas.boundingBox())!,targetPosition={x:32+6.5*scale,y:32+3.5*scale};await page.mouse.move(box.x+targetPosition.x,box.y+targetPosition.y);await expect(page.locator('#paste-guide-status')).toHaveAttribute('data-origin','26,14');await canvas.click({position:targetPosition});
    const savedWork = await downloadWork(page);
    result = await readSavedModel(savedWork);expect(result.facilities[0].floorplan!.objects).toHaveLength(3);expect(result.facilities[0].floorplan!.objects[2].origin).toEqual({X:6,Y:3,SX:2,SY:2});expect(result.facilities[0].floorplan!.objects[2].label).toEqual(item.label);
    await page.goto('/');
    await openSavedWork(page, savedWork, 'objects.smepkg');
    await enterObjectPlan(page);
    expect((await saved(page)).facilities[0].floorplan!.objects).toEqual(result.facilities[0].floorplan!.objects);
  }
}
test('家具同士・景観同士を100%と300%で壁沿いに寄せ、コピー・保存・履歴を維持する',neighboringObjects);

/** 倍率とスクロールを考慮してペーストガイドの位置へ移動する。@param page 画面 @param x 基準列 @param y 基準行 @returns キャンバス内の位置 */
async function hoverPaste(page:Page,x:number,y:number):Promise<{x:number;y:number}>{const at=await canvasPoint(page,{x,y}),box=(await page.locator('#map-canvas').boundingBox())!;await page.mouse.move(box.x+at.x,box.y+at.y);return at;}
/** ガイド内部の色を取得する。@param page 画面 @param x 基準列 @param y 基準行 @returns RGB */
async function guideColor(page:Page,x:number,y:number):Promise<number[]>{const at=await canvasPoint(page,{x,y});return page.locator('#map-canvas').evaluate(/** 描画バッファ上のガイドを採色する。@param canvas キャンバス @param at CSS座標 @returns RGB */(canvas:HTMLCanvasElement,at)=>{const ratio=canvas.width/canvas.getBoundingClientRect().width;return Array.from(canvas.getContext('2d')!.getImageData(Math.round(at.x*ratio),Math.round(at.y*ratio),1,1).data).slice(0,3);},at);}
/** ガイドの色・障害物拒否と、Shiftで位置が変わらないことと倍率・スクロール後の実配置一致を検証する。@param fixture 画面 @returns 完了 */
async function pasteGuideWorkflow({page}:{page:Page}):Promise<void>{
 const doc=documentWithPlan(),plan=doc.facilities[0].floorplan!,furniture=makeObject('furniture',3,3,4),garden=makeObject('landscape',8,3,4);furniture.name='机';garden.name='庭石';plan.objects=[furniture,garden];await open(page,doc);await clickCell(page,3,3);await page.keyboard.press('Meta+c');await page.keyboard.press('Meta+v');const status=page.locator('#paste-guide-status');let at=await hoverPaste(page,3.5,3.5);await expect(status).toHaveAttribute('data-valid','false');await expect(status).toContainText('障害物があります');let rgb=await guideColor(page,3.125,3.125);expect(rgb[0]).toBeGreaterThan(rgb[1]);await page.locator('#map-canvas').click({position:at});expect((await saved(page)).facilities[0].floorplan!.objects).toHaveLength(2);
 await page.keyboard.press('Meta+v');at=await hoverPaste(page,5.5,5.5);await expect(status).toHaveAttribute('data-valid','true');await expect(status).toHaveAttribute('data-origin','22,22');rgb=await guideColor(page,5.625,5.625);expect(rgb[1]).toBeGreaterThan(rgb[0]);const expected=(await status.getAttribute('data-origin'))!.split(',').map(Number);await page.locator('#map-canvas').click({position:at});let current=(await saved(page)).facilities[0].floorplan!,copy=current.objects.at(-1)!;expect(position(copy.origin,4)).toEqual({x:expected[0],y:expected[1]});expect(copy.cells).toEqual(furniture.cells);await expect(status).toBeHidden();
 await page.keyboard.press('Meta+v');at=await hoverPaste(page,5.75,7.25);await expect(status).toHaveAttribute('data-origin','23,29');await page.keyboard.down('Shift');await expect(status).toHaveAttribute('data-origin','23,29');await page.locator('#map-canvas').click({position:at});await page.keyboard.up('Shift');current=(await saved(page)).facilities[0].floorplan!;expect(position(current.objects.at(-1)!.origin,4)).toEqual({x:23,y:29});
 await page.keyboard.press('Meta+v');await page.getByRole('button',{name:'拡大',exact:true}).click();await page.locator('#stage').evaluate(/** 表示原点をずらす。@param stage スクロール領域 @param margin 基準余白 @returns なし */(stage,margin)=>stage.scrollTo(margin+32,margin+48),VIEW_MARGIN);at=await hoverPaste(page,3.25,9.25);await expect(status).toBeVisible();await expect(status).toHaveAttribute('data-valid','true');await expect(status).toHaveAttribute('data-origin','13,37');await page.locator('#map-canvas').click({position:at});current=(await saved(page)).facilities[0].floorplan!;expect(position(current.objects.at(-1)!.origin,4)).toEqual({x:13,y:37});
 at=await hoverPaste(page,8.5,3.5);await page.locator('#map-canvas').click({position:at});await page.keyboard.press('Meta+c');await page.keyboard.press('Meta+v');at=await hoverPaste(page,8.5,7.5);await expect(status).toHaveAttribute('data-valid','true');await expect(status).toHaveAttribute('data-origin','34,30');await page.locator('#map-canvas').click({position:at});current=(await saved(page)).facilities[0].floorplan!;expect(current.objects.at(-1)!.kind).toBe('landscape');expect(position(current.objects.at(-1)!.origin,4)).toEqual({x:34,y:30});
 await page.keyboard.press('Meta+v');await hoverPaste(page,8.5,9.5);await expect(status).toBeVisible();await page.keyboard.press('Escape');await expect(status).toBeHidden();expect((await saved(page)).facilities[0].floorplan!.objects).toEqual(current.objects);
}
test('家具と景観のペーストガイド・赤い障害物表示・Shift非依存と倍率スクロールの位置一致',pasteGuideWorkflow);

/** 家具削除直後の名称候補とUndoを検証する。@param fixture 画面 @returns 完了 */
async function deleteFurnitureHistory({page}:{page:Page}):Promise<void>{
 const doc=documentWithPlan(),plan=doc.facilities[0].floorplan!,item=makeObject('furniture',3,3,4);item.name='削除する机';plan.objects=[item];doc.objectNames.furniture=[item.name];await open(page,doc);await clickCell(page,3,3);await page.keyboard.press('Delete');await page.getByRole('button',{name:'家具',exact:true}).click();await clickCell(page,5,5);await page.getByLabel('名称',{exact:true}).click();await expect(page.getByRole('dialog').getByRole('option')).toHaveCount(0);await page.keyboard.press('Escape');await page.getByRole('button',{name:'戻す',exact:true}).click();await page.getByRole('button',{name:'家具',exact:true}).click();await clickCell(page,5,5);await page.getByLabel('名称',{exact:true}).click();await expect(page.getByRole('dialog').getByRole('option')).toHaveText([item.name]);await page.keyboard.press('Escape');
}
test('家具削除で名称候補も消えUndoで復元する',deleteFurnitureHistory);

/** 保存前に新規名・改名が次の配置入力に結び付くことを確認する。@param fixture 画面 @returns 完了 */
async function unsavedFurnitureSuggestions({ page }: { page: Page }): Promise<void> {
  await open(page, documentWithPlan());
  const furniture = page.getByRole('button', { name: '家具', exact: true });
  const dialog = page.getByRole('dialog');
  await furniture.click();
  await clickCell(page, 3, 3);
  await configure(page, '作業机', '#b17443');

  /** 次の配置の実入力に結び付いた候補を調べる。@param expected 期待する候補 @returns 完了 */
  async function checkNext(expected: string): Promise<void> {
    await furniture.click();
    await clickCell(page, 5, 3);
    const input = dialog.getByLabel('名称', { exact: true });
    await expect(input).toBeVisible();
    await input.click();
    await expect(dialog.getByRole('option')).toHaveText([expected]);
    await dialog.getByRole('option', { name: expected }).click();
    await expect(input).toHaveValue(expected);
    await page.keyboard.press('Escape');
  }

  await checkNext('作業机');
  await page.getByRole('button', { name: '選択', exact: true }).first().click();
  await clickCell(page, 3, 3);
  await page.getByRole('button', { name: '表示を設定', exact: true }).click();
  await dialog.getByLabel('名称', { exact: true }).fill('製図机');
  await dialog.getByRole('button', { name: '確定', exact: true }).click();
  await checkNext('製図机');
}
test('家具の新規名と改名を未保存の次の配置候補に反映する', unsavedFurnitureSuggestions);

test('300%で家具を両壁に合わせ、端数を保存し、壁との重なり・形状変更の取消とUndoを確認する',
  /** 実寸の表示、再読込、壁の単独移動、ブラシの確定を順に試す。@param context 画面 @returns 完了 */
  async ({page})=>{
    const doc=documentWithPlan(),plan=doc.facilities[0].floorplan!,desk=makeObject('furniture',3,3,4);
    desk.origin=point(12.375,12,4);
    plan.objects.push(desk);
    plan.walls=[{id:'left',kind:'wall',start:point(12,8,4),end:point(12,22,4)},
                {id:'right',kind:'wall',start:point(21,8,4),end:point(21,22,4)}];
    await open(page,doc);
    for(let i=0;i<5;i++)await page.getByRole('button',{name:'拡大',exact:true}).click();
    await page.locator('#stage').evaluate(/** 操作範囲を表示する。@param stage スクロール領域 @returns なし */stage=>stage.scrollTo(480,480));
    await scaledDrag(page,96,[3.5,3.5],[3.5,3.5]);
    await scaledDrag(page,96,[4.09375,4],[5.15625,4],'206.25 cm × 100 cm');
    await expect(page.locator('#selection-details')).toContainText('2.0625m');
    const fitted=(await saved(page)).facilities[0].floorplan!.objects[0];
    expect(fitted.rectTrim).toEqual({right:.75,bottom:0});
    expect(fitted.origin).toEqual(desk.origin);
    await page.getByRole('button',{name:'戻す',exact:true}).click();
    expect((await saved(page)).facilities[0].floorplan!.objects[0].cells).toHaveLength(16);
    await page.getByRole('button',{name:'やり直す',exact:true}).click();
    const work=await downloadWork(page);
    await page.goto('/');
    await openSavedWork(page,work,'fitted.smepkg');
    await enterObjectPlan(page);
    expect((await saved(page)).facilities[0].floorplan!.objects[0]).toEqual(fitted);
    /** 下辺に1セルを足して確定を試す。@param なし @returns 完了 */
    async function extend():Promise<void>{
      await clickCell(page,3,3);
      await page.getByRole('button',{name:'形状を変更',exact:true}).click();
      await page.locator('#brush-size').fill('1');
      await page.locator('#brush-size').dispatchEvent('input');
      await drag(page,[3.5,4.125],[3.5,4.125]);
      await page.getByRole('button',{name:'形状を確定',exact:true}).click();
    }
    await extend();
    await expect(page.locator('#toast')).toContainText('壁・塀と重なる');
    await page.getByRole('button',{name:'形状編集をキャンセル',exact:true}).click();
    expect((await saved(page)).facilities[0].floorplan!.objects[0]).toEqual(fitted);
    await drag(page,[5.25,3.5],[5,3.5]);
    await expect(page.locator('#toast')).toContainText('家具・景観と重なる');
    expect((await saved(page)).facilities[0].floorplan!.walls).toEqual(plan.walls);
    await drag(page,[5.25,3.5],[6,3.5]);
    const moved=(await saved(page)).facilities[0].floorplan!;
    expect(moved.walls[1].start.X).toBe(6);
    expect(moved.objects[0]).toEqual(fitted);
    await extend();
    const changed=(await saved(page)).facilities[0].floorplan!.objects[0];
    expect(changed.cells).toHaveLength(37);
    expect(changed).not.toHaveProperty('rectTrim');
    await page.getByRole('button',{name:'戻す',exact:true}).click();
    expect((await saved(page)).facilities[0].floorplan!.objects[0]).toEqual(fitted);
  });

test('吸着先の壁を撤去して家具を選び直しても位置を保ち、移動と複製で実寸を維持する',
  /** 壁だけを削除し、壁との関連付けなしで編集できることを確認する。@param context 画面 @returns 完了 */
  async ({page})=>{
    const doc=documentWithPlan(),plan=doc.facilities[0].floorplan!,desk=makeObject('furniture',3,3,4);
    desk.origin=point(12.375,12,4);
    desk.rectTrim={right:.75,bottom:.5};
    plan.objects=[desk];
    plan.walls=[{id:'left',kind:'wall',start:point(12,8,4),end:point(12,22,4)}];
    await open(page,doc);
    const original=(await saved(page)).facilities[0].floorplan!.objects[0];
    await drag(page,[3,3.5],[3,3.5]);
    await page.getByRole('button',{name:'壁を削除',exact:true}).click();
    await clickCell(page,3,3);
    const after=(await saved(page)).facilities[0].floorplan!;
    expect(after.walls).toHaveLength(0);
    expect(after.objects[0]).toEqual(original);
    await drag(page,[3.5,3.5],[4.5,3.5]);
    const moved=(await saved(page)).facilities[0].floorplan!.objects[0];
    expect(moved.origin).not.toEqual(original.origin);
    expect(moved).toEqual({...original,origin:moved.origin});
    await page.keyboard.press('Meta+c');
    await page.keyboard.press('Meta+v');
    const target=await hoverPaste(page,4.5,5.5);
    await expect(page.locator('#paste-guide-status')).toHaveAttribute('data-valid','true');
    await page.locator('#map-canvas').click({position:target});
    const objects=(await saved(page)).facilities[0].floorplan!.objects;
    expect(objects).toHaveLength(2);
    expect(objects[1]).toEqual({...moved,id:objects[1].id,origin:point(18,22,4)});
    expect(objects[1].id).not.toEqual(moved.id);
  });
