/**
 * @file 製品版の選択フィルターと、各モードやコメント一覧からの選択操作の連動を確認する。
 * @see [アプリの画面とメニュー](../../../../docs/specs/L4/ui.application-menu.md)
 * @see [描画域仕様](../../../../docs/specs/L4/ui.drawing-area.md)
 */
import { pngPath } from '../../../helpers/evidence.ts';
import { selectFacility, enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { createDocument } from '../../../../src/features/map/document.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { invokeMenu, quitApp, focusPage, waitForNativeMenu } from '../../../helpers/desktop-editor.ts';

/** 作品との関連を保ちながら、移動と前後関係を独立させる。@param なし @returns 完了 */
async function independentFilterWindow(): Promise<void> {
  const env: Record<string,string> = { ...process.env as Record<string,string>, STORYMAP_SETTINGS_DIR: test.info().outputPath('independent-filter-settings') };
  delete env.ELECTRON_RUN_AS_NODE;
  await mkdir(env.STORYMAP_SETTINGS_DIR, { recursive: true });
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow();
    await page.locator('#file').setInputFiles({ name: 'independent.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(createDocument())) });
    await expect(page.locator('#status')).toContainText('読み込みました');
    await waitForNativeMenu(application, 'selection-filter');
    const opened = application.waitForEvent('window');
    await application.evaluate(invokeMenu, 'selection-filter');
    const panel = await opened;
    await expect(panel.locator('wa-checkbox').first()).toBeVisible();
    const filter = await application.browserWindow(panel);
    const owner = await application.browserWindow(page);
    const initial = await filter.evaluate(/** OSの親子関係と配置を読む。@param w フィルター @returns 表示状態 */ w => ({
      independent: w.getParentWindow() === null, top: w.isAlwaysOnTop(), bounds: w.getBounds(),
    }));
    expect(initial.independent).toBe(true);
    expect(initial.top).toBe(false);
    const header = panel.locator('.filter-panel > header');
    await expect(header).toHaveText('選択フィルター');
    await expect(header).toHaveCSS('-webkit-app-region', 'drag');
    await expect(header).toHaveCSS('height', '42px');
    expect(await filter.evaluate(/** OS標準タイトルバーとの二重表示を調べる。@param w フィルター @returns 上端の余白 */ w =>
      w.getContentBounds().y - w.getBounds().y)).toBe(0);
    await focusPage(application, page);
    await owner.evaluate(/** 作品だけを移動する。@param w 作品 @returns なし */ w => {
      const { x, y } = w.getBounds();
      w.setPosition(x + 50, y);
    });
    expect(await filter.evaluate(/** 移動後の配置を読む。@param w フィルター @returns 範囲 */ w => w.getBounds())).toEqual(initial.bounds);
    await waitForNativeMenu(application, 'selection-filter');
    await application.evaluate(invokeMenu, 'selection-filter');
    await expect.poll(/** 同じ画面の再表示を待つ。@param なし @returns フォーカスの有無 */ () =>
      filter.evaluate(/** 前面の画面を確認する。@param w フィルター @returns 選択中か */ w => w.isFocused())).toBe(true);
    expect(application.windows()).toHaveLength(2);
    if (initial.bounds.height === 810) {
      expect(await panel.locator('main').evaluate(/** 標準の高さで全項目が収まるか調べる。@param list 一覧 @returns はみ出した高さ */ list =>
        list.scrollHeight - list.clientHeight)).toBe(0);
    }
    await filter.evaluate(/** 最小サイズに縮める。@param w フィルター @returns なし */ w => {
      const [width, height] = w.getMinimumSize();
      w.setSize(width, height);
    });
    await expect(header).toHaveCSS('width', '292px');
    expect(await panel.locator('main').evaluate(/** 最小幅でアイコンと文字が一覧に収まるか調べる。@param list 一覧 @returns 横のはみ出し */ list =>
      list.scrollWidth - list.clientWidth)).toBe(0);
    const titleBounds = await header.boundingBox(), reset = panel.getByRole('button', { name: 'リセット' });
    const resetBounds = await reset.boundingBox();
    const last = panel.locator('section > wa-checkbox').last();
    await expect(last).not.toBeInViewport();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    expect(await header.boundingBox()).toEqual(titleBounds);
    expect(await reset.boundingBox()).toEqual(resetBounds);
    await expect(reset).toBeInViewport();
    await last.hover();
    const hint = panel.getByRole('tooltip');
    await expect(hint).toBeVisible();
    const hintBounds = (await hint.boundingBox())!;
    expect(hintBounds.y + hintBounds.height).toBeLessThan((await panel.locator('footer').boundingBox())!.y);
    await last.click();
    await expect(panel.getByRole('button',{name:'確定'})).toBeEnabled();
    await expect(panel.getByRole('button',{name:'キャンセル'})).toBeVisible();
    expect(await panel.locator('footer').evaluate(/** 最小幅でも下部の3操作が収まるか調べる。@param bar 操作欄 @returns 横のはみ出し */ bar =>
      bar.scrollWidth - bar.clientWidth)).toBe(0);
    await panel.mouse.move(5,5);
    await panel.screenshot({ path: pngPath('filter-title-minimum.png'), scale: 'css', animations:'disabled' });
    await focusPage(application, page);
    await waitForNativeMenu(application, 'close-work');
    const closed = panel.waitForEvent('close');
    await application.evaluate(invokeMenu, 'close-work');
    await closed;
    expect(page.isClosed()).toBe(false);
  } finally { await application.evaluate(quitApp); await application.close(); }
}
test('選択フィルターは独立して移動し、メニューで再表示でき、作品とともに閉じる', independentFilterWindow);

/** 地域の選択フィルターで施設の背面を塗り、設定の維持と編集中のロックを確認する。@param なし @returns 完了 */
async function selectionFilterWindow():Promise<void> {
  const {addFacility}=await import('../../../../src/features/map/document.ts');
  const {canvasPoint}=await import('../../../helpers/canvas.ts');
  const env:Record<string,string>={};
  for(const [key,value] of Object.entries(process.env)) if(key!=='ELECTRON_RUN_AS_NODE' && value!==undefined) env[key]=value;
  env.STORYMAP_SETTINGS_DIR=test.info().outputPath('filter-settings');
  await mkdir(env.STORYMAP_SETTINGS_DIR,{recursive:true});
  const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
  try {
    const page=await application.firstWindow(),doc=createDocument(),facility=addFacility(doc,2,2);
    facility.name='倉庫';
    await page.locator('#file').setInputFiles({name:'filter.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});
    await expect(page.locator('#status')).toContainText('読み込みました');
    /** 選択フィルターをメニューから開く。@param なし @returns 操作対象 */
    async function openPanel():Promise<Page>{
      await focusPage(application,page);
      await waitForNativeMenu(application,'selection-filter');
      const opened=application.waitForEvent('window');
      await application.evaluate(invokeMenu,'selection-filter');
      const panel=await opened;
      await expect(panel.locator('wa-checkbox').first()).toBeVisible();
      return panel;
    }
    const panel=await openPanel();
    await expect(panel.locator('section > wa-checkbox')).toHaveCount(35);
    await expect(panel.locator('h2 wa-checkbox')).toHaveCount(5);
    await expect(panel.locator('section > wa-checkbox > .filter-icon[aria-hidden=true] > svg')).toHaveCount(35);
    await expect(panel.locator('h2 .filter-icon, .swatch')).toHaveCount(0);
    await expect(panel.getByText('草',{exact:true}).locator('.filter-icon')).toHaveAttribute('data-icon','leaf');
    await expect(panel.getByText('柱',{exact:true}).locator('.filter-icon')).toHaveAttribute('data-icon','square');
    await expect(panel.getByText('砂利',{exact:true}).locator('.filter-icon svg')).toHaveAttribute('stroke-width','1');
    await expect(panel.getByText('土',{exact:true}).locator('.filter-icon svg')).toHaveAttribute('stroke-width','2');
    for (const [name, icon] of [['街道','road'], ['その他の道','road-curved']]) {
      const entry = panel.getByText(name,{exact:true}).locator('.filter-icon');
      await expect(entry).toHaveAttribute('data-icon',icon);
      await expect(entry.locator('.tool-badge')).toHaveCount(0);
      expect(await entry.locator('svg').innerHTML()).toBe(await page.locator('#map-tools [data-icon=' + icon + '] svg').innerHTML());
    }
    await expect(panel.getByText('土間',{exact:true}).locator('.filter-icon svg rect')).toHaveCount(1);
    await expect(panel.getByRole('checkbox',{name:'その他の道',exact:true})).toBeChecked();
    const tooltip = panel.getByRole('tooltip');
    const water = panel.getByText('水域',{exact:true}), mountain = panel.getByText('山',{exact:true});
    const waterIcon = water.locator('.filter-icon');
    await expect(waterIcon).toHaveAttribute('data-icon','droplet');
    await waterIcon.hover();
    await expect(tooltip).toHaveText('ワールド・地域・間取りに適用されます');
    await panel.screenshot({path:pngPath('filter-modes.png'),scale:'css'});
    await mountain.locator('[part=control]').hover();
    await expect(tooltip).toHaveText('ワールド・地域に適用されます');
    await panel.getByText('通行',{exact:true}).hover();
    await expect(tooltip).toBeHidden();
    await panel.getByRole('checkbox',{name:'街道',exact:true}).focus();
    await expect(tooltip).toHaveText('地域・間取りに適用されます');
    await panel.getByText('家具',{exact:true}).hover();
    await expect(tooltip).toHaveText('間取りに適用されます');
    const confirm=panel.getByRole('button',{name:'確定'}), cancel=panel.getByRole('button',{name:'キャンセル'});
    const reset=panel.getByRole('button',{name:'リセット'});
    await expect(confirm).toBeDisabled();
    await expect(cancel).toBeHidden();
    await waterIcon.click();
    await expect(confirm).toBeEnabled();
    await expect(page.locator('.world-tools [data-world-tool=water]')).not.toHaveAttribute('disabled','');
    await panel.getByText('施設',{exact:true}).click();
    await enterRegionFromWorld(page);
    await expect(panel.getByRole('checkbox',{name:'水域',exact:true})).not.toBeChecked();
    await expect(page.locator('#map-tools [data-tool=water]')).not.toHaveAttribute('disabled','');
    await expect(page.locator('#map-tools [data-tool=facility]')).not.toHaveAttribute('disabled','');
    await confirm.click();
    await expect(page.locator('#map-tools [data-tool=water]')).toHaveAttribute('disabled','');
    await expect(page.locator('#map-tools [data-tool=facility]')).toHaveAttribute('disabled','');
    await expect(confirm).toBeDisabled();
    await water.click();
    await mountain.click();
    await expect(page.locator('#map-tools [data-tool=water]')).toHaveAttribute('disabled','');
    await expect(page.locator('#map-tools [data-tool=mountain]')).not.toHaveAttribute('disabled','');
    await confirm.click();
    await expect(page.locator('#map-tools [data-tool=water]')).not.toHaveAttribute('disabled','');
    await expect(page.locator('#map-tools [data-tool=mountain]')).toHaveAttribute('disabled','');
    await water.click();
    await reset.click();
    await expect(panel.locator('section > wa-checkbox').getByRole('checkbox',{checked:true})).toHaveCount(35);
    await expect(cancel).toBeHidden();
    await expect(page.locator('#map-tools [data-tool=facility]')).not.toHaveAttribute('disabled','');
    const canvas=page.locator('#map-canvas'), at=await canvasPoint(page,{x:2.2,y:2.2});
    /** 背面の塗りと復元を同じ画素で比べる。@param なし @returns RGB */
    async function pixel():Promise<number[]> {
      return canvas.evaluate(/** 描画バッファで採色する。@param el キャンバス @param pos CSS位置 @returns RGB */ (el,pos)=>{
        const c=el as HTMLCanvasElement,d=c.width/c.getBoundingClientRect().width;
        return [...c.getContext('2d')!.getImageData(pos.x*d,pos.y*d,1,1).data].slice(0,3);
      },at);
    }
    const group=panel.getByRole('checkbox',{name:'設置物',exact:true}), box=panel.getByRole('checkbox',{name:'施設',exact:true});
    const facilityTool=page.locator('#map-tools [data-tool=facility]').getByRole('button');
    await panel.getByText('設置物',{exact:true}).click();
    await expect(facilityTool).toBeEnabled();
    await confirm.click();
    await expect(facilityTool).toBeDisabled();
    await expect(page.locator('#map-tools [data-tool=direction]').getByRole('button')).toBeDisabled();
    await panel.getByRole('button',{name:'リセット'}).click();
    await expect(facilityTool).toBeEnabled();
    await selectFacility(page,facility,doc.division);
    await focusPage(application,page);
    await canvas.focus();
    await waitForNativeMenu(application,'copy');
    await application.evaluate(invokeMenu,'copy');
    await expect(page.locator('#status')).toContainText('倉庫」をコピーしました');
    await waitForNativeMenu(application,'paste');
    await panel.getByText('施設',{exact:true}).click();
    await expect(group).toHaveAttribute('aria-checked','mixed');
    await expect(facilityTool).toBeEnabled();
    await expect(page.locator('#selection-actions [data-action=object-name]')).toBeVisible();
    await panel.mouse.move(5,5);
    await panel.screenshot({path:pngPath('filter-draft.png'),scale:'css',animations:'disabled'});
    await cancel.click();
    await expect(group).toBeChecked();
    await expect(box).toBeChecked();
    await water.click();
    await reset.click();
    await expect(panel.getByRole('checkbox',{name:'水域',exact:true})).toBeChecked();
    await expect(page.locator('#selection-actions [data-action=object-name]')).toBeVisible();
    await expect(confirm).toBeDisabled();
    await expect(cancel).toBeHidden();
    await panel.getByText('施設',{exact:true}).click();
    await confirm.click();
    await expect(facilityTool).toBeDisabled();
    await expect(page.locator('#selection-actions [data-action=object-name]')).toBeHidden();
    await focusPage(application,page);
    await canvas.focus();
    await waitForNativeMenu(application,'selection-filter');
    await expect.poll(/** ペーストの有効状態を取得する。@param なし @returns 貼付可能か */ () =>
      application.evaluate(/** 編集メニューを調べる。@param electron Electron API @returns ペーストの状態 */
        ({Menu}) => Menu.getApplicationMenu()?.getMenuItemById('paste')?.enabled)).toBe(false);
    await panel.screenshot({path:pngPath('selection-filter.png')});
    await canvas.click({position:at});
    await expect(page.locator('#selection-actions [data-action=object-name]')).toBeHidden();
    const before=await pixel();
    await page.locator('#map-tools [data-tool=water]').click();
    await canvas.click({position:at});
    await expect.poll(pixel).not.toEqual(before);
    const painted=await pixel();
    await water.click();
    await expect(confirm).toBeEnabled();
    expect(await pixel()).toEqual(painted);
    await water.click();
    await expect(confirm).toBeDisabled();
    await water.click();
    await confirm.click();
    await expect.poll(pixel).not.toEqual(painted);
    const faded=await pixel();
    await water.click();
    await expect(confirm).toBeEnabled();
    expect(await pixel()).toEqual(faded);
    await confirm.click();
    await expect.poll(pixel).toEqual(painted);
    // 背面の塗りを残して施設を再表示し、同じ場所を選択できることと再び透かした色を照合する。
    await panel.getByText('施設',{exact:true}).click();
    await confirm.click();
    await expect(facilityTool).toBeEnabled();
    await expect.poll(pixel).not.toEqual(painted);
    await selectFacility(page,facility,doc.division);
    await expect(page.locator('#selection-actions [data-action=object-name]')).toBeVisible();
    await panel.getByText('施設',{exact:true}).click();
    await confirm.click();
    await expect(facilityTool).toBeDisabled();
    await expect.poll(pixel).toEqual(painted);
    await mountain.click();
    await page.locator('#undo').click();
    await expect.poll(pixel).toEqual(before);
    await expect(box).not.toBeChecked();
    await page.locator('#map-tools [data-tool=track]').click();
    await canvas.click({position:await canvasPoint(page,{x:5.25,y:5.25})});
    await expect(panel.getByText('編集作業中')).toBeVisible();
    await expect(box).toBeDisabled();
    for (const label of ['リセット','キャンセル','確定']) {
      await expect(panel.locator('footer wa-button').filter({hasText:label})).toHaveAttribute('disabled','');
    }
    const header = panel.locator('.filter-panel > header'), lock = panel.locator('.filter-lock');
    await expect(header).toHaveCSS('-webkit-app-region','drag');
    expect((await lock.boundingBox())!.y).toBe((await header.boundingBox())!.height);
    await panel.screenshot({path:pngPath('selection-filter-lock.png'),animations:'disabled'});
    await page.keyboard.press('Escape');
    await expect(panel.getByText('編集作業中')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel.getByText('編集作業中')).toBeHidden();
    await expect(confirm).toBeEnabled();
    await expect(panel.getByRole('checkbox',{name:'山',exact:true})).not.toBeChecked();
    const prompts = await application.evaluateHandle(/** 破棄確認で一度戻り、二度目に破棄する。@param electron Electron API @returns 確認メッセージ */ ({dialog}) => {
      const messages: string[] = [];
      /** ネイティブ確認の文面を記録して応答する。@param args ダイアログ引数 @returns ボタン番号 */
      function answer(...args: unknown[]): number {
        messages.push((args.at(-1) as Electron.MessageBoxSyncOptions).message);
        return messages.length === 1 ? 0 : 1;
      }
      dialog.showMessageBoxSync = answer;
      return messages;
    });
    const windowHandle = await application.browserWindow(panel);
    await windowHandle.evaluate(/** 未確定のまま閉じようとする。@param w フィルター @returns なし */ w => w.close());
    await expect.poll(/** 破棄確認を待つ。@param なし @returns メッセージ一覧 */ () => prompts.jsonValue()).toEqual([expect.stringContaining('選択フィルター')]);
    await expect(confirm).toBeEnabled();
    await expect(panel.getByRole('checkbox',{name:'山',exact:true})).not.toBeChecked();
    const closed=panel.waitForEvent('close');
    await windowHandle.evaluate(/** 破棄を選んで閉じる。@param w フィルター @returns なし */ w => w.close());
    await closed;
    expect(await prompts.jsonValue()).toHaveLength(2);
    const again=await openPanel();
    await expect(again.getByRole('checkbox',{name:'山',exact:true})).toBeChecked();
    await expect(again.getByRole('checkbox',{name:'施設',exact:true})).not.toBeChecked();
    await again.getByRole('checkbox',{name:'設置物',exact:true}).press('Space');
    await expect(facilityTool).toBeDisabled();
    await again.getByRole('button',{name:'確定'}).click();
    await expect(facilityTool).toBeEnabled();
    await selectFacility(page,facility,doc.division);
    await focusPage(application,page);
    await canvas.focus();
    await waitForNativeMenu(application,'paste');
  } finally { await application.evaluate(quitApp); await application.close(); }
}
test('地域の選択フィルターは施設の背面編集・Undo・一括切り替え・作図ロックに対応する',selectionFilterWindow);

/** ワールドから間取りまで同じフィルターを保ち、家具越しに床を選択する。@param なし @returns 完了 */
async function sharedFilterFloorplan():Promise<void> {
  const {createFloorplan}=await import('../../../../src/features/floorplan/document.ts');
  const {addFacility}=await import('../../../../src/features/map/document.ts');
  const {makeObject}=await import('../../../../src/features/placed-assets/objects.ts');
  const {rectangle}=await import('../../../../src/utils/grid.ts');
  const {canvasPoint,returnToMap}=await import('../../../helpers/canvas.ts');
  const env:Record<string,string>={};
  for (const [key,value] of Object.entries(process.env)) if (key!=='ELECTRON_RUN_AS_NODE' && value!==undefined) env[key]=value;
  env.STORYMAP_SETTINGS_DIR=test.info().outputPath('shared-filter-settings');
  await mkdir(env.STORYMAP_SETTINGS_DIR,{recursive:true});
  const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
  try {
    const page=await application.firstWindow(),doc=createDocument(),facility=addFacility(doc,2,2);
    const plan=facility.floorplan=createFloorplan(doc,facility,false);
    plan.entrances=[];
    plan.site=rectangle({x:0,y:0},{x:47,y:47});
    for(const cell of plan.site) plan.floors[cell]='wood';
    const desk=makeObject('furniture',2,2,plan.division);
    desk.paletteId=doc.palettes.floorplan[0].id;
    desk.color=doc.palettes.floorplan[0].color;
    plan.objects.push(desk);
    const file={name:'shared.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))};
    await page.locator('#file').setInputFiles(file);
    await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
    await waitForNativeMenu(application,'selection-filter');
    const opened=application.waitForEvent('window');
    await application.evaluate(invokeMenu,'selection-filter');
    const panel=await opened;
    const confirm=panel.getByRole('button',{name:'確定'});
    await panel.getByText('水域',{exact:true}).click();
    await confirm.click();
    await expect(page.locator('.world-tools [data-world-tool=water]')).toHaveAttribute('disabled','');
    await panel.getByText('山',{exact:true}).click();
    await expect(confirm).toBeEnabled();
    const previous=await page.locator('.world-header').elementHandle();
    await page.locator('#file').setInputFiles({...file,name:'reopened.smepkg'});
    await expect.poll(/** 作品の切り替えと確認メッセージを確認する。@param なし @returns 読み込み結果 */ () =>
      page.evaluate(/** 表示中の状態を取得する。@param header 元作品のヘッダー @returns 状態 */ header =>
        header?.isConnected ? document.querySelector('dialog[open]')?.textContent ?? document.querySelector('#status')?.textContent : '更新済み', previous)).toBe('更新済み');
    await expect(page.locator('.world-tools [data-world-tool=water]')).not.toHaveAttribute('disabled','');
    await expect(panel.locator('section > wa-checkbox').getByRole('checkbox',{checked:true})).toHaveCount(35);
    await expect(confirm).toBeDisabled();
    await panel.mouse.move(5,5);
    await panel.screenshot({path:pngPath('filter-all.png'),scale:'css',animations:'disabled'});
    await panel.getByText('山',{exact:true}).click();
    await expect(confirm).toBeEnabled();
    await page.locator('#file').setInputFiles(file);
    await expect(panel.locator('section > wa-checkbox').getByRole('checkbox',{checked:true})).toHaveCount(35);
    await expect(confirm).toBeDisabled();
    const furniture=panel.getByText('家具',{exact:true});
    await furniture.click();
    await enterRegionFromWorld(page);
    await expect(panel.locator('wa-checkbox').first()).toBeVisible();
    await selectFacility(page,doc.facilities[0],doc.division);
    await enterFloorplan(page);
    const tool=page.locator('#plan-tools [data-plan-tool=furniture]'), canvas=page.locator('#map-canvas');
    await expect(tool).not.toHaveAttribute('disabled','');
    await expect(panel.getByRole('checkbox',{name:'家具',exact:true})).not.toBeChecked();
    await confirm.click();
    await expect(tool).toHaveAttribute('disabled','');
    const at=await canvasPoint(page,{x:2.62,y:2.62});
    await canvas.click({position:at});
    await expect(page.locator('#selection-actions [data-action=plan-floor-shape]')).toBeVisible();
    const {eraser}=await import('../../../helpers/editor-workspace.ts');
    await eraser(page,['objects','floors']);
    /** 同じ位置で家具と床の合成色を取得する。@param なし @returns RGB */
    async function sample():Promise<number[]> {
      return canvas.evaluate(/** 画面座標を描画バッファに変換する。@param el 図面 @param pos CSS座標 @returns RGB */ (el,pos)=>{
        const c=el as HTMLCanvasElement,d=c.width/c.getBoundingClientRect().width;
        return [...c.getContext('2d')!.getImageData(pos.x*d,pos.y*d,1,1).data].slice(0,3);
      },at);
    }
    const dimmed=await sample();
    await canvas.click({position:at,modifiers:['Shift']});
    await expect.poll(sample).not.toEqual(dimmed);
    await expect(page.locator('#undo')).toBeEnabled();
    await page.locator('#undo').click();
    await expect.poll(sample).toEqual(dimmed);
    await expect(tool).toHaveAttribute('disabled','');
    await page.locator('#plan-tools [data-plan-tool=select]').click();
    await furniture.click();
    await confirm.click();
    await expect(tool).not.toHaveAttribute('disabled','');
    await expect.poll(sample).not.toEqual(dimmed);
    await canvas.click({position:at});
    await expect(page.locator('#selection-actions [data-action=plan-object-settings]')).toBeVisible();
    await panel.getByText('壁',{exact:true}).click();
    await confirm.click();
    const wall=page.locator('#plan-tools [data-plan-tool=wall]');
    await expect(wall).not.toHaveAttribute('disabled','');
    await wall.click();
    await expect(wall).toHaveClass(/active/);
    await panel.getByText('柱',{exact:true}).click();
    await confirm.click();
    await expect(wall).toHaveAttribute('disabled','');
    await panel.getByText('地形',{exact:true}).click();
    await confirm.click();
    await expect(page.locator('#plan-tools [data-plan-tool=water]')).toHaveAttribute('disabled','');
    await returnToMap(page);
    await expect(page.locator('#map-tools [data-tool=water]')).toHaveAttribute('disabled','');
    await page.locator('[data-action=world-back]').click();
    await expect(page.locator('.world-view')).toBeVisible();
    await expect(page.locator('.world-tools [data-world-tool=water]')).toHaveAttribute('disabled','');
    await expect(panel.locator('section > wa-checkbox')).toHaveCount(35);
  } finally { await application.evaluate(quitApp); await application.close(); }
}
test('選択フィルターはワールド・地域・間取りで共有し、作品を開くと初期化する',sharedFilterFloorplan);

test('コメント一覧から移動するとコメントだけをオンに戻し、他の確定値と下書きを保つ', /** 全図面の選択とフィルターの同期を確認する。@param fixtures 試験環境 @param info 出力先 @returns 完了 */ async ({},info) => {
  const {commentFixture} = await import('../../../helpers/comment-fixture.ts');
  const {region} = commentFixture();
  const env: Record<string,string> = { STORYMAP_SETTINGS_DIR: info.outputPath('settings') };
  for (const [key,value] of Object.entries(process.env)) if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE' && !key.startsWith('STORYMAP_')) env[key] = value;
  const app = await _electron.launch({ executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env, args:['--user-data-dir='+info.outputPath('profile')] });
  try {
    const page = await app.firstWindow();
    await page.locator('#file').setInputFiles({name:'comments.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(region))});
    await expect(page.locator('.world-name')).toBeVisible();
    await focusPage(app,page);
    await waitForNativeMenu(app,'selection-filter');
    const opened = app.waitForEvent('window');
    await app.evaluate(invokeMenu,'selection-filter');
    const panel = await opened;
    const comment = panel.getByRole('checkbox',{name:'コメント',exact:true});
    const water = panel.getByRole('checkbox',{name:'水域',exact:true});
    const mountain = panel.getByRole('checkbox',{name:'山',exact:true});
    const confirm = panel.getByRole('button',{name:'確定'});
    await page.locator('.extension-panel-rail [data-panel=comments-list]').click();
    await panel.getByText('水域',{exact:true}).click();
    for (const memo of ['ワールドの場面','地域の場面','1階の場面']) {
      await panel.getByText('コメント',{exact:true}).click();
      await confirm.click();
      await expect(confirm).toBeDisabled();
      await panel.getByText('山',{exact:true}).click();
      await expect(confirm).toBeEnabled();
      await page.locator('.comment-list-row').filter({hasText:memo}).getByRole('button',{name:'位置に移動'}).click();
      await expect(page.locator(memo === 'ワールドの場面'?'.world-selection':'#selection-info')).toContainText(memo);
      await expect(comment).toBeChecked();
      await expect(water).not.toBeChecked();
      await expect(mountain).not.toBeChecked();
      await panel.getByRole('button',{name:'キャンセル'}).click();
      await expect(mountain).toBeChecked();
      await expect(water).not.toBeChecked();
      await expect(comment).toBeChecked();
    }
  } finally { await app.evaluate(quitApp); await app.close(); }
});
