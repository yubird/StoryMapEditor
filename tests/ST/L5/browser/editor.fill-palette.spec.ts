import { setSwitch } from '../../../helpers/switch.ts';
import { makeTestFixture as makeFixture } from '../../../helpers/package-codec.ts';
import { readPackageModel } from '../../../helpers/package.ts';
import { projectJSON } from '../../../../src/features/persistence/serialization.ts';
import { enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { selectFacility, selectCanvasAt } from '../../../helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture, decodeFixture } from '../../../helpers/package-codec.ts';
import { readFile } from 'node:fs/promises';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { registerRoomCells } from '../../../../src/features/floorplan/rooms.ts';
import { makeObject } from '../../../../src/features/placed-assets/objects.ts';
import { applyPalette } from '../../../../src/features/palette/palette.ts';
import { parseMapModel } from '../../../../src/features/persistence/files.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';
import { key, point, rectangle } from '../../../../src/utils/grid.ts';
import type { MapDocument } from '../../../../src/models/map.ts';

/** 保存された生のJSONから、別テストで検証する表示位置を除いて読む。@param page 画面 @returns JSON文書 */
async function saved(page: Page): Promise<any> { const pending = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click(); const doc = JSON.parse(projectJSON(await readPackageModel(new Blob([await readFile((await (await pending).path())!)])))); delete doc.viewport; return doc; }
/** 文書を読み込む。@param page 画面 @param doc 文書 @returns 完了 */
async function load(page: Page, doc: MapDocument): Promise<void> { await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'test.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) }); await enterRegionFromWorld(page); }
/** 先頭を表示する。@param page 画面 @returns 完了 */
async function reset(page: Page): Promise<void> { await page.locator('#stage').evaluate(/** 原点へ戻す。@param stage 領域 @param margin 余白 @returns なし */ (stage, margin) => { stage.scrollLeft = margin; stage.scrollTop = margin; }, VIEW_MARGIN); }
/** 分割セルをクリックする。@param page 画面 @param x 列 @param y 行 @returns 完了 */
async function clickCell(page: Page, x: number, y: number): Promise<void> { await page.locator('#map-canvas').click({ position: { x: 32 + (x + .5) * 8, y: 32 + (y + .5) * 8 } }); }
/** 地域と間取りの塗りつぶし・未閉塞拒否・Undoを確認する。@param fixture 画面 @returns 完了 */
async function fills({ page }: { page: Page }): Promise<void> {
  for (const mode of ['map', 'terrain', 'floor'] as const) {
    const floor = mode !== 'map';
    const doc = createDocument(), facility = addFacility(doc, 2, 2); facility.floorplan = createFloorplan(doc, facility, false); const view = floor ? facility.floorplan : doc;
    for (let i = 20; i <= 28; i++) { view.paint[key(i, 20)] = 'forest'; view.paint[key(i, 28)] = 'forest'; view.paint[key(20, i)] = 'forest'; view.paint[key(28, i)] = 'forest'; } view.paint['24,24'] = 'water';
    if (mode === 'floor') { facility.floorplan.entrances = []; facility.floorplan.site = rectangle({ x: 0, y: 0 }, { x: 47, y: 47 }); for (const value of Object.keys(view.paint)) if (value !== '24,24') facility.floorplan.floors[value as `${number},${number}`] = 'wood'; view.paint = {}; }
    await load(page, doc); if (floor) { await selectFacility(page, facility); await enterFloorplan(page); }
    const forest = page.getByRole('button', { name: mode === 'floor' ? '板張り' : '森林・林', exact: true }); await forest.hover(); await page.mouse.down(); await expect(page.getByRole('menu', { name: 'ブラシの描き方' })).toBeVisible(); await page.mouse.up(); await page.getByRole('menuitemradio', { name: '塗りつぶし' }).click(); await reset(page);
    await clickCell(page, mode === 'terrain' ? 23 : 24, mode === 'terrain' ? 23 : 24); const result = parseMapModel(JSON.stringify(await saved(page))), paint = mode === 'floor' ? result.facilities[0].floorplan!.floors : floor ? result.facilities[0].floorplan!.paint : result.paint; expect(Object.keys(paint)).toHaveLength(81); expect(paint['24,24']).toBe(mode === 'floor' ? 'wood' : mode === 'terrain' ? 'water' : 'forest'); expect(paint['23,23']).toBe(mode === 'floor' ? 'wood' : 'forest');
    await clickCell(page, 40, 40); await expect(page.locator('#toast')).toContainText('閉じた範囲'); expect(parseMapModel(JSON.stringify(await saved(page)))).toEqual(result);
    await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(parseMapModel(JSON.stringify(await saved(page)))).toEqual(doc);
    await page.getByRole('button', { name: 'やり直す', exact: true }).click(); expect(parseMapModel(JSON.stringify(await saved(page)))).toEqual(result);
  }
}
test('地域・間取りで同じブラシの閉塞内を塗りつぶし、開放拒否とUndo／Redo', fills);

/** 名前付きパレットの追加・選択・変更連動・モード分離と参照保存を確認する。@param fixture 画面 @returns 完了 */
async function colors({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan; plan.entrances = []; plan.site = rectangle({ x: 0, y: 0 }, { x: 47, y: 47 });
  doc.palettes.floorplan.push({ id: 'stone', name: '石色', color: '#86ab70' });
  const a = makeObject('landscape', 2, 2, 4), b = makeObject('landscape', 4, 2, 4); a.name = '庭石A'; b.name = '庭石B'; plan.objects.push(a, b); applyPalette(doc, 'floorplan', a, 'stone'); applyPalette(doc, 'floorplan', b, 'stone');
  doc.labels.push({ id: 'area', name: '地域名', cells: ['60,60'], label: point(60, 60, 4), fontSize: 18, showRange: true, paletteId: 'standard', fillColor: '#86ab70' });
  await load(page, doc);
  await expect(page.locator('#named-palette-panel').getByRole('button', { name: '色を追加', exact: true })).toHaveCount(0);
  await expect(page.locator('#named-palette-panel').getByRole('button', { name: '名前・色を変更', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '編集', exact: true }).click(); await page.locator('#context').getByRole('button', { name: 'カラーパレット', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('heading')).toHaveText('カラーパレット');
  await page.getByRole('dialog').getByRole('button', { name: '色を追加', exact: true }).click();
  const row = page.getByRole('dialog').locator('.palette-row').last(); await row.locator('input[name=name]').fill('商業地'); await row.locator('[name=color]').fill('#aa5533');
  await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await page.locator('.extension-panel-rail [data-panel=palette]').click();
  await selectCanvasAt(page, { x: 15, y: 15 }); await page.getByRole('button', { name: '色を選択', exact: true }).click();
  await expect(page.getByRole('dialog').locator('.palette-row').filter({ hasText: '商業地' })).toContainText('#aa5533');
  await page.getByRole('dialog').getByRole('button', { name: '商業地', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: '色を選択', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: '商業地', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click();
  await selectFacility(page, facility); await enterFloorplan(page);
  await page.getByRole('button', { name: 'カラーパレット', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('heading')).toHaveText('カラーパレット');
  await expect(page.getByRole('dialog').locator('.palette-row')).toHaveCount(2);
  await page.getByRole('dialog').locator('[name=color]').last().fill('#ff0000'); await page.getByRole('dialog').getByRole('button', { name: '色を追加', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click();
  expect((await saved(page)).palettes.floorplan).toEqual(doc.palettes.floorplan);
  await expect(page.locator('.palette-editor')).toBeVisible();
  await expect(page.getByRole('dialog').locator('input[name=name]').first()).toHaveAttribute('readonly', ''); await page.getByRole('dialog').locator('[name=color]').last().fill('#336699');
  await page.screenshot({ path: 'test-results/palette-editor.png' });
  await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  const raw = await saved(page), parsed = parseMapModel(JSON.stringify(raw)); expect(raw.facilities[0].floorplan.objects[0].color).toBeUndefined(); expect(raw.objectColors).toBeUndefined(); expect(raw.labels[0].fillColor).toBeUndefined(); expect(raw.labels[0].paletteId).toBeTruthy();
  expect(parsed.facilities[0].floorplan!.objects[0].color).toBe('#336699'); expect(parsed.facilities[0].floorplan!.objects[1].color).toBe('#336699'); expect(parsed.labels[0].fillColor).toBe('#aa5533'); expect(raw.palettes.floorplan).toHaveLength(2); expect(raw.palettes.map).toHaveLength(2);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); const restored = parseMapModel(JSON.stringify(await saved(page))); expect(restored.facilities[0].floorplan!.objects[0].color).toBe('#86ab70'); expect(restored.palettes.floorplan[1].name).toBe('石色');
  await page.getByRole('button', { name: 'やり直す', exact: true }).click(); await load(page, parsed); expect(parseMapModel(JSON.stringify(await saved(page)))).toEqual(parsed);
}
test('名前付きパレットの管理・使用中の複数要素への反映・モード分離・参照保存', colors);

/** 追加直後の色の削除、使用色の標準化、取消とUndo、モード分離を確認する。@param fixture 画面 @returns 完了 */
async function deleteColors({ page }: { page: Page }): Promise<void> {
  for (const scope of ['map', 'floorplan'] as const) {
    const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan; plan.entrances = []; plan.site = rectangle({ x: 0, y: 0 }, { x: 31, y: 31 });
    doc.palettes.map.push({ id: 'used', name: '使用色', color: '#123456' }); doc.palettes.floorplan.push({ id: 'used', name: '使用色', color: '#654321' });
    applyPalette(doc, 'map', facility, 'used'); const item = makeObject('landscape', 2, 2, 4); plan.objects.push(item); applyPalette(doc, 'floorplan', item, 'used');
    await load(page, doc); if (scope === 'floorplan') { await selectFacility(page, facility); await enterFloorplan(page); }
    await page.getByRole('button', { name: 'カラーパレット', exact: true }).click();
    const dialog = page.getByRole('dialog'); await expect(dialog.locator('.palette-row').first().locator('[data-palette-remove]')).toHaveCount(0);
    await dialog.getByRole('button', { name: '色を追加', exact: true }).click(); await dialog.getByRole('button', { name: '色3を削除', exact: true }).click(); await expect(dialog.locator('.palette-row')).toHaveCount(2);
    await dialog.getByRole('button', { name: '使用色を削除', exact: true }).click(); await page.getByRole('dialog').filter({ hasText: '使用中の色を削除' }).getByRole('button', { name: '削除', exact: true }).click(); await expect(dialog.locator('.palette-row')).toHaveCount(1);
    await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click(); expect(parseMapModel(JSON.stringify(await saved(page)))).toEqual(doc);
    await expect(dialog).toBeVisible(); await dialog.getByRole('button', { name: '使用色を削除', exact: true }).click(); await page.getByRole('dialog').filter({ hasText: '使用中の色を削除' }).getByRole('button', { name: '削除', exact: true }).click(); await dialog.getByRole('button', { name: '確定', exact: true }).click();
    const saveConfirmation = page.getByRole('dialog').filter({ hasText: '色の削除を保存' }); await expect(saveConfirmation).toContainText('Undo'); await saveConfirmation.getByRole('button', { name: 'キャンセル', exact: true }).click();
    const result = parseMapModel(JSON.stringify(await saved(page))); expect(result.palettes[scope]).toHaveLength(2);
    expect(result).toEqual(doc);
    await expect(dialog.locator('.palette-row')).toHaveCount(1);
    await dialog.getByRole('button', { name: '確定', exact: true }).click();
    const download = page.waitForEvent('download'); await page.getByRole('dialog').filter({ hasText: '色の削除を保存' }).getByRole('button', { name: '保存する', exact: true }).click();
    const savedDoc = parseMapModel((await decodeFixture(await readFile((await (await download).path())!))).toString());
    expect(savedDoc.palettes[scope]).toHaveLength(1);
    expect(scope === 'map' ? savedDoc.facilities[0].paletteId : savedDoc.facilities[0].floorplan!.objects[0].paletteId).toBe('standard');
    await expect(page.locator('#undo').getByRole('button')).toBeDisabled();
  }
}
test('パレットの×削除・追加色取消・使用色の標準化・モード分離・Undo／Redo', deleteColors);

test('使用中の色を除くパレットの取込は使用箇所を確認し取消できる', /** 取込による削除の確認と取消を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = createDocument(), facility = addFacility(doc, 2, 2);
  facility.name = '対象施設'; doc.palettes.map.push({ id: 'used', name: '使用色', color: '#123456' }); applyPalette(doc, 'map', facility, 'used');
  await load(page, doc); await page.getByRole('button', { name: 'カラーパレット', exact: true }).click();
  const editor = page.locator('.palette-editor'); await editor.getByRole('button', { name: 'インポート', exact: true }).click();
  const chooser = page.waitForEvent('filechooser'); await page.getByRole('button', { name: 'ファイルを選んで取り込む', exact: true }).click();
  await (await chooser).setFiles({ name: 'empty.smepalette', mimeType: 'application/x-storymap-palette', buffer: Buffer.from(JSON.stringify({ format: 'StoryMapEditorPalette', version: 1, palettes: { map: [doc.palettes.map[0]], floorplan: doc.palettes.floorplan } })) });
  const confirmation = page.getByRole('dialog').filter({ hasText: '使用中の色を置き換え' }); await expect(confirmation).toContainText('対象施設');
  await confirmation.getByRole('button', { name: 'キャンセル', exact: true }).click(); await expect(editor.locator('.palette-row')).toHaveCount(2);
  await expect(editor.getByRole('button', { name: 'キャンセル', exact: true })).toBeHidden();
  await page.locator('.extension-panel-rail [data-panel=palette]').click();
  expect(parseMapModel(JSON.stringify(await saved(page)))).toEqual(doc);
});

/** 両モードの単独保存、警告取消、仮取り込み・取消・確定・Undoを確認する。@param fixture 画面 @returns 完了 */
async function paletteFiles({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan; plan.entrances = []; plan.site = rectangle({ x: 0, y: 0 }, { x: 31, y: 31 });
  doc.palettes.map.push({ id: 'used', name: '地域使用色', color: '#123456' }); doc.palettes.floorplan.push({ id: 'used', name: '間取り使用色', color: '#654321' });
  applyPalette(doc, 'map', facility, 'used'); const object = makeObject('landscape', 2, 2, 4); plan.objects.push(object); applyPalette(doc, 'floorplan', object, 'used');
  await load(page, doc); await page.getByRole('button', { name: 'カラーパレット', exact: true }).click();
  const editor = page.locator('.palette-editor'); await expect(editor.locator('input[name=name]').first()).toHaveAttribute('readonly', ''); await editor.locator('[name=color]').nth(1).fill('#aabbcc');
  await editor.getByRole('tab', { name: '間取り', exact: true }).click();
  await expect(editor.getByRole('tab', { name: '間取り', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(editor.locator('input[name=name]').last()).toHaveValue('間取り使用色');
  for (const control of await editor.locator('.palette-list input, .palette-list button, [data-palette-add]').all()) await expect(control).toHaveAttribute('disabled', '');
  const pending = page.waitForEvent('download'); await editor.getByRole('button', { name: 'エクスポート', exact: true }).click(); const file = await pending; expect(file.suggestedFilename()).toBe('カラーパレット.smepalette');
  const exported = JSON.parse((await readFile((await file.path())!)).toString()); expect(exported.palettes.map[0].name).toBe('標準色'); expect(exported.palettes.map[1].color).toBe('#aabbcc'); expect(exported.palettes.floorplan[1].name).toBe('間取り使用色');
  await editor.getByRole('tab', { name: '地域', exact: true }).click();
  await expect(editor.locator('[name=color]').nth(1)).toHaveValue('#aabbcc');
  await editor.getByRole('button', { name: 'インポート', exact: true }).click(); const warning = page.getByRole('dialog').filter({ hasText: 'パレットをインポートしますか？' }); await expect(warning).toContainText('地域用・間取り用の両パレット'); await warning.getByRole('button', { name: 'キャンセル', exact: true }).click(); await expect(editor.locator('.palette-row')).toHaveCount(2);
  await editor.getByRole('button', { name: 'キャンセル', exact: true }).click(); expect(parseMapModel(JSON.stringify(await saved(page)))).toEqual(doc);
  await expect(editor).toBeVisible();
  await editor.getByRole('button', { name: 'インポート', exact: true }).click();
  const sharedChooser = page.waitForEvent('filechooser'); await page.getByRole('button', { name: 'ファイルを選んで取り込む', exact: true }).click();
  await (await sharedChooser).setFiles({ name: '共通.smepalette', mimeType: 'application/x-storymap-palette', buffer: Buffer.from(JSON.stringify(exported)) });
  await expect(editor.getByRole('status')).toContainText('共通.smepaletteを取り込みました');
  await editor.getByRole('button', { name: '確定', exact: true }).click();
  const sharedResult = parseMapModel(JSON.stringify(await saved(page)));
  expect(sharedResult.facilities[0]).toMatchObject({ paletteId: 'used', fillColor: '#aabbcc' }); expect(sharedResult.facilities[0].floorplan!.objects[0]).toMatchObject({ paletteId: 'used', color: '#654321' });
  await page.locator('#undo').click(); expect(parseMapModel(JSON.stringify(await saved(page)))).toEqual(doc);
  const incoming = { format: 'StoryMapEditorPalette', version: 1, palettes: { map: [{ id: 'standard', name: '標準色', color: '#86ab70' }, { id: 'used', name: '新地域色', color: '#112233' }], floorplan: [{ id: 'standard', name: '標準色', color: '#86ab70' }, { id: 'used', name: '新間取り色', color: '#445566' }] } };
  for (const confirm of [false, true]) {
    await expect(editor).toBeVisible(); await editor.getByRole('tab', { name: '地域', exact: true }).click(); await editor.getByRole('button', { name: 'インポート', exact: true }).click();
    const chooser = page.waitForEvent('filechooser'); await page.getByRole('button', { name: 'ファイルを選んで取り込む', exact: true }).click(); await (await chooser).setFiles({ name: '共通.smepalette', mimeType: 'application/x-storymap-palette', buffer: Buffer.from(JSON.stringify(incoming)) });
    await expect(editor.locator('.palette-row')).toHaveCount(2); await expect(editor.locator('input[name=name]').first()).toHaveValue('標準色'); await expect(editor.getByRole('status')).toContainText('両方を「確定」で反映');
    await editor.getByRole('tab', { name: '間取り', exact: true }).click();
    await expect(editor.locator('[name=color]').nth(1)).toHaveValue('#445566');
    await expect(editor.locator('[name=color]').first()).toBeDisabled();
    await editor.getByRole('tab', { name: '地域', exact: true }).click();
    await editor.getByRole('button', { name: confirm ? '確定' : 'キャンセル', exact: true }).click();
    const result = parseMapModel(JSON.stringify(await saved(page)));
    if (!confirm) expect(result).toEqual(doc);
    else { expect(result.palettes.map).toHaveLength(2); expect(result.palettes.floorplan).toHaveLength(2); expect(result.facilities[0].paletteId).toBe('used'); expect(result.facilities[0].fillColor).toBe('#112233'); expect(result.facilities[0].floorplan!.objects[0].color).toBe('#445566'); }
  }
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(parseMapModel(JSON.stringify(await saved(page)))).toEqual(doc);
}
test('パレットセットのエクスポート・警告・両モード仮インポート・取消・確定・Undo', paletteFiles);
/** 並べ替えの標準固定・入力保持・取消・参照維持・保存を両モードで確認する。@param fixture 画面 @returns 完了 */
async function reorderColors({page}:{page:Page}):Promise<void>{
  for(const scope of ['map','floorplan'] as const){
    const doc=createDocument(),facility=addFacility(doc,2,2);facility.floorplan=createFloorplan(doc,facility,false);facility.floorplan.site=rectangle({x:0,y:0},{x:47,y:47});facility.floorplan.entrances=[];applyPalette(doc,scope,scope==='map'?facility:makeObject('landscape',2,2,4),'standard');doc.palettes![scope].push({id:'a',name:'A',color:'#112233'},{id:'b',name:'B',color:'#445566'},{id:'c',name:'C',color:'#778899'});
    if(scope==='map')applyPalette(doc,scope,facility,'b');else{const item=makeObject('landscape',2,2,4);facility.floorplan.objects.push(item);applyPalette(doc,scope,item,'b');}
    await load(page,doc);if(scope==='floorplan'){await selectFacility(page, facility);await enterFloorplan(page);}
    await page.getByRole('button',{name:'カラーパレット',exact:true}).click();let dialog=page.getByRole('dialog');await expect(dialog.locator('.palette-row').first().locator('[data-palette-move], [data-palette-remove]')).toHaveCount(0);await expect(dialog.locator('[data-palette-id=a] [data-palette-move=up]')).toHaveAttribute('disabled', '');await expect(dialog.locator('[data-palette-id=c] [data-palette-move=down]')).toHaveAttribute('disabled', '');
    await dialog.locator('[data-palette-id=b] input[name=name]').fill('変更B');await dialog.locator('[data-palette-id=b] [name=color]').fill('#abcdef');await dialog.locator('[data-palette-id=b] [data-palette-move=up]').click();await expect(dialog.locator('.palette-row').nth(1)).toHaveAttribute('data-palette-id','b');await expect(dialog.locator('[data-palette-id=b] input[name=name]')).toHaveValue('変更B');await dialog.getByRole('button',{name:'キャンセル',exact:true}).click();
    await expect(dialog).toBeVisible();await expect(dialog.locator('.palette-row').nth(1)).toHaveAttribute('data-palette-id','a');await dialog.locator('[data-palette-id=b] [data-palette-move=down]').click();await dialog.getByRole('button',{name:'確定',exact:true}).click();const result=await saved(page);expect(result.palettes[scope].map(paletteId)).toEqual(['standard','a','c','b']);expect(scope==='map'?result.facilities[0].paletteId:result.facilities[0].floorplan.objects[0].paletteId).toBe('b');await page.locator('#undo').click();expect((await saved(page)).palettes[scope].map(paletteId)).toEqual(['standard','a','b','c']);
  }
  /** 色IDを取得する。@param entry 色 @returns ID */
  function paletteId(entry:{id:string}):string{return entry.id;}
}
test('両モードのパレットを↑↓で並べ替え、標準色と割り当てを維持',reorderColors);
/** パレットの埋め込み表示・ズーム・キャンセルを確認する。@param fixture 画面 @returns 完了 */
async function paletteWindow({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(); addFacility(doc, 2, 2); await load(page, doc);
  await page.getByRole('button', { name: 'カラーパレット', exact: true }).click();
  const editor = page.locator('.palette-editor'); await expect(editor).toBeVisible();
  await expect(editor.getByRole('button', { name: 'カラーパレットを閉じる', exact: true })).toHaveCount(0);
  expect(await editor.evaluate(isModal)).toBe(false);
  await editor.getByRole('button', { name: '色を追加', exact: true }).click();
  const inspector = (await page.locator('.inspector').boundingBox())!;
  const panel = (await editor.boundingBox())!;
  expect(panel.x).toBeGreaterThanOrEqual(inspector.x + inspector.width);
  const zoom = await page.locator('#zoom').locator('input').inputValue(); await page.getByRole('button', { name: '拡大', exact: true }).click(); expect(await page.locator('#zoom').locator('input').inputValue()).not.toBe(zoom);
  await editor.getByRole('button', { name: 'キャンセル', exact: true }).click(); await expect(editor).toBeVisible();
  await page.locator('.extension-panel-rail [data-panel=palette]').click(); await expect(editor).not.toBeVisible();
  expect(parseMapModel(JSON.stringify(await saved(page)))).toEqual(doc);
  /** モーダル状態を調べる。@param dialog パレット @returns モーダルか */
  function isModal(dialog: Element): boolean { return dialog.matches(':modal'); }
}
test('パレットを右ペインの外に埋め込み、ズームとキャンセルができる', paletteWindow);

/** 両方向の色コピーと標準色・別モードの貼り付け禁止を確認する。@param fixture 画面 @returns 完了 */
async function copyPaletteColor({ page }: { page: Page }): Promise<void> {
  for (const scope of ['map', 'floorplan'] as const) {
    const doc = createDocument(), facility = addFacility(doc, 2, 2); facility.floorplan = createFloorplan(doc, facility, false);
    doc.palettes.map.push({ id: 'source', name: '地域色', color: '#123456' }); doc.palettes.floorplan.push({ id: 'source', name: '間取り色', color: '#654321' });
    await load(page, doc);
    if (scope === 'floorplan') { await selectFacility(page, facility); await enterFloorplan(page); }
    await page.getByRole('button', { name: 'カラーパレット', exact: true }).click();
    const editor = page.locator('.palette-editor'), active = scope === 'map' ? '地域' : '間取り', other = scope === 'map' ? '間取り' : '地域', expected = scope === 'map' ? '#654321' : '#123456';
    await editor.locator('.palette-row').last().locator('[name=color]').click({ button: 'right' }); await expect(editor.getByRole('menuitem', { name: '色をペースト' })).toBeDisabled(); await page.keyboard.press('Escape'); await expect(editor).toBeVisible();
    await editor.getByRole('tab', { name: other, exact: true }).click();
    await editor.locator('.palette-row').last().locator('[name=color]').click({ button: 'right', force: true });
    await expect(editor.getByRole('menuitem', { name: '色をペースト' })).toHaveCount(0); await editor.getByRole('menuitem', { name: '色をコピー' }).click();
    await editor.getByRole('tab', { name: active, exact: true }).click();
    await editor.locator('.palette-row').first().click({ button: 'right' }); await expect(editor.getByRole('menuitem', { name: '色をペースト' })).toHaveCount(0); await page.keyboard.press('Escape');
    await editor.getByRole('button', { name: '色を追加', exact: true }).click(); const row = editor.locator('.palette-row').last(); await row.locator('input[name=name]').fill('貼付先'); const id = await row.getAttribute('data-palette-id');
    await row.locator('[name=color]').click({ button: 'right' }); await editor.getByRole('menuitem', { name: '色をペースト' }).click(); await expect(row.locator('[name=color]')).toHaveValue(expected); await expect(row.locator('input[name=name]')).toHaveValue('貼付先');
    await editor.getByRole('tab', { name: other, exact: true }).click(); await editor.getByRole('button', { name: '確定', exact: true }).click();
    const result = await saved(page); expect(result.palettes[scope].at(-1)).toEqual({ id, name: '貼付先', color: expected }); expect(result.palettes[scope === 'map' ? 'floorplan' : 'map']).toEqual(doc.palettes[scope === 'map' ? 'floorplan' : 'map']);
  }
}
test('別モードの色をコピーし現在モードの追加色だけにペースト', copyPaletteColor);

/** 右ボタンを押してメニューを開き、解放後も選択できることを確認する。@param fixture 画面 @returns 完了 */
async function releasePaletteMenu({ page }: { page: Page }): Promise<void> {
  await load(page, createDocument()); await page.getByRole('button', { name: 'カラーパレット', exact: true }).click();
  const editor = page.locator('.palette-editor'), row = editor.locator('.palette-row').first(), color = row.locator('[name=color]');
  await color.hover(); await page.mouse.down({ button: 'right' });
  // OSによるcontextmenuの発火タイミングに依存せず、ボタン解放前の表示を再現する。
  await color.dispatchEvent('contextmenu', { button: 2, clientX: 900, clientY: 250 });
  const copy = editor.getByRole('menuitem', { name: '色をコピー' }); await expect(copy).toBeVisible();
  await page.mouse.up({ button: 'right' }); await expect(copy).toBeVisible();
  await copy.click(); await expect(copy).not.toBeVisible(); await expect(editor.getByRole('status')).toContainText('コピーしました');
  await row.click({ button: 'right' }); await expect(copy).toBeVisible(); await editor.locator('h2').click(); await expect(copy).not.toBeVisible();
  await row.click({ button: 'right' }); await page.keyboard.press('Escape'); await expect(copy).not.toBeVisible(); await expect(editor).toBeVisible();
}
test('色メニューは右ボタンの解放後も開き、選択・外側押下・Escapeで閉じる', releasePaletteMenu);

test('通行可能域は壁で閉じた一室を既存の塗りにかかわらず塗りつぶす', /** 閉塞部屋と部分塗り・未閉塞・履歴を確認する。@param fixture 画面 @returns 完了 */ async ({page})=>{
  const doc=createDocument(),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,false);facility.floorplan=plan;plan.entrances=[];plan.site=rectangle({x:0,y:0},{x:47,y:47});
  plan.walls=[{id:'top',kind:'wall',start:point(4,4,4),end:point(12,4,4)},{id:'right',kind:'wall',start:point(12,4,4),end:point(12,8,4)},{id:'bottom',kind:'wall',start:point(12,8,4),end:point(4,8,4)},{id:'left',kind:'wall',start:point(4,8,4),end:point(4,4,4)},{id:'middle',kind:'wall',start:point(8,4,4),end:point(8,8,4)}];plan.fixtures=[makeFixture(plan.walls[4],4,'door',1,2),makeFixture(plan.walls[0],4,'window',1,2)];registerRoomCells(plan,rectangle({x:4,y:4},{x:11,y:7}),'二室');plan.walkable=['5,5'];
  await load(page,doc);await selectFacility(page,facility);await enterFloorplan(page);const tool=page.getByRole('button',{name:'通行可能域を設定',exact:true});await tool.hover();await page.mouse.down();await expect(page.getByRole('menu',{name:'ブラシの描き方'})).toBeVisible();await page.mouse.up();await page.getByRole('menuitemradio',{name:'塗りつぶし'}).click();await reset(page);
  await clickCell(page,5,5);const filled=await saved(page);expect(filled.facilities[0].floorplan.walkable).toHaveLength(16);expect(filled.facilities[0].floorplan.walkable).not.toContain('9,5');await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan.walkable).toEqual(['5,5']);await page.getByRole('button',{name:'やり直す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan.walkable).toHaveLength(16);
  await clickCell(page,20,20);await expect(page.locator('#toast')).toContainText('閉じた範囲');expect((await saved(page)).facilities[0].floorplan.walkable).toHaveLength(16);
});


test('新規部屋と敷地内の道は同じ通行セルを追加し消去・保存できる', /** 部屋登録・道の描画・消去・履歴を確認する。@param fixture 画面 @returns 完了 */ async ({page})=>{
  const doc=createDocument(),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,false);facility.floorplan=plan;plan.entrances=[];plan.site=rectangle({x:0,y:0},{x:47,y:47});plan.walls=[{id:'top',kind:'wall',start:point(4,4,4),end:point(8,4,4)},{id:'right',kind:'wall',start:point(8,4,4),end:point(8,8,4)},{id:'bottom',kind:'wall',start:point(8,8,4),end:point(4,8,4)},{id:'left',kind:'wall',start:point(4,8,4),end:point(4,4,4)}];
  await load(page,doc);await selectFacility(page,facility);await enterFloorplan(page);await reset(page);await page.getByRole('button',{name:'部屋を設定',exact:true}).click();await clickCell(page,5,5);await page.getByRole('button',{name:'部屋として登録',exact:true}).click();await page.getByLabel('部屋名',{exact:true}).fill('部屋');await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();let result=await saved(page);expect(result.facilities[0].floorplan.walkable).toHaveLength(16);
  await page.getByRole('button',{name:'街道',exact:true}).click();await page.locator('#brush-size').fill('1');await clickCell(page,12,5);result=await saved(page);expect(result.facilities[0].floorplan.walkable).toContain('12,5');await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan.walkable).not.toContain('12,5');await page.getByRole('button',{name:'やり直す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan.walkable).toContain('12,5');
  await page.getByRole('button',{name:'消しゴム',exact:true}).click();for(const box of await page.locator('[data-erase-target]').all())await setSwitch(box.getByRole('switch'), await box.getAttribute('data-erase-target')==='walkable');await page.locator('#brush-size').fill('1');await clickCell(page,5,5);await clickCell(page,12,5);result=await saved(page);expect(result.facilities[0].floorplan.walkable).not.toContain('5,5');expect(result.facilities[0].floorplan.walkable).not.toContain('12,5');expect(result.facilities[0].floorplan.paint['12,5']).toBe('road');
  await load(page,result);await selectFacility(page,facility);await enterFloorplan(page);result=await saved(page);expect(result.facilities[0].floorplan.walkable).not.toContain('5,5');expect(result.facilities[0].floorplan.walkable).not.toContain('12,5');
});

test('通行可能域で囲んだ範囲を壁なしで塗りつぶし履歴を戻せる', /** 既存の通行域を境界にした塗りつぶしを確認する。@param fixture 画面 @returns 完了 */ async ({page})=>{
  const doc=createDocument(),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,false);facility.floorplan=plan;plan.entrances=[];plan.site=rectangle({x:0,y:0},{x:47,y:47});
  for(let i=16;i<=20;i++){plan.walkable.push(key(i,16),key(i,20));if(i>16&&i<20)plan.walkable.push(key(16,i),key(20,i));}
  await load(page,doc);await selectFacility(page,facility);await enterFloorplan(page);const tool=page.getByRole('button',{name:'通行可能域を設定',exact:true});await tool.hover();await page.mouse.down();await expect(page.getByRole('menu',{name:'ブラシの描き方'})).toBeVisible();await page.mouse.up();await page.getByRole('menuitemradio',{name:'塗りつぶし'}).click();await reset(page);
  await clickCell(page,18,18);const filled=(await saved(page)).facilities[0].floorplan.walkable;expect(new Set(filled)).toEqual(new Set(rectangle({x:16,y:16},{x:20,y:20})));
  await page.locator('#undo').click();expect(new Set((await saved(page)).facilities[0].floorplan.walkable)).toEqual(new Set(plan.walkable));await page.locator('#redo').click();expect(new Set((await saved(page)).facilities[0].floorplan.walkable)).toEqual(new Set(filled));
});

test('敷地と既存の道の重なりやその他の道で通行可能域が追加される', /** 道の種類と敷地の内外を確認する。@param fixture 画面 @returns 完了 */ async ({page})=>{
  const doc=createDocument(),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,false);facility.floorplan=plan;plan.entrances=[];plan.site=rectangle({x:0,y:0},{x:7,y:7});plan.paint['10,5']='road';plan.paint['11,5']='street';
  await load(page,doc);await selectFacility(page,facility);await enterFloorplan(page);await reset(page);await page.getByRole('button',{name:'敷地を塗る',exact:true}).click();await page.locator('#brush-size').fill('1');await clickCell(page,10,5);await clickCell(page,11,5);
  let result=await saved(page);expect(result.facilities[0].floorplan.walkable).toEqual(expect.arrayContaining(['10,5','11,5']));
  await page.getByRole('button',{name:'その他の道',exact:true}).click();await clickCell(page,5,5);await clickCell(page,20,5);result=await saved(page);expect(result.facilities[0].floorplan.walkable).toContain('5,5');expect(result.facilities[0].floorplan.walkable).not.toContain('20,5');expect(result.facilities[0].floorplan.paint['20,5']).toBe('street');
});

test('パレット削除の影響調査中を表示し、5件以上は件数でまとめる', /** 非同期調査の案内と使用箇所の表示境界を確認する。@param fixture ブラウザ画面 @returns 完了 */ async ({ page }) => {
  await page.goto('/');
  await page.evaluate(/** 調査完了を画面から制御できるパレットを開く。@param なし @returns なし */ async () => {
    const { PaletteEditor } = await import(/* @vite-ignore */ String('/src/features/palette/editor.ts'));
    const { defaultPalettes } = await import(/* @vite-ignore */ String('/src/features/palette/palette.ts'));
    const palettes = defaultPalettes(); palettes.map.push({ id: 'used', name: '試験色', color: '#123456' });
    const options = { entries: palettes.map, sharedUsages: /** 外部から調査結果を返す。@param scope 対象 @param id 色ID @returns 調査結果 */ async (scope: string, id: string) => { void scope; void id; return new Promise<string[]>(/** 調査結果の受け手を公開する。@param resolve 結果の受け手 @returns なし */ (resolve) => { (window as unknown as { finishUsage: (names: string[]) => void }).finishUsage = resolve; }); } };
    void new PaletteEditor().open(palettes, 'map', 40, options);
  });
  const palette = page.locator('.palette-editor[open]');
  for (const count of [4, 5]) {
    await palette.getByRole('button', { name: '試験色を削除', exact: true }).click();
    await expect(palette).toContainText('影響する箇所を調査しています');
    await page.waitForFunction(/** 調査の開始を待つ。@param なし @returns 開始済みか */ () => typeof (window as unknown as { finishUsage?: unknown }).finishUsage === 'function');
    await page.evaluate(/** 保留中の調査を完了する。@param count 使用件数 @returns なし */ (count) => (window as unknown as { finishUsage: (names: string[]) => void }).finishUsage(Array.from({ length: count }, /** 使用箇所名を作る。@param value 未使用 @param index 番号 @returns 使用箇所 */ (value, index) => { void value; return `地域：施設${index}`; })), count);
    const dialog = page.getByRole('dialog').filter({ hasText: '使用中の色を削除' });
    if (count === 4) await expect(dialog).toContainText('地域：施設3');
    else { await expect(dialog).toContainText('複数の箇所（5件）'); await expect(dialog).not.toContainText('地域：施設0'); }
    await dialog.getByRole('button', { name: 'キャンセル' }).click();
    await page.evaluate(/** 次の調査開始を待てるよう受け手を消す。@param なし @returns なし */ () => { delete (window as unknown as { finishUsage?: unknown }).finishUsage; });
  }
});
