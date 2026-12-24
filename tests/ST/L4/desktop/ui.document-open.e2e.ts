/**
 * @file 製品版での作品の新規作成、切替、終了とFinderからの読込時に未保存の編集を保護することを確認する。
 * @see [作品を開く・閉じる](../../../../docs/specs/L4/ui.document-open.md)
 */
import { pngPath } from '../../../helpers/evidence.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { selectFacility, enterFloorplan, enterRegionFromWorld, canvasPoint } from '../../../helpers/canvas.ts';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { encodeFixture, decodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron, type Page, type Locator } from '@playwright/test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { singleFloorplanFixture, packageFixture } from '../../../helpers/package.ts';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { createPackageZip } from '../../../../src/features/persistence/package-zip.ts';
import { approveOpen, approveSave, rejectSaveDialog, invokeMenu, waitForNativeMenu, savedNativeDocument, quitApp, focusPage } from '../../../helpers/desktop-editor.ts';

test('作品を維持したまま開く選択を取り消し、作品を閉じる', /** 選択先と未保存保護、作品メニューの動作を確認する。@param なし @returns 完了 */ async () => {
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const directory = await mkdtemp(join(tmpdir(), 'storymap-open-close-')), path = join(directory, 'work.smepkg');
  await writeFile(path, await encodeFixture(JSON.stringify(createDocument())));
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow(); await expect(page.locator('#empty-map')).toBeVisible(); await application.evaluate(approveOpen, path); await application.evaluate(invokeMenu, 'open'); await expect(page.locator('.world-name')).toBeVisible();
    await application.evaluate(/** 選択画面の初期位置を記録して取り消す。@param electron Electron API @returns なし */ ({ dialog }) => {
      dialog.showOpenDialog = /** 初期値を記録して取消を返す。@param args 選択画面の引数 @returns 取消 */ async (...args: unknown[]) => { (dialog as typeof dialog & { initialPath?: string }).initialPath = (args[args.length - 1] as Electron.OpenDialogOptions).defaultPath; return { canceled: true, filePaths: [] }; };
    });
    await page.locator('.world-header [data-world-command=open]').click(); await expect(page.locator('.world-name')).toBeVisible();
    await expect.poll(/** 選択画面の初期位置を取得する。@param なし @returns 初期フォルダ */ async () => application.evaluate(/** 記録した初期フォルダを返す。@param electron Electron API @returns 初期フォルダ */ ({ dialog }) => (dialog as typeof dialog & { initialPath?: string }).initialPath)).toBe(directory);
    await page.locator('.world-toolbar [data-world-command=rename]').click(); await page.getByRole('dialog').getByLabel('作品名').fill('未保存'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
    await application.evaluate(invokeMenu, 'open'); await expect(page.locator('.world-name')).toHaveText('未保存');
    await expect.poll(/** 閉じる項目を取得する。@param なし @returns 名称とショートカット */ async () => application.evaluate(/** 閉じる項目の状態を返す。@param electron Electron API @returns 名称とキー */ ({ Menu }) => { const item = Menu.getApplicationMenu()!.getMenuItemById('close-work')!; return [item.label, item.accelerator]; })).toEqual(['作品を閉じる', 'CmdOrCtrl+W']);
    await application.evaluate(invokeMenu, 'close-work'); await expect(page.getByRole('dialog').getByRole('button', { name: '保存して閉じる', exact: true })).toBeVisible(); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル' }).click(); await expect(page.locator('.world-name')).toHaveText('未保存');
    await application.evaluate(invokeMenu, 'close-work'); await page.getByRole('dialog').getByRole('button', { name: '保存せず閉じる' }).click(); await expect(page.locator('#empty-map')).toBeVisible();
    await expect.poll(/** 未読込時の項目名を取得する。@param なし @returns 項目名 */ async () => application.evaluate(/** 閉じる項目の名称を返す。@param electron Electron API @returns 名称 */ ({ Menu }) => Menu.getApplicationMenu()!.getMenuItemById('close-work')!.label)).toBe('ウィンドウを閉じる');
    await application.evaluate(approveOpen, path); await application.evaluate(invokeMenu, 'open'); await enterRegionFromWorld(page); await selectChoice(page.locator('#north'), 'right');
    await application.evaluate(invokeMenu, 'close-work'); await expect(page.getByRole('dialog').getByRole('button', { name: '保存して閉じる', exact: true })).toBeVisible(); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル' }).click(); await expect(page.locator('#north')).toHaveValue('right');
    await application.evaluate(invokeMenu, 'close-work'); await page.getByRole('dialog').getByRole('button', { name: '保存せず閉じる' }).click(); await expect(page.locator('#empty-map')).toBeVisible();

  } finally { await application.evaluate(quitApp); await application.close(); }
});

test('保存して閉じる途中で保存先の選択を取り消すと作品と未保存の編集が残る', /** 保存の取消後にもう一度閉じて保存できることを確認する。@param fixture 試験環境 @param info 出力先 @returns 完了 */ async ({}, info) => {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow();
    await page.locator('#empty-map').getByRole('button', { name: '新規作成', exact: true }).click();
    await page.getByRole('dialog').getByLabel('作品名').fill('保存先の取消');
    await page.getByRole('dialog').getByRole('button', { name: '作成', exact: true }).click();
    await expect(page.locator('.world-name')).toHaveText('保存先の取消');
    await application.evaluate(/** 保存先選択を取り消す。@param electron Electron API @returns なし */ ({ dialog }) => {
      dialog.showSaveDialog = /** 保存先を指定せずに返す。@param なし @returns 取消結果 */ async () => ({ canceled: true, filePath: '' });
    });
    const modal = page.getByRole('dialog', { name: '作品を閉じる' });
    await application.evaluate(invokeMenu, 'close-work');
    await expect(modal.getByRole('button', { name: 'キャンセル' })).toBeFocused();
    const save = modal.getByRole('button', { name: '保存して閉じる' });
    await modal.screenshot({ path: pngPath('unsaved-close.png') });
    await save.click();
    await expect(page.locator('dialog:modal')).toHaveCount(0);
    await expect(page.locator('.world-name')).toHaveText('保存先の取消');
    const path = info.outputPath('save-and-close.smepkg');
    // 保存先の取消後、画面のダイアログが消えてからOSメニューの更新が届く。
    await expect.poll(/** 閉じる操作の復帰を確認する。@param なし @returns メニューの有効状態 */ () =>
      application.evaluate(/** 作品を閉じる項目を調べる。@param electron Electron API @returns 有効状態 */ ({ Menu }) =>
        Menu.getApplicationMenu()?.getMenuItemById('close-work')?.enabled
      )
    ).toBe(true);
    await application.evaluate(approveSave, path);
    await application.evaluate(invokeMenu, 'close-work');
    await save.click();
    await expect(page.locator('#empty-map')).toBeVisible();
    expect((await WorkPackage.open(new Blob([await readFile(path)]))).drawingBase().info.name).toBe('保存先の取消');
  } finally { await application.evaluate(quitApp); await application.close(); }
});

/** OSのファイル選択を取り消す。@param electron Electron API @returns なし */
function cancelOpen({dialog}:typeof import('electron')):void{
  /** 取消結果を返す。@param なし @returns 取消 */
  async function cancelled():Promise<Electron.OpenDialogReturnValue>{return{canceled:true,filePaths:[]};}dialog.showOpenDialog=cancelled;
}

test('地域から新規作品の作成を取り消し、編集を保存して作成する', /** 地域の編集保護と新規作成を確認する。@param なし @returns 完了 */ async () => {
  const directory = await mkdtemp(join(tmpdir(), 'storymap-new-region-')), path = join(directory, 'work.smepkg');
  await writeFile(path, await encodeFixture(JSON.stringify(packageFixture())));
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow(); await page.locator('#file').setInputFiles(path); await enterRegionFromWorld(page);
    await selectChoice(page.locator('#north'), 'right');
    await page.locator('.header-actions [data-action=new]').click();
    const confirm = page.getByRole('dialog'); await confirm.getByRole('button', { name: 'キャンセル' }).click();
    await expect(page.locator('#north')).toHaveValue('right');
    await page.locator('.header-actions [data-action=new]').click();
    await expect(confirm.locator('select')).toHaveCount(0);
    await expect(confirm.locator('.dialog-actions wa-button')).toHaveText(['保存せず作成', 'キャンセル', '保存して作成']);
    await confirm.getByRole('button', { name: '保存して作成' }).click();
    await page.getByRole('dialog').getByLabel('作品名').fill('新しい作品');
    await page.getByRole('dialog').getByRole('button', { name: '作成' }).click();
    await expect(page.locator('.world-name')).toHaveText('新しい作品');
    const saved = await WorkPackage.open(new Blob([await readFile(path)]));
    expect((await saved.loadRegion(saved.regions[0].id)).document.north).toBe('right');
  } finally { await application.evaluate(quitApp); await application.close(); await rm(directory, { recursive: true, force: true }); }
});

/** Finderのファイル指定をOSイベントとして送る。@param electron Electron API @param paths 指定パス @returns なし */
function sendExternalFiles({app}:typeof import('electron'),paths:string[]):void {
  for (const path of paths) app.emit('open-file', { preventDefault() {} } as Electron.Event, path);
}

/** 複数指定の通知を記録してネイティブダイアログを閉じる。@param electron Electron API @returns なし */
function captureExternalNotice({dialog}:typeof import('electron')):void {
  /** 通知内容を保存して応答する。@param args ダイアログ引数 @returns 応答 */
  async function capture(...args:unknown[]):Promise<Electron.MessageBoxReturnValue> { const options=args[args.length-1] as Electron.MessageBoxOptions; (dialog as typeof dialog & {externalNotice?:string}).externalNotice=options.message; return {response:0,checkboxChecked:false}; }
  dialog.showMessageBox=capture as typeof dialog.showMessageBox;
}

/** 記録された複数指定の通知を読む。@param electron Electron API @returns メッセージ */
function externalNotice({dialog}:typeof import('electron')):string|undefined { return (dialog as typeof dialog & {externalNotice?:string}).externalNotice; }

test('Finder指定で作品を開き地域と間取りを表示する', /** 間取り付きの地域1件をFinder指定で読み込む。@param なし @returns 完了 */ async () => {
  test.setTimeout(120000);
  const { region, facility } = singleFloorplanFixture();
  const directory = await mkdtemp(join(tmpdir(), 'storymap-finder-'));
  const path = join(directory, 'floorplan.smepkg'), before = await encodeFixture(JSON.stringify(region));
  await writeFile(path, before);
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow(); await application.evaluate(sendExternalFiles, [path]); await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
    await enterRegionFromWorld(page); await expect(page.locator('#map-name')).toContainText(region.name);
    await selectFacility(page, facility, region.division); await enterFloorplan(page); await expect(page.locator('#map-name')).toContainText(facility.name);
    expect(await readFile(path)).toEqual(before);
  } finally { await application.evaluate(quitApp); await application.close(); await rm(directory, { recursive: true, force: true }); }
});

test('ワールドの未保存編集をFinderからの切替時に取消または保存できる', /** 別作品を開く前の取消と保存先の保持を検証する。@param なし @returns 完了 */ async () => {
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const directory = await mkdtemp(join(tmpdir(), 'storymap-finder-world-')), original = join(directory, 'original.smepkg'), next = join(directory, 'next.smepkg'), broken = join(directory, 'broken.smepkg');
  const initial = await WorkPackage.open(new Blob([new Uint8Array(await encodeFixture(JSON.stringify(createDocument())))])), files = await initial.copyFiles(), world = JSON.parse(new TextDecoder().decode(files.get('world.json')));
  await writeFile(original, new Uint8Array(await (await createPackageZip(files)).arrayBuffer())); world.worldInfo.name = '切替先'; files.set('world.json', new TextEncoder().encode(JSON.stringify(world))); await writeFile(next, new Uint8Array(await (await createPackageZip(files)).arrayBuffer())); await writeFile(broken, 'invalid');
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow(); await application.evaluate(sendExternalFiles, [original]); await expect(page.locator('.world-name')).toHaveText('試験ワールド');
    await page.getByRole('button', { name: '森林・林', exact: true }).click(); await page.getByLabel('ワールド表示キャンバス').click({ position: { x: 160, y: 160 } });
    await application.evaluate(sendExternalFiles, [broken]); await expect(page.locator('.world-status')).toContainText('不正'); await expect(page.locator('.world-name')).toHaveText('試験ワールド');
    await page.keyboard.press('Tab');
    await application.evaluate(sendExternalFiles, [next]);
    const dialog = page.locator('dialog:modal').filter({ has: page.getByRole('heading', { name: '作品を開く', exact: true }) });
    const cancel = dialog.getByRole('button', { name: 'キャンセル', exact: true });
    await expect(dialog).toHaveCSS('outline-style', 'none');
    await expect(cancel).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(dialog.getByRole('button', { name: '保存して開く', exact: true })).toBeFocused();
    await page.keyboard.press('Escape'); await expect(page.locator('.world-name')).toHaveText('試験ワールド');
    await application.evaluate(rejectSaveDialog); await application.evaluate(sendExternalFiles, [next]); await expect(dialog).toBeVisible(); await dialog.getByRole('button', { name: '保存して開く', exact: true }).click(); await expect(page.locator('.world-name')).toHaveText('切替先');
    const saved = await WorkPackage.open(new Blob([await readFile(original)])); expect(Object.values(saved.drawingBase().drawing.paint)).toContain('forest');
  } finally { await application.evaluate(quitApp); await application.close(); }
});

test('間取りの未保存編集をFinderからの切替時に取消または保存できる', /** 間取りの変更と作品の切替を検証する。@param なし @returns 完了 */ async () => {
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const directory = await mkdtemp(join(tmpdir(), 'storymap-finder-plan-')), original = join(directory, 'original.smepkg'), next = join(directory, 'next.smepkg');
  const doc = createDocument(), facility = addFacility(doc, 2, 2); facility.floorplan = createFloorplan(doc, facility, true); facility.floorplan.entrances = [];
  const bytes = await encodeFixture(JSON.stringify(doc)), initial = await WorkPackage.open(new Blob([new Uint8Array(bytes)])), files = await initial.copyFiles(), world = JSON.parse(new TextDecoder().decode(files.get('world.json')));
  await writeFile(original, bytes); world.worldInfo.name = '切替先'; files.set('world.json', new TextEncoder().encode(JSON.stringify(world))); await writeFile(next, new Uint8Array(await (await createPackageZip(files)).arrayBuffer()));
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow(); await application.evaluate(sendExternalFiles, [original]); await enterRegionFromWorld(page); await selectFacility(page, facility, doc.division); await enterFloorplan(page);
    await page.getByRole('button', { name: '板張り', exact: true }).click(); await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 1.125, y: 1.125 }) }); await expect(page.locator('.region-modified')).toBeVisible();
    await application.evaluate(sendExternalFiles, [next]);
    const dialog = page.locator('dialog:modal').filter({ has: page.getByRole('heading', { name: '作品を開く', exact: true }) });
    const cancel = dialog.getByRole('button', { name: 'キャンセル', exact: true });
    await expect(dialog).toHaveCSS('outline-style', 'none');
    await expect(cancel).toBeFocused();
    await page.keyboard.press('Escape'); await expect(page.locator('#plan-tools')).toBeVisible(); await expect(page.locator('.region-modified')).toBeVisible();
    await application.evaluate(rejectSaveDialog); await application.evaluate(sendExternalFiles, [next]); await expect(dialog).toBeVisible(); await dialog.getByRole('button', { name: '保存して開く', exact: true }).click(); await expect(page.locator('.world-name')).toHaveText('切替先');
    const saved = JSON.parse((await decodeFixture(await readFile(original))).toString()); expect(Object.values(saved.facilities[0].floorplan.floors)).toContain('wood');
  } finally { await application.evaluate(quitApp); await application.close(); }
});

/** Finderからの読込・未保存保護・保存先を検証する。@param なし @returns 完了 */
async function externalOpenWorkflow():Promise<void> {
  const env:Record<string,string>={}; for(const [key,value] of Object.entries(process.env)) if(key!=='ELECTRON_RUN_AS_NODE'&&value!==undefined) env[key]=value;
  const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
  try {
    const page=await application.firstWindow(), directory=await mkdtemp(join(tmpdir(),'storymap-finder-')), path=join(directory,'finder.smepkg'), broken=join(directory,'broken.smepkg');
    const doc=createDocument(32,32); doc.name='Finder文書'; await writeFile(path,await encodeFixture(JSON.stringify(doc))); await writeFile(broken,'invalid');
    await application.evaluate(sendExternalFiles,[path]); await enterRegionFromWorld(page); await expect(page.locator('#map-name')).toContainText('Finder文書'); await expect(page.locator('body')).not.toHaveClass(/read-only/);
    await selectChoice(page.locator('#north'), 'right'); await expect(page.locator('.region-modified')).toBeVisible();
    await application.evaluate(sendExternalFiles,[broken]); await expect(page.locator('#toast')).toContainText('不正'); await expect(page.locator('#north')).toHaveValue('right');
    await application.evaluate(sendExternalFiles,[path]); await expect(page.getByRole('dialog')).toContainText('保存していない編集があります'); await page.keyboard.press('Escape'); await expect(page.locator('#north')).toHaveValue('right');
    await application.evaluate(rejectSaveDialog); await savedNativeDocument(application,path); expect(JSON.parse((await decodeFixture(await readFile(path))).toString()).north).toBe('right');
    await application.evaluate(captureExternalNotice); await application.evaluate(sendExternalFiles,[path,broken]);
    await expect.poll(/** 複数指定の通知を待つ。@param なし @returns 通知内容 */ async()=>application.evaluate(externalNotice)).toContain('一度に1件'); await expect(page.locator('#map-name')).toContainText('Finder文書');
  } finally { await application.evaluate(quitApp); await application.close(); }
}

test('Finderで開いた作品の編集中に別ファイルを指定しても未保存変更と保存先を守る',externalOpenWorkflow);

/** OS選択の取消と読み込み後の通常保存を確認する。@param なし @returns 完了 */
async function nativeOpenWorkflow():Promise<void>{
 const env:Record<string,string>={};for(const [key,value] of Object.entries(process.env))if(key!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[key]=value;
 const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
 try{
  const page=await application.firstWindow(),directory=await mkdtemp(join(tmpdir(),'storymap-native-open-')),path=join(directory,'source.smepkg'),doc=createDocument(32,32);doc.name='選択された文書';await writeFile(path,await encodeFixture(JSON.stringify(doc)));
  await application.evaluate(cancelOpen);await application.evaluate(invokeMenu,'open');await expect(page.locator('#map-canvas')).toBeHidden();await expect(page.locator('body')).not.toHaveClass(/read-only/);
  await application.evaluate(approveOpen,path);await application.evaluate(invokeMenu,'open');await enterRegionFromWorld(page);await expect(page.locator('#map-name')).toContainText('選択された文書');await expect(page.locator('#map-canvas')).toBeVisible();
  await selectChoice(page.locator('#north'), 'right');await application.evaluate(rejectSaveDialog);await focusPage(application,page);const saved=await savedNativeDocument(application,path);expect(saved.north).toBe('right');
 }finally{await application.evaluate(quitApp);await application.close();}
}

test('OSメニューのファイル選択・取消と選択元への通常保存',nativeOpenWorkflow);

test('製品版は未保存確認後も終了コード0で通常終了する', /** ウィンドウ復元警告の原因になる異常終了を検出する。@param なし @returns 完了 */ async () => {
  const env: Record<string,string> = {}; for (const [key,value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key]=value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  const page = await application.firstWindow(); await page.locator('#empty-map').getByRole('button', { name:'新規作成', exact:true }).click(); await page.getByRole('dialog').getByLabel('作品名').fill('正常終了試験'); await page.getByRole('dialog').getByRole('button', {name:'作成'}).click();
  const exited = new Promise<{ code:number|null; signal:NodeJS.Signals|null }>(/** 終了コードを記録する。@param resolve 完了通知 @returns なし */ resolve => application.process().once('exit', /** 終了を通知する。@param code 終了値 @param signal シグナル @returns なし */ (code,signal) => resolve({code,signal})));
  await application.evaluate(/** 未保存の破棄を選び、応答後に通常終了する。@param electron Electron API @returns なし */ ({app,dialog}) => { /** 破棄を選択する。@param なし @returns 選択番号 */ function discard():number{return 1;} dialog.showMessageBoxSync=discard; /** 終了を要求する。@param なし @returns なし */ function quit():void{app.quit();} setTimeout(quit,0); });
  expect(await exited).toEqual({code:0,signal:null});
});

test('別プロセスで更新された作品の上書きを止め、編集中の作品を別名保存できる', /** 同じ作品をOS選択とFinderから開く。@param なし @returns 完了 */ async () => {
  test.setTimeout(60000);
  const directory = await mkdtemp(join(tmpdir(), 'storymap-conflict-'));
  const path = join(directory, 'work.smepkg'), copy = join(directory, 'copy.smepkg');
  const executablePath = 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor';
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined && !key.startsWith('STORYMAP_')) env[key] = value;
  env.STORYMAP_SETTINGS_DIR = join(directory, 'settings');
  const apps: import('@playwright/test').ElectronApplication[] = [];
  try {
    await writeFile(path, await encodeFixture(JSON.stringify(createDocument(32, 32))));
    for (const name of ['先発', '後発']) {
      const app = await _electron.launch({ executablePath, env, args: ['--user-data-dir=' + join(directory, name)] });
      apps.push(app);
      const page = await app.firstWindow();
      await expect(page.locator('#empty-map')).toBeVisible();
      if (name === '先発') { await app.evaluate(approveOpen, path); await app.evaluate(invokeMenu, 'open'); }
      else await app.evaluate(sendExternalFiles, [path]);
      await page.locator('.world-toolbar [data-world-command=rename]').click();
      await page.getByRole('dialog').getByLabel('作品名').fill(name);
      await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
      await expect(page.locator('.world-name')).toHaveText(name);
    }
    const [first, second] = apps;
    const page = second.windows()[0];
    await focusPage(first, first.windows()[0]);
    await savedNativeDocument(first, path);
    const newer = await readFile(path);
    expect((await WorkPackage.open(new Blob([newer]))).drawingBase().info.name).toBe('先発');
    await focusPage(second, page);
    await waitForNativeMenu(second, 'save');
    await second.evaluate(invokeMenu, 'save');
    await expect(page.locator('.world-status')).toContainText('上書きしませんでした');
    await expect(page.locator('.world-name')).toHaveText('後発');
    expect(await readFile(path)).toEqual(newer);
    await second.evaluate(approveSave, path);
    await waitForNativeMenu(second, 'save-as');
    await second.evaluate(invokeMenu, 'save-as');
    await expect(page.locator('.world-status')).toContainText('上書きしませんでした');
    await waitForNativeMenu(second, 'save-as');
    await second.evaluate(approveSave, copy);
    await savedNativeDocument(second, copy, 'save-as');
    expect((await WorkPackage.open(new Blob([await readFile(copy)]))).drawingBase().info.name).toBe('後発');
    await second.evaluate(rejectSaveDialog);
    await savedNativeDocument(second, copy);
    expect(await readFile(path)).toEqual(newer);
  } finally {
    for (const app of apps.reverse()) { await app.evaluate(quitApp); await app.close(); }
    await rm(directory, { recursive: true, force: true });
  }
});

test('同じ作品を保存して開くと最新の編集を表示し、再度上書きできる', /** 同じ保存先での読込と競合判定を調べる。@param fixtures 試験環境 @param info 出力先 @returns 完了 */ async ({},info) => {
  const path = info.outputPath('same.smepkg');
  await writeFile(path, await encodeFixture(JSON.stringify(createDocument(32,32))));
  const env: Record<string,string> = { STORYMAP_SETTINGS_DIR: info.outputPath('settings') };
  for (const [key,value] of Object.entries(process.env)) if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE' && !key.startsWith('STORYMAP_')) env[key] = value;
  const app = await _electron.launch({ executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await app.firstWindow(), dialog = page.getByRole('dialog');
    await expect(page.locator('#empty-map')).toBeVisible();
    await app.evaluate(approveOpen,path);
    await app.evaluate(invokeMenu,'open');
    await rename('保存後');
    const old = await page.locator('.world-header').elementHandle();
    await app.evaluate(invokeMenu,'open');
    await expect(dialog.getByRole('heading')).toHaveText('作品を開く');
    await dialog.getByRole('button',{name:'保存して開く',exact:true}).click();
    await old!.waitForElementState('hidden');
    expect((await WorkPackage.open(new Blob([await readFile(path)]))).drawingBase().info.name).toBe('保存後');
    await expect(page.locator('.world-name')).toHaveText('保存後');
    await rename('二度目');
    await savedNativeDocument(app,path);
    expect((await WorkPackage.open(new Blob([await readFile(path)]))).drawingBase().info.name).toBe('二度目');
    /** 作品名を変更する。@param name 新しい名前 @returns 完了 */
    async function rename(name:string): Promise<void> {
      await page.locator('.world-toolbar [data-world-command=rename]').click();
      await dialog.getByLabel('作品名').fill(name);
      await dialog.getByRole('button',{name:'確定',exact:true}).click();
      await expect(page.locator('.world-name')).toHaveText(name);
    }
  } finally { await app.evaluate(quitApp); await app.close(); }
});

/** ネイティブの画面切替後にボタンへポインターを入れ、吹き出しを確認する。@param page 画面 @param button 操作ボタン @param command 表示する操作名 @returns 完了 */
async function expectCommandTooltip(page: Page, button: Locator, command: string): Promise<void> {
  await expect(/** 画面切替直後に消えた場合は実際のホバーをやり直す。@param なし @returns 完了 */ async () => {
    await page.mouse.move(0, 0);
    const bounds = (await button.boundingBox())!;
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await expect(page.getByRole('tooltip')).toContainText(command, { timeout: 500 });
  }).toPass({ timeout: 5000 });
}

test('製品版で作品を同じウィンドウに開き、切替時に未保存の編集を確認する', /** 作品を開くメニューと読込後の表示を確認する。@param なし @returns 完了 */ async () => {
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const directory = await mkdtemp(join(tmpdir(), 'storymap-view-layout-')), path = join(directory, 'work.smepkg'), initial = await WorkPackage.open(new Blob([new Uint8Array(await encodeFixture(JSON.stringify(createDocument())))])), files = await initial.copyFiles();
  const regionName = (await initial.regionSummary(initial.regions[0].id)).name;
  const world = JSON.parse(new TextDecoder().decode(files.get('world.json'))); world.drawingData.regionPoints[0].position = { anchor: 'center', X: 20, Y: 20, SX: 0, SY: 0 }; files.set('world.json', new TextEncoder().encode(JSON.stringify(world))); await writeFile(path, new Uint8Array(await (await createPackageZip(files)).arrayBuffer()));
  const nextPath = join(directory, 'next.smepkg'); world.worldInfo.name = '次の作品'; files.set('world.json', new TextEncoder().encode(JSON.stringify(world))); await writeFile(nextPath, new Uint8Array(await (await createPackageZip(files)).arrayBuffer()));
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow(); await expect(page.locator('#empty-map')).toBeVisible(); await focusPage(application, page); await application.evaluate(approveOpen, path); await application.evaluate(invokeMenu, 'open'); await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
    await expect(page.locator('.world-tools')).toHaveCSS('position', 'static');
    await expect(page.locator('[data-action=open-readonly], [data-action=reload], [data-world-command=open-readonly], [data-world-command=reload]')).toHaveCount(0);
    expect(await application.evaluate(/** 廃止したメニューを探す。@param electron Electron API @returns 残存ID */ ({ Menu }) =>
      ['open-readonly', 'reload', 'new-viewer'].filter(/** メニュー項目の存在を調べる。@param id 操作名 @returns 存在するか */ id => !!Menu.getApplicationMenu()?.getMenuItemById(id)))).toEqual([]);
    expect(await page.evaluate(/** 廃止したIPCの公開有無を調べる。@param なし @returns 公開されているか */ () => 'setReadOnly' in window.desktop! || 'reloadProjectFile' in window.desktop!)).toBe(false);
    await expect(page.locator('#status')).toHaveText('作品を読み込みました。'); const canvas = (await page.getByLabel('ワールド表示キャンバス').boundingBox())!; await page.mouse.click(canvas.x + 32 + 20.5 * 16, canvas.y + 32 + 20.5 * 16);
    const open = page.getByRole('button', { name: '地域を編集', exact: true }); await expect(open).toBeEnabled();
    const command = '戻す';
    const worldButton = page.locator('.world-header').getByRole('button', { name: command, exact: true });
    await expect(worldButton).toBeDisabled();
    await expectCommandTooltip(page, worldButton, command);
    await open.click(); await expect(page.locator('#map-tools')).toBeVisible(); await expect(page.locator('#map-name')).toContainText(regionName); await expect(page.locator('#status')).toBeEmpty(); await expect(page.locator('#toast')).toBeHidden();
    await expectCommandTooltip(page, page.locator('.shell .header').getByRole('button', { name: command, exact: true }), command);
    await selectChoice(page.locator('#north'), 'right');
    await focusPage(application, page); await application.evaluate(approveOpen, nextPath); await application.evaluate(invokeMenu, 'open');
    {
      const dialog = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: '作品を開く', exact: true }) });
      await expect(dialog.getByRole('button', { name: 'キャンセル', exact: true })).toBeFocused();
      await dialog.getByRole('button', { name: '保存せず開く', exact: true }).click();
    }
    await expect(page.locator('.world-name')).toHaveText('次の作品');
    expect(application.windows()).toHaveLength(1);
  } finally { await application.evaluate(quitApp); await application.close(); await rm(directory, { recursive: true, force: true }); }
});
