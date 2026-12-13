import { pngPath } from '../../../helpers/evidence.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { switchFloor, enterRegionFromWorld, canvasPoint } from '../../../helpers/canvas.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';
import { CANVAS_METRICS } from '../../../../src/features/canvas/metrics.ts';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { mkdtemp, writeFile, truncate } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { emptyFloor } from '../../../../src/features/floorplan/floors.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { createPackageZip } from '../../../../src/features/persistence/package-zip.ts';
import { approveOpen, rejectSaveDialog, invokeMenu, savedNativeDocument, quitApp, viewerMenu, focusPage, documentWindowMenu } from '../../../helpers/desktop-editor.ts';

/** ネイティブの画面切替後にボタンへポインターを入れ、吹き出しを確認する。@param page 画面 @param button 操作ボタン @param command 表示する操作名 @returns 完了 */
async function expectCommandTooltip(page: Page, button: Locator, command: string): Promise<void> {
  await expect(/** 画面切替直後に消えた場合は実際のホバーをやり直す。@param なし @returns 完了 */ async () => {
    await page.mouse.move(0, 0);
    const bounds = (await button.boundingBox())!;
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await expect(page.getByRole('tooltip')).toContainText(command, { timeout: 500 });
  }).toPass({ timeout: 5000 });
}

test('製品版の作品読込状態と閲覧専用ワールドのフロート表示', /** ネイティブの通常・閲覧専用読込を確認する。@param なし @returns 完了 */ async () => {
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const directory = await mkdtemp(join(tmpdir(), 'storymap-view-layout-')), path = join(directory, 'work.smepkg'), initial = await WorkPackage.open(new Blob([new Uint8Array(await encodeFixture(JSON.stringify(createDocument())))])), files = await initial.copyFiles();
  const regionName = (await initial.regionSummary(initial.regions[0].id)).name;
  const world = JSON.parse(new TextDecoder().decode(files.get('world.json'))); world.drawingData.regionPoints[0].position = { anchor: 'center', X: 20, Y: 20, SX: 0, SY: 0 }; files.set('world.json', new TextEncoder().encode(JSON.stringify(world))); await writeFile(path, new Uint8Array(await (await createPackageZip(files)).arrayBuffer()));
  const nextPath = join(directory, 'next.smepkg'); world.worldInfo.name = '次の作品'; files.set('world.json', new TextEncoder().encode(JSON.stringify(world))); await writeFile(nextPath, new Uint8Array(await (await createPackageZip(files)).arrayBuffer()));
  for (const readOnly of [false, true]) {
    const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
    try {
      const page = await application.firstWindow(); await expect(page.locator('#empty-map')).toBeVisible(); await focusPage(application, page); await application.evaluate(approveOpen, path); await application.evaluate(invokeMenu, readOnly ? 'open-readonly' : 'open'); await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
      const tools = page.locator('.world-tools'), map = page.locator('.world-map-area'), main = page.locator('.world-main');
      await expect(tools).toHaveCSS('position', readOnly ? 'absolute' : 'static'); if (readOnly) expect((await map.boundingBox())!.x).toBe((await main.boundingBox())!.x);
      await expect(page.locator('#status')).toHaveText('作品を読み込みました。'); const canvas = (await page.getByLabel('ワールド表示キャンバス').boundingBox())!; await page.mouse.click(canvas.x + 32 + 20.5 * 16, canvas.y + 32 + 20.5 * 16);
      const open = page.getByRole('button', { name: readOnly ? '地域を閲覧' : '地域を編集', exact: true }); await expect(open).toBeEnabled();
      const command = readOnly ? 'マップを再読み込み' : '戻す';
      const worldButton = page.locator('.world-header').getByRole('button', { name: command, exact: true });
      if (!readOnly) await expect(worldButton).toBeDisabled();
      await expectCommandTooltip(page, worldButton, command);
      await open.click(); await expect(page.locator('#map-tools')).toBeVisible(); await expect(page.locator('#map-name')).toContainText(regionName); await expect(page.locator('#status')).toBeEmpty(); await expect(page.locator('#toast')).toBeHidden();
      await expectCommandTooltip(page, page.locator('.shell .header').getByRole('button', { name: command, exact: true }), command);
      if (!readOnly) await selectChoice(page.locator('#north'), 'right');
      await focusPage(application, page); await application.evaluate(approveOpen, nextPath); await application.evaluate(invokeMenu, readOnly ? 'open-readonly' : 'open');
      if (!readOnly) {
        const dialog = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: '保存していない編集があります', exact: true }) });
        await expect(dialog.getByRole('button', { name: '現在の編集を選択', exact: true })).toBeVisible();
        await selectChoice(dialog.locator('select[name=choice]'), '破棄して開く');
        await dialog.getByRole('button', { name: '確定', exact: true }).click();
      }
      await expect(page.locator('.world-name')).toHaveText('次の作品');
    } finally { await application.evaluate(quitApp); await application.close(); }
  }
});

/** 指定した種類のネイティブウィンドウへフォーカスする。@param electron Electron API @param viewer 閲覧側か @returns なし */
function focusView({BrowserWindow}:typeof import('electron'),viewer:boolean):void{const window=BrowserWindow.getAllWindows().find(/** URLから画面種類を照合する。@param item ウィンドウ @returns 一致か */item=>item.webContents.getURL().includes('view=readonly')===viewer);if(!window)throw new Error('対象ウィンドウがありません');window.show();window.focus();}

/** 編集ウィンドウと閲覧ウィンドウの独立性と編集禁止を確認する。@param なし @returns 完了 */
async function readOnlyWindow():Promise<void>{
 const env:Record<string,string>={};for(const [key,value] of Object.entries(process.env))if(key!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[key]=value;
 const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
 try{
  const editor=await application.firstWindow(),doc=createDocument(32,32),facility=addFacility(doc,4,4);facility.floorplan=createFloorplan(doc,facility,false);facility.floorplan.entrances=[];addFacility(doc,10,10);for(let x=24;x<=36;x++)doc.paint[`${x},24`]='road';
  await editor.locator('#file').setInputFiles({name:'editor.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await expect(editor.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(editor);
  const waiting=application.waitForEvent('window');await application.evaluate(invokeMenu,'new-viewer');const viewer=await waiting;await viewer.waitForLoadState('domcontentloaded');await expect(viewer.locator('body')).toHaveClass(/read-only/);
  const workspace=(await viewer.locator('.workspace').boundingBox())!,empty=(await viewer.locator('#empty-map').boundingBox())!,heading=(await viewer.locator('#empty-map h2').boundingBox())!,openButton=(await viewer.locator('#empty-map [data-action=open]').boundingBox())!;
  expect(Math.abs(empty.x-workspace.x)).toBeLessThanOrEqual(1);expect(Math.abs(empty.width-workspace.width)).toBeLessThanOrEqual(1);expect(Math.abs(heading.x+heading.width/2-(workspace.x+workspace.width/2))).toBeLessThanOrEqual(1);expect(Math.abs(openButton.x+openButton.width/2-(workspace.x+workspace.width/2))).toBeLessThanOrEqual(1);
  const startupTools = viewer.locator('#map-tools').getByRole('button');
  await expect(startupTools).toHaveCount(3);
  for (const tool of await startupTools.all()) await expect(tool).toBeDisabled();
  await viewer.locator('#file').setInputFiles({name:'viewer.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await expect(viewer.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(viewer,true);
  const palette=(await viewer.locator('.workspace > .sidebar:not(.inspector)').boundingBox())!,viewCanvas=(await viewer.locator('#map-canvas').boundingBox())!;expect(palette.x).toBeGreaterThanOrEqual(viewCanvas.x+CANVAS_METRICS.rulerPx);expect(palette.y).toBeGreaterThanOrEqual(viewCanvas.y+CANVAS_METRICS.rulerPx);
  await expect(viewer.getByRole('button',{name:'選択',exact:true})).toBeVisible();await expect(viewer.getByRole('button',{name:'計測',exact:true})).toBeVisible();await expect(viewer.getByRole('button',{name:'ルート探索',exact:true})).toBeVisible();await expect(viewer.getByRole('button',{name:'消しゴム',exact:true})).toBeHidden();
  await expect.poll(async()=>application.evaluate(viewerMenu)).toMatchObject({new:false,open:true,save:false,'save-as':false,undo:false,redo:false,copy:false,paste:false,cut:false,'select-all':false});
  await viewer.getByRole('button',{name:'ルート探索',exact:true}).click();await viewer.locator('#map-canvas').click({position:await canvasPoint(viewer,{x:6.125,y:6.125})});await viewer.locator('#map-canvas').click({position:await canvasPoint(viewer,{x:8.875,y:6.125})});await expect(viewer.locator('#selection-info')).toContainText('行程');
  await viewer.getByRole('button', { name: '計測', exact: true }).click();
  await expect(viewer.locator('#selection-tool')).toHaveText('計測');
  const box = (await viewer.locator('#map-canvas').boundingBox())!;
  const a = await canvasPoint(viewer, { x: 6, y: 7 }), b = await canvasPoint(viewer, { x: 8, y: 7 });
  await viewer.mouse.move(box.x + a.x, box.y + a.y);
  await viewer.mouse.down();
  await viewer.mouse.move(box.x + b.x, box.y + b.y);
  await viewer.mouse.up();
  await expect(viewer.locator('#selection-distance')).toHaveText('8 分割セル / 16 m');
  await viewer.getByRole('button',{name:'選択',exact:true}).click();
  await viewer.locator('#map-canvas').click({position:await canvasPoint(viewer,{x:10.5,y:10.5})});await expect(viewer.getByRole('button',{name:'間取りなし',exact:true})).toBeDisabled();
  const canvas=viewer.locator('#map-canvas'),p=await canvasPoint(viewer,{x:4.5,y:4.5});await canvas.click({position:p});await expect(viewer.getByRole('button',{name:'間取りを閲覧',exact:true})).toBeVisible();
  await viewer.keyboard.press('Delete');await viewer.keyboard.press('Meta+c');await viewer.keyboard.press('Meta+v');await expect(viewer.locator('#undo')).toHaveAttribute('disabled', '');
  await viewer.getByRole('button',{name:'間取りを閲覧',exact:true}).click();await expect(viewer.locator('#map-name')).toContainText('1階');await expect(viewer.getByRole('button',{name:'計測',exact:true})).toBeVisible();await expect(viewer.getByRole('button',{name:'壁を描く',exact:true})).toBeHidden();
  await viewer.locator('[data-action=map-back]').click();await expect(viewer.locator('#map-name')).not.toContainText('1階');await expect(editor.locator('#map-name')).not.toContainText('1階');
  await application.evaluate(focusView,false);await expect.poll(async()=>application.evaluate(viewerMenu)).toMatchObject({new:true,open:true,save:true});await selectChoice(editor.locator('#north'), 'right');await expect(viewer.locator('#north')).toHaveValue('top');await application.evaluate(focusView,true);await expect.poll(async()=>application.evaluate(viewerMenu)).toMatchObject({new:false,save:false});
  await viewer.close();await expect(editor.locator('#map-canvas')).toBeVisible();
 }finally{await application.evaluate(quitApp);await application.close();}
}

test('閲覧専用ウィンドウは独立して開き編集操作を禁止する',readOnlyWindow);

/** 指定した操作でファイル選択を開き、テスト用パッケージを渡す。@param page 画面 @param target 操作ボタン @param doc 文書 @returns 完了 */
async function chooseDocument(application:ElectronApplication,target:import('@playwright/test').Locator,doc:import('../../../../src/models/map.ts').MapDocument):Promise<void>{const directory=await mkdtemp(join(tmpdir(),'storymap-choose-')),path=join(directory,'mode.smepkg');await writeFile(path,await encodeFixture(JSON.stringify(doc)));await application.evaluate(approveOpen,path);await target.click();}

/** 親ウィンドウで閲覧・編集を切り替え、取消や未保存編集を保護する。@param なし @returns 完了 */
async function mainReadOnlyWorkflow():Promise<void>{
 const env:Record<string,string>={};for(const [key,value] of Object.entries(process.env))if(key!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[key]=value;
 const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
 try{
  const page=await application.firstWindow(),doc=createDocument(32,32);doc.name='閲覧用';const empty=page.locator('#empty-map'),directory=await mkdtemp(join(tmpdir(),'storymap-open-')),validPath=join(directory,'mode.smepkg'),invalidPath=join(directory,'broken.smepkg');await writeFile(validPath,await encodeFixture(JSON.stringify(doc)));await writeFile(invalidPath,'invalid');
  for(const name of ['新規作成','作品を開く','作品を閲覧専用で開く'])await expect(empty.getByRole('button',{name,exact:true})).toBeVisible();
  await expect(empty.getByRole('button',{name:'作品を開く',exact:true})).toBeEnabled();
  for(const id of ['new','open','open-readonly'])await expect(page.locator(`.header-actions [data-action="${id}"]`)).toBeVisible();
  await chooseDocument(application,empty.getByRole('button',{name:'作品を閲覧専用で開く',exact:true}),doc);await expect(page.locator('body')).toHaveClass(/read-only/);await enterRegionFromWorld(page,true);await expect(page.locator('#map-name')).toContainText('閲覧用');
  await expect.poll(async()=>application.evaluate(viewerMenu)).toMatchObject({new:true,open:true,save:false,undo:false,copy:false,paste:false});
  await page.keyboard.press('Meta+s');await expect(page.getByRole('button', { name: '戻す', exact: true })).toBeHidden();
  await expect.poll(async()=>page.evaluate(async()=>{try{await window.desktop!.saveFile('','test.smepkg','smepkg','save');return false;}catch{return true;}})).toBe(true);
  await application.evaluate(approveOpen,validPath);await application.evaluate(invokeMenu,'open');await expect(page.locator('body')).not.toHaveClass(/read-only/);await enterRegionFromWorld(page);await expect.poll(async()=>application.evaluate(viewerMenu)).toMatchObject({new:true,save:true});
  await selectChoice(page.locator('#north'), 'right');await expect(page.locator('.region-modified')).toBeVisible();
  await application.evaluate(approveOpen,invalidPath);await application.evaluate(invokeMenu,'open-readonly');await expect(page.locator('#toast')).toContainText('不正');await expect(page.locator('body')).not.toHaveClass(/read-only/);await expect(page.locator('#north')).toHaveValue('right');
  await chooseDocument(application,page.locator('.header-actions [data-action=open-readonly]'),doc);await expect(page.getByRole('dialog')).toContainText('保存していない編集があります');await page.keyboard.press('Escape');await expect(page.locator('body')).not.toHaveClass(/read-only/);await expect(page.locator('#north')).toHaveValue('right');await expect(page.locator('.region-modified')).toBeVisible();
  await application.evaluate(approveOpen,validPath);await application.evaluate(invokeMenu,'open-readonly');await expect(page.getByRole('dialog').getByRole('button', { name: '現在の編集を選択', exact: true })).toBeVisible();await selectChoice(page.locator('dialog:modal select[name=choice]'), '破棄して開く');await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();await expect(page.locator('body')).toHaveClass(/read-only/);await enterRegionFromWorld(page,true);await expect(page.locator('#north')).toHaveValue('top');
  await page.locator('[data-action=world-back]').click();await page.locator('.world-header [data-world-command=new]').click();await expect(page.getByRole('dialog')).toBeVisible();await page.keyboard.press('Escape');await expect(page.locator('body')).toHaveClass(/read-only/);
  await page.locator('#empty-map [data-action=new]').click();await page.getByRole('dialog').getByLabel('作品名').fill('新しい作品');await page.getByRole('dialog').getByRole('button',{name:'作成',exact:true}).click();await expect(page.locator('body')).not.toHaveClass(/read-only/);await expect.poll(async()=>application.evaluate(viewerMenu)).toMatchObject({save:true});
 }finally{await application.evaluate(quitApp);await application.close();}
}

test('親ウィンドウで閲覧・編集を切り替え未保存編集を保護する',mainReadOnlyWorkflow);

/** 最新ファイルを閲覧し直し、表示状態と失敗時の現在データを保持する。@param なし @returns 完了 */
async function nativeReloadWorkflow(): Promise<void> {
  test.setTimeout(120000);
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const directory = await mkdtemp(join(tmpdir(), 'storymap-reload-')), path = join(directory, 'source.smepkg');
    const doc = createDocument(64, 64); doc.name = '再読み込み前'; const facility = addFacility(doc, 4, 4); facility.name = '閲覧施設';
    facility.floorplan = createFloorplan(doc, facility, false); facility.floorplan.entrances = []; facility.floorplan.upperFloors = [emptyFloor(facility.floorplan, 2)];
    await writeFile(path, await encodeFixture(JSON.stringify(doc)));
    const editor = await application.firstWindow();
    await expect(editor.locator('#empty-map')).toBeVisible(); await focusPage(application, editor);
    await application.evaluate(approveOpen, path); await application.evaluate(invokeMenu, 'open'); await enterRegionFromWorld(editor); await expect(editor.locator('#map-name')).toContainText(doc.name);
    expect(await editor.evaluate(/** 編集中の再読み込みIPCが拒否されるか調べる。@param なし @returns 拒否されたか */ async () => { try { await window.desktop!.reloadProjectFile(); return false; } catch { return true; } })).toBe(true);
    const opened = application.waitForEvent('window'); await application.evaluate(invokeMenu, 'new-viewer'); const viewer = await opened;
    const reload = viewer.getByRole('button', { name: 'マップを再読み込み', exact: true }); await expect(reload).toBeVisible(); await expect(reload).toBeDisabled();
    await focusPage(application, viewer);
    await application.evaluate(approveOpen, path); await application.evaluate(invokeMenu, 'open'); await enterRegionFromWorld(viewer, true); await expect(reload).toBeEnabled();
    await viewer.getByRole('button', { name: '拡大', exact: true }).click(); await viewer.locator('#stage').evaluate(/** 閲覧位置をずらす。@param stage 領域 @param margin 基準余白 @returns なし */ (stage, margin) => stage.scrollTo(margin + 40, margin + 70), VIEW_MARGIN);
    /** 閲覧側の表示位置を取得する。@param なし @returns スクロール位置と倍率 */
    async function viewport(): Promise<{ left: number; top: number; zoom: string | null }> { return viewer.locator('#stage').evaluate(/** 現在の表示を読む。@param stage 領域 @returns 表示状態 */ (stage) => ({ left: stage.scrollLeft, top: stage.scrollTop, zoom: document.querySelector('#zoom')!.textContent })); }
    const mapViewport = await viewport();
    await focusPage(application, editor); await selectChoice(editor.locator('#north'), 'right'); await application.evaluate(rejectSaveDialog); const saved = await savedNativeDocument(application, path); expect(saved.north).toBe('right'); await expect(viewer.locator('#north')).toHaveValue('top');
    await focusPage(application, viewer);
    const busy = await viewer.evaluate(/** 操作直後の二重実行抑止を確認する。@param なし @returns ボタンと読み込み表示の状態 */ () => { const button = document.querySelector<HTMLButtonElement>('[data-action=reload]')!; button.click(); return { disabled: button.disabled, loading: (document.querySelector('#loading-dialog') as HTMLDialogElement).open }; });
    expect(busy).toEqual({ disabled: true, loading: true }); await expect(viewer.locator('#status')).toHaveText('作品を再読み込みしました。'); await expect(reload).toBeEnabled(); await expect(viewer.locator('#north')).toHaveValue('right'); expect(await viewport()).toEqual(mapViewport);
    await viewer.locator('#map-canvas').click({ position: await canvasPoint(viewer, { x: 4.5, y: 4.5 }) }); await viewer.getByRole('button', { name: '間取りを閲覧', exact: true }).click(); await expect(viewer.locator('#map-name')).toContainText('1階');
    await switchFloor(viewer, '2階'); await expect(viewer.locator('#map-name')).toContainText('2階');
    await expect(viewer.locator('#status')).toBeEmpty();
    await viewer.getByRole('button', { name: '拡大', exact: true }).click(); const planViewport = await viewport();
    saved.name = '再読み込み後'; saved.facilities[0].name = '更新施設'; await writeFile(path, await encodeFixture(JSON.stringify(saved)));
    await application.evaluate(invokeMenu, 'reload'); await expect(viewer.locator('#map-name')).toContainText('更新施設'); await expect(viewer.locator('.level-breadcrumb [slot=trigger], .level-breadcrumb:not(:has(wa-dropdown))')).toHaveText('2階'); expect(await viewport()).toEqual(planViewport); await expect(reload).toBeEnabled();
    await writeFile(path, 'invalid'); await reload.click(); await expect(viewer.locator('#toast')).toContainText('不正'); await expect(reload).toBeEnabled(); await expect(viewer.locator('#map-name')).toContainText('更新施設'); await expect(viewer.locator('.level-breadcrumb [slot=trigger], .level-breadcrumb:not(:has(wa-dropdown))')).toHaveText('2階'); expect(await viewport()).toEqual(planViewport);
    await expect(viewer.locator('#status')).toContainText('不正');
    saved.name = '不正間取りの地域'; saved.facilities[0].floorplan!.rows = 1; await writeFile(path, await encodeFixture(JSON.stringify(saved))); await reload.click(); await expect(viewer.locator('#loading-dialog')).toBeHidden(); await expect(viewer.locator('#map-name')).toContainText('再読み込み後'); await expect(viewer.locator('#map-canvas')).toBeVisible(); await expect(reload).toBeEnabled(); expect(await viewport()).toEqual(planViewport); await expect(viewer.locator('#toast')).toBeVisible();
    saved.facilities[0].floorplan!.rows = facility.floorplan.rows; saved.name = '階を削除後'; saved.facilities[0].floorplan!.upperFloors = []; await writeFile(path, await encodeFixture(JSON.stringify(saved))); await reload.click(); await expect(viewer.locator('#map-name')).toContainText('更新施設'); await expect(viewer.locator('.level-breadcrumb [slot=trigger], .level-breadcrumb:not(:has(wa-dropdown))')).toHaveText('1階');
    const restoredPlan = saved.facilities[0].floorplan!;
    delete saved.facilities[0].floorplan; saved.name = '間取りを削除後'; await writeFile(path, await encodeFixture(JSON.stringify(saved))); await reload.click();
    await expect(viewer.locator('#map-name wa-breadcrumb-item [slot=start]')).toHaveText(['試験ワールド', '間取りを削除後']); await expect(viewer.locator('#map-tools')).toBeVisible(); expect(await viewport()).toEqual(mapViewport);
    saved.facilities[0].floorplan = restoredPlan; await writeFile(path, await encodeFixture(JSON.stringify(saved))); await reload.click(); await expect(reload).toBeEnabled();
    await viewer.locator('#map-canvas').click({ position: await canvasPoint(viewer, { x: 4.5, y: 4.5 }) }); await viewer.getByRole('button', { name: '間取りを閲覧', exact: true }).click(); await expect(viewer.locator('#map-name')).toContainText('更新施設'); await expect(viewer.locator('.level-breadcrumb [slot=trigger], .level-breadcrumb:not(:has(wa-dropdown))')).toHaveText('1階');
    saved.facilities = []; saved.name = '施設を削除後'; await writeFile(path, await encodeFixture(JSON.stringify(saved))); await reload.click(); await expect(viewer.locator('#map-name wa-breadcrumb-item [slot=start]')).toHaveText(['試験ワールド', '施設を削除後']); await expect(viewer.locator('#map-tools')).toBeVisible(); expect(await viewport()).toEqual(mapViewport);
    await viewer.screenshot({ path: pngPath('desktop-reload.png') });
    const { rename } = await import('node:fs/promises'); await rename(path, `${path}.moved`); await reload.click(); await expect(viewer.locator('#toast')).toContainText('再読み込み元のファイルが見つかりません'); await expect(viewer.locator('#map-name wa-breadcrumb-item [slot=start]')).toHaveText(['試験ワールド', '施設を削除後']); await expect(reload).toBeEnabled(); await rename(`${path}.moved`, path);
    await truncate(path, 150 * 1024 * 1024 + 1); await reload.click(); await expect(viewer.locator('#toast')).toContainText('ファイルのサイズまたは種類が不正'); await expect(reload).toBeEnabled(); await expect(viewer.locator('#map-name wa-breadcrumb-item [slot=start]')).toHaveText(['試験ワールド', '施設を削除後']);
    saved.name = '再試行で回復'; await writeFile(path, await encodeFixture(JSON.stringify(saved))); await reload.click(); await expect(viewer.locator('#map-name wa-breadcrumb-item [slot=start]')).toHaveText(['試験ワールド', '再試行で回復']); expect(await viewport()).toEqual(mapViewport);
    await focusPage(application, editor); await application.evaluate(approveOpen, path); await application.evaluate(invokeMenu, 'open-readonly'); await enterRegionFromWorld(editor, true); const parentReload = editor.getByRole('button', { name: 'マップを再読み込み', exact: true }); await expect(parentReload).toBeEnabled();
    saved.name = '親の閲覧更新'; await writeFile(path, await encodeFixture(JSON.stringify(saved))); await parentReload.click(); await expect(editor.locator('#map-name wa-breadcrumb-item [slot=start]')).toHaveText(['試験ワールド', '親の閲覧更新']); await expect(viewer.locator('#map-name wa-breadcrumb-item [slot=start]')).toHaveText(['試験ワールド', '再試行で回復']);
    expect((await application.evaluate(documentWindowMenu)).map(/** モード変更後の一覧名を読む。@param item 項目 @returns 名前 */ (item) => item.label)).toEqual(['親の閲覧更新（閲覧）', '再試行で回復（閲覧）']);
    await application.evaluate(invokeMenu, 'open'); await expect(editor.locator('body')).not.toHaveClass(/read-only/); await expect(parentReload).toBeHidden();
    await expect.poll(/** 編集へ戻った後の一覧を読む。@param なし @returns 一覧名 */ async () => (await application.evaluate(documentWindowMenu)).map(/** 表示名を読む。@param item 項目 @returns 名前 */ (item) => item.label)).toEqual(['試験ワールド', '再試行で回復（閲覧）']);
  } finally { await application.evaluate(quitApp); await application.close(); }
}

test('閲覧専用の再読み込みは最新保存を反映し表示位置と失敗時の内容を保持する', nativeReloadWorkflow);
