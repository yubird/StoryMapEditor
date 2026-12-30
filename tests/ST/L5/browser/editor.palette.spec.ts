/**
 * @file 作品パレットの上限と、共有色の編集が使用先の表示や保存結果に反映されることを確認する。
 * @see [ブラシの塗りつぶしと名前付きパレット](../../../../docs/specs/L5/editor.brush-fill-and-palettes.md)
 */
import { test, expect, type Page } from '@playwright/test';
import { downloadWork, openSavedWork, savedProject, readSavedProject, load } from '../../../helpers/editor-workspace.ts';
import { pngPath } from '../../../helpers/evidence.ts';
import { enterFloorplan, enterRegionFromWorld, selectFacility, selectCanvasAt } from '../../../helpers/canvas.ts';
import { decodeFixture } from '../../../helpers/package-codec.ts';
import { readFile } from 'node:fs/promises';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { makeObject } from '../../../../src/features/placed-assets/objects.ts';
import { applyPalette } from '../../../../src/features/palette/palette.ts';
import { parseMapModel } from '../../../../src/features/persistence/map-reader.ts';
import { point, rectangle } from '../../../../src/utils/grid.ts';

test('作品用パレット編集は標準色込み40色で追加を止める', /** 40色の編集と確定を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await page.goto('/');
  await page.evaluate(/** 作品用の上限で編集画面を開く。@param なし @returns 完了 */ async () => {
    const path = '/src/features/palette/editor.ts', module = await import(/* @vite-ignore */ path);
    const map = [{ id: 'standard', name: '標準色', color: '#86ab70' }];
    for (let i = 1; i < 40; i++) map.push({ id: `color${i}`, name: `色${i}`, color: '#123456' });
    void new module.PaletteEditor().open({ map, floorplan: [map[0]] }, 'map');
  });
  const dialog = page.locator('.palette-editor').last();
  await expect(dialog.getByText('最大40色', { exact: true })).toHaveCount(0);
  await expect(dialog.locator('.palette-row')).toHaveCount(40); await expect(dialog.getByRole('button', { name: '追加する' })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: '編集', exact: true })).toBeDisabled();
  await dialog.locator('.palette-row').last().locator('[data-palette-remove]').click(); await expect(dialog.getByRole('button', { name: '追加する' })).toBeEnabled();
  await dialog.getByRole('button', { name: '追加する' }).click(); await expect(dialog.locator('.palette-row')).toHaveCount(39);
  await dialog.getByRole('button', { name: '確定', exact: true }).click();
  await expect(dialog.locator('.palette-row')).toHaveCount(40);
  await dialog.getByRole('button', { name: '確定', exact: true }).click(); await expect(dialog).not.toBeVisible();
});

/** 名前付きパレットの追加・選択・変更連動・モード分離と参照保存を確認する。@param fixture 画面 @returns 完了 */
async function colors({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan; plan.entrances = []; plan.site = rectangle({ x: 0, y: 0 }, { x: 47, y: 47 });
  doc.palettes.floorplan.push({ id: 'stone', name: '石色', color: '#86ab70' });
  const a = makeObject('landscape', 2, 2, 4), b = makeObject('landscape', 4, 2, 4); a.name = '庭石A'; b.name = '庭石B'; plan.objects.push(a, b); applyPalette(doc, 'floorplan', a, 'stone'); applyPalette(doc, 'floorplan', b, 'stone');
  doc.labels.push({ id: 'area', name: '地域名', cells: ['60,60'], label: point(60, 60, 4), fontSize: 18, showRange: true, paletteId: 'standard', fillColor: '#86ab70' });
  await load(page, doc);
  await expect(page.locator('#named-palette-panel').getByRole('button', { name: '追加する', exact: true })).toHaveCount(0);
  await expect(page.locator('#named-palette-panel').getByRole('button', { name: '名前・色を変更', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '編集', exact: true }).click(); await page.locator('#context').getByRole('button', { name: 'カラーパレット', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('heading')).toHaveText('カラーパレット');
  await page.getByRole('dialog').getByRole('button', { name: '追加する', exact: true }).click();
  const row = page.getByRole('dialog').locator('[data-color-editor]'); await row.locator('input[name=name]').fill('商業地'); await row.locator('[name=color]').fill('#aa5533');
  await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await page.locator('.extension-panel-rail [data-panel=palette]').click();
  await selectCanvasAt(page, { x: 15, y: 15 }); await page.getByRole('button', { name: '色を選択', exact: true }).click();
  await expect(page.getByRole('dialog').locator('.palette-row').filter({ hasText: '商業地' }).locator('.palette-swatch')).toHaveCSS('background-color', 'rgb(170, 85, 51)');
  await page.getByRole('dialog').getByRole('button', { name: '商業地', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: '色を選択', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: '商業地', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click();
  await selectFacility(page, facility); await enterFloorplan(page);
  await page.getByRole('button', { name: 'カラーパレット', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('heading')).toHaveText('カラーパレット');
  await expect(page.getByRole('dialog').locator('.palette-row')).toHaveCount(2);
  const panel = page.locator('.palette-editor:visible');
  await panel.getByRole('button', { name: '石色', exact: true }).click();
  await panel.getByRole('button', { name: '編集', exact: true }).click();
  await panel.locator('[name=color]').fill('#ff0000');
  await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click();
  expect((await savedProject(page)).palettes.floorplan).toEqual(doc.palettes.floorplan);
  await expect(page.locator('.palette-editor')).toBeVisible();
  await expect(panel.locator('.preset-summary dd').first()).toHaveText('石色');
  await expect(panel.getByRole('img', {name:'石色の色見本'})).toHaveCSS('background-color', 'rgb(134, 171, 112)');
  await panel.getByRole('button', { name: '編集', exact: true }).click();
  await panel.locator('[name=color]').fill('#336699');
  await page.screenshot({ path: pngPath('palette-editor.png') });
  await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  const savedWork = await downloadWork(page);
  const raw = await readSavedProject(savedWork), parsed = parseMapModel(JSON.stringify(raw)); expect(raw.facilities[0].floorplan!.objects[0].color).toBeUndefined(); expect(raw.objectColors).toBeUndefined(); expect(raw.labels[0].fillColor).toBeUndefined(); expect(raw.labels[0].paletteId).toBeTruthy();
  expect(parsed.facilities[0].floorplan!.objects[0].color).toBe('#336699'); expect(parsed.facilities[0].floorplan!.objects[1].color).toBe('#336699'); expect(parsed.labels[0].fillColor).toBe('#aa5533'); expect(raw.palettes.floorplan).toHaveLength(2); expect(raw.palettes.map).toHaveLength(2);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); const restored = parseMapModel(JSON.stringify(await savedProject(page))); expect(restored.facilities[0].floorplan!.objects[0].color).toBe('#86ab70'); expect(restored.palettes.floorplan[1].name).toBe('石色');
  await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  await page.goto('/');
  await openSavedWork(page, savedWork, 'test.smepkg');
  await enterRegionFromWorld(page);
  expect(parseMapModel(JSON.stringify(await savedProject(page)))).toEqual(parsed);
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
    await dialog.getByRole('button', { name: '追加する', exact: true }).click(); await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click(); await expect(dialog.locator('.palette-row')).toHaveCount(2);
    await dialog.getByRole('button', { name: '使用色を削除', exact: true }).click(); await page.getByRole('dialog').filter({ hasText: '使用中の色を削除' }).getByRole('button', { name: '削除', exact: true }).click(); await expect(dialog.locator('.palette-row')).toHaveCount(1);
    await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click(); expect(parseMapModel(JSON.stringify(await savedProject(page)))).toEqual(doc);
    await expect(dialog).toBeVisible(); await dialog.getByRole('button', { name: '使用色を削除', exact: true }).click(); await page.getByRole('dialog').filter({ hasText: '使用中の色を削除' }).getByRole('button', { name: '削除', exact: true }).click(); await dialog.getByRole('button', { name: '確定', exact: true }).click();
    const saveConfirmation = page.getByRole('dialog').filter({ hasText: '色の削除を保存' }); await expect(saveConfirmation).toContainText('Undo'); await saveConfirmation.getByRole('button', { name: 'キャンセル', exact: true }).click();
    const result = parseMapModel(JSON.stringify(await savedProject(page))); expect(result.palettes[scope]).toHaveLength(2);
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

/** 並べ替えの標準固定・入力保持・取消・参照維持・保存を両モードで確認する。@param fixture 画面 @returns 完了 */
async function reorderColors({page}:{page:Page}):Promise<void>{
  for(const scope of ['map','floorplan'] as const){
    const doc=createDocument(),facility=addFacility(doc,2,2);facility.floorplan=createFloorplan(doc,facility,false);facility.floorplan.site=rectangle({x:0,y:0},{x:47,y:47});facility.floorplan.entrances=[];applyPalette(doc,scope,scope==='map'?facility:makeObject('landscape',2,2,4),'standard');doc.palettes![scope].push({id:'a',name:'A',color:'#112233'},{id:'b',name:'B',color:'#445566'},{id:'c',name:'C',color:'#778899'});
    if(scope==='map')applyPalette(doc,scope,facility,'b');else{const item=makeObject('landscape',2,2,4);facility.floorplan.objects.push(item);applyPalette(doc,scope,item,'b');}
    await load(page,doc);if(scope==='floorplan'){await selectFacility(page, facility);await enterFloorplan(page);}
    await page.getByRole('button',{name:'カラーパレット',exact:true}).click();let dialog=page.getByRole('dialog');await expect(dialog.locator('.palette-row').first().locator('[data-palette-move], [data-palette-remove]')).toHaveCount(0);await expect(dialog.locator('[data-palette-id=a] [data-palette-move=up]')).toHaveAttribute('disabled', '');await expect(dialog.locator('[data-palette-id=c] [data-palette-move=down]')).toHaveAttribute('disabled', '');
    await dialog.locator('[data-palette-id=b] [data-palette-move=up]').click();
    await dialog.getByRole('button', { name:'B', exact:true }).click();
    await expect(dialog.getByRole('button', { name:'B', exact:true })).toBeFocused();
    await dialog.getByRole('button', { name:'編集', exact:true }).click();
    await dialog.locator('input[name=name]').fill('変更B');
    await dialog.locator('[name=color]').fill('#abcdef');
    await dialog.getByRole('button', { name:'確定', exact:true }).click();
    await expect(dialog.locator('.palette-row').nth(1)).toHaveAttribute('data-palette-id','b');
    await expect(dialog.locator('.preset-summary dd').first()).toHaveText('変更B');
    await expect(dialog.getByRole('img', {name:'変更Bの色見本'})).toHaveCSS('background-color', 'rgb(171, 205, 239)');
    await dialog.getByRole('button',{name:'キャンセル',exact:true}).click();
    expect((await savedProject(page)).palettes[scope][2]).toEqual({id:'b',name:'変更B',color:'#abcdef'});
    await expect(dialog).toBeVisible();await expect(dialog.locator('.palette-row').nth(1)).toHaveAttribute('data-palette-id','a');await dialog.locator('[data-palette-id=b] [data-palette-move=down]').click();await dialog.getByRole('button',{name:'確定',exact:true}).click();const result=await savedProject(page);expect(result.palettes[scope].map(paletteId)).toEqual(['standard','a','c','b']);expect(scope==='map'?result.facilities[0].paletteId:result.facilities[0].floorplan!.objects[0].paletteId).toBe('b');await page.locator('#undo').click();expect((await savedProject(page)).palettes[scope].map(paletteId)).toEqual(['standard','a','b','c']);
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
  await editor.getByRole('button', { name: '追加する', exact: true }).click();
  const inspector = (await page.locator('.inspector').boundingBox())!;
  const panel = (await editor.boundingBox())!;
  expect(panel.x).toBeGreaterThanOrEqual(inspector.x + inspector.width);
  const zoom = await page.locator('#zoom').locator('input').inputValue(); await page.getByRole('button', { name: '拡大', exact: true }).click(); expect(await page.locator('#zoom').locator('input').inputValue()).not.toBe(zoom);
  await editor.getByRole('button', { name: 'キャンセル', exact: true }).click(); await expect(editor).toBeVisible();
  await page.locator('.extension-panel-rail [data-panel=palette]').click(); await expect(editor).not.toBeVisible();
  expect(parseMapModel(JSON.stringify(await savedProject(page)))).toEqual(doc);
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
    await editor.getByRole('button', { name: '追加する', exact: true }).click();
    await editor.locator('input[name=color]').click({ button: 'right' });
    await expect(editor.getByRole('menuitem', { name: '色をペースト' })).toBeDisabled();
    await page.keyboard.press('Escape'); await expect(editor).toBeVisible();
    await editor.getByRole('button', { name: 'キャンセル', exact: true }).click();
    await editor.getByRole('tab', { name: other, exact: true }).click();
    await editor.locator('.palette-row').last().locator('.palette-swatch').click({ button: 'right' });
    await expect(editor.getByRole('menuitem', { name: '色をペースト' })).toHaveCount(0); await editor.getByRole('menuitem', { name: '色をコピー' }).click();
    await editor.getByRole('tab', { name: active, exact: true }).click();
    await editor.locator('.palette-row').first().click({ button: 'right' }); await expect(editor.getByRole('menuitem', { name: '色をペースト' })).toHaveCount(0); await page.keyboard.press('Escape');
    await editor.getByRole('button', { name: '追加する', exact: true }).click();
    const row = editor.locator('[data-color-editor]'); await row.locator('input[name=name]').fill('貼付先'); const id = await row.getAttribute('data-palette-id');
    await row.locator('[name=color]').click({ button: 'right' }); await editor.getByRole('menuitem', { name: '色をペースト' }).click(); await expect(row.locator('[name=color]')).toHaveValue(expected); await expect(row.locator('input[name=name]')).toHaveValue('貼付先');
    await editor.getByRole('button', { name: '確定', exact: true }).click();
    await editor.getByRole('tab', { name: other, exact: true }).click();
    const result = await savedProject(page); expect(result.palettes[scope].at(-1)).toEqual({ id, name: '貼付先', color: expected }); expect(result.palettes[scope === 'map' ? 'floorplan' : 'map']).toEqual(doc.palettes[scope === 'map' ? 'floorplan' : 'map']);
  }
}
test('別モードの色をコピーし現在モードの追加色だけにペースト', copyPaletteColor);

/** 右ボタンを押してメニューを開き、解放後も選択できることを確認する。@param fixture 画面 @returns 完了 */
async function releasePaletteMenu({ page }: { page: Page }): Promise<void> {
  await load(page, createDocument()); await page.getByRole('button', { name: 'カラーパレット', exact: true }).click();
  const editor = page.locator('.palette-editor'), row = editor.locator('.palette-row').first(), color = row.locator('.palette-swatch');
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
