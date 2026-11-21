import { selectFacility, enterFloorplan, enterRegionFromWorld, canvasPoint } from '../../helpers/canvas.ts';
import { VIEW_MARGIN } from '../../../src/features/canvas/viewport.ts';
import { CANVAS_METRICS } from '../../../src/features/canvas/metrics.ts';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan } from '../../../src/features/floorplan/document.ts';
import { encodeFixture, decodeFixture, makeTestFixture as makeFixture } from '../../helpers/package-codec.ts';
import { test, expect, _electron, type Page, type ElectronApplication } from '@playwright/test';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile, truncate } from 'node:fs/promises';
import { packageFloorplanIds, packageMapDocument, loadPackageFloorplan } from '../../../src/features/persistence/package-file.ts';
import { joinPackage } from '../../../src/features/persistence/package-schema.ts';
import { PackageStore } from '../../../src/features/persistence/package-store.ts';
import { parseMapModel } from '../../../src/features/persistence/files.ts';
import { packageFixture } from '../../helpers/package.ts';
import { basename, join } from 'node:path';
import { tmpdir } from 'node:os';
import { extractFile } from '@electron/asar';
import { emptyFloor } from '../../../src/features/floorplan/floors.ts';
import { deleteUpperFloor } from '../../../src/features/floorplan/levels.ts';
import { structureDocument } from '../../helpers/structure.ts';
import { WorkPackage } from '../../../src/features/persistence/work-package.ts';
import { createPackageZip } from '../../../src/features/persistence/package-zip.ts';

const OKAYAMA_FIXTURE = 'tests/fixtures/okayama.smepkg';

test('製品版の作品読込状態と閲覧専用ワールドのフロート表示', /** ネイティブの通常・閲覧専用読込を確認する。@param なし @returns 完了 */ async () => {
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const directory = await mkdtemp(join(tmpdir(), 'storymap-view-layout-')), path = join(directory, 'work.smepkg'), initial = await WorkPackage.open(new Blob([new Uint8Array(encodeFixture(JSON.stringify(createDocument())))])), files = await initial.copyFiles();
  const regionName = (await initial.regionSummary(initial.regions[0].id)).name;
  const world = JSON.parse(new TextDecoder().decode(files.get('world.json'))); world.drawingData.regionPoints[0].position = { X: 20, Y: 20, SX: 0, SY: 0 }; files.set('world.json', new TextEncoder().encode(JSON.stringify(world))); await writeFile(path, new Uint8Array(await (await createPackageZip(files)).arrayBuffer()));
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
      await worldButton.hover();
      await expect(page.getByRole('tooltip')).toContainText(command);
      await open.click(); await expect(page.locator('#map-tools')).toBeVisible(); await expect(page.locator('#map-name')).toContainText(regionName); await expect(page.locator('#status')).toHaveText('作品を読み込みました。'); await expect(page.locator('#toast')).toBeHidden();
      await page.locator('.shell .header').getByRole('button', { name: command, exact: true }).hover();
      await expect(page.getByRole('tooltip')).toContainText(command);
      if (!readOnly) await page.locator('#north').selectOption('right');
      await focusPage(application, page); await application.evaluate(approveOpen, nextPath); await application.evaluate(invokeMenu, readOnly ? 'open-readonly' : 'open');
      if (!readOnly) { const dialog = page.getByRole('dialog'); await dialog.getByLabel('現在の編集').selectOption('破棄して開く'); await dialog.getByRole('button', { name: '確定' }).click(); }
      await expect(page.locator('.world-name')).toHaveText('次の作品');
    } finally { await application.evaluate(quitApp); await application.close(); }
  }
});


test('作品を維持したまま開く選択を取り消し、作品を閉じる', /** 選択先と未保存保護、作品メニューの動作を確認する。@param なし @returns 完了 */ async () => {
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const directory = await mkdtemp(join(tmpdir(), 'storymap-open-close-')), path = join(directory, 'work.smepkg');
  await writeFile(path, encodeFixture(JSON.stringify(createDocument())));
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
    await application.evaluate(invokeMenu, 'close-work'); await expect(page.getByRole('dialog').getByLabel('閉じる前の操作')).toBeVisible(); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル' }).click(); await expect(page.locator('.world-name')).toHaveText('未保存');
    await application.evaluate(invokeMenu, 'close-work'); await page.getByRole('dialog').getByLabel('閉じる前の操作').selectOption('変更を破棄して閉じる'); await page.getByRole('dialog').getByRole('button', { name: '実行' }).click(); await expect(page.locator('#empty-map')).toBeVisible();
    await expect.poll(/** 未読込時の項目名を取得する。@param なし @returns 項目名 */ async () => application.evaluate(/** 閉じる項目の名称を返す。@param electron Electron API @returns 名称 */ ({ Menu }) => Menu.getApplicationMenu()!.getMenuItemById('close-work')!.label)).toBe('ウィンドウを閉じる');
    await application.evaluate(approveOpen, path); await application.evaluate(invokeMenu, 'open'); await enterRegionFromWorld(page); await page.locator('#north').selectOption('right');
    await application.evaluate(invokeMenu, 'close-work'); await expect(page.getByRole('dialog').getByLabel('閉じる前の操作')).toBeVisible(); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル' }).click(); await expect(page.locator('#north')).toHaveValue('right');
    await application.evaluate(invokeMenu, 'close-work'); await page.getByRole('dialog').getByLabel('閉じる前の操作').selectOption('変更を破棄して閉じる'); await page.getByRole('dialog').getByRole('button', { name: '実行' }).click(); await expect(page.locator('#empty-map')).toBeVisible();

  } finally { await application.evaluate(quitApp); await application.close(); }
});

test('パッケージ版で地域を作成して作品へ保存する', /** 実アプリの地域作成と保存を確認する。@param なし @returns 完了 */ async () => {
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const directory = await mkdtemp(join(tmpdir(), 'storymap-work-')), path = join(directory, 'work.smepkg');
  env.TMPDIR = directory;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow(); await expect(page.locator('#empty-map')).toBeVisible(); await application.evaluate(approveSave, path); await application.evaluate(invokeMenu, 'new');
    await page.getByRole('dialog').getByLabel('作品名').fill('作品'); await page.getByRole('dialog').getByRole('button', { name: '作成' }).click();
    await page.getByRole('button', { name: '四角形で範囲選択' }).click(); const worldCanvas = (await page.getByLabel('ワールド表示キャンバス').boundingBox())!;
    await page.mouse.move(worldCanvas.x + 168, worldCanvas.y + 168); await page.mouse.down(); await page.mouse.move(worldCanvas.x + 216, worldCanvas.y + 216, { steps: 4 }); await page.mouse.up();
    await page.getByRole('button', { name: '範囲に名称を設定' }).click(); await page.getByRole('dialog').getByLabel('名称', { exact: true }).fill('北方'); await page.getByRole('dialog').getByLabel('文字方向').selectOption('縦書き'); await page.getByRole('dialog').getByLabel('半透明').check(); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
    await page.getByRole('button', { name: '地域', exact: true }).click(); await page.getByLabel('ワールド表示キャンバス').click({ position: { x: 104, y: 104 } });
    await page.getByRole('dialog').getByLabel('地域名').fill('地域'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
    const enterAt = performance.now();
    await page.getByRole('button', { name: '地域を編集', exact: true }).click();
    await expect(page.locator('#map-tools')).toBeVisible();
    const enterMs = Math.round(performance.now() - enterAt);
    await page.locator('.shell .header').getByRole('button', { name: 'カラーパレット' }).click();
    const palette = page.locator('.palette-editor:visible'); await expect(palette.getByRole('tab', { name: '地域', exact: true })).toHaveAttribute('aria-selected', 'true');
    await palette.getByRole('tab', { name: 'ワールド' }).click(); await expect(palette.getByRole('button', { name: '色を追加' })).toBeDisabled(); await palette.getByRole('button', { name: 'キャンセル' }).click();
    await page.locator('#north').selectOption('right');
    const root = join(directory, 'jp.yubird.storymapeditor-workspace');
    const [run] = await readdir(root), [session] = await readdir(join(root, run));
    const working = join(root, run, session);
    const worldFile = JSON.parse(await readFile(join(working, 'world.json'), 'utf8'));
    const firstId = JSON.parse(worldFile.content).regions[0].id;
    const blocked = join(working, `region-${firstId}.json`);
    await mkdir(blocked);
    await page.locator('[data-action=world-back]').click();
    await expect(page.locator('#toast')).toContainText('EISDIR');
    await expect(page.locator('#north')).toHaveValue('right');
    await expect(page.locator('#undo')).toBeEnabled();
    await rm(blocked, { recursive: true });
    await page.locator('[data-action=world-back]').click();
    await expect(page.locator('.world-name')).toBeVisible(); await expect(page.locator('.world-name')).toHaveText('作品');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(readFile(path)).rejects.toMatchObject({ code: 'ENOENT' });
    await page.getByRole('button', { name: '地域', exact: true }).click();
    await page.getByLabel('ワールド表示キャンバス').click({ position: { x: 136, y: 104 } });
    await page.getByRole('dialog').getByLabel('地域名').fill('第二地域');
    await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
    await page.getByRole('button', { name: '地域を編集', exact: true }).click();
    await page.locator('#north').selectOption('left');
    await page.locator('[data-action=world-back]').click();
    await expect(page.locator('.world-name')).toBeVisible();
    await page.getByLabel('ワールド表示キャンバス').click({ position: { x: 104, y: 104 } });
    await page.getByRole('button', { name: '地域を編集', exact: true }).click();
    await expect(page.locator('#north')).toHaveValue('right');
    await page.locator('[data-action=world-back]').click();
    await expect(page.locator('.world-name')).toBeVisible();
    let bytes = 0;
    for (const filename of await readdir(working)) bytes += (await stat(join(working, filename))).size;
    const saveAt = performance.now();
    await page.locator('.world-header [data-world-command=save]').click();
    await expect(page.locator('.world-status')).toHaveText('作品を保存しました。');
    if (process.env.STORYMAP_PHASE19_MEASURE === '1') console.info('[Phase.19 Step 3]', JSON.stringify({ enterMs, saveMs: Math.round(performance.now() - saveAt), bytes }));
    const work = await WorkPackage.open(new Blob([new Uint8Array(await readFile(path))]));
    const manifest = JSON.parse(new TextDecoder().decode((await work.copyFiles()).get('manifest.json'))); expect(manifest.fileInfo.format).toEqual({ formatVersion: 7, subsetVersion: 0 });
    expect(work.regions).toHaveLength(2); expect((await work.loadRegion(work.regions[1].id)).document.north).toBe('left'); expect((await work.loadRegion(work.regions[0].id)).document.north).toBe('right'); expect(work.drawingBase().drawing.labels[0]).toMatchObject({ name: '北方', writing: 'vertical', translucent: true });
  } finally { await application.evaluate(quitApp); await application.close(); }
});

test('パッケージ版でワールドを作成して表示する', /** 出力アプリの新規作成を検証する。@param なし @returns 完了 */ async () => {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow(); await application.evaluate(invokeMenu, 'new');
    const dialog = page.getByRole('dialog'); await dialog.getByLabel('作品名').fill('世界');
    await dialog.getByRole('button', { name: '作成' }).click();
    await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
    await expect(page.getByText('世界', { exact: true })).toBeVisible();
    await expect.poll(/** 保存メニューが有効か確認する。@param なし @returns メニュー状態 */ async () => (await application.evaluate(menuStatus)).save).toBe(true);
    await page.getByRole('button', { name: '森林・林', exact: true }).click();
    await expect(page.locator('.world-info').getByText('範囲拡張')).toHaveCount(0);
    for (const command of ['add-left', 'add-right', 'add-top', 'add-bottom']) { await application.evaluate(invokeMenu, command); await expect(page.getByRole('dialog').getByLabel('追加数')).toBeVisible(); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル' }).click(); }
    const canvas = page.getByLabel('ワールド表示キャンバス'); await canvas.click({ position: { x: 96, y: 96 } });
    await page.getByRole('button', { name: '選択', exact: true }).click(); await canvas.click({ position: { x: 96, y: 96 } });
    await expect(page.locator('.world-selection')).toHaveText('森林・林');
    await application.evaluate(invokeMenu, 'undo'); await canvas.click({ position: { x: 96, y: 96 } }); await expect(page.locator('.world-selection')).toHaveText('選択なし');
    await application.evaluate(invokeMenu, 'redo'); await canvas.click({ position: { x: 96, y: 96 } }); await expect(page.locator('.world-selection')).toHaveText('森林・林');
    await page.getByRole('button', { name: '森林・林', exact: true }).click(); await expect(page.locator('.world-brush-controls')).toBeVisible();
    await expect(page.locator('.world-tools').getByRole('button', { name: '森林・林', exact: true }).locator('svg')).toHaveCount(1);
    await page.screenshot({ path: 'test-results/world-brush-desktop.png' });
    await focusPage(application, page); await page.getByRole('button', { name: '森林・林', exact: true }).hover(); await page.mouse.down(); await expect(page.getByRole('menu', { name: 'ブラシの描き方' })).toBeVisible(); await page.mouse.up();
    await page.getByRole('menuitemradio', { name: '直線', exact: true }).click(); await canvas.click({ position: { x: 96, y: 256 } }); await canvas.click({ position: { x: 160, y: 256 } });
    await page.getByRole('button', { name: '選択', exact: true }).click(); await canvas.click({ position: { x: 128, y: 256 } }); await expect(page.locator('.world-selection')).toHaveText('森林・林');
    for (const name of ['街道', 'その他の道', '軌道を描く', '隧道を設置', '軌道を再接続', 'ルート探索']) await expect(page.locator('.world-tools').getByRole('button', { name, exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: '目印', exact: true }).click(); await canvas.click({ position: { x: 256, y: 288 } });
    await page.getByRole('dialog').getByLabel('名称', { exact: true }).fill('関所'); await page.getByRole('dialog').getByLabel('補足', { exact: true }).fill('北の目印'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    await expect(page.locator('.world-selection')).toContainText('目印：関所');
    await page.locator('.world-header').getByRole('button', { name: 'カラーパレット', exact: true }).click(); await expect(page.getByRole('dialog').getByRole('heading')).toHaveText('カラーパレット — ワールド');
    await expect(page.getByRole('dialog').getByRole('tab', { name: 'ワールド' })).toHaveAttribute('aria-selected', 'true'); await expect(page.getByRole('dialog').getByRole('tab')).toHaveCount(3);
    await page.screenshot({ path: 'test-results/world-palette-desktop.png' }); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click();
    await page.screenshot({ path: 'test-results/world-step3-desktop.png' });
  } finally { await application.evaluate(quitApp); }
});

/** OSのファイル選択結果を検証用パスに固定する。@param electron Electron API @param path 選択パス @returns なし */
function approveOpen({dialog}:typeof import('electron'),path:string):void{
  /** ネイティブ選択の設定を確認してファイルを返す。@param args ダイアログ引数 @returns 選択結果 */
  async function selected(...args:unknown[]):Promise<Electron.OpenDialogReturnValue>{const options=args[args.length-1] as Electron.OpenDialogOptions;if(options.filters?.[0].extensions[0]!=='smepkg')throw new Error('保存ファイルの選択画面ではありません。');return{canceled:false,filePaths:[path]};}
  dialog.showOpenDialog=selected;
}
/** OSのファイル選択を取り消す。@param electron Electron API @returns なし */
function cancelOpen({dialog}:typeof import('electron')):void{
  /** 取消結果を返す。@param なし @returns 取消 */
  async function cancelled():Promise<Electron.OpenDialogReturnValue>{return{canceled:true,filePaths:[]};}dialog.showOpenDialog=cancelled;
}
/** ネイティブ保存をキャンセルする。@param electron Electron API @returns なし */
function cancelSave({ dialog }: typeof import('electron')): void {
  /** 保存キャンセル結果を返す。@param なし @returns キャンセル */
  async function cancelled(): Promise<Electron.SaveDialogReturnValue> { return { canceled: true, filePath: '' }; }
  dialog.showSaveDialog = cancelled;
}
/** ネイティブ保存先を検証用の一時ファイルに指定する。@param electron Electron API @param path 保存先 @returns なし */
function approveSave({ dialog }: typeof import('electron'), path: string): void {
  /** 独自拡張子の保存設定を検証してテスト用保存先を返す。@param args ダイアログ引数 @returns 保存先 */
  async function approved(...args: unknown[]): Promise<Electron.SaveDialogReturnValue> {
    const options = args[args.length - 1] as Electron.SaveDialogOptions;
    if (!options.defaultPath?.endsWith('.smepkg') || options.filters?.[0].extensions[0] !== 'smepkg') throw new Error('独自拡張子の保存ダイアログではありません。');
    return { canceled: false, filePath: path };
  }
  dialog.showSaveDialog = approved;
}
/** 通常保存がダイアログを開いたら失敗させる。@param electron Electron API @returns なし */
function rejectSaveDialog({ dialog }: typeof import('electron')): void {
  /** 予期しないダイアログを検出する。@param なし @returns 失敗 */
  async function unexpected(): Promise<Electron.SaveDialogReturnValue> { throw new Error('上書き保存でダイアログが開きました。'); }
  dialog.showSaveDialog = unexpected;
}
/** パレット専用の保存形式・保存名を検証して一時ファイルへ出力する。@param electron Electron API @param path 保存先 @returns なし */
function approvePaletteSave({ dialog }: typeof import('electron'), path: string): void {
  /** パレット用の保存ダイアログへ保存先を返す。@param args ダイアログ引数 @returns 保存先 */
  async function approved(...args: unknown[]): Promise<Electron.SaveDialogReturnValue> {
    const options = args[args.length - 1] as Electron.SaveDialogOptions;
    if (!options.defaultPath?.endsWith('.smepalette') || options.filters?.[0].extensions[0] !== 'smepalette') throw new Error('パレット専用の保存ダイアログではありません。');
    return { canceled: false, filePath: path };
  }
  dialog.showSaveDialog = approved;
}
/** ネイティブメニューから操作を実行する。@param electron Electron API @param id 操作ID @returns なし */
function invokeMenu({ Menu, BrowserWindow }: typeof import('electron'), id: string): void {
  const item = Menu.getApplicationMenu()?.getMenuItemById(id); if (!item?.enabled) throw new Error(`メニュー操作が無効です: ${id}`);
  const window = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]; if (!window) throw new Error('メニュー操作の対象ウィンドウがありません。');
  window.focus(); item.click(undefined, window, undefined);
}
/** ネイティブ履歴を実行して画面の操作が再開できるまで待つ。@param application アプリ @param page 編集画面 @param direction 履歴の方向 @returns 完了 */
async function replayNativeHistory(application: ElectronApplication, page: import('@playwright/test').Page, direction: 'undo' | 'redo'): Promise<void> {
  const shell = page.locator('.shell');
  await expect(shell).not.toHaveAttribute('inert', '');
  await shell.evaluate(/** 履歴適用後の操作再開を監視する。@param element 編集画面 @returns なし */ (element) => {
    element.removeAttribute('data-test-history-done');
    const observer = new MutationObserver(/** 履歴適用後に完了を記録する。@param changes 属性の変更 @returns なし */ (changes) => {
      if (element.hasAttribute('inert') || !changes.some(/** 操作ロックが解除された変更を得る。@param change 属性の変更 @returns 解除されたか */ (change) => change.oldValue !== null)) return;
      observer.disconnect();
      element.setAttribute('data-test-history-done', '');
    });
    observer.observe(element, { attributes: true, attributeFilter: ['inert'], attributeOldValue: true });
  });
  await application.evaluate(invokeMenu, direction);
  await expect(shell).toHaveAttribute('data-test-history-done', '');
}
/** OS保存を実行し、更新済みパッケージを最後まで読めるまで待つ。@param application アプリ @param path 保存先 @param mode 保存操作 @returns 保存文書 */
async function savedNativeDocument(application:ElectronApplication,path:string,mode='save'):Promise<import('../../../src/models/map.ts').MapDocument>{
 let previous:bigint|undefined;try{previous=(await stat(path,{bigint:true})).mtimeNs;}catch{}
 let result:import('../../../src/models/map.ts').MapDocument|null=null;
 await expect.poll(/** 非同期のメニュー状態反映を待つ。@param なし @returns 保存操作が有効か */ async () => application.evaluate(/** 保存メニューの状態を取得する。@param electron Electron API @param id メニューID @returns 有効か */ ({Menu},id) => !!Menu.getApplicationMenu()?.getMenuItemById(id)?.enabled,mode)).toBe(true);
 await application.evaluate(invokeMenu,mode);
 /** 更新と圧縮書込の完了を確認する。@param なし @returns 読込完了か */
 async function written():Promise<boolean>{try{if((await stat(path,{bigint:true})).mtimeNs===previous)return false;result=JSON.parse(decodeFixture(await readFile(path)).toString());return true;}catch{return false;}}
 await expect.poll(written,{timeout:30000}).toBe(true);return result!;
}
/** メニュー構成と操作の有効状態を取り出す。@param electron Electron API @returns 操作状態 */
function menuStatus({ Menu }: typeof import('electron')): { labels: string[]; about: string; roleLabels: Record<string, string>; save: boolean; undo: boolean; redo: boolean } {
  const menu = Menu.getApplicationMenu()!;
  const roleLabels: Record<string, string> = {};
  for (const top of menu.items) for (const item of top.submenu?.items ?? []) if (item.role) roleLabels[item.role] = item.label;
  return { labels: menu.items.map(
    /** メニュー名を読む。@param item メニュー @returns 名称 */
    (item) => item.label
  ), about: menu.getMenuItemById('about')!.label, roleLabels, save: menu.getMenuItemById('save')!.enabled, undo: menu.getMenuItemById('undo')!.enabled, redo: menu.getMenuItemById('redo')!.enabled };
}
/** 建物名表示のネイティブチェック状態を読む。@param electron Electron API @returns 表示中か */
function buildingMenuState({Menu}:typeof import('electron')):boolean{return Menu.getApplicationMenu()?.getMenuItemById('building-names')?.checked??false;}
/** 通常のウィンドウ終了と未保存確認を実行する。@param electron Electron API @param discard 破棄して終了するか @returns なし */
function closeWindow({ BrowserWindow, dialog }: typeof import('electron'), discard: boolean): void {
  /** 未保存確認の内容を検証し、テストで指定した選択を返す。@param args 確認ダイアログの引数 @returns 選択番号 */
  function choose(...args: unknown[]): number {
    const options = args[args.length - 1] as Electron.MessageBoxSyncOptions;
    if (options.message !== '保存していない編集があります。') throw new Error('未保存の終了確認がありません。');
    (dialog as typeof dialog & { closePrompts: number }).closePrompts = ((dialog as typeof dialog & { closePrompts?: number }).closePrompts ?? 0) + 1;
    return discard ? 1 : 0;
  }
  dialog.showMessageBoxSync = choose;
  BrowserWindow.getFocusedWindow()!.close();
}
/** 起動したアプリを検証後に終了する。@param electron Electron API @returns なし */
function quitApp({ app, BrowserWindow }: typeof import('electron')): void {
  /** テストで作成した未保存状態を破棄して通常終了する。@param event 終了阻止イベント @returns なし */
  function allowUnload(event: Electron.Event): void { event.preventDefault(); }
  for (const window of BrowserWindow.getAllWindows()) { window.webContents.removeAllListeners('will-prevent-unload'); window.webContents.on('will-prevent-unload', allowUnload); } app.quit();
}
/** パッケージ版の起動・preload・保存を検証する。@param なし @returns 検証完了 */
async function nativeWorkflow(): Promise<void> {
  test.setTimeout(120000);
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  const nativeProcess = application.process();
  try {
    const page = await application.firstWindow(); await expect(page.locator('.brand')).toHaveCount(0); const initialMenus = await application.evaluate(menuStatus); expect(initialMenus.labels).toContain('ファイル'); expect(initialMenus.labels).toContain('編集'); expect(initialMenus.save).toBe(false);
    expect(initialMenus.labels).toEqual(['StoryMapEditor', 'ファイル', '編集', 'ウィンドウ', '表示', 'ヘルプ']);
    expect(initialMenus.about).toBe('StoryMapEditorについて');
    expect(initialMenus.roleLabels).toMatchObject({ quit: 'StoryMapEditorを終了', cut: 'カット', minimize: '最小化', front: 'すべてを手前に移動' });
    expect((await application.evaluate(viewerMenu)).cut).toBe(false);
    await expect(page.locator('#map-canvas')).toBeHidden(); await application.evaluate(invokeMenu, 'new');
    const mapNameInput = page.getByRole('dialog').locator('input[name=name]'); await mapNameInput.fill('文字コピー確認'); await mapNameInput.press('Meta+a'); await application.evaluate(invokeMenu, 'copy'); await mapNameInput.fill(''); await application.evaluate(invokeMenu, 'paste'); await expect(mapNameInput).toHaveValue('文字コピー確認');
    /** カットの有効状態を取得する。@param なし @returns 文字入力中ならtrue */
    async function cutEnabled(): Promise<boolean> { return (await application.evaluate(viewerMenu)).cut; }
    await expect.poll(cutEnabled).toBe(true); await mapNameInput.press('Meta+a'); await mapNameInput.press('Meta+x'); await expect(mapNameInput).toHaveValue('');
    await application.evaluate(invokeMenu, 'paste'); await expect(mapNameInput).toHaveValue('文字コピー確認'); await mapNameInput.fill('新しい地域マップ');
    await page.getByRole('dialog').getByRole('button', { name: '作成', exact: true }).click();
    await page.getByRole('button', { name: '地域', exact: true }).click(); await page.getByLabel('ワールド表示キャンバス').click({ position: { x: 104, y: 104 } });
    await page.getByRole('dialog').getByLabel('地域名').fill('新しい地域マップ'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click(); await page.getByRole('button', { name: '地域を編集', exact: true }).click(); await expect(page.locator('#map-canvas')).toBeVisible();
    await expect.poll(cutEnabled).toBe(false);
    /** 画面から反映された表示メニューの状態を読む。@param なし @returns チェック状態 */
    async function readBuildingMenu():Promise<boolean>{return application.evaluate(buildingMenuState);}
    await application.evaluate(invokeMenu,'building-names');await expect.poll(readBuildingMenu).toBe(true);
    await application.evaluate(invokeMenu,'building-names');await expect.poll(readBuildingMenu).toBe(false);
    await page.evaluate(installRasterCounter);
    await page.getByRole('button', { name: '水域', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 60, y: 60 } });
    await expect.poll(readNativeRaster).toBeGreaterThan(0);
    /** パッケージ版のWorkerによる実画像生成数を取得する。@param なし @returns 完成数 */
    async function readNativeRaster(): Promise<number> { return page.evaluate(nativeRasterCount); }
    await application.evaluate(invokeMenu, 'undo'); await expect(page.locator('#redo')).toBeEnabled();
    await expect(page.locator('#map-tools')).toBeVisible(); await expect(page.locator('#undo')).toBeEnabled();
    await application.evaluate(invokeMenu, 'undo'); await expect(page.locator('.world-view')).toBeVisible();
    await expect(page.locator('[data-world-command=undo]')).toBeDisabled();
    await expect(page.locator('[data-world-command=open-region]')).toBeHidden();
    await application.evaluate(invokeMenu, 'redo'); await expect(page.locator('[data-world-command=undo]')).toBeEnabled();
    await page.locator('.world-header [data-world-command=redo]').click();
    await expect(page.locator('#map-tools')).toBeVisible(); await expect(page.locator('#undo')).toBeEnabled();
    await expect(page.locator('[data-edge], .edge-bar')).toHaveCount(0); await expect(page.locator('#browser-edit')).toBeHidden();
    for (const id of ['add-left', 'add-right', 'add-top', 'add-bottom']) {
      await application.evaluate(invokeMenu, id); await page.getByRole('dialog').locator('input[name=count]').fill('2'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    }
    await expect(page.locator('#map-info')).toContainText('132列 × 132行');
    for (const size of ['132列 × 130行', '132列 × 128行', '130列 × 128行', '128列 × 128行']) {
      await replayNativeHistory(application, page, 'undo');
      await expect(page.locator('#map-info')).toContainText(size);
    }
    await application.evaluate(invokeMenu, 'select-all'); await expect(page.locator('#selection-info')).toHaveText('編集領域内をすべて選択');
    expect(await page.evaluate(
      /** ペイン文字が選択されていないか確認する。@param なし @returns 選択文字 */
      () => window.getSelection()?.toString()
    )).toBe(''); await page.keyboard.press('Escape');
    await application.evaluate(cancelSave); await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page.locator('#loading-dialog')).toBeHidden();
    await expect(page.locator('#map-name')).toContainText('•');
    /** 取消後にネイティブの保存操作が復帰したか確認する。@param なし @returns 保存できるか */
    async function saveEnabled(): Promise<boolean> { return (await application.evaluate(menuStatus)).save; }
    await expect.poll(saveEnabled).toBe(true);
    const directory = await mkdtemp(join(tmpdir(), 'storymap-editor-')), path = join(directory, 'native.smepkg');
    await application.evaluate(approveSave, path); await application.evaluate(invokeMenu, 'save'); await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');
    const bytes = await readFile(path); expect([...bytes.subarray(0, 2)]).toEqual([80, 75]); const doc = JSON.parse(decodeFixture(bytes).toString('utf8'));  expect(Object.keys(doc.paint)).toHaveLength(16); await expect(page.locator('#map-name')).not.toContainText('•');
    await application.evaluate(cancelSave); await application.evaluate(invokeMenu, 'save-as'); await page.waitForTimeout(100);
    await application.evaluate(rejectSaveDialog);
    await page.getByRole('button', { name: '施設', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 120, y: 120 } });
    await application.evaluate(invokeMenu, 'copy'); await expect(page.locator('#status')).toContainText('コピーしました'); await application.evaluate(invokeMenu, 'paste'); await expect(page.locator('#status')).toContainText('貼り付け先'); await page.locator('#map-canvas').click({ position: { x: 240, y: 120 } }); await expect(page.locator('#status')).toContainText('複製しました'); await replayNativeHistory(application, page, 'undo');
    await page.locator('#map-canvas').click({ position: { x: 120, y: 120 } });
    await page.getByRole('button', { name: '間取りの編集', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    await expect(page.locator('#map-name')).toContainText('施設 > 1階'); await page.locator('#stage').evaluate(resetNativeView, VIEW_MARGIN);
    await application.evaluate(invokeMenu, 'add-bottom'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click(); await expect(page.locator('#map-info')).toContainText('11行');
    await replayNativeHistory(application, page, 'undo'); await expect(page.locator('#map-info')).toContainText('10行');
    await page.getByRole('button', { name: '畳', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 100, y: 100 } });
    await page.getByRole('button', { name: '保存', exact: true }).click(); await expect(page.locator('#map-name')).not.toContainText('•');
    const project = JSON.parse(decodeFixture(await readFile(path)).toString('utf8')); expect(project.facilities[0].floorplan.site).toHaveLength(1024); expect(Object.keys(project.facilities[0].floorplan.floors)).toHaveLength(16);
    const alternate = join(directory, 'alternate.smepkg'); await application.evaluate(approveSave, alternate); await application.evaluate(invokeMenu, 'save-as'); await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました'); await expect.poll(readAlternate).toBe(true);
    /** 別名保存の完了を確認する。@param なし @returns ファイルが読めるか */
    async function readAlternate(): Promise<boolean> { try { await readFile(alternate); return true; } catch { return false; } }
    await application.evaluate(rejectSaveDialog); await application.evaluate(invokeMenu, 'save'); await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');
    await expect.poll(/** 保存後に開く操作が可能になるまで待つ。@param なし @returns メニューが有効か */ async () => application.evaluate(/** 開く項目の状態を取る。@param electron Electron API @returns 有効か */ ({ Menu }) => !!Menu.getApplicationMenu()?.getMenuItemById('open')?.enabled)).toBe(true);
    await application.evaluate(approveOpen,path); await application.evaluate(invokeMenu, 'open'); await expect(page.locator('#status')).toContainText('読み込みました');
    await page.getByLabel('ワールド表示キャンバス').click({ position: { x: 104, y: 104 } }); await expect(page.getByRole('button', { name: '地域を編集', exact: true })).toBeEnabled(); await page.getByRole('button', { name: '地域を編集', exact: true }).click(); await expect(page.locator('#map-canvas')).toBeVisible();
    await application.evaluate(invokeMenu, 'save'); await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');
    await page.locator('#map-canvas').click({ position: { x: 120, y: 120 }, button: 'right' }); await page.locator('#context').getByRole('button', { name: '間取りの編集', exact: true }).click(); await expect(page.locator('#map-name')).toContainText('施設 > 1階'); await page.locator('#stage').evaluate(resetNativeView, VIEW_MARGIN);
    await page.screenshot({ path: 'test-results/desktop.png' });
    await page.getByRole('button', { name: '畳', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 132, y: 100 } }); await expect(page.locator('#map-name')).toContainText('•');
    await application.evaluate(closeWindow, false);
    await expect.poll(
      /** 未保存確認のキャンセルが処理されるまで待つ。@param なし @returns 確認回数 */
      async () => application.evaluate(
        /** テスト用の確認回数を返す。@param electron Electron API @returns 確認回数 */
        ({ dialog }) => (dialog as typeof dialog & { closePrompts?: number }).closePrompts ?? 0
      )
    ).toBe(1);
    await expect(page.locator('#map-canvas')).toBeVisible();
    const exited = application.waitForEvent('close', { timeout: 5000 }); await application.evaluate(closeWindow, true); await exited; expect(nativeProcess.exitCode).toBe(0);
  } finally { if (nativeProcess.exitCode === null) { await application.evaluate(quitApp); await application.close(); } }
}
test('StoryMapEditor.appの起動とネイティブ保存', nativeWorkflow);

/** アプリの上部ボタンから地域パレットを操作する。@param なし @returns 検証完了 */
async function nativePalette(): Promise<void> {
  const environment: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) environment[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env: environment });
  try {
    const page = await application.firstWindow();
    await page.locator('#file').setInputFiles({ name: 'palette.smepkg', mimeType: 'application/x-smepkg', buffer: encodeFixture(JSON.stringify(createDocument())) }); await enterRegionFromWorld(page);
    expect(await application.evaluate(/** 編集メニューに廃止した項目がないことを調べる。@param electron Electron API @returns 存在するか */ ({ Menu }) => !!Menu.getApplicationMenu()?.getMenuItemById('palette'))).toBe(false);
    await page.locator('.shell .header').getByRole('button', { name: 'カラーパレット', exact: true }).click(); await expect(page.getByRole('dialog').getByRole('heading')).toHaveText('カラーパレット — 地域');
    await expect(page.getByRole('dialog').locator('.palette-row')).toHaveCount(1);
    await page.getByRole('dialog').locator('input[readonly]').focus();
    await expect.poll(/** 読み取り専用の名称欄ではカットを禁止する。@param なし @returns 有効状態 */ async () => (await application.evaluate(viewerMenu)).cut).toBe(false);
    await page.getByRole('dialog').getByRole('button', { name: '色を追加', exact: true }).click();
    await page.getByRole('dialog').locator('.palette-row').last().locator('[name=name]').fill('ネイティブ色');
    await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    await page.locator('.shell .header').getByRole('button', { name: 'カラーパレット', exact: true }).click(); await expect(page.getByRole('dialog').locator('.palette-row').last().locator('[name=name]')).toHaveValue('ネイティブ色');
    const directory = await mkdtemp(join(tmpdir(), 'storymap-palette-')), palettePath = join(directory, '共有色.smepalette'); await application.evaluate(approvePaletteSave, palettePath);
    await page.getByRole('dialog').getByRole('button', { name: 'エクスポート', exact: true }).click(); await expect(page.getByRole('dialog').getByRole('status')).toContainText('エクスポートしました');
    const exported = JSON.parse(await readFile(palettePath, 'utf8')); expect(exported.palettes.map[1].name).toBe('ネイティブ色'); expect(exported.palettes.floorplan).toHaveLength(1);
    await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click();
    await expect(page.locator('#named-palette-panel').getByRole('button', { name: '色を追加', exact: true })).toHaveCount(0);
  } finally { await application.evaluate(quitApp); await application.close(); }
}
test('アプリ上部のカラーパレット一覧・追加・再表示とネイティブメニューの廃止', nativePalette);

/** パッケージ版のWorker完了を記録する。@param なし @returns なし */
function installRasterCounter():void{const win=window as Window & {nativeRasterImages?:number};win.nativeRasterImages=0;(window as Window & {nativeRasterRuns?:number}).nativeRasterRuns=0;window.addEventListener('render-cache-ready',completed);/** 地域の画像完成を数える。@param event 完成通知 @returns なし */function completed(event:Event):void{if((event as CustomEvent).detail?.kind==='map')win.nativeRasterImages!++;if((event as CustomEvent).detail?.kind==='runs')(window as Window & {nativeRasterRuns?:number}).nativeRasterRuns!++;}}
/** Workerで完成した画像の数を読む。@param なし @returns 完成数 */
function nativeRasterCount():number{return(window as Window & {nativeRasterImages?:number}).nativeRasterImages??0;}

/** コピー操作を経ず、製品版の両モードでWorker生成を検証する。@param なし @returns 完了 */
async function nativeRasterWorkflow(): Promise<void> {
  const env: Record<string,string> = {}; for (const [name,value] of Object.entries(process.env)) if (name !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[name] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow(), doc = createDocument(32,32), facility = addFacility(doc,2,2); doc.paint['0,0'] = 'water'; for(let x=0;x<=20;x++)doc.paint[`${x},4`]='street'; facility.floorplan = createFloorplan(doc, facility, false); facility.floorplan.paint['0,0'] = 'forest'; facility.floorplan.entrances = [];
    /** 画面から反映された表示メニューの状態を読む。@param なし @returns チェック状態 */
    async function readBuildingMenu():Promise<boolean>{return application.evaluate(buildingMenuState);}
    await application.evaluate(invokeMenu,'building-names');await expect.poll(readBuildingMenu).toBe(true);
    await application.evaluate(invokeMenu,'building-names');await expect.poll(readBuildingMenu).toBe(false);
    await page.evaluate(installRasterCounter); await page.locator('#file').setInputFiles({name:'native-worker.smepkg',mimeType:'application/x-smepkg',buffer:encodeFixture(JSON.stringify(doc))}); await expect(page.locator('#status')).toContainText('読み込みました'); await enterRegionFromWorld(page); await expect.poll(mapImages).toBeGreaterThan(0);
    await page.getByRole('button',{name:'ルート探索',exact:true}).click(); await page.locator('#map-canvas').click({position:{x:36,y:68}}); await page.locator('#map-canvas').click({position:{x:196,y:68}}); await expect(page.locator('#selection-info')).toContainText('行程 40m'); await page.getByRole('button',{name:'ルート探索を解除',exact:true}).click();
    await selectFacility(page, facility, doc.division); await enterFloorplan(page); await expect.poll(runImages).toBeGreaterThan(0);
    /** 地域画像の完成を読む。@param なし @returns 完成数 */
    async function mapImages():Promise<number>{return page.evaluate(nativeRasterCount);}
    /** 間取り画像の完成を読む。@param なし @returns 完成数 */
    async function runImages():Promise<number>{return page.evaluate(readRuns);}
  } finally { await application.evaluate(quitApp); await application.close(); }
}
/** 間取り画像の完成数を読む。@param なし @returns 完成数 */
function readRuns():number{return(window as Window & {nativeRasterRuns?:number}).nativeRasterRuns??0;}
test('製品版で地域・間取りのWorker画像生成',nativeRasterWorkflow);

/** 入口へ移動した表示を座標指定の検証原点へ戻す。@param stage スクロール領域 @param margin 余白 @returns なし */
function resetNativeView(stage:HTMLElement,margin:number):void{stage.scrollLeft=margin;stage.scrollTop=margin;}

/** 製品版のダミーデータでマップの既存操作と間取りの統一操作を検証する。@param なし @returns 完了 */
async function nativeInteractionParity(): Promise<void> {
  const { rectangle, point } = await import('../../../src/utils/grid.ts');
  const { makeObject } = await import('../../../src/features/placed-assets/objects.ts');
  const { applyPalette } = await import('../../../src/features/palette/palette.ts');
  const env: Record<string,string> = {}; for (const [name,value] of Object.entries(process.env)) if (name !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[name] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  const directory = await mkdtemp(join(tmpdir(), 'storymap-interaction-')), path = join(directory, 'dummy.smepkg');
  try {
    const page = await application.firstWindow(), doc = createDocument(32,32), facility = addFacility(doc,2,2);
    doc.labels = [{ id:'dummy-label', name:'ダミー範囲', cells:rectangle({x:24,y:24},{x:31,y:31}), label:point(28,28,4), fontSize:20 }];
    const plan = createFloorplan(doc,facility,false); facility.floorplan = plan; plan.entrances = []; plan.site = rectangle({x:0,y:0},{x:47,y:47}); plan.cols = 12; plan.rows = 12; plan.labels = [{ id: 'plan-dummy-label', name: '室内範囲', cells: rectangle({x:8,y:24},{x:15,y:31}), label: point(12,28,4), fontSize:20 }];
    for (const value of rectangle({x:0,y:0},{x:23,y:47})) plan.floors[value] = 'wood';
    for (const [kind,x] of [['furniture',2],['landscape',7]] as const) { const item = makeObject(kind,x,2,4); applyPalette(doc,'floorplan',item,doc.palettes.floorplan[0].id); plan.objects.push(item); }
    await page.locator('#file').setInputFiles({name:'dummy.smepkg',mimeType:'application/x-smepkg',buffer:encodeFixture(JSON.stringify(doc))});
    await expect(page.locator('#status')).toContainText('読み込みました');
    await enterRegionFromWorld(page);
    await application.evaluate(approveSave,path);
    await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);
    /** 分割セル座標で実ウィンドウをドラッグする。@param a 始点 @param b 終点 @returns 完了 */
    async function dragNative(a:number[],b:number[]):Promise<void> { await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN); const box=(await page.locator('#map-canvas').boundingBox())!; await page.mouse.move(box.x+32+a[0]*8,box.y+32+a[1]*8);await page.mouse.down();await page.mouse.move(box.x+32+b[0]*8,box.y+32+b[1]*8,{steps:8});await page.mouse.up(); }
    /** 分割セル中央を実ウィンドウでクリックする。@param x 横 @param y 縦 @param shift 消去 @returns 完了 */
    async function clickNative(x:number,y:number,shift=false):Promise<void>{await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);await page.locator('#map-canvas').click({position:{x:32+(x+.5)*8,y:32+(y+.5)*8},modifiers:shift?['Shift']:[]});}
    /** ネイティブ保存後のダミー文書を読む。@param なし @returns 文書 */
    async function snapshot():Promise<typeof doc>{return savedNativeDocument(application,path);}
    await clickNative(10,10);
    await dragNative([12,12],[16,16]); expect((await snapshot()).facilities[0].cells).toHaveLength(81);
    await dragNative([10,10],[14,10]); const moved = (await snapshot()).facilities[0]; expect(moved.origin.SX).toBe(0);expect(moved.origin.X).toBe(3);
    await replayNativeHistory(application,page,'undo'); expect((await snapshot()).facilities[0].origin.X).toBe(2);
    await replayNativeHistory(application,page,'redo'); expect((await snapshot()).facilities[0].origin.X).toBe(3);
    await clickNative(14,10); await page.getByRole('button',{name:'ブラシで形状を変更',exact:true}).click();
    const beforeBrush=(await snapshot()).facilities[0].cells;
    await clickNative(22,10); expect((await snapshot()).facilities[0].cells.length).toBeGreaterThan(beforeBrush.length);
    await clickNative(22,10,true); expect((await snapshot()).facilities[0].cells).toEqual(beforeBrush);
    await page.getByRole('button',{name:'形状編集を終了',exact:true}).click();
    await dragNative([21,17],[22,18]); expect((await snapshot()).facilities[0].cells).toHaveLength(121);
    await replayNativeHistory(application,page,'undo'); expect((await snapshot()).facilities[0].cells).toHaveLength(81);
    await clickNative(14,10);
    await page.getByRole('button',{name:'ブラシで形状を変更',exact:true}).click();
    await page.locator('#brush-size').focus(); await page.keyboard.press('Home');
    await clickNative(16,12,true); const holed = (await snapshot()).facilities[0].cells; expect(holed).toHaveLength(80);
    await page.getByRole('button',{name:'形状編集を終了',exact:true}).click();
    await dragNative([21,17],[22,18]); expect((await snapshot()).facilities[0].cells).toEqual(holed);
    await clickNative(14,10); await page.getByRole('button',{name:'ブラシで形状を変更',exact:true}).click();
    await page.locator('#brush-size').focus(); await page.keyboard.press('Home'); await clickNative(16,12);
    await page.getByRole('button',{name:'形状編集を終了',exact:true}).click();
    await dragNative([21,17],[22,18]); expect((await snapshot()).facilities[0].cells).toHaveLength(121);
    await replayNativeHistory(application,page,'undo');
    await clickNative(26,26); await dragNative([32,32],[34,34]);
    const resizedLabel=(await snapshot()).labels[0];expect(resizedLabel.cells).toHaveLength(121);
    await dragNative([26,26],[30,26]);expect((await snapshot()).labels[0].cells).toContain('28,24');
    await page.locator('#map-canvas').click({position:{x:32+30*8,y:32+26*8},button:'right'});await page.locator('#context').getByRole('button',{name:'名称範囲を編集',exact:true}).click();
    await clickNative(40,28);expect((await snapshot()).labels[0].cells).toContain('40,28');
    await clickNative(40,28,true);expect((await snapshot()).labels[0].cells).not.toContain('40,28');
    await page.getByRole('button',{name:'範囲編集を終了',exact:true}).click();
    await page.screenshot({path:'test-results/native-map-interaction.png'});
    const mapBeforePlan=await snapshot();
    await clickNative(14,10);await page.getByRole('button',{name:'間取りの編集',exact:true}).click();

    await expect(page.locator('#plan-tools')).toBeVisible();await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);
    /** ダミー文書から対象設置物を取り出す。@param current 保存文書 @param id 設置物ID @returns 設置物 @throws 対象がなければ例外 */
    function objectIn(current: typeof doc, id: string): typeof plan.objects[number] { for (const object of current.facilities[0].floorplan!.objects) if (object.id === id) return object; throw new Error('設置物がありません。'); }
    for (const item of plan.objects) {
      await clickNative(item.kind==='furniture'?9:29,9);await expect(page.locator('#selection-info')).toContainText('面積');
      await page.getByRole('button',{name:'ブラシで形状を変更',exact:true}).click();await expect(page.locator('#selection-info')).toContainText('形状を編集中');
      const x=item.kind==='furniture'?14:34, before=objectIn(await snapshot(),item.id).cells;
      await clickNative(x,9);expect(objectIn(await snapshot(),item.id).cells.length).toBeGreaterThan(before.length);
      await clickNative(x,9,true);expect(objectIn(await snapshot(),item.id).cells).toEqual(before);
      await page.getByRole('button',{name:'形状編集を終了',exact:true}).click();
      const left=item.kind==='furniture'?8:28;
      await dragNative([left+4,12],[left+6,14]);expect(objectIn(await snapshot(),item.id).cells).toHaveLength(36);
      await replayNativeHistory(application,page,'undo');expect(objectIn(await snapshot(),item.id).cells).toHaveLength(16);
    }
    await page.locator('#map-canvas').click({position:{x:32+10*8,y:32+26*8},button:'right'});
    await page.locator('#context').getByRole('button',{name:'名称範囲を編集',exact:true}).click();
    await expect(page.getByRole('button',{name:'範囲編集を終了',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'範囲編集を終了',exact:true}).click();
    const after=await snapshot();expect(after.labels).toEqual(mapBeforePlan.labels);expect(after.facilities[0].cells).toEqual(mapBeforePlan.facilities[0].cells);expect(after.facilities[0].origin).toEqual(mapBeforePlan.facilities[0].origin);
    await page.screenshot({path:'test-results/native-plan-interaction.png'});
  } finally { await application.evaluate(quitApp); await application.close(); }
}
test('製品版ダミー操作でマップ既存動作を維持し家具・景観の形状操作を統一', nativeInteractionParity);

/** 選択一覧を削除した製品版で両モードのキャンバス選択を確認する。@param なし @returns 完了 */
async function nativeWithoutSelectionList(): Promise<void> {
  const env:Record<string,string>={};for(const [name,value] of Object.entries(process.env))if(name!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[name]=value;
  const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
  try {
    const page=await application.firstWindow(),doc=createDocument(32,32),facility=addFacility(doc,2,2);
    facility.name='選択確認用施設';facility.floorplan=createFloorplan(doc,facility,true);facility.floorplan.entrances=[];
    await page.locator('#file').setInputFiles({name:'no-selection-list.smepkg',mimeType:'application/x-smepkg',buffer:encodeFixture(JSON.stringify(doc))});
    await expect(page.locator('#status')).toContainText('読み込みました');await expect(page.locator('#objects')).toHaveCount(0);
    await enterRegionFromWorld(page);
    await expect(page.getByText('施設・名称・行き先を選択',{exact:true})).toHaveCount(0);
    await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);
    await page.locator('#map-canvas').click({position:{x:112,y:112}});await expect(page.locator('#selection-info')).toContainText('選択確認用施設');
    await page.getByRole('button',{name:'間取りの編集',exact:true}).click();
    await expect(page.locator('#plan-tools')).toBeVisible();await expect(page.locator('#objects')).toHaveCount(0);
    await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);
    await page.getByRole('button',{name:'板張り',exact:true}).click();await page.locator('#map-canvas').click({position:{x:112,y:112}});
    await page.locator('#plan-tools').getByRole('button',{name:'選択',exact:true}).click();await page.locator('#map-canvas').click({position:{x:112,y:112}});
    await expect(page.locator('#selection-info')).toContainText('床材');await expect(page.getByRole('button',{name:'ブラシで形状を変更',exact:true})).toBeVisible();
  } finally {await application.evaluate(quitApp);await application.close();}
}
test('選択プルダウンを削除しても両モードのキャンバス選択は利用できる',nativeWithoutSelectionList);

/** 新建具の標準設置・右ペイン設定・塀上の戸・保存復元を製品版で確認する。@param なし @returns 完了 */
async function nativeFixtureSettings():Promise<void>{
  const {point}=await import('../../../src/utils/grid.ts');
  const env:Record<string,string>={};for(const [name,value] of Object.entries(process.env))if(name!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[name]=value;
  const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
  const directory=await mkdtemp(join(tmpdir(),'storymap-fixtures-')),path=join(directory,'fixtures.smepkg');
  try{
    const page=await application.firstWindow(),doc=createDocument(32,32),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,true);facility.floorplan=plan;plan.entrances=[];
    plan.walls=[{id:'window-wall',kind:'wall',start:point(4,8,4),end:point(28,8,4)},{id:'door-wall',kind:'wall',start:point(4,16,4),end:point(28,16,4)},{id:'gate-fence',kind:'fence',start:point(4,24,4),end:point(28,24,4)}];
    plan.fixtures=[makeFixture(plan.walls[2],4,'door',4,4)];
    await page.locator('#file').setInputFiles({name:'current-fixtures.smepkg',mimeType:'application/x-smepkg',buffer:encodeFixture(JSON.stringify(doc))});
    await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);
    await page.locator('#map-canvas').click({position:{x:112,y:112}});await page.getByRole('button',{name:'間取りの編集',exact:true}).click();await expect(page.locator('#plan-tools')).toBeVisible();await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);
    await expect(page.locator('[data-plan-tool=gate]')).toHaveCount(0);await expect(page.locator('#fixture-material-menu')).toHaveCount(0);
    /** 分割セル位置をクリックする。@param x 横 @param y 縦 @returns 完了 */
    async function click(x:number,y:number):Promise<void>{await page.locator('#map-canvas').click({position:{x:32+x*8,y:32+y*8}});}
    /** 分割セル位置間をドラッグする。@param a 始点 @param b 終点 @returns 完了 */
    async function drag(a:number[],b:number[]):Promise<void>{const box=(await page.locator('#map-canvas').boundingBox())!;await page.mouse.move(box.x+32+a[0]*8,box.y+32+a[1]*8);await page.mouse.down();await page.mouse.move(box.x+32+b[0]*8,box.y+32+b[1]*8,{steps:8});await page.mouse.up();}
    await page.getByRole('button',{name:'窓を置く',exact:true}).click();await drag([8,8],[12,8]);
    await page.getByRole('button',{name:'戸を置く',exact:true}).click();await drag([8,16],[12,16]);await drag([16,24],[20,24]);
    await page.locator('#plan-tools').getByRole('button',{name:'選択',exact:true}).click();await click(10,8);
    await page.getByRole('button',{name:'建具を確認',exact:true}).click();let dialog=page.getByRole('dialog',{name:'建具を確認'});
    await expect(dialog.getByRole('img',{name:'窓の正面図'})).toBeVisible();await expect(dialog.getByLabel('雨戸機構あり')).toBeChecked();
    await dialog.getByLabel('雨戸機構あり').uncheck();await dialog.getByRole('button',{name:'確定',exact:true}).click();
    await click(10,16);await page.getByRole('button',{name:'建具を確認',exact:true}).click();dialog=page.getByRole('dialog',{name:'建具を確認'});
    await expect(dialog.getByRole('img',{name:'戸の正面図'})).toBeVisible();await dialog.getByRole('button',{name:'標準的な木戸',exact:true}).click();await dialog.getByRole('button',{name:'プリセットを適用'}).click();await dialog.getByRole('button',{name:'確定',exact:true}).click();
    await application.evaluate(approveSave,path);await application.evaluate(invokeMenu,'save');await expect(page.locator('#map-name')).not.toContainText('•');
    const saved=JSON.parse(decodeFixture(await readFile(path)).toString()),fixtures=saved.facilities[0].floorplan.fixtures;
    expect(fixtures).toHaveLength(4);for(const item of fixtures)expect(item).not.toHaveProperty('fixtureVersion');
    expect(fixtures[1].kind).toBe('window');expect(fixtures[1].configuration).toMatchObject({sillHeightCm:80,openingHeightCm:60,treatment:'materials'});expect(fixtures[1].shutters).toBe(false);expect(fixtures[1].shutterState).toBeNull();
    expect(fixtures[2].configuration).toMatchObject({sillHeightCm:0,openingHeightCm:180,treatment:'materials'});
    await page.locator('#file').setInputFiles({name:'normalized.smepkg',mimeType:'application/x-smepkg',buffer:await readFile(path)});await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);
    await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);await page.locator('#map-canvas').click({position:{x:112,y:112}});await page.getByRole('button',{name:'間取りの編集',exact:true}).click();await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);
    await click(10,8);await page.getByRole('button',{name:'建具を確認',exact:true}).click();dialog=page.getByRole('dialog',{name:'建具を確認'});await expect(dialog.getByLabel('雨戸機構あり')).not.toBeChecked();await dialog.getByRole('button',{name:'キャンセル',exact:true}).click();
  }finally{await application.evaluate(quitApp);await application.close();}
}
test('標準建具の配置・確認画面での変更・保存復元',nativeFixtureSettings);

/** 押入れを含む部屋の選択・構成変更・補足・コピーを製品版で検証する。@param なし @returns 完了 */
async function nativeCompositeRoom():Promise<void>{
  const {point,position}=await import('../../../src/utils/grid.ts'),{roomLabelPosition}=await import('../../../src/features/floorplan/room-label.ts');
  const env:Record<string,string>={};for(const [name,value]of Object.entries(process.env))if(name!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[name]=value;
  const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
  const directory=await mkdtemp(join(tmpdir(),'storymap-composite-')),path=join(directory,'composite.smepkg');
  try{
    const page=await application.firstWindow(),doc=createDocument(32,32),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,true);facility.floorplan=plan;plan.entrances=[];
    plan.walls=[
      {id:'top',kind:'wall',start:point(4,4,4),end:point(16,4,4)},
      {id:'right',kind:'wall',start:point(16,4,4),end:point(16,16,4)},
      {id:'bottom',kind:'wall',start:point(16,16,4),end:point(4,16,4)},
      {id:'left',kind:'wall',start:point(4,16,4),end:point(4,4,4)},
      {id:'closet',kind:'wall',start:point(4,8,4),end:point(16,8,4)},
    ];plan.fixtures=[makeFixture(plan.walls[4],4,'door',2,4)];
    for(let y=4;y<16;y++)for(let x=4;x<16;x++)plan.floors[`${x},${y}`]=y<8?'wood':'tatami';
    await page.locator('#file').setInputFiles({name:'composite.smepkg',mimeType:'application/x-smepkg',buffer:encodeFixture(JSON.stringify(doc))});await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);
    await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);await page.locator('#map-canvas').click({position:{x:112,y:112}});await page.getByRole('button',{name:'間取りの編集',exact:true}).click();
    await expect(page.locator('#plan-tools')).toBeVisible();await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);await application.evaluate(approveSave,path);
    /** 分割セルの中心をクリックする。@param x 横 @param y 縦 @param shift 空間の追加除外 @returns 完了 */
    async function click(x:number,y:number,shift=false):Promise<void>{await page.locator('#map-canvas').click({position:{x:32+(x+.5)*8,y:32+(y+.5)*8},modifiers:shift?['Shift']:[]});}
    /** ネイティブ保存を読み取る。@param なし @returns 文書 */
    async function saved():Promise<typeof doc>{return savedNativeDocument(application,path);}
    await page.getByRole('button',{name:'部屋を設定',exact:true}).click();await click(6,10);
    await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.locator('#selection-info')).toContainText('6㎡');expect((await saved()).facilities[0].floorplan!.rooms).toHaveLength(0);
    // 保存で未確定の範囲選択を終了するため、構成操作の基点を選び直す。
    await click(6,10);await expect(page.locator('#selection-info')).toContainText('6㎡');
    await click(6,6,true);await expect(page.locator('#selection-info')).toContainText('9㎡');
    await click(6,6,true);await expect(page.locator('#selection-info')).toContainText('6㎡');
    await click(6,6,true);await page.getByRole('button',{name:'部屋として登録',exact:true}).click();
    await expect(page.getByRole('textbox',{name:'補足',exact:true})).not.toHaveAttribute('required','');
    await page.getByRole('textbox',{name:'部屋名',exact:true}).fill('寝室');await page.getByRole('textbox',{name:'補足',exact:true}).fill('押入れ付き');
    await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();
    let current=await saved(),room=current.facilities[0].floorplan!.rooms[0];expect(room.cells).toHaveLength(144);expect(room.subtitle).toBe('押入れ付き');await expect(page.locator('#selection-info')).toContainText('押入れ付き');
    await page.getByRole('button',{name:'文字サイズ · 16',exact:true}).click();await page.getByRole('dialog').locator('input[name=size]').fill('36');await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();
    room=(await saved()).facilities[0].floorplan!.rooms[0];expect(room.fontSize).toBe(36);
    const originalCells=[...room.cells],textAnchor=roomLabelPosition(room,4),textBox=(await page.locator('#map-canvas').boundingBox())!;
    await page.keyboard.down('Meta');await page.mouse.move(textBox.x+32+textAnchor.x*8,textBox.y+32+textAnchor.y*8);await page.mouse.down();await page.mouse.move(textBox.x+32+(textAnchor.x+1.5)*8,textBox.y+32+(textAnchor.y+1)*8,{steps:5});await page.mouse.up();await page.keyboard.up('Meta');
    room=(await saved()).facilities[0].floorplan!.rooms[0];expect(room.cells).toEqual(originalCells);expect(position(room.label!,4)).toEqual({x:textAnchor.x+1.5,y:textAnchor.y+1});
    await replayNativeHistory(application,page,'undo');expect(position((await saved()).facilities[0].floorplan!.rooms[0].label!,4)).toEqual(textAnchor);
    await replayNativeHistory(application,page,'redo');room=(await saved()).facilities[0].floorplan!.rooms[0];expect(room.label).toBeDefined();
    const adjusted=position(room.label!,4);await page.locator('#map-canvas').click({position:{x:32+adjusted.x*8,y:32+adjusted.y*8}});
    await page.screenshot({path:'test-results/native-composite-room.png'});
    await page.getByRole('button',{name:'部屋の構成を変更',exact:true}).click();await click(6,6,true);
    await page.getByRole('button',{name:'部屋の範囲選択を取消',exact:true}).click();expect((await saved()).facilities[0].floorplan!.rooms[0].cells).toHaveLength(144);
    await page.getByRole('button',{name:'部屋の構成を変更',exact:true}).click();await click(6,6,true);await page.getByRole('button',{name:'部屋の構成を確定',exact:true}).click();
    await expect(page.getByRole('textbox',{name:'補足',exact:true})).toHaveValue('押入れ付き');await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();expect((await saved()).facilities[0].floorplan!.rooms[0].cells).toHaveLength(96);
    await replayNativeHistory(application,page,'undo');room=(await saved()).facilities[0].floorplan!.rooms[0];expect(room.cells).toHaveLength(144);
    // 主名称の下にある補足文字でも部屋を選べる。
    const anchor=position(room.label!,4);
    await page.locator('#map-canvas').click({position:{x:32+anchor.x*8,y:32+anchor.y*8+36}});await expect(page.getByRole('button',{name:'部屋の構成を変更',exact:true})).toBeVisible();
    await page.keyboard.down('Meta');await page.keyboard.down('Shift');const box=(await page.locator('#map-canvas').boundingBox())!;
    await page.mouse.move(box.x+32+6.5*8,box.y+32+10.5*8);await page.mouse.down();await page.mouse.move(box.x+32+6.5*8,box.y+32+26.5*8,{steps:8});await page.mouse.up();await page.keyboard.up('Shift');await page.keyboard.up('Meta');
    await page.getByRole('dialog').getByRole('combobox',{name:'操作',exact:true}).selectOption('コピー');await page.getByRole('button',{name:'配置を確定',exact:true}).click();
    current=await saved();expect(current.facilities[0].floorplan!.rooms).toHaveLength(2);expect(current.facilities[0].floorplan!.rooms[1].cells).toHaveLength(144);expect(current.facilities[0].floorplan!.rooms[1].subtitle).toBe('押入れ付き');expect(current.facilities[0].floorplan!.rooms[1].fontSize).toBe(36);expect(position(current.facilities[0].floorplan!.rooms[1].label!,4)).toEqual({x:anchor.x,y:anchor.y+16});expect(current.facilities[0].floorplan!.fixtures).toHaveLength(2);
    await page.locator('#file').setInputFiles({name:'composite-saved.smepkg',mimeType:'application/x-smepkg',buffer:await readFile(path)});await expect(page.locator('#status')).toContainText('読み込みました');
  }finally{await application.evaluate(quitApp);await application.close();}
}
test('部屋の複数空間選択・構成変更・補足・内部壁と建具を含むコピー',nativeCompositeRoom);

/** 製品版で新階段・壁付属梯子のドラッグ配置と可変幅保存を検証する。@param なし @returns 完了 */
async function nativeConnectionLayout():Promise<void>{
 const{point,rectangle}=await import('../../../src/utils/grid.ts'),{selectFacility,enterFloorplan,canvasPoint}=await import('../../helpers/canvas.ts'),env:Record<string,string>={};for(const[name,value]of Object.entries(process.env))if(name!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[name]=value;
 const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env}),directory=await mkdtemp(join(tmpdir(),'storymap-layout-')),path=join(directory,'layout.smepkg');
 try{const page=await application.firstWindow(),doc=createDocument(),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,false);facility.floorplan=plan;plan.entrances=[];plan.site=rectangle({x:0,y:0},{x:63,y:63});for(const at of plan.site)plan.floors[at]='wood';plan.walls=[{id:'native-parent',kind:'wall',start:point(8,8,4),end:point(8,40,4)}];await page.locator('#file').setInputFiles({name:'layout.smepkg',mimeType:'application/x-smepkg',buffer:encodeFixture(JSON.stringify(doc))});await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);await selectFacility(page,facility,doc.division);await enterFloorplan(page);
  /** 基準座標でドラッグする。@param a 始点 @param b 終点 @returns 完了 */
  async function drag(a:number[],b:number[]):Promise<void>{const from=await canvasPoint(page,{x:a[0],y:a[1]}),to=await canvasPoint(page,{x:b[0],y:b[1]}),box=(await page.locator('#map-canvas').boundingBox())!;await page.mouse.move(box.x+from.x,box.y+from.y);await page.mouse.down();await page.mouse.move(box.x+to.x,box.y+to.y,{steps:8});await page.mouse.up();}
  await page.getByRole('button',{name:'階段を置く',exact:true}).click();await page.getByRole('button',{name:'上層へ',exact:true}).click();await drag([4.25,5.25],[7.25,5.25]);await page.getByLabel('配置幅（m）',{exact:true}).selectOption('1.25');await page.getByRole('button',{name:'設置を確定',exact:true}).click();await page.getByRole('button',{name:'梯子を置く',exact:true}).click();await drag([2,3],[2.5,3]);await page.getByLabel('配置幅（m）',{exact:true}).selectOption('0.5');await page.getByRole('button',{name:'設置を確定',exact:true}).click();await application.evaluate(approveSave,path);await application.evaluate(invokeMenu,'save');await expect(page.locator('#map-name')).not.toContainText('•');const result=JSON.parse(decodeFixture(await readFile(path)).toString()).facilities[0].floorplan;expect(result.connections).toHaveLength(2);expect(result.connections[0]).toMatchObject({width:1.25,stairKind:'standard',origin:{x:4.25,y:4.75}});expect(result.connections[1]).toMatchObject({width:.5,parentWallId:'native-parent'});await page.screenshot({path:'test-results/native-connection-layout.png'});
 }finally{await application.evaluate(quitApp);await application.close();}
}
test('製品版で階段と壁付属梯子をドラッグ設置して可変幅と親壁を保存する',nativeConnectionLayout);

/** 建物確認中に編集メニューが無効になっているか読む。@param electron Electron API @returns 各メニューの有効状態 */
function confirmationMenuState({Menu}:typeof import('electron')):Record<string,boolean>{const result:Record<string,boolean>={};for(const id of ['new','open','save','save-as','export','undo','redo','palette','rename','select-all','copy','paste','building-names'])result[id]=Menu.getApplicationMenu()?.getMenuItemById(id)?.enabled??false;return result;}
/** 出力アプリでも確認モードのメニュー制限とEscape復帰を確認する。@param なし @returns 完了 */
async function nativeBuildingConfirmation():Promise<void>{
 const {structureDocument}=await import('../../helpers/structure.ts'),{selectStructure}=await import('../../../src/features/floorplan/structure-selection.ts'),{canvasPoint}=await import('../../helpers/canvas.ts');
 const env:Record<string,string>={};for(const [name,value]of Object.entries(process.env))if(name!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[name]=value;
 const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
 try{const page=await application.firstWindow(),doc=structureDocument(),root=doc.facilities[0].floorplan!;root.buildings=[{id:'confirmation',name:'本館',subtitle:'',fontSize:16,label:{x:20,y:20},anchor:{x:10,y:10},selection:selectStructure(root,1,{x:10,y:10})!,needsReview:true}];
  await page.locator('#file').setInputFiles({name:'confirmation.smepkg',mimeType:'application/x-smepkg',buffer:encodeFixture(JSON.stringify(doc))});await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);await selectFacility(page,doc.facilities[0],doc.division);await enterFloorplan(page);
  const button=page.locator('#plan-tools [data-plan-tool=select]'),box=(await button.boundingBox())!;await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await expect(page.getByRole('menu',{name:'選択モード'})).toBeVisible();await page.mouse.up();await page.getByRole('menuitem',{name:'構造を選択',exact:true}).click();await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:2.5,y:2.5})});const dialog=page.getByRole('dialog');await dialog.getByRole('combobox',{name:'操作',exact:true}).selectOption('範囲を更新');await dialog.getByRole('button',{name:'操作を開始',exact:true}).click();await expect(page.getByRole('region',{name:'建物確認モード'})).toBeVisible();
  /** 全編集メニューが無効か読む。@param なし @returns すべて無効か */
  async function allLocked():Promise<boolean>{return Object.values(await application.evaluate(confirmationMenuState)).every(/** メニューが無効か判定する。@param enabled 有効状態 @returns 無効か */enabled=>!enabled);}
  await expect.poll(allLocked).toBe(true);await expect(page.getByRole('button',{name:'この範囲で更新',exact:true})).toBeInViewport();await expect(page.getByRole('button',{name:'キャンセル（Escape）',exact:true})).toBeInViewport();await page.screenshot({path:'test-results/native-building-confirmation.png'});await page.keyboard.press('Escape');await expect(page.getByRole('region',{name:'建物確認モード'})).toHaveCount(0);
  /** 確認取消後に通常のメニューへ戻ったか読む。@param なし @returns 基本操作が有効か */
  async function restored():Promise<boolean>{const state=await application.evaluate(confirmationMenuState);return state.new&&state.open&&state.save&&state['building-names'];}
  await expect.poll(restored).toBe(true);
 }finally{await application.evaluate(quitApp);await application.close();}
}
test('製品版の建物確認モードは編集メニューを無効化してEscapeで復帰する',nativeBuildingConfirmation);

/** 出力版でも家具のガイドと保存された配置位置を一致させる。@param なし @returns 完了 */
async function nativeObjectPasteGuide():Promise<void>{
 const {makeObject}=await import('../../../src/features/placed-assets/objects.ts'),{rectangle,position,point}=await import('../../../src/utils/grid.ts'),{canvasPoint}=await import('../../helpers/canvas.ts');
 const env:Record<string,string>={};for(const [name,value]of Object.entries(process.env))if(name!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[name]=value;
 const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env}),directory=await mkdtemp(join(tmpdir(),'storymap-paste-guide-')),path=join(directory,'paste.smepkg');
 try{const page=await application.firstWindow(),doc=createDocument(32,32),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,false);facility.floorplan=plan;plan.entrances=[];plan.site=rectangle({x:0,y:0},{x:63,y:63});for(const at of plan.site)plan.floors[at]='wood';const source=makeObject('furniture',2,2,4);source.name='机';plan.objects=[source];plan.pillars=[{id:'native-pillar',origin:point(40.5,40.5,4),width:1.5,height:2.5}];
  await page.locator('#file').setInputFiles({name:'paste-guide.smepkg',mimeType:'application/x-smepkg',buffer:encodeFixture(JSON.stringify(doc))});await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);await selectFacility(page,facility,doc.division);await enterFloorplan(page);const canvas=page.locator('#map-canvas');await canvas.click({position:await canvasPoint(page,{x:2.5,y:2.5})});await page.keyboard.press('Meta+c');await expect(page.locator('#status')).toContainText('コピーしました');await page.keyboard.press('Meta+v');
 await expect(page.locator('#status')).toHaveText('貼り付け先をクリックしてください。Escapeで取消。');
 const at=await canvasPoint(page,{x:4.5,y:4.5}),box=(await canvas.boundingBox())!;await page.mouse.move(box.x+at.x,box.y+at.y);const guide=page.locator('#paste-guide-status');await expect(guide).toBeVisible();await expect(guide).toHaveAttribute('data-valid','true');await expect(guide).toHaveAttribute('data-origin','18,18');await page.screenshot({path:'test-results/native-paste-guide.png'});await canvas.click({position:at});await expect(guide).toBeHidden();await application.evaluate(approveSave,path);await page.getByRole('button',{name:'保存',exact:true}).click();await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');const result=JSON.parse(decodeFixture(await readFile(path)).toString()).facilities[0].floorplan;expect(result.objects).toHaveLength(2);expect(position(result.objects[1].origin,4)).toEqual({x:18,y:18});
  await canvas.click({position:await canvasPoint(page,{x:10.25,y:10.375})});await application.evaluate(invokeMenu,'copy');await application.evaluate(invokeMenu,'paste');const pillarAt=await canvasPoint(page,{x:8.125,y:10.125});await page.mouse.move(box.x+pillarAt.x,box.y+pillarAt.y);await expect(guide).toHaveAttribute('data-origin','32.5,40.5');await expect(guide).toHaveAttribute('data-valid','true');await canvas.click({position:pillarAt});const copied=(await savedNativeDocument(application,path)).facilities[0].floorplan!.pillars!;expect(copied).toHaveLength(2);expect(copied[1]).toMatchObject({origin:point(32.5,40.5,4),width:1.5,height:2.5});expect(copied[1].id).not.toBe(copied[0].id);
 }finally{await application.evaluate(quitApp);await application.close();}
}
test('製品版で家具と柱をOSメニューからガイド位置へペーストして保存する',nativeObjectPasteGuide);

/** OS表示メニューだけで透過表示を切り替え、チェックと描画を同期する。@param なし @returns 完了 */
async function nativeViewMenu():Promise<void>{
 const {structureDocument}=await import('../../helpers/structure.ts'),{point}=await import('../../../src/utils/grid.ts'),{canvasPoint}=await import('../../helpers/canvas.ts');const env:Record<string,string>={};for(const [name,value]of Object.entries(process.env))if(name!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[name]=value;
 const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
 try{
 const viewConfiguration=await application.evaluate(/** 表示メニューと全画面設定を読む。@param electron Electron API @returns 表示項目と全画面の可否 */({Menu,BrowserWindow,systemPreferences})=>({automaticFullscreenItem:systemPreferences.getUserDefault('NSFullScreenMenuItemEverywhere','boolean'),items:Menu.getApplicationMenu()!.items.find(/** 表示メニューを探す。@param item メニュー項目 @returns 表示メニューか */item=>item.label==='表示')!.submenu!.items.map(/** 項目名を読む。@param item メニュー項目 @returns 項目名 */item=>item.label),fullscreenable:BrowserWindow.getAllWindows()[0].isFullScreenable()}));
 expect(viewConfiguration.items).toEqual(['隣接階層の壁を透過表示','建物名を表示']);expect(viewConfiguration.fullscreenable).toBe(false);expect(viewConfiguration.automaticFullscreenItem).toBe(false);
 const page=await application.firstWindow(),doc=structureDocument();doc.facilities[0].floorplan!.walls.push({id:'reference-only-wall',kind:'wall',start:point(40,40,4),end:point(48,40,4)},{id:'reference-only-fence',kind:'fence',start:point(40,56,4),end:point(48,56,4)});await page.locator('#file').setInputFiles({name:'view.smepkg',mimeType:'application/x-smepkg',buffer:encodeFixture(JSON.stringify(doc))});await expect(page.locator('#status')).toContainText('読み込みました');await expect(page.getByRole('button',{name:'表示',exact:true})).toHaveCount(0);await enterRegionFromWorld(page);await selectFacility(page,doc.facilities[0],doc.division);await enterFloorplan(page);await page.getByRole('button',{name:'地下1階',exact:true}).click();
 /** OSの透過表示チェックを読む。@param なし @returns チェック状態 */
 async function checked():Promise<boolean>{return application.evaluate(/** OS表示メニューの状態を取得する。@param electron Electron API @returns チェック状態 */({Menu})=>Menu.getApplicationMenu()?.getMenuItemById('adjacent-walls')?.checked??false);}
 /** 階層切替後に透過表示メニューが有効になったか読む。@param なし @returns 有効か */
 async function adjacentEnabled():Promise<boolean>{return application.evaluate(/** 表示メニューの有効状態を取得する。@param electron Electron API @returns 有効か */({Menu})=>Menu.getApplicationMenu()?.getMenuItemById('adjacent-walls')?.enabled??false);}
 /** キャンバスの描画結果を取得する。@param なし @returns 画像 */
 async function picture():Promise<string>{return page.locator('#map-canvas').evaluate(/** 描画を画像化する。@param canvas キャンバス @returns 画像 */canvas=>(canvas as HTMLCanvasElement).toDataURL());}
 /** 指定位置の描画色を読む。@param x 基準列 @param y 基準行 @returns RGBA */
 async function pixel(x:number,y:number):Promise<number[]>{const at=await canvasPoint(page,{x,y});return page.locator('#map-canvas').evaluate(/** 画面座標で採色する。@param canvas キャンバス @param at CSS座標 @returns RGBA */(canvas,at)=>{const c=canvas as HTMLCanvasElement,ratio=c.width/c.getBoundingClientRect().width;return [...c.getContext('2d')!.getImageData(Math.round(at.x*ratio),Math.round(at.y*ratio),1,1).data];},at);}
 /** 微小な描画差だけを許容する。@param actual 現在色 @param expected 元の色 @returns なし */
 function samePixel(actual:number[],expected:number[]):void{for(let i=0;i<4;i++)expect(Math.abs(actual[i]-expected[i])).toBeLessThanOrEqual(4);}
 await expect.poll(adjacentEnabled).toBe(true);await expect.poll(checked).toBe(true);const wallVisible=await pixel(11,10),fenceVisible=await pixel(11,14),boundaryVisible=await pixel(0,2);const visible=await picture();await application.evaluate(invokeMenu,'adjacent-walls');await expect.poll(checked).toBe(false);await expect.poll(picture).not.toBe(visible);expect(await pixel(11,10)).not.toEqual(wallVisible);samePixel(await pixel(11,14),fenceVisible);samePixel(await pixel(0,2),boundaryVisible);const hidden=await picture();await page.getByRole('button',{name:'1階',exact:true}).click();await page.getByRole('button',{name:'地下1階',exact:true}).click();await expect.poll(adjacentEnabled).toBe(true);await expect.poll(checked).toBe(false);await expect.poll(picture).toBe(hidden);await application.evaluate(invokeMenu,'adjacent-walls');await expect.poll(checked).toBe(true);await expect.poll(picture).toBe(visible);await application.evaluate(invokeMenu,'building-names');await expect.poll(/** 建物名表示チェックを読む。@param なし @returns チェック状態 */()=>application.evaluate(buildingMenuState)).toBe(true);
 }finally{await application.evaluate(quitApp);await application.close();}
}
test('表示メニューはOSに統一し隣接階透過と建物名表示を操作できる',nativeViewMenu);

/** OSメニューで建物名を表示し既存の建物操作を検証する。@param なし @returns 完了 */
async function nativeBuildingReviewWorkflow():Promise<void>{
 const {structureDocument}=await import('../../helpers/structure.ts'),{canvasPoint}=await import('../../helpers/canvas.ts');
 const env:Record<string,string>={};for(const [name,value]of Object.entries(process.env))if(name!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[name]=value;
 const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env}),path=join(await mkdtemp(join(tmpdir(),'storymap-building-')),'building.smepkg');
/** 選択ツールを長押しして構造モードを選ぶ。@param page 画面 @returns 完了 */
async function mode(page:Page):Promise<void>{await openModes(page);await page.getByRole('menuitem',{name:'構造を選択',exact:true}).click();}
/** 選択モードのメニューを長押しで開く。@param page 画面 @returns 完了 */
async function openModes(page:Page):Promise<void>{await focusPage(application,page);const button=page.locator('#plan-tools [data-plan-tool=select]');await button.click({delay:600});await expect(page.getByRole('menu',{name:'選択モード'})).toBeVisible();}
/** 分割座標をクリックする。@param page 画面 @param x 列 @param y 行 @returns 完了 */
async function click(page:Page,x:number,y:number):Promise<void>{await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:x/4,y:y/4})});}
/** 選択構造をドラッグする。@param page 画面 @param a 始点 @param b 終点 @returns 完了 */
async function drag(page:Page,a:[number,number],b:[number,number]):Promise<void>{const box=(await page.locator('#map-canvas').boundingBox())!,start=await canvasPoint(page,{x:a[0]/4,y:a[1]/4}),end=await canvasPoint(page,{x:b[0]/4,y:b[1]/4});await page.mouse.move(box.x+start.x,box.y+start.y);await page.mouse.down();await page.mouse.move(box.x+end.x,box.y+end.y,{steps:5});await page.mouse.up();}
/** 構造の説明ダイアログを確認して操作を開始する。@param page 画面 @param operation 操作 @returns 完了 */
async function operation(page:Page,operation:'移動'|'コピー'|'削除'):Promise<void>{const dialog=page.getByRole('dialog');await expect(dialog).toContainText('地下・上層構造');await dialog.getByRole('combobox',{name:'操作',exact:true}).selectOption(operation);await dialog.getByRole('button',{name:'操作を開始',exact:true}).click();if(operation==='コピー')await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();}
/** 1階で建物名を登録する。@param page 画面 @returns 完了 */
async function registerBuilding(page:Page,x=10,y=10,name='本館'):Promise<void>{await mode(page);await click(page,x,y);const dialog=page.getByRole('dialog');await dialog.getByRole('combobox',{name:'操作',exact:true}).selectOption('登録');await dialog.getByRole('button',{name:'操作を開始',exact:true}).click();await dialog.getByRole('textbox',{name:'建物名',exact:true}).fill(name);await dialog.getByRole('button',{name:'確定',exact:true}).click();}

 /** 文書を読み込み間取りを開く。@param page 画面 @param doc 文書 @returns 完了 */
 async function open(page:import('@playwright/test').Page,doc:import('../../../src/models/map.ts').MapDocument):Promise<void>{await page.locator('#file').setInputFiles({name:'structure.smepkg',mimeType:'application/x-smepkg',buffer:encodeFixture(JSON.stringify(doc))});await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);await selectFacility(page,doc.facilities[0],doc.division);await enterFloorplan(page);}
 /** OSの別名保存で検証文書を取得する。@param page 画面 @returns 保存済み文書 */
 async function saved(page:import('@playwright/test').Page):Promise<import('../../../src/models/map.ts').MapDocument>{await application.evaluate(approveSave,path);const doc=await savedNativeDocument(application,path,'save-as');delete doc.viewport;return doc;}
 try{const page=await application.firstWindow();
 await open(page,structureDocument());await registerBuilding(page);const registered=await saved(page);expect(registered.facilities[0].floorplan!.buildings![0].name).toBe('本館');
 await application.evaluate(invokeMenu,'building-names');
 const initialLabel=registered.facilities[0].floorplan!.buildings![0].label;await page.keyboard.down('Meta');await drag(page,[initialLabel.x,initialLabel.y],[initialLabel.x+4,initialLabel.y+4]);await page.keyboard.up('Meta');const named=await saved(page);expect(named.facilities[0].floorplan!.buildings![0].label.x).toBeCloseTo(initialLabel.x+4);expect(named.facilities[0].floorplan!.buildings![0].needsReview).toBe(false);
 await page.getByRole('button',{name:'石敷き',exact:true}).click();await click(page,26,10);expect((await saved(page)).facilities[0].floorplan!.buildings![0].needsReview).toBe(true);
 await mode(page);await click(page,10,10);await operation(page,'削除');await expect(page.locator('#toast')).toContainText('範囲を更新');expect((await saved(page)).facilities[0].floorplan!.buildings).toHaveLength(1);
 await click(page,10,10);const dialog=page.getByRole('dialog');await dialog.getByRole('combobox',{name:'操作',exact:true}).selectOption('範囲を更新');await dialog.getByRole('button',{name:'操作を開始',exact:true}).click();await expect(dialog).toBeHidden();await expect(page.locator('#selection-info')).toContainText('1階の基準位置');await page.getByRole('button',{name:'この範囲で更新',exact:true}).click();const confirmed=await saved(page);expect(confirmed.facilities[0].floorplan!.buildings![0].needsReview).toBe(false);
 await page.screenshot({path:'test-results/building-overlay.png'});await open(page,confirmed);expect((await saved(page)).facilities[0].floorplan!.buildings).toEqual(confirmed.facilities[0].floorplan!.buildings);
 }finally{await application.evaluate(quitApp);await application.close();}
}
test('製品版で建物登録・名称位置調整・編集後削除禁止・範囲更新と保存',nativeBuildingReviewWorkflow);

/** OSメニューで建物名を表示し既存の建物操作を検証する。@param なし @returns 完了 */
async function nativeBuildingNameSelection():Promise<void>{
 const {structureDocument}=await import('../../helpers/structure.ts'),{canvasPoint}=await import('../../helpers/canvas.ts');
 const env:Record<string,string>={};for(const [name,value]of Object.entries(process.env))if(name!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[name]=value;
 const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env}),path=join(await mkdtemp(join(tmpdir(),'storymap-building-')),'building.smepkg');
/** 選択ツールを長押しして構造モードを選ぶ。@param page 画面 @returns 完了 */
async function mode(page:Page):Promise<void>{await openModes(page);await page.getByRole('menuitem',{name:'構造を選択',exact:true}).click();}
/** 選択モードのメニューを長押しで開く。@param page 画面 @returns 完了 */
async function openModes(page:Page):Promise<void>{await focusPage(application,page);const button=page.locator('#plan-tools [data-plan-tool=select]');await button.click({delay:600});await expect(page.getByRole('menu',{name:'選択モード'})).toBeVisible();}
/** 分割座標をクリックする。@param page 画面 @param x 列 @param y 行 @returns 完了 */
async function click(page:Page,x:number,y:number):Promise<void>{await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:x/4,y:y/4})});}
/** 選択構造をドラッグする。@param page 画面 @param a 始点 @param b 終点 @returns 完了 */
async function drag(page:Page,a:[number,number],b:[number,number]):Promise<void>{const box=(await page.locator('#map-canvas').boundingBox())!,start=await canvasPoint(page,{x:a[0]/4,y:a[1]/4}),end=await canvasPoint(page,{x:b[0]/4,y:b[1]/4});await page.mouse.move(box.x+start.x,box.y+start.y);await page.mouse.down();await page.mouse.move(box.x+end.x,box.y+end.y,{steps:5});await page.mouse.up();}
/** 構造の説明ダイアログを確認して操作を開始する。@param page 画面 @param operation 操作 @returns 完了 */
async function operation(page:Page,operation:'移動'|'コピー'|'削除'):Promise<void>{const dialog=page.getByRole('dialog');await expect(dialog).toContainText('地下・上層構造');await dialog.getByRole('combobox',{name:'操作',exact:true}).selectOption(operation);await dialog.getByRole('button',{name:'操作を開始',exact:true}).click();if(operation==='コピー')await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();}
/** 1階で建物名を登録する。@param page 画面 @returns 完了 */
async function registerBuilding(page:Page,x=10,y=10,name='本館'):Promise<void>{await mode(page);await click(page,x,y);const dialog=page.getByRole('dialog');await dialog.getByRole('combobox',{name:'操作',exact:true}).selectOption('登録');await dialog.getByRole('button',{name:'操作を開始',exact:true}).click();await dialog.getByRole('textbox',{name:'建物名',exact:true}).fill(name);await dialog.getByRole('button',{name:'確定',exact:true}).click();}

 /** 文書を読み込み間取りを開く。@param page 画面 @param doc 文書 @returns 完了 */
 async function open(page:import('@playwright/test').Page,doc:import('../../../src/models/map.ts').MapDocument):Promise<void>{await page.locator('#file').setInputFiles({name:'structure.smepkg',mimeType:'application/x-smepkg',buffer:encodeFixture(JSON.stringify(doc))});await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);await selectFacility(page,doc.facilities[0],doc.division);await enterFloorplan(page);}
 /** OSの別名保存で検証文書を取得する。@param page 画面 @returns 保存済み文書 */
 async function saved(page:import('@playwright/test').Page):Promise<import('../../../src/models/map.ts').MapDocument>{await application.evaluate(approveSave,path);const doc=await savedNativeDocument(application,path,'save-as');delete doc.viewport;return doc;}
 try{const page=await application.firstWindow();
 await open(page,structureDocument());await registerBuilding(page);const registered=await saved(page),building=registered.facilities[0].floorplan!.buildings![0];expect(building.fontSize).toBe(16);expect(building.label).toEqual({x:20,y:20});expect(building.anchor).toEqual({x:10,y:10});
 await page.locator('#plan-tools [data-plan-tool=select]').click();await application.evaluate(invokeMenu,'building-names');await click(page,building.label.x,building.label.y);await expect(page.locator('#selection-info')).toContainText('建物：本館');
 await page.getByRole('button',{name:'建物名・補足を変更',exact:true}).click();const dialog=page.getByRole('dialog');await dialog.getByRole('textbox',{name:'建物名',exact:true}).fill('新本館');await dialog.getByRole('textbox',{name:'補足',exact:true}).fill('建物の補足');await dialog.getByRole('button',{name:'確定',exact:true}).click();await expect(page.locator('#selection-info')).toContainText('新本館');
 await page.getByRole('button',{name:'文字サイズ · 16',exact:true}).click();await dialog.getByRole('spinbutton',{name:'文字サイズ（4〜72）',exact:true}).fill('24');await dialog.getByRole('button',{name:'確定',exact:true}).click();
 await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:building.label.x/4,y:building.label.y/4}),button:'right'});const menu=page.locator('#context');await expect(menu.getByRole('button',{name:'建物名・補足を変更',exact:true})).toBeVisible();await expect(menu.getByRole('button',{name:/ブラシ|削除|名称範囲を編集/})).toHaveCount(0);await expect(page.locator('#selection-info')).toContainText('建物：新本館（建物の補足）');
 await page.keyboard.press('Escape');await click(page,building.label.x,building.label.y);await page.keyboard.press('Delete');const savedDoc=await saved(page),current=savedDoc.facilities[0].floorplan!;expect(current.buildings![0].name).toBe('新本館');expect(current.buildings![0].fontSize).toBe(24);expect(current.buildings![0].needsReview).toBe(false);expect(current.floors).toEqual(registered.facilities[0].floorplan!.floors);expect(current.rooms).toEqual(registered.facilities[0].floorplan!.rooms);expect(current.objects).toEqual(registered.facilities[0].floorplan!.objects);
 await page.keyboard.down('Meta');await drag(page,[20,20],[24,24]);await page.keyboard.up('Meta');await page.getByRole('button',{name:'名前を中央へ戻す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan!.buildings![0].label).toEqual({x:20,y:20});
 }finally{await application.evaluate(quitApp);await application.close();}
}
test('製品版の建物名は16で中央配置・名称編集・専用右クリック・誤削除防止',nativeBuildingNameSelection);

/** パッケージ形式の別名保存先を指定する。@param electron Electron API @param path 保存先 @returns なし */
function approvePackageSave({ dialog }: typeof import('electron'), path: string): void {
  /** 保存形式を確認して選択結果を返す。@param args ダイアログ引数 @returns 保存先 */
  async function approved(...args: unknown[]): Promise<Electron.SaveDialogReturnValue> {
    const options = args.at(-1) as Electron.SaveDialogOptions;
    if (!options.defaultPath?.endsWith('.smepkg') || options.filters?.[0].extensions[0] !== 'smepkg') throw new Error('パッケージ形式の保存設定ではありません。');
    return { canceled: false, filePath: path };
  }
  dialog.showSaveDialog = approved;
}
/** 作品パッケージの最初の地域を検証用ストアとして開く。@param file 作品データ @returns 地域ストア */
async function workRegionStore(file: Blob): Promise<PackageStore> { const work = await WorkPackage.open(file); return work.regionStore(work.regions[0].id); }
/** 製品版でパッケージを編集し、保存・再読込・取消・別名保存を確認する。@param なし @returns 検証完了 */
async function nativePackageOpen(): Promise<void> {
  const doc = packageFixture(), facility = doc.facilities[0], directory = await mkdtemp(join(tmpdir(), 'smepkg-desktop-')), path = join(directory, 'test.smepkg');
  const original = encodeFixture(JSON.stringify(doc)); await writeFile(path, original);
  const originalStore = await workRegionStore(new Blob([new Uint8Array(original)])), ids = packageFloorplanIds(originalStore.region);
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow(); await page.locator('#file').setInputFiles(path);
    await expect(page.locator('#status')).toContainText('作品を読み込みました'); await enterRegionFromWorld(page); await expect(page.locator('#map-name')).toContainText(doc.name);
    await application.evaluate(rejectSaveDialog);
    await selectFacility(page, facility); await enterFloorplan(page); await expect(page.locator('#map-name')).toContainText(facility.name);
    await page.getByRole('button', { name: '敷地を塗る', exact: true }).click(); await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 1.5, y: 1.5 }) });
    await page.locator('[data-action=map-back]').click();

    await expect(page.locator('#map-tools')).toBeVisible(); await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('#status')).toHaveText('作品を読み込みました。');
    expect(await readFile(path)).toEqual(Buffer.from(original));
    await selectFacility(page, facility); await enterFloorplan(page); await expect(page.locator('#map-name')).toContainText(facility.name);
    await page.locator('[data-action=map-back]').click(); await expect(page.locator('#map-tools')).toBeVisible();
    await application.evaluate(invokeMenu, 'save'); await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
    const stored = await workRegionStore(new Blob([await readFile(path)])), saved = parseMapModel(JSON.stringify(joinPackage(await stored.allDocuments())));
    expect(packageFloorplanIds(stored.region)).toEqual(ids); expect(saved.facilities[0].floorplan!.site.length).toBeGreaterThan(facility.floorplan!.site.length); expect(saved.facilities[1].floorplan!.objects[0].name).toBe('棚');
    await selectFacility(page, facility); await enterFloorplan(page);
    await page.getByRole('button', { name: '敷地を塗る', exact: true }).click(); await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 3.5, y: 1.5 }) });
    const beforeFailure = await readFile(path); await application.evaluate(approvePackageSave, join(directory, 'missing', 'failure.smepkg')); await application.evaluate(invokeMenu, 'save-as');
    await expect(page.locator('#toast')).toContainText('ENOENT'); await expect(page.locator('#loading-dialog')).toBeHidden(); await expect(page.locator('#plan-tools')).toBeVisible(); await expect(page.locator('#undo')).toBeEnabled(); expect(await readFile(path)).toEqual(beforeFailure);
    await page.evaluate(/** 次回保存で保存先の選択を必要にする。@param なし @returns 完了 */ async () => { await window.desktop!.setProjectFile(null); }); await application.evaluate(cancelSave);
    await application.evaluate(invokeMenu, 'save-as'); await expect(page.locator('#loading-dialog')).toBeHidden(); await expect(page.locator('#plan-tools')).toBeVisible(); await expect(page.locator('#undo')).toBeEnabled();
    const copied = join(directory, 'copy.smepkg'); await application.evaluate(approvePackageSave, copied);
    await application.evaluate(invokeMenu, 'save-as'); await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
    await page.locator('[data-action=map-back]').click(); await expect(page.locator('#map-tools')).toBeVisible();
    await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
    const copyStore = await workRegionStore(new Blob([await readFile(copied)])); expect(packageFloorplanIds(copyStore.region)).toEqual(ids);
    const copyDoc = parseMapModel(JSON.stringify(joinPackage(await copyStore.allDocuments()))); expect(copyDoc.facilities[0].floorplan!.site.length).toBeGreaterThan(saved.facilities[0].floorplan!.site.length);
    const another = join(directory, 'save-as.smepkg'); await application.evaluate(approvePackageSave, another); await application.evaluate(invokeMenu, 'save-as');
    /** 別名保存したファイルの書き込み完了を待つ。@param なし @returns 完了したか */
    async function savedAsReady(): Promise<boolean> { try { await workRegionStore(new Blob([await readFile(another)])); return true; } catch { return false; } }
    await expect.poll(savedAsReady).toBe(true); await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
    const anotherStore = await workRegionStore(new Blob([await readFile(another)])); expect(packageFloorplanIds(anotherStore.region)).toEqual(ids);
    expect(parseMapModel(JSON.stringify(joinPackage(await anotherStore.allDocuments())))).toEqual(copyDoc);
    await page.locator('#file').setInputFiles(another); await expect(page.locator('#status')).toHaveText('作品を読み込みました。'); await enterRegionFromWorld(page); await selectFacility(page, doc.facilities[1]); await enterFloorplan(page); await expect(page.locator('#map-name')).toContainText('第二施設');
    await page.locator('[data-action=map-back]').click(); await expect(page.locator('#map-tools')).toBeVisible(); await selectFacility(page, doc.facilities[1]);
    await page.getByRole('button', { name: '選択した対象を削除', exact: true }).click(); await application.evaluate(rejectSaveDialog); await application.evaluate(invokeMenu, 'save');
    /** 保存済みファイルの間取り数を取得する。@param なし @returns 間取り数、処理中なら負数 */
    async function savedPlanCount(): Promise<number> { try { return packageFloorplanIds((await workRegionStore(new Blob([await readFile(another)]))).region).size; } catch { return -1; } }
    await expect.poll(savedPlanCount).toBe(1); await expect(page.locator('#loading-dialog')).toBeHidden();
    await application.evaluate(invokeMenu, 'undo');
    await expect(page.locator('#redo')).toBeEnabled();
    await application.evaluate(invokeMenu, 'save'); await expect.poll(savedPlanCount).toBe(2);
    const restoredStore = await workRegionStore(new Blob([await readFile(another)])), restored = parseMapModel(JSON.stringify(joinPackage(await restoredStore.allDocuments())));
    expect(restored.facilities[1].floorplan).toEqual(copyDoc.facilities[1].floorplan);
  } finally { await application.evaluate(quitApp); await application.close(); }
}
test('製品版でパッケージの保存・取消・アンロード後の再表示・別名保存を行う', nativePackageOpen);


test('UndoとRedoはワールドと地域をまたぎ保存時点に戻る', /** 作品内の操作順と画面遷移を検証する。@param なし @returns 完了 */ async () => {
  const directory = await mkdtemp(join(tmpdir(), 'storymap-history-desktop-')), path = join(directory, 'work.smepkg');
  const fixture = packageFixture(), facility = fixture.facilities[0];
  facility.floorplan!.upperFloors = [emptyFloor(facility.floorplan!, 2)];
  const original = Buffer.from(encodeFixture(JSON.stringify(fixture)));
  await writeFile(path, original);
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  env.TMPDIR = directory;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow();
    await page.locator('#file').setInputFiles(path);
    const canvas = page.getByLabel('ワールド表示キャンバス');
    await expect(canvas).toBeVisible();
    await page.locator('[data-world-tool=water]').click();
    await canvas.click({ position: { x: 120, y: 120 } });
    await page.locator('[data-world-tool=select]').click();
    await enterRegionFromWorld(page);
    await page.getByRole('button', { name: '水域', exact: true }).click();
    await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 1.5, y: 1.5 }) });
    await page.locator('#undo').click();
    await expect(page.locator('#map-tools')).toBeVisible();
    const undoAt = performance.now();
    await page.locator('#undo').click();
    await expect(canvas).toBeVisible();
    const undoMs = Math.round(performance.now() - undoAt);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('.world-modified')).toBeHidden();
    expect(await readFile(path)).toEqual(original);
    const root = join(directory, 'jp.yubird.storymapeditor-workspace');
    const [run] = await readdir(root);
    const runDirectory = join(root, run);
    const sessions = await readdir(runDirectory);
    let historyFile: string | undefined;
    for (const session of sessions) {
      if ((await readdir(join(runDirectory, session))).includes('world.json')) historyFile = join(runDirectory, session, 'history.json');
    }
    expect(historyFile).toBeDefined();
    await expect.poll(/** 2回のUndo後の履歴ファイルを確認する。@param なし @returns 履歴位置 */ async () => {
      const stored = JSON.parse(await readFile(historyFile!, 'utf8'));
      return JSON.parse(stored.content).cursor;
    }).toBe(0);
    if (process.env.STORYMAP_PHASE19_MEASURE === '1') {
      console.info('[Phase.19 履歴同期]', JSON.stringify({ undoMs, historyBytes: (await stat(historyFile!)).size }));
    }
    await page.locator('[data-world-command=redo]').click();
    await expect(canvas).toBeVisible();
    await expect(page.locator('.world-modified')).toBeVisible();
    await page.locator('[data-world-command=redo]').click();
    await expect(page.locator('#map-tools')).toBeVisible();
    await page.locator('.shell .header [data-action=save]').click();
    await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
    const saved = await WorkPackage.open(new Blob([await readFile(path)]));
    expect(saved.drawingBase().drawing.paint['5,5']).toBe('water');
    expect(Object.values((await saved.loadRegion(saved.regions[0].id)).document.paint)).toContain('water');
    await page.locator('#undo').click();
    await expect(page.locator('#map-name')).toContainText('•');
    await page.locator('#redo').click();
    await expect(page.locator('#map-name')).not.toContainText('•');
    await page.locator('#undo').click();
    await page.locator('#north').selectOption('right');
    await expect(page.locator('#redo')).toBeDisabled();
    await selectFacility(page, facility);
    await enterFloorplan(page);
    await page.getByRole('button', { name: '敷地を塗る', exact: true }).click();
    await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 1.5, y: 1.5 }) });
    await page.locator('[data-action=plan-level-2]').click();
    await expect(page.locator('#map-name')).toContainText('2階');
    await page.locator('#undo').click();
    await expect(page.locator('#map-name')).toContainText('1階');
    await page.locator('#redo').click();
    await page.locator('[data-action=map-back]').click();
    await expect(page.locator('#map-tools')).toBeVisible();
    await page.locator('[data-action=world-back]').click();
    await expect(canvas).toBeVisible();
    await page.locator('[data-world-tool=select]').click();
    await canvas.click({ position: { x: 72, y: 72 } });
    await page.locator('.world-info [data-world-command=delete]').click();
    await page.getByRole('dialog').getByRole('button', { name: '地域を削除', exact: true }).click();
    await page.locator('.world-header [data-world-command=save]').click();
    await page.getByRole('dialog').getByRole('button', { name: '削除して保存', exact: true }).click();
    await expect(page.locator('.world-status')).toHaveText('作品を保存しました。');
    expect((await WorkPackage.open(new Blob([await readFile(path)]))).regions).toHaveLength(0);
    await page.locator('[data-world-command=undo]').click();
    await enterRegionFromWorld(page);
    await selectFacility(page, facility);
    await enterFloorplan(page);
    await expect(page.locator('#map-name')).toContainText(facility.name);
    await page.locator('#redo').click();
    await expect(canvas).toBeVisible();
    await expect(page.locator('.world-modified')).toBeHidden();
  } finally {
    await application.evaluate(quitApp); await application.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('履歴上限を3件にしてワールドと施設削除をまたぐUndo・Redoを確認する', /** 実画面で上限と分岐後の保存結果を確認する。@param なし @returns 完了 */ async () => {
  const directory = await mkdtemp(join(tmpdir(), 'storymap-history-limit-')), path = join(directory, 'work.smepkg');
  const fixture = packageFixture(), facility = fixture.facilities[0];
  await writeFile(path, encodeFixture(JSON.stringify(fixture)));
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow();
    let patched = false;
    await page.route('**/assets/*.js', /** 読み込むアプリの履歴上限だけをテスト中に変更する。@param route 読み込み要求 @returns 完了 */ async route => {
      const asset = join('dist/assets', basename(new URL(route.request().url()).pathname));
      const source = extractFile('release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/Resources/app.asar', asset).toString('utf8');
      const changed = source.replace(/([,;])([A-Za-z_$][\w$]*)=40,([A-Za-z_$][\w$]*)=16777216,/,
        /** 件数制限を3へ差し替える。@param match 一致箇所 @param separator 区切り @param count 件数定数 @param bytes 容量定数 @returns 置換後 */ (match, separator: string, count: string, bytes: string) => {
          patched = true;
          return `${separator}${count}=3,${bytes}=16777216,`;
        });
      await route.fulfill({ contentType: 'text/javascript', body: changed });
    });
    await page.reload();
    expect(patched).toBe(true);
    await page.locator('#file').setInputFiles(path);
    const canvas = page.getByLabel('ワールド表示キャンバス');
    await expect(canvas).toBeVisible();
    await page.locator('[data-world-tool=water]').click();
    await canvas.click({ position: { x: 120, y: 120 } });
    await canvas.click({ position: { x: 136, y: 120 } });
    await page.locator('[data-world-tool=select]').click();
    await enterRegionFromWorld(page);
    await selectFacility(page, facility);
    await page.getByRole('button', { name: '選択した対象を削除', exact: true }).click();
    const dialog = page.getByRole('dialog');
    if (await dialog.isVisible()) await dialog.getByRole('button', { name: /削除/ }).last().click();
    await replayNativeHistory(application, page, 'undo');
    await selectFacility(page, facility);
    await replayNativeHistory(application, page, 'redo');
    await page.locator('#north').selectOption('right');
    await expect(page.locator('#redo')).toBeDisabled();
    await replayNativeHistory(application, page, 'undo');
    await expect(page.locator('#north')).toHaveValue('top');
    await replayNativeHistory(application, page, 'undo');
    await selectFacility(page, facility);
    await page.locator('#undo').click();
    await expect(canvas).toBeVisible();
    await expect(page.locator('[data-world-command=undo]')).toBeDisabled();
    await page.locator('[data-world-command=redo]').click();
    await expect(page.locator('[data-world-command=redo]')).toBeEnabled();
    await page.locator('[data-world-command=redo]').click();
    await expect(page.locator('#map-tools')).toBeVisible();
    await page.locator('#north').selectOption('left');
    await expect(page.locator('#redo')).toBeDisabled();
    const saved = await savedNativeDocument(application, path);
    expect(saved.north).toBe('left');
    expect(saved.facilities.map(/** 保存された施設名を取る。@param item 施設 @returns 名前 */ item => item.name)).not.toContain(facility.name);
    const work = await WorkPackage.open(new Blob([await readFile(path)]));
    expect(work.drawingBase().drawing.paint['5,5']).toBe('water');
    expect(work.drawingBase().drawing.paint['6,5']).toBe('water');
  } finally { await application.evaluate(quitApp); await application.close(); await rm(directory, { recursive: true, force: true }); }
});

test('地域から新規作品の作成を取り消し、編集を保存して作成する', /** 地域の編集保護と新規作成を確認する。@param なし @returns 完了 */ async () => {
  const directory = await mkdtemp(join(tmpdir(), 'storymap-new-region-')), path = join(directory, 'work.smepkg');
  await writeFile(path, encodeFixture(JSON.stringify(packageFixture())));
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow(); await page.locator('#file').setInputFiles(path); await enterRegionFromWorld(page);
    await page.locator('#north').selectOption('right');
    await page.locator('.header-actions [data-action=new]').click();
    const confirm = page.getByRole('dialog'); await confirm.getByRole('button', { name: 'キャンセル' }).click();
    await expect(page.locator('#north')).toHaveValue('right');
    await page.locator('.header-actions [data-action=new]').click();
    await confirm.getByLabel('現在の編集').selectOption('保存して作成');
    await confirm.getByRole('button', { name: '確定' }).click();
    await page.getByRole('dialog').getByLabel('作品名').fill('新しい作品');
    await page.getByRole('dialog').getByRole('button', { name: '作成' }).click();
    await expect(page.locator('.world-name')).toHaveText('新しい作品');
    const saved = await WorkPackage.open(new Blob([await readFile(path)]));
    expect((await saved.loadRegion(saved.regions[0].id)).document.north).toBe('right');
  } finally { await application.evaluate(quitApp); await application.close(); await rm(directory, { recursive: true, force: true }); }
});

test('共有色の削除は作品への明示保存で反映する', /** 作業状態の色削除と同一作品への保存を確認する。@param なし @returns 完了 */ async () => {
  const directory = await mkdtemp(join(tmpdir(), 'smepkg-desktop-palette-'));
  const path = join(directory, 'work.smepkg');
  const doc = packageFixture(), facility = doc.facilities[0];
  doc.palettes.map.push({ id: 'used', name: '使用色', color: '#123456' });
  facility.paletteId = 'used'; facility.fillColor = '#123456';
  const original = Buffer.from(encodeFixture(JSON.stringify(doc)));
  await writeFile(path, original);
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow();
    await page.locator('#file').setInputFiles(path);
    await enterRegionFromWorld(page);
    await page.getByRole('button', { name: 'カラーパレット', exact: true }).click();
    const palette = page.locator('.palette-editor');
    await palette.getByRole('button', { name: '使用色を削除', exact: true }).click();
    await page.getByRole('dialog').filter({ hasText: '使用中の色を削除' }).getByRole('button', { name: '削除', exact: true }).click();
    await palette.getByRole('button', { name: '確定', exact: true }).click();
    await expect(palette).toBeHidden();
    await expect(page.locator('#undo')).toBeEnabled();
    expect(await readFile(path)).toEqual(original);
    await page.locator('[data-action=world-back]').click();

    await page.locator('.world-header [data-world-command=save]').click();
    await expect(page.locator('.world-status')).toHaveText('作品を保存しました。');
    const saved = packageMapDocument(await workRegionStore(new Blob([await readFile(path)])));
    expect(saved.palettes.map).toEqual([doc.palettes.map[0]]);
    expect(saved.facilities[0].paletteId).toBe(doc.palettes.map[0].id);
  } finally { await application.evaluate(quitApp); await application.close(); }
});

test('共有の間取り色を削除して保存しても他地域の参照をUndoで戻せる', /** 複数地域と未展開間取りの共有色を保存往復で確認する。@param なし @returns 完了 */ async () => {
  const directory = await mkdtemp(join(tmpdir(), 'smepkg-palette-history-')), path = join(directory, 'work.smepkg');
  const doc = packageFixture(), work = await WorkPackage.open(new Blob([new Uint8Array(encodeFixture(JSON.stringify(doc)))]));
  const firstId = work.regions[0].id, secondId = crypto.randomUUID(), world = work.drawingBase();
  world.regions.push({ id: secondId, position: { X: 4, Y: 4, SX: 0, SY: 0 } });
  doc.name = '第二地域';
  const original = Buffer.from(await (await work.encodeRegion(secondId, doc, new Map(), new Map(), await work.thumbnailBytes(firstId), new Date().toISOString(), world)).arrayBuffer());
  await writeFile(path, original);
  const env: Record<string, string> = { TMPDIR: directory };
  for (const [key, value] of Object.entries(process.env)) if (key !== 'TMPDIR' && key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow();
    await page.locator('#file').setInputFiles(path);
    const canvas = page.getByLabel('ワールド表示キャンバス');
    await canvas.click({ position: { x: 104, y: 104 } });
    const enter = page.getByRole('button', { name: '地域を編集', exact: true });
    await expect(enter).toBeEnabled();
    await enter.click();
    await expect(page.locator('#map-name')).toContainText('第二地域');
    await page.locator('#north').selectOption('right');
    await page.locator('[data-action=world-back]').click();
    await enterRegionFromWorld(page);
    await selectFacility(page, doc.facilities[0]);
    await enterFloorplan(page);
    await page.getByRole('button', { name: 'カラーパレット', exact: true }).click();
    const palette = page.locator('.palette-editor');
    await palette.getByRole('button', { name: '試験色を削除', exact: true }).click();
    await page.getByRole('dialog').filter({ hasText: '使用中の色を削除' }).getByRole('button', { name: '削除', exact: true }).click();
    await palette.getByRole('button', { name: '確定', exact: true }).click();
    await expect(page.locator('#undo')).toBeEnabled();
    expect(await readFile(path)).toEqual(original);
    const save = page.locator('.shell .header [data-action=save]');
    /** 保存前のファイルが更新され、画面が編集に戻るまで待つ。@param なし @returns 完了 */
    async function saveAndWait(): Promise<void> {
      const previous = (await stat(path, { bigint: true })).mtimeNs;
      await save.click();
      await expect.poll(/** 保存先ファイルの更新時刻を取得する。@param なし @returns 更新時刻 */ async () => (await stat(path, { bigint: true })).mtimeNs).not.toBe(previous);
      await expect(page.locator('#loading-dialog')).toBeHidden();
      await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
    }
    await saveAndWait();
    const removed = await WorkPackage.open(new Blob([await readFile(path)]));
    expect(await removed.paletteUsages('floorplan', 'custom')).toEqual([]);
    await page.locator('#undo').click();
    await expect(page.locator('#loading-dialog')).toBeVisible();
    await expect(page.locator('#loading-detail')).toHaveText('パレットの使用箇所を更新しています');
    await expect(palette).toBeVisible();
    await palette.getByRole('button', { name: 'キャンセル', exact: true }).click();
    await saveAndWait();
    const restored = await WorkPackage.open(new Blob([await readFile(path)]));
    expect(await restored.paletteUsages('floorplan', 'custom')).toEqual(await workPaletteUsages());
    expect((await restored.loadRegion(secondId)).document.north).toBe('right');
    await page.locator('#redo').click();
    await expect(page.locator('#loading-dialog')).toBeVisible();
    await expect(page.locator('#loading-detail')).toHaveText('パレットの使用箇所を更新しています');
    await expect(palette).toBeVisible();
    await palette.getByRole('button', { name: 'キャンセル', exact: true }).click();
    await saveAndWait();
    expect(await (await WorkPackage.open(new Blob([await readFile(path)]))).paletteUsages('floorplan', 'custom')).toEqual([]);

    await page.locator('[data-action=world-back]').click();
    await canvas.click({ position: { x: 104, y: 104 } });
    await expect(enter).toBeEnabled();
    await enter.click();
    await expect(page.locator('#map-name')).toContainText('第二地域');
    await expect(page.locator('#north')).toHaveValue('right');
    const savedBytes = await readFile(path);
    await application.evaluate(/** 他地域の色参照を書き込む段階だけ容量不足にする。@param electron Electron API @param name 地域名 @returns なし */ ({ app }, name) => {
      const fileSystem = process.getBuiltinModule('node:fs/promises')!;
      const { syncBuiltinESMExports } = process.getBuiltinModule('node:module')!;
      const original = fileSystem.writeFile;
      fileSystem.writeFile = /** 該当する作業領域の書き込みを一度だけ失敗させる。@param file 書き込み先 @param data 書き込み内容 @param options 保存設定 @returns 完了 */ async (file, data, options) => {
        if (typeof file === 'string' && file.startsWith(app.getPath('temp')) && file.includes('/pending-') && typeof data === 'string') {
          if (JSON.parse(JSON.parse(data).content).name === name) {
            fileSystem.writeFile = original;
            syncBuiltinESMExports();
            throw Object.assign(new Error('ENOSPC: 色参照の作業ファイルへの書き込みに失敗'), { code: 'ENOSPC' });
          }
        }
        return original(file, data, options);
      };
      syncBuiltinESMExports();
    }, '第二地域');
    await page.locator('#undo').click();
    await expect(page.locator('#toast')).toContainText('ENOSPC: 色参照の作業ファイルへの書き込みに失敗');
    await expect(page.locator('#map-name')).toContainText('第二地域');
    await expect(page.locator('#north')).toHaveValue('right');
    await expect(page.locator('#undo')).toBeEnabled();
    await expect(page.locator('#redo')).toBeDisabled();
    await expect(palette).toBeHidden();
    expect(await readFile(path)).toEqual(savedBytes);
    await page.locator('#undo').click();
    await expect(palette).toBeVisible();
    await expect(page.locator('#map-name')).toContainText(doc.facilities[0].name);
    await palette.getByRole('button', { name: 'キャンセル', exact: true }).click();
    await saveAndWait();
    const retried = await WorkPackage.open(new Blob([await readFile(path)]));
    expect(await retried.paletteUsages('floorplan', 'custom')).toEqual(await workPaletteUsages());
    expect((await retried.loadRegion(secondId)).document.north).toBe('right');
  } finally {
    await application.evaluate(quitApp); await application.close();
    await rm(directory, { recursive: true, force: true });
  }

  /** 削除前の両地域の参照一覧を得る。@param なし @returns 色の使用箇所 */
  async function workPaletteUsages(): Promise<string[]> {
    return (await WorkPackage.open(new Blob([original]))).paletteUsages('floorplan', 'custom');
  }
});

/** 固定テスト用セーブを製品版Workerで検証し、全施設の間取りと復帰を確認する。@param なし @returns 検証完了 */
async function nativeReferencePackage(): Promise<void> {
  test.setTimeout(120000);
  const path = OKAYAMA_FIXTURE, before = await readFile(path);
  const work = await WorkPackage.open(new Blob([before])), regionId = work.regions[0].id, store = await work.regionStore(regionId), doc = packageMapDocument(store);
  expect(doc.tunnels).toEqual(expect.arrayContaining([expect.objectContaining({kind:'road',name:'古京隧道',subtitle:'補足テキスト',writing:'vertical'}),expect.objectContaining({kind:'track',name:'軌道隧道',subtitle:'補足'})]));
  const referenceFacility=doc.facilities.find(/** 隧道を持つ施設を探す。@param facility 施設 @returns 一致するか */facility=>facility.name==='備前神通意学舎');
  expect(referenceFacility).toBeDefined();
  const referenceFloor=await loadPackageFloorplan(doc,referenceFacility!,store);
  expect(referenceFloor.tunnels).toEqual(expect.arrayContaining([expect.objectContaining({kind:'road',name:'敷地内隧道'})]));
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const temporary = await mkdtemp(join(tmpdir(), 'storymap-reference-workspace-'));
  env.TMPDIR = temporary;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow();
    const started = performance.now();
    await page.locator('#file').setInputFiles(path);
    await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
    const worldAt = performance.now();
    await expect(page.locator('#status')).toHaveText('作品を読み込みました。');
    const canvas = (await page.getByLabel('ワールド表示キャンバス').boundingBox())!; await page.mouse.click(canvas.x + 32 + 2.5 * 16, canvas.y + 32 + 2.5 * 16);
    await expect(page.locator('.world-selection')).not.toContainText('地域を検証中', { timeout: 30000 }); await expect(page.locator('.world-selection')).not.toContainText('検証失敗');
    await expect(page.getByRole('button', { name: '地域を編集', exact: true })).toBeEnabled({ timeout: 30000 }); const readyAt = performance.now();
    await page.getByRole('button', { name: '地域を編集', exact: true }).click();
    await expect(page.locator('#map-tools')).toBeVisible({ timeout: 30000 });
    const regionAt = performance.now();
    const root = join(temporary, 'jp.yubird.storymapeditor-workspace');
    const [run] = await readdir(root), runDirectory = join(root, run);
    let working: string | undefined;
    for (const session of await readdir(runDirectory)) {
      const candidate = join(runDirectory, session);
      if ((await readdir(candidate)).includes(`floorplan-${referenceFacility!.floorplanId}.json`)) working = candidate;
    }
    expect(working).toBeDefined();
    const savedRegion = JSON.parse(await readFile(join(working!, `region-${regionId}.json`), 'utf8'));
    expect(savedRegion.generation).toBe(1);
    expect(JSON.parse(savedRegion.content)).toEqual(JSON.parse(JSON.stringify(doc)));
    const savedPlan = JSON.parse(await readFile(join(working!, `floorplan-${referenceFacility!.floorplanId}.json`), 'utf8'));
    expect(savedPlan.generation).toBe(1);
    expect(JSON.parse(savedPlan.content)).toEqual(JSON.parse(JSON.stringify(referenceFloor)));
    await page.getByRole('button', { name: '全体表示', exact: true }).click();
    // 最大倍率は厳密に3。丸めた表示倍率で小さな施設を取り違えない。
    for (let count = 0; count < 20; count++) await page.getByRole('button', { name: '拡大', exact: true }).click();
    await expect(page.locator('#zoom')).toHaveText('300%');
    let visited = 0;
    const floorplanTimes: number[] = [];
    for (const facility of doc.facilities) if (facility.floorplanId) {
      await selectFacility(page, facility, doc.division);
      await expect(page.locator('#selection-info')).toContainText(facility.name);
      await expect(page.locator('#selection-actions [data-action=floorplan]')).toBeEnabled({ timeout: 20000 });
      const floorplanAt = performance.now();
      await enterFloorplan(page); await expect(page.locator('#map-name')).toContainText(facility.name);
      floorplanTimes.push(Math.round(performance.now() - floorplanAt));
      await page.locator('[data-action=map-back]').click(); await expect(page.locator('#map-tools')).toBeVisible(); visited++;
    }
    if (process.env.STORYMAP_PHASE19_MEASURE === '1') {
      let bytes = 0;
      for (const filename of await readdir(working!)) bytes += (await stat(join(working!, filename))).size;
      const memory = await application.evaluate(/** Electronのプロセス別メモリを読む。@param electron Electron API @returns プロセス別メモリ */ ({ app }) => app.getAppMetrics());
      console.info('[Phase.19 Step 2]', JSON.stringify({ worldMs: Math.round(worldAt - started), readyMs: Math.round(readyAt - worldAt), regionMs: Math.round(regionAt - readyAt), floorplanMs: floorplanTimes, bytes, memory }));
    }
    expect(visited).toBe(2); await expect(page.locator('.plan-validation')).toHaveCount(0);
    const savedPath=join(await mkdtemp(join(tmpdir(),'storymap-reference-')),'okayama.smepkg');
    await focusPage(application,page); await application.evaluate(approveSave,savedPath); await savedNativeDocument(application,savedPath,'save-as');
    const savedWork=await WorkPackage.open(new Blob([await readFile(savedPath)])), saved=await savedWork.regionStore(regionId);
    const savedFiles=await savedWork.copyFiles(), manifest=JSON.parse(new TextDecoder().decode(savedFiles.get('manifest.json')));
    expect(manifest.fileInfo.format).toEqual({formatVersion:7,subsetVersion:0});
    expect(packageMapDocument(saved).tunnels).toEqual(doc.tunnels);
    for(const facility of doc.facilities)if(facility.floorplanId)expect(await saved.floorplanBytes(facility.floorplanId)).toEqual(await store.floorplanBytes(facility.floorplanId));
    await page.locator('[data-action=world-back]').click();
    const worldCanvas = page.getByLabel('ワールド表示キャンバス');
    await expect(worldCanvas).toBeVisible();
    const worldBox = (await worldCanvas.boundingBox())!;
    await page.mouse.click(worldBox.x + 32 + 2.5 * 16, worldBox.y + 32 + 2.5 * 16);
    const removeRegion = page.locator('.world-info [data-world-command=delete]');
    await expect(removeRegion).toBeEnabled();
    await removeRegion.click();
    await page.getByRole('dialog').getByRole('button', { name: '地域を削除', exact: true }).click();
    await expect(removeRegion).toBeDisabled();
    const restoreAt = performance.now();
    await page.locator('[data-world-command=undo]').click();
    await expect(page.locator('[data-world-command=redo]')).toBeEnabled();
    const restoreMs = Math.round(performance.now() - restoreAt);
    const regionButton = page.getByRole('button', { name: '地域を編集', exact: true });
    await page.mouse.click(worldBox.x + 32 + 2.5 * 16, worldBox.y + 32 + 2.5 * 16);
    await expect(regionButton).toBeEnabled();
    await regionButton.click();
    await expect(page.locator('#map-tools')).toBeVisible({ timeout: 30000 });
    const reenteredMs = Math.round(performance.now() - restoreAt);
    if (process.env.STORYMAP_PHASE19_MEASURE === '1') console.info('[Phase.19 地域削除のUndo]', JSON.stringify({ restoreMs, reenteredMs }));
    expect(await readFile(path)).toEqual(before);
  } finally {
    await application.evaluate(quitApp); await application.close();
    await rm(temporary, { recursive: true, force: true });
  }
}
test('製品版Workerで固定セーブの岡山城下を検証し全間取りへの入退場と別名保存を行う', nativeReferencePackage);

/** アクティブウィンドウの閲覧用メニュー状態を読む。@param electron Electron API @returns 操作状態 */
function viewerMenu({Menu}:typeof import('electron')):Record<string,boolean>{const menu=Menu.getApplicationMenu()!;const result:Record<string,boolean>={};for(const id of ['new','open','save','save-as','undo','redo','copy','paste','cut','select-all'])result[id]=!!menu.getMenuItemById(id)?.enabled;return result;}
/** 指定した種類のネイティブウィンドウへフォーカスする。@param electron Electron API @param viewer 閲覧側か @returns なし */
function focusView({BrowserWindow}:typeof import('electron'),viewer:boolean):void{const window=BrowserWindow.getAllWindows().find(/** URLから画面種類を照合する。@param item ウィンドウ @returns 一致か */item=>item.webContents.getURL().includes('view=readonly')===viewer);if(!window)throw new Error('対象ウィンドウがありません');window.show();window.focus();}
/** 編集ウィンドウと閲覧ウィンドウの独立性と編集禁止を確認する。@param なし @returns 完了 */
async function readOnlyWindow():Promise<void>{
 const env:Record<string,string>={};for(const [key,value] of Object.entries(process.env))if(key!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[key]=value;
 const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
 try{
  const editor=await application.firstWindow(),doc=createDocument(32,32),facility=addFacility(doc,4,4);facility.floorplan=createFloorplan(doc,facility,false);facility.floorplan.entrances=[];addFacility(doc,10,10);for(let x=24;x<=36;x++)doc.paint[`${x},24`]='road';
  await editor.locator('#file').setInputFiles({name:'editor.smepkg',mimeType:'application/x-smepkg',buffer:encodeFixture(JSON.stringify(doc))});await expect(editor.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(editor);
  const waiting=application.waitForEvent('window');await application.evaluate(invokeMenu,'new-viewer');const viewer=await waiting;await viewer.waitForLoadState('domcontentloaded');await expect(viewer.locator('body')).toHaveClass(/read-only/);
  const workspace=(await viewer.locator('.workspace').boundingBox())!,empty=(await viewer.locator('#empty-map').boundingBox())!,heading=(await viewer.locator('#empty-map h2').boundingBox())!,openButton=(await viewer.locator('#empty-map [data-action=open]').boundingBox())!;
  expect(Math.abs(empty.x-workspace.x)).toBeLessThanOrEqual(1);expect(Math.abs(empty.width-workspace.width)).toBeLessThanOrEqual(1);expect(Math.abs(heading.x+heading.width/2-(workspace.x+workspace.width/2))).toBeLessThanOrEqual(1);expect(Math.abs(openButton.x+openButton.width/2-(workspace.x+workspace.width/2))).toBeLessThanOrEqual(1);
  await viewer.locator('#file').setInputFiles({name:'viewer.smepkg',mimeType:'application/x-smepkg',buffer:encodeFixture(JSON.stringify(doc))});await expect(viewer.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(viewer,true);
  const palette=(await viewer.locator('.workspace > .sidebar:not(.inspector)').boundingBox())!,viewCanvas=(await viewer.locator('#map-canvas').boundingBox())!;expect(palette.x).toBeGreaterThanOrEqual(viewCanvas.x+CANVAS_METRICS.rulerPx);expect(palette.y).toBeGreaterThanOrEqual(viewCanvas.y+CANVAS_METRICS.rulerPx);
  await expect(viewer.getByRole('button',{name:'選択',exact:true})).toBeVisible();await expect(viewer.getByRole('button',{name:'計測',exact:true})).toBeVisible();await expect(viewer.getByRole('button',{name:'ルート探索',exact:true})).toBeVisible();await expect(viewer.getByRole('button',{name:'消しゴム',exact:true})).toBeHidden();
  await expect.poll(async()=>application.evaluate(viewerMenu)).toMatchObject({new:false,open:true,save:false,'save-as':false,undo:false,redo:false,copy:false,paste:false,cut:false,'select-all':false});
  await viewer.getByRole('button',{name:'ルート探索',exact:true}).click();await viewer.locator('#map-canvas').click({position:await canvasPoint(viewer,{x:6.125,y:6.125})});await viewer.locator('#map-canvas').click({position:await canvasPoint(viewer,{x:8.875,y:6.125})});await expect(viewer.locator('#selection-info')).toContainText('行程');
  await viewer.getByRole('button',{name:'計測',exact:true}).click();const measureCanvas=viewer.locator('#map-canvas'),box=(await measureCanvas.boundingBox())!,a=await canvasPoint(viewer,{x:6,y:7}),b=await canvasPoint(viewer,{x:8,y:7});await viewer.mouse.move(box.x+a.x,box.y+a.y);await viewer.mouse.down();await viewer.mouse.move(box.x+b.x,box.y+b.y);await viewer.mouse.up();await expect(viewer.getByRole('button',{name:'計測',exact:true})).toHaveClass(/active/);
  await viewer.getByRole('button',{name:'選択',exact:true}).click();
  await viewer.locator('#map-canvas').click({position:await canvasPoint(viewer,{x:10.5,y:10.5})});await expect(viewer.getByRole('button',{name:'間取りなし',exact:true})).toBeDisabled();
  const canvas=viewer.locator('#map-canvas'),p=await canvasPoint(viewer,{x:4.5,y:4.5});await canvas.click({position:p});await expect(viewer.getByRole('button',{name:'間取りを閲覧',exact:true})).toBeVisible();
  await viewer.keyboard.press('Delete');await viewer.keyboard.press('Meta+c');await viewer.keyboard.press('Meta+v');await expect(viewer.locator('#undo')).toBeDisabled();
  await viewer.getByRole('button',{name:'間取りを閲覧',exact:true}).click();await expect(viewer.locator('#map-name')).toContainText('1階');await expect(viewer.getByRole('button',{name:'計測',exact:true})).toBeVisible();await expect(viewer.getByRole('button',{name:'壁を描く',exact:true})).toBeHidden();
  await viewer.locator('[data-action=map-back]').click();await expect(viewer.locator('#map-name')).not.toContainText('1階');await expect(editor.locator('#map-name')).not.toContainText('1階');
  await application.evaluate(focusView,false);await expect.poll(async()=>application.evaluate(viewerMenu)).toMatchObject({new:true,open:true,save:true});await editor.locator('#north').selectOption('right');await expect(viewer.locator('#north')).toHaveValue('top');await application.evaluate(focusView,true);await expect.poll(async()=>application.evaluate(viewerMenu)).toMatchObject({new:false,save:false});
  await viewer.close();await expect(editor.locator('#map-canvas')).toBeVisible();
 }finally{await application.evaluate(quitApp);await application.close();}
}
test('閲覧専用ウィンドウは独立して開き編集操作を禁止する',readOnlyWindow);

/** 指定した操作でファイル選択を開き、テスト用パッケージを渡す。@param page 画面 @param target 操作ボタン @param doc 文書 @returns 完了 */
async function chooseDocument(application:ElectronApplication,target:import('@playwright/test').Locator,doc:import('../../../src/models/map.ts').MapDocument):Promise<void>{const directory=await mkdtemp(join(tmpdir(),'storymap-choose-')),path=join(directory,'mode.smepkg');await writeFile(path,encodeFixture(JSON.stringify(doc)));await application.evaluate(approveOpen,path);await target.click();}
/** 親ウィンドウで閲覧・編集を切り替え、取消や未保存編集を保護する。@param なし @returns 完了 */
async function mainReadOnlyWorkflow():Promise<void>{
 const env:Record<string,string>={};for(const [key,value] of Object.entries(process.env))if(key!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[key]=value;
 const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
 try{
  const page=await application.firstWindow(),doc=createDocument(32,32);doc.name='閲覧用';const empty=page.locator('#empty-map'),directory=await mkdtemp(join(tmpdir(),'storymap-open-')),validPath=join(directory,'mode.smepkg'),invalidPath=join(directory,'broken.smepkg');await writeFile(validPath,encodeFixture(JSON.stringify(doc)));await writeFile(invalidPath,'invalid');
  for(const name of ['新規作成','作品を開く','作品を閲覧専用で開く'])await expect(empty.getByRole('button',{name,exact:true})).toBeVisible();
  await expect(empty.getByRole('button',{name:'作品を開く',exact:true})).toBeEnabled();
  for(const id of ['new','open','open-readonly'])await expect(page.locator(`.header-actions [data-action="${id}"]`)).toBeVisible();
  await chooseDocument(application,empty.getByRole('button',{name:'作品を閲覧専用で開く',exact:true}),doc);await expect(page.locator('body')).toHaveClass(/read-only/);await enterRegionFromWorld(page,true);await expect(page.locator('#map-name')).toContainText('閲覧用');
  await expect.poll(async()=>application.evaluate(viewerMenu)).toMatchObject({new:true,open:true,save:false,undo:false,copy:false,paste:false});
  await page.keyboard.press('Meta+s');await expect(page.locator('#undo')).toBeDisabled();
  await expect.poll(async()=>page.evaluate(async()=>{try{await window.desktop!.saveFile('','test.smepkg','smepkg','save');return false;}catch{return true;}})).toBe(true);
  await application.evaluate(approveOpen,validPath);await application.evaluate(invokeMenu,'open');await expect(page.locator('body')).not.toHaveClass(/read-only/);await enterRegionFromWorld(page);await expect.poll(async()=>application.evaluate(viewerMenu)).toMatchObject({new:true,save:true});
  await page.locator('#north').selectOption('right');await expect(page.locator('#map-name')).toContainText('•');
  await application.evaluate(approveOpen,invalidPath);await application.evaluate(invokeMenu,'open-readonly');await expect(page.locator('#toast')).toContainText('不正');await expect(page.locator('body')).not.toHaveClass(/read-only/);await expect(page.locator('#north')).toHaveValue('right');
  await chooseDocument(application,page.locator('.header-actions [data-action=open-readonly]'),doc);await expect(page.getByRole('dialog')).toContainText('保存していない編集があります');await page.keyboard.press('Escape');await expect(page.locator('body')).not.toHaveClass(/read-only/);await expect(page.locator('#north')).toHaveValue('right');await expect(page.locator('#map-name')).toContainText('•');
  await application.evaluate(approveOpen,validPath);await application.evaluate(invokeMenu,'open-readonly');await page.getByRole('dialog').getByRole('combobox',{name:'現在の編集'}).selectOption('破棄して開く');await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();await expect(page.locator('body')).toHaveClass(/read-only/);await enterRegionFromWorld(page,true);await expect(page.locator('#north')).toHaveValue('top');
  await page.locator('[data-action=world-back]').click();await page.locator('.world-header [data-world-command=new]').click();await expect(page.getByRole('dialog')).toBeVisible();await page.keyboard.press('Escape');await expect(page.locator('body')).toHaveClass(/read-only/);
  await page.locator('#empty-map [data-action=new]').click();await page.getByRole('dialog').getByLabel('作品名').fill('新しい作品');await page.getByRole('dialog').getByRole('button',{name:'作成',exact:true}).click();await expect(page.locator('body')).not.toHaveClass(/read-only/);await expect.poll(async()=>application.evaluate(viewerMenu)).toMatchObject({save:true});
 }finally{await application.evaluate(quitApp);await application.close();}
}
test('親ウィンドウで閲覧・編集を切り替え未保存編集を保護する',mainReadOnlyWorkflow);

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
test('Finder指定で固定セーブを開き地域と間取りを表示する', /** 実データ由来の作品をFinder指定で読み込む。@param なし @returns 完了 */ async () => {
  test.setTimeout(120000);
  const before = await readFile(OKAYAMA_FIXTURE), work = await WorkPackage.open(new Blob([before])), region = await work.loadRegion(work.regions[0].id);
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow(); await application.evaluate(sendExternalFiles, [OKAYAMA_FIXTURE]); await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
    await enterRegionFromWorld(page); await expect(page.locator('#map-name')).toContainText(region.document.name);
    const facility = region.document.facilities.find(/** 間取りのある施設を選ぶ。@param item 施設 @returns 間取りがあるか */ item => !!item.floorplanId); expect(facility).toBeDefined();
    await page.getByRole('button', { name: '全体表示', exact: true }).click(); for (let count = 0; count < 20; count++) await page.getByRole('button', { name: '拡大', exact: true }).click();
    await selectFacility(page, facility!, region.document.division); await enterFloorplan(page); await expect(page.locator('#map-name')).toContainText(facility!.name);
    expect(await readFile(OKAYAMA_FIXTURE)).toEqual(before);
  } finally { await application.evaluate(quitApp); await application.close(); }
});
test('ワールドの未保存編集をFinderからの切替時に取消または保存できる', /** 別作品を開く前の取消と保存先の保持を検証する。@param なし @returns 完了 */ async () => {
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const directory = await mkdtemp(join(tmpdir(), 'storymap-finder-world-')), original = join(directory, 'original.smepkg'), next = join(directory, 'next.smepkg'), broken = join(directory, 'broken.smepkg');
  const initial = await WorkPackage.open(new Blob([new Uint8Array(encodeFixture(JSON.stringify(createDocument())))])), files = await initial.copyFiles(), world = JSON.parse(new TextDecoder().decode(files.get('world.json')));
  await writeFile(original, new Uint8Array(await (await createPackageZip(files)).arrayBuffer())); world.worldInfo.name = '切替先'; files.set('world.json', new TextEncoder().encode(JSON.stringify(world))); await writeFile(next, new Uint8Array(await (await createPackageZip(files)).arrayBuffer())); await writeFile(broken, 'invalid');
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow(); await application.evaluate(sendExternalFiles, [original]); await expect(page.locator('.world-name')).toHaveText('試験ワールド');
    await page.getByRole('button', { name: '森林・林', exact: true }).click(); await page.getByLabel('ワールド表示キャンバス').click({ position: { x: 160, y: 160 } });
    await application.evaluate(sendExternalFiles, [broken]); await expect(page.locator('.world-status')).toContainText('不正'); await expect(page.locator('.world-name')).toHaveText('試験ワールド');
    await application.evaluate(sendExternalFiles, [next]); const dialog = page.getByRole('dialog'); await expect(dialog).toContainText('保存していない編集があります'); await page.keyboard.press('Escape'); await expect(page.locator('.world-name')).toHaveText('試験ワールド');
    await application.evaluate(rejectSaveDialog); await application.evaluate(sendExternalFiles, [next]); await dialog.getByLabel('現在の編集').selectOption('保存して開く'); await dialog.getByRole('button', { name: '確定', exact: true }).click(); await expect(page.locator('.world-name')).toHaveText('切替先');
    const saved = await WorkPackage.open(new Blob([await readFile(original)])); expect(Object.values(saved.drawingBase().drawing.paint)).toContain('forest');
  } finally { await application.evaluate(quitApp); await application.close(); }
});
test('間取りの未保存編集をFinderからの切替時に取消または保存できる', /** 間取りの変更と作品の切替を検証する。@param なし @returns 完了 */ async () => {
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const directory = await mkdtemp(join(tmpdir(), 'storymap-finder-plan-')), original = join(directory, 'original.smepkg'), next = join(directory, 'next.smepkg');
  const doc = createDocument(), facility = addFacility(doc, 2, 2); facility.floorplan = createFloorplan(doc, facility, true); facility.floorplan.entrances = [];
  const bytes = encodeFixture(JSON.stringify(doc)), initial = await WorkPackage.open(new Blob([new Uint8Array(bytes)])), files = await initial.copyFiles(), world = JSON.parse(new TextDecoder().decode(files.get('world.json')));
  await writeFile(original, bytes); world.worldInfo.name = '切替先'; files.set('world.json', new TextEncoder().encode(JSON.stringify(world))); await writeFile(next, new Uint8Array(await (await createPackageZip(files)).arrayBuffer()));
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow(); await application.evaluate(sendExternalFiles, [original]); await enterRegionFromWorld(page); await selectFacility(page, facility, doc.division); await enterFloorplan(page);
    await page.getByRole('button', { name: '板張り', exact: true }).click(); await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 1.125, y: 1.125 }) }); await expect(page.locator('#map-name')).toContainText('•');
    await application.evaluate(sendExternalFiles, [next]); const dialog = page.getByRole('dialog'); await expect(dialog).toContainText('保存していない編集があります'); await page.keyboard.press('Escape'); await expect(page.locator('#plan-tools')).toBeVisible(); await expect(page.locator('#map-name')).toContainText('•');
    await application.evaluate(rejectSaveDialog); await application.evaluate(sendExternalFiles, [next]); await dialog.getByLabel('現在の編集').selectOption('保存して開く'); await dialog.getByRole('button', { name: '確定', exact: true }).click(); await expect(page.locator('.world-name')).toHaveText('切替先');
    const saved = JSON.parse(decodeFixture(await readFile(original)).toString()); expect(Object.values(saved.facilities[0].floorplan.floors)).toContain('wood');
  } finally { await application.evaluate(quitApp); await application.close(); }
});
/** Finderからの読込・未保存保護・保存先を検証する。@param なし @returns 完了 */
async function externalOpenWorkflow():Promise<void> {
  const env:Record<string,string>={}; for(const [key,value] of Object.entries(process.env)) if(key!=='ELECTRON_RUN_AS_NODE'&&value!==undefined) env[key]=value;
  const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
  try {
    const page=await application.firstWindow(), directory=await mkdtemp(join(tmpdir(),'storymap-finder-')), path=join(directory,'finder.smepkg'), broken=join(directory,'broken.smepkg');
    const doc=createDocument(32,32); doc.name='Finder文書'; await writeFile(path,encodeFixture(JSON.stringify(doc))); await writeFile(broken,'invalid');
    await application.evaluate(sendExternalFiles,[path]); await enterRegionFromWorld(page); await expect(page.locator('#map-name')).toContainText('Finder文書'); await expect(page.locator('body')).not.toHaveClass(/read-only/);
    await page.locator('#north').selectOption('right'); await expect(page.locator('#map-name')).toContainText('•');
    await application.evaluate(sendExternalFiles,[broken]); await expect(page.locator('#toast')).toContainText('不正'); await expect(page.locator('#north')).toHaveValue('right');
    await application.evaluate(sendExternalFiles,[path]); await expect(page.getByRole('dialog')).toContainText('保存していない編集があります'); await page.keyboard.press('Escape'); await expect(page.locator('#north')).toHaveValue('right');
    await application.evaluate(rejectSaveDialog); await savedNativeDocument(application,path); expect(JSON.parse(decodeFixture(await readFile(path)).toString()).north).toBe('right');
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
  const page=await application.firstWindow(),directory=await mkdtemp(join(tmpdir(),'storymap-native-open-')),path=join(directory,'source.smepkg'),doc=createDocument(32,32);doc.name='選択された文書';await writeFile(path,encodeFixture(JSON.stringify(doc)));
  await application.evaluate(cancelOpen);await application.evaluate(invokeMenu,'open');await expect(page.locator('#map-canvas')).toBeHidden();await expect(page.locator('body')).not.toHaveClass(/read-only/);
  await application.evaluate(approveOpen,path);await application.evaluate(invokeMenu,'open');await enterRegionFromWorld(page);await expect(page.locator('#map-name')).toContainText('選択された文書');await expect(page.locator('#map-canvas')).toBeVisible();
  await page.locator('#north').selectOption('right');await application.evaluate(rejectSaveDialog);const saved=await savedNativeDocument(application,path);expect(saved.north).toBe('right');
 }finally{await application.evaluate(quitApp);await application.close();}
}
test('OSメニューのファイル選択・取消と選択元への通常保存',nativeOpenWorkflow);

/** 製品アプリの両モードで軌道を描き、ネイティブ保存と実データ読み込みを確認する。@param なし @returns 完了 */
async function nativeTracksWorkflow(): Promise<void> {
  test.setTimeout(120000);
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow(), directory = await mkdtemp(join(tmpdir(), 'storymap-track-')), path = join(directory, 'tracks.smepkg'), doc = createDocument(32, 32), facility = addFacility(doc, 1, 1);
    facility.floorplan = createFloorplan(doc, facility, false);
    await page.locator('#file').setInputFiles({ name: 'tracks.smepkg', mimeType: 'application/x-smepkg', buffer: encodeFixture(JSON.stringify(doc)) }); await expect(page.locator('#status')).toContainText('読み込みました'); await enterRegionFromWorld(page);
    await page.getByRole('button', { name: '軌道を描く', exact: true }).click(); await draw();
    await application.evaluate(approveSave, path); let saved = await savedNativeDocument(application, path, 'save-as'); expect(saved.trackLines).toHaveLength(2);
    await selectFacility(page, facility); await enterFloorplan(page); await page.locator('#stage').evaluate(/** 左上へ表示する。@param stage 領域 @returns なし */ (stage, margin) => stage.scrollTo(margin, margin), VIEW_MARGIN);
    await page.getByRole('button', { name: '軌道を描く', exact: true }).click(); await draw();
    saved = await savedNativeDocument(application, path); expect(saved.facilities[0].floorplan!.trackLines).toHaveLength(2);
    const work = await WorkPackage.open(new Blob([await readFile(path)])), files = await work.copyFiles(); expect(JSON.parse(new TextDecoder().decode(files.get('manifest.json'))).fileInfo.format).toEqual({ formatVersion: 7, subsetVersion: 0 });
    await page.screenshot({ path: 'test-results/desktop-tracks.png' });
    await page.locator('#file').setInputFiles(OKAYAMA_FIXTURE); await enterRegionFromWorld(page); await expect(page.locator('#map-name')).toContainText('岡山城下'); await expect(page.locator('#loading-dialog')).toBeHidden();
    /** 現在の画面で連続する2区間を描く。@param なし @returns 完了 */
    async function draw(): Promise<void> { for (const at of [{ x: 3.125, y: 3.125 }, { x: 7.125, y: 3.125 }, { x: 9.125, y: 5.125 }]) await page.locator('#map-canvas').click({ position: await canvasPoint(page, at) }); await page.keyboard.press('Enter'); }
  } finally { await application.evaluate(quitApp); await application.close(); }
}
test('製品アプリの地域・間取りで軌道描画とネイティブ保存・固定セーブの読込を行う', nativeTracksWorkflow);

/** 指定画面を前面へ出す。@param application アプリ @param page 対象画面 @returns 完了 */
async function focusPage(application: ElectronApplication, page: Page): Promise<void> {
  const window = await application.browserWindow(page);
  await application.evaluate(/** OS上でアプリを前面に戻す。@param electron Electron API @returns なし */ ({ app }) => app.focus({ steal: true }));
  await window.evaluate(/** 画面へフォーカスする。@param target 対象ウィンドウ @returns なし */ (target) => target.focus());
  await expect.poll(/** OSの非同期なフォーカス移動を待つ。@param なし @returns フォーカス済みか */ async () => window.evaluate(/** 対象のフォーカス状態を読む。@param target ウィンドウ @returns フォーカス中か */ (target) => target.isFocused())).toBe(true);
}

/** 製品版のヘルプとライセンスをオフラインで開き、編集との独立性を確認する。@param なし @returns 完了 */
async function nativeHelpWorkflow(): Promise<void> {
  const root = 'release/StoryMapEditor-darwin-arm64', archive = `${root}/StoryMapEditor.app/Contents/Resources/app.asar`;
  for (const [source, packed] of [['LICENSE', 'electron.txt'], ['LICENSES.chromium.html', 'LICENSES.chromium.html']]) {
    expect(extractFile(archive, `dist/help/third-party/${packed}`)).toEqual(await readFile(`${root}/${source}`));
  }
  expect(extractFile(archive, 'dist/help/third-party/tabler.txt')).toEqual(await readFile('src/assets/tabler/LICENSE'));
  expect(extractFile(archive, 'dist/help/third-party/vite.txt')).toEqual(await readFile('node_modules/vite/LICENSE.md'));
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: `${root}/StoryMapEditor.app/Contents/MacOS/StoryMapEditor`, env });
  const networkRequests: string[] = [];
  /** ヘルプ画面からの外部通信を記録する。@param request 通信要求 @returns なし */
  function recordRequest(request: import('@playwright/test').Request): void { if (/^https?:/.test(request.url())) networkRequests.push(request.url()); }
  /** 現在の全画面数を読む。@param なし @returns 画面数 */
  function windowCount(): number { return application.windows().length; }
  /** 編集メニュー状態を読む。@param なし @returns 操作状態 */
  async function status(): Promise<ReturnType<typeof menuStatus>> { return application.evaluate(menuStatus); }
  try {
    const editor = await application.firstWindow(); await expect(editor.locator('#empty-map')).toBeVisible();
    await application.evaluate(invokeMenu, 'new'); await editor.getByRole('dialog').getByLabel('作品名').fill('ヘルプ検証'); await editor.getByRole('dialog').getByRole('button', { name: '作成', exact: true }).click();
    await editor.getByRole('button', { name: '地域', exact: true }).click(); await editor.getByLabel('ワールド表示キャンバス').click({ position: { x: 104, y: 104 } }); await editor.getByRole('dialog').getByLabel('地域名').fill('地域'); await editor.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click(); await editor.getByRole('button', { name: '地域を編集', exact: true }).click(); await expect(editor.locator('#map-canvas')).toBeVisible();
    await editor.locator('#north').selectOption('right'); await expect(editor.locator('#map-name')).toContainText('•');
    expect((await status()).labels).toContain('ヘルプ');
    const guideOpened = application.waitForEvent('window'); await application.evaluate(invokeMenu, 'help-guide'); const guide = await guideOpened;
    guide.on('request', recordRequest); await focusPage(application, guide);
    await expect(guide.getByRole('heading', { name: '操作ガイド', exact: true })).toBeVisible();
    expect(guide.url()).toContain('/dist/help/index.html');
    expect(await guide.evaluate(/** preloadがヘルプにないことを確認する。@param なし @returns 公開された接続の有無 */ () => 'desktop' in window)).toBe(false);
    await expect.poll(status).toMatchObject({ save: false, undo: false });
    const guideWindow = await application.browserWindow(guide);
    expect(await guide.evaluate(/** ヘルプから別画面を作れないことを確認する。@param なし @returns 拒否されたか */ () => window.open('./licenses.html') === null)).toBe(true);
    await expect.poll(windowCount).toBe(2);
    const outsideError = await guideWindow.evaluate(/** 同梱ヘルプ外の実ファイルを読み込めないことを確認する。@param target ヘルプ画面 @returns 読み込みエラー */ async (target) => {
      try { await target.webContents.loadURL(new URL('../../package.json', target.webContents.getURL()).href); return ''; }
      catch (error) { return error instanceof Error ? error.message : String(error); }
    });
    expect(outsideError).toContain('ERR_BLOCKED_BY_CLIENT');
    await application.evaluate(invokeMenu, 'help-guide'); await expect(guide.getByRole('heading', { name: '操作ガイド', exact: true })).toBeVisible();
    const contents = guide.locator('nav a'); expect(await contents.count()).toBe(16);
    for (const link of await contents.all()) { await link.click(); await expect(guide.locator((await link.getAttribute('href'))!)).toBeInViewport(); }
    await guide.setViewportSize({ width: 640, height: 700 });
    expect(await guide.evaluate(/** 横方向のはみ出しを確認する。@param なし @returns はみ出しているか */ () => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    await guideWindow.evaluate(/** ヘルプを最小化する。@param target 対象 @returns なし */ (target) => target.minimize());
    await focusPage(application, editor); await application.evaluate(invokeMenu, 'help-guide'); await expect.poll(windowCount).toBe(2);
    await expect.poll(/** 再選択で既存ヘルプが復元されるか調べる。@param なし @returns 復元とフォーカス */ async () => guideWindow.evaluate(/** OS状態を読む。@param target 対象 @returns 前面に復元済みか */ (target) => !target.isMinimized() && target.isFocused())).toBe(true);
    const licenseOpened = application.waitForEvent('window'); await application.evaluate(invokeMenu, 'help-licenses'); const licenses = await licenseOpened;
    licenses.on('request', recordRequest); await focusPage(application, licenses);
    await expect(licenses.getByRole('heading', { name: 'ライセンス', exact: true })).toBeVisible();
    await expect(licenses.locator('#application')).toContainText('非商用・商用');
    await expect(licenses.locator('#commercial')).toContainText('公開・配布・販売できます');
    await expect(licenses.locator('#responsibility')).toContainText('利用者の責任');
    await expect(licenses.locator('#responsibility')).toContainText('法令上免責できない責任には適用しません');
    await expect(licenses.locator('#redistribution')).toContainText('本体の再配布を禁止');
    for (const [path, text] of [['tabler.txt', 'Paweł Kuna'], ['electron.txt', 'Electron contributors'], ['vite.txt', 'MIT License']]) {
      await licenses.locator(`a[href="./third-party/${path}"]`).click(); await expect(licenses.locator('body')).toContainText(text);
      await application.evaluate(invokeMenu, 'help-licenses'); await expect(licenses.getByRole('heading', { name: 'ライセンス', exact: true })).toBeVisible();
    }
    await licenses.getByRole('link', { name: '収録ライセンス全文を読む', exact: true }).click();
    await expect(licenses.getByRole('heading', { name: '同梱ソフトウェアのライセンス', exact: true })).toBeVisible();
    await expect(licenses.frameLocator('iframe').locator('body')).toContainText('Chromium software');
    await licenses.getByRole('link', { name: '← ライセンスに戻る', exact: true }).click();
    await expect(licenses.getByRole('heading', { name: '第三者ライセンス', exact: true })).toBeInViewport();
    await licenses.screenshot({ path: 'test-results/desktop-licenses.png', fullPage: true });
    expect(networkRequests).toEqual([]);
    await guide.close(); await licenses.close(); await focusPage(application, editor);
    await expect.poll(status).toMatchObject({ save: true, undo: true });
    await expect(editor.locator('#north')).toHaveValue('right'); await expect(editor.locator('#map-name')).toContainText('•');
    await application.evaluate(invokeMenu, 'undo'); await expect(editor.locator('#north')).toHaveValue('top');
  } finally { await application.evaluate(quitApp); await application.close(); }
}
test('製品版のヘルプ・ライセンス表示と同梱通知・編集復帰', nativeHelpWorkflow);

/** 配布物に日本語と英語の言語データだけが含まれることを確認する。@param なし @returns 完了 */
async function packagedLocales(): Promise<void> {
  const contents = 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents';
  for (const directory of [`${contents}/Resources`, `${contents}/Frameworks/Electron Framework.framework/Versions/A/Resources`]) {
    const locales = (await readdir(directory)).filter(/** 言語ディレクトリを選ぶ。@param name 項目名 @returns 言語ディレクトリか */ (name) => name.endsWith('.lproj'));
    expect(locales).toContain('ja.lproj'); expect(locales).toContain('en.lproj');
    expect(locales.every(/** 対象言語かを確認する。@param name 項目名 @returns 日本語または英語か */ (name) => /^(ja|en)(_|\.)/.test(name))).toBe(true);
  }
}
test('配布物の言語データは日本語と英語に限定される', packagedLocales);

/** マップウィンドウ一覧の表示名・選択状態・対象IDを取得する。@param electron Electron API @returns 作成順の一覧 */
function documentWindowMenu({ Menu }: typeof import('electron')): { id: string; label: string; checked: boolean }[] {
  const menu = Menu.getApplicationMenu()!.items.find(/** ウィンドウメニューを探す。@param item メニュー @returns 該当するか */ (item) => item.label === 'ウィンドウ')!.submenu!;
  return menu.items.filter(/** 動的なマップ項目だけを残す。@param item メニュー項目 @returns 一覧項目か */ (item) => item.id?.startsWith('window-') ?? false).map(/** 一覧を検証用に取り出す。@param item 項目 @returns 表示状態 */ (item) => ({ id: item.id, label: item.label, checked: item.checked }));
}

/** マップ一覧の重複名・改名・復元・閉じた後の更新を確認する。@param なし @returns 完了 */
async function nativeWindowListWorkflow(): Promise<void> {
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  /** メニューの表示名を読む。@param なし @returns 作成順の名称 */
  async function labels(): Promise<string[]> { return (await application.evaluate(documentWindowMenu)).map(/** 名前だけを読む。@param item 項目 @returns 名称 */ (item) => item.label); }
  try {
    const editor = await application.firstWindow(); await expect.poll(labels).toEqual(['マップ未作成']);
    await application.evaluate(invokeMenu, 'new'); await editor.getByRole('dialog').locator('input[name=name]').fill('同名'); await editor.getByRole('dialog').getByRole('button', { name: '作成', exact: true }).click();
    const viewers: Page[] = [];
    for (let i = 0; i < 2; i++) { const opened = application.waitForEvent('window'); await application.evaluate(invokeMenu, 'new-viewer'); const viewer = await opened; await viewer.waitForLoadState('domcontentloaded'); viewers.push(viewer); }
    await expect.poll(labels).toEqual(['同名', 'マップ未作成（1）（閲覧）', 'マップ未作成（2）（閲覧）']);
    const doc = createDocument(32, 32); doc.name = '同名'; const work = await WorkPackage.open(new Blob([new Uint8Array(encodeFixture(JSON.stringify(doc)))])), files = await work.copyFiles(), world = JSON.parse(new TextDecoder().decode(files.get('world.json'))); world.worldInfo.name = '同名'; files.set('world.json', new TextEncoder().encode(JSON.stringify(world))); const bytes = Buffer.from(await (await createPackageZip(files)).arrayBuffer());
    for (const viewer of viewers) { await viewer.locator('#file').setInputFiles({ name: 'same.smepkg', mimeType: 'application/x-smepkg', buffer: bytes }); await expect(viewer.locator('#status')).toContainText('読み込みました'); await expect(viewer.getByRole('button', { name: 'マップを再読み込み', exact: true })).toBeDisabled(); }
    await expect.poll(labels).toEqual(['同名（1）', '同名（2）（閲覧）', '同名（3）（閲覧）']);
    const editorWindow = await application.browserWindow(editor);
    expect(await editorWindow.evaluate(/** OSタイトルを取得する。@param target ウィンドウ @returns タイトル */ (target) => target.getTitle())).toBe('同名（1）');
    await focusPage(application, editor); await editor.locator('.world-name').click(); await editor.getByRole('dialog').locator('input[name=name]').fill('別名'); await editor.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    await expect.poll(labels).toEqual(['別名', '同名（1）（閲覧）', '同名（2）（閲覧）']);
    const target = await application.browserWindow(viewers[0]);
    await target.evaluate(/** 対象を最小化する。@param window ウィンドウ @returns なし */ (window) => window.minimize());
    await focusPage(application, editor);
    const item = (await application.evaluate(documentWindowMenu))[1]; await application.evaluate(invokeMenu, item.id);
    await expect.poll(/** 最小化からの復元とフォーカスを調べる。@param なし @returns 対象が前面か */ async () => target.evaluate(/** OS状態を読む。@param window ウィンドウ @returns 復元済みでフォーカス中か */ (window) => !window.isMinimized() && window.isFocused())).toBe(true);
    expect((await application.evaluate(documentWindowMenu)).filter(/** チェック対象を残す。@param entry 項目 @returns チェックされているか */ (entry) => entry.checked)).toEqual([{ ...item, checked: true }]);
    await viewers[1].close(); await expect.poll(labels).toEqual(['別名', '同名（閲覧）']);
    expect(await target.evaluate(/** OSタイトルを取得する。@param window ウィンドウ @returns タイトル */ (window) => window.getTitle())).toBe('同名（閲覧）');
    const opened = application.waitForEvent('window'); await application.evaluate(invokeMenu, 'help-guide'); const guide = await opened;
    await expect(guide.getByRole('heading', { name: '操作ガイド', exact: true })).toBeVisible(); await expect.poll(labels).toEqual(['別名', '同名（閲覧）']);
    await application.evaluate(invokeMenu, (await application.evaluate(documentWindowMenu))[0].id); await expect(editor.locator('.world-name')).toContainText('別名');
    await expect(editor.getByRole('button', { name: 'マップを再読み込み', exact: true })).toBeHidden();
  } finally { await application.evaluate(quitApp); await application.close(); }
}
test('ウィンドウ一覧の同名連番・改名・最小化復元・終了追従', nativeWindowListWorkflow);

/** 最新ファイルを閲覧し直し、表示状態と失敗時の現在データを保持する。@param なし @returns 完了 */
async function nativeReloadWorkflow(): Promise<void> {
  test.setTimeout(120000);
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const directory = await mkdtemp(join(tmpdir(), 'storymap-reload-')), path = join(directory, 'source.smepkg');
    const doc = createDocument(64, 64); doc.name = '再読み込み前'; const facility = addFacility(doc, 4, 4); facility.name = '閲覧施設';
    facility.floorplan = createFloorplan(doc, facility, false); facility.floorplan.entrances = []; facility.floorplan.upperFloors = [emptyFloor(facility.floorplan, 2)];
    await writeFile(path, encodeFixture(JSON.stringify(doc)));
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
    await focusPage(application, editor); await editor.locator('#north').selectOption('right'); await application.evaluate(rejectSaveDialog); const saved = await savedNativeDocument(application, path); expect(saved.north).toBe('right'); await expect(viewer.locator('#north')).toHaveValue('top');
    await focusPage(application, viewer);
    const busy = await viewer.evaluate(/** 操作直後の二重実行抑止を確認する。@param なし @returns ボタンと読み込み表示の状態 */ () => { const button = document.querySelector<HTMLButtonElement>('[data-action=reload]')!; button.click(); return { disabled: button.disabled, loading: (document.querySelector('#loading-dialog') as HTMLDialogElement).open }; });
    expect(busy).toEqual({ disabled: true, loading: true }); await expect(viewer.locator('#status')).toHaveText('作品を再読み込みしました。'); await expect(reload).toBeEnabled(); await expect(viewer.locator('#north')).toHaveValue('right'); expect(await viewport()).toEqual(mapViewport);
    await viewer.locator('#map-canvas').click({ position: await canvasPoint(viewer, { x: 4.5, y: 4.5 }) }); await viewer.getByRole('button', { name: '間取りを閲覧', exact: true }).click(); await expect(viewer.locator('#map-name')).toContainText('1階');
    await viewer.locator('[data-action=plan-level-2]').click(); await expect(viewer.locator('#map-name')).toContainText('2階');
    await expect(viewer.locator('#status')).toHaveText('作品を再読み込みしました。');
    await viewer.getByRole('button', { name: '拡大', exact: true }).click(); const planViewport = await viewport();
    saved.name = '再読み込み後'; saved.facilities[0].name = '更新施設'; await writeFile(path, encodeFixture(JSON.stringify(saved)));
    await application.evaluate(invokeMenu, 'reload'); await expect(viewer.locator('#map-name')).toContainText('再読み込み後 > 更新施設 > 2階'); expect(await viewport()).toEqual(planViewport); await expect(reload).toBeEnabled();
    await writeFile(path, 'invalid'); await reload.click(); await expect(viewer.locator('#toast')).toContainText('不正'); await expect(reload).toBeEnabled(); await expect(viewer.locator('#map-name')).toContainText('更新施設 > 2階'); expect(await viewport()).toEqual(planViewport);
    await expect(viewer.locator('#status')).toContainText('不正');
    saved.name = '不正間取りの地域'; saved.facilities[0].floorplan!.rows = 1; await writeFile(path, encodeFixture(JSON.stringify(saved))); await reload.click(); await expect(viewer.locator('#loading-dialog')).toBeHidden(); await expect(viewer.locator('#map-name')).toContainText('再読み込み後'); await expect(viewer.locator('#map-canvas')).toBeVisible(); await expect(reload).toBeEnabled(); expect(await viewport()).toEqual(planViewport); await expect(viewer.locator('#toast')).toBeVisible();
    saved.facilities[0].floorplan!.rows = facility.floorplan.rows; saved.name = '階を削除後'; saved.facilities[0].floorplan!.upperFloors = []; await writeFile(path, encodeFixture(JSON.stringify(saved))); await reload.click(); await expect(viewer.locator('#map-name')).toContainText('階を削除後 > 更新施設 > 1階');
    const restoredPlan = saved.facilities[0].floorplan!;
    delete saved.facilities[0].floorplan; saved.name = '間取りを削除後'; await writeFile(path, encodeFixture(JSON.stringify(saved))); await reload.click();
    await expect(viewer.locator('#map-name')).toHaveText('試験ワールド > 間取りを削除後'); await expect(viewer.locator('#map-tools')).toBeVisible(); expect(await viewport()).toEqual(mapViewport);
    saved.facilities[0].floorplan = restoredPlan; await writeFile(path, encodeFixture(JSON.stringify(saved))); await reload.click(); await expect(reload).toBeEnabled();
    await viewer.locator('#map-canvas').click({ position: await canvasPoint(viewer, { x: 4.5, y: 4.5 }) }); await viewer.getByRole('button', { name: '間取りを閲覧', exact: true }).click(); await expect(viewer.locator('#map-name')).toContainText('更新施設 > 1階');
    saved.facilities = []; saved.name = '施設を削除後'; await writeFile(path, encodeFixture(JSON.stringify(saved))); await reload.click(); await expect(viewer.locator('#map-name')).toHaveText('試験ワールド > 施設を削除後'); await expect(viewer.locator('#map-tools')).toBeVisible(); expect(await viewport()).toEqual(mapViewport);
    await viewer.screenshot({ path: 'test-results/desktop-reload.png' });
    const { rename } = await import('node:fs/promises'); await rename(path, `${path}.moved`); await reload.click(); await expect(viewer.locator('#toast')).toContainText('再読み込み元のファイルが見つかりません'); await expect(viewer.locator('#map-name')).toHaveText('試験ワールド > 施設を削除後'); await expect(reload).toBeEnabled(); await rename(`${path}.moved`, path);
    await truncate(path, 150 * 1024 * 1024 + 1); await reload.click(); await expect(viewer.locator('#toast')).toContainText('ファイルのサイズまたは種類が不正'); await expect(reload).toBeEnabled(); await expect(viewer.locator('#map-name')).toHaveText('試験ワールド > 施設を削除後');
    saved.name = '再試行で回復'; await writeFile(path, encodeFixture(JSON.stringify(saved))); await reload.click(); await expect(viewer.locator('#map-name')).toHaveText('試験ワールド > 再試行で回復'); expect(await viewport()).toEqual(mapViewport);
    await focusPage(application, editor); await application.evaluate(approveOpen, path); await application.evaluate(invokeMenu, 'open-readonly'); await enterRegionFromWorld(editor, true); const parentReload = editor.getByRole('button', { name: 'マップを再読み込み', exact: true }); await expect(parentReload).toBeEnabled();
    saved.name = '親の閲覧更新'; await writeFile(path, encodeFixture(JSON.stringify(saved))); await parentReload.click(); await expect(editor.locator('#map-name')).toHaveText('試験ワールド > 親の閲覧更新'); await expect(viewer.locator('#map-name')).toHaveText('試験ワールド > 再試行で回復');
    expect((await application.evaluate(documentWindowMenu)).map(/** モード変更後の一覧名を読む。@param item 項目 @returns 名前 */ (item) => item.label)).toEqual(['親の閲覧更新（閲覧）', '再試行で回復（閲覧）']);
    await application.evaluate(invokeMenu, 'open'); await expect(editor.locator('body')).not.toHaveClass(/read-only/); await expect(parentReload).toBeHidden();
    await expect.poll(/** 編集へ戻った後の一覧を読む。@param なし @returns 一覧名 */ async () => (await application.evaluate(documentWindowMenu)).map(/** 表示名を読む。@param item 項目 @returns 名前 */ (item) => item.label)).toEqual(['試験ワールド', '再試行で回復（閲覧）']);
  } finally { await application.evaluate(quitApp); await application.close(); }
}
test('閲覧専用の再読み込みは最新保存を反映し表示位置と失敗時の内容を保持する', nativeReloadWorkflow);

interface NativeAboutState { options: Electron.AboutPanelOptionsOptions | null; shown: number }
interface AboutFailureState { errors: { title: string; message: string }[]; restore: () => void }

/** Aboutのメタデータ読み込みだけを失敗させ、実ファイルを変更せずエラーを記録する。@param electron Electron API @returns 注入完了 */
async function failAboutRead({ app, dialog }: typeof import('electron')): Promise<void> {
  const fs = process.getBuiltinModule('fs/promises') as typeof import('node:fs/promises'), { syncBuiltinESMExports } = process.getBuiltinModule('module') as typeof import('node:module');
  const originalRead = fs.readFile, originalError = dialog.showErrorBox;
  const errors: AboutFailureState['errors'] = [];
  /** バージョン情報の読み込みだけを失敗させる。@param target 元処理 @param receiver 呼出元 @param args 読み込み引数 @returns 読込結果または拒否 */
  function intercepted(target: typeof originalRead, receiver: unknown, args: unknown[]): unknown {
    if (String(args[0]).endsWith('/dist/about.json')) return Promise.reject(new Error('テスト用の読み込み失敗'));
    return Reflect.apply(target, receiver, args);
  }
  /** OSエラー画面の内容を記録する。@param title 見出し @param message 本文 @returns なし */
  function captured(title: string, message: string): void { errors.push({ title, message }); }
  /** 注入した読み込み処理とダイアログを戻す。@param なし @returns なし */
  function restore(): void { fs.readFile = originalRead; syncBuiltinESMExports(); dialog.showErrorBox = originalError; }
  fs.readFile = new Proxy(originalRead, { apply: intercepted }); syncBuiltinESMExports(); dialog.showErrorBox = captured;
  (app as typeof app & { aboutFailure: AboutFailureState }).aboutFailure = { errors, restore };
}

/** About読み込み失敗時の表示を取得する。@param electron Electron API @returns エラー一覧 */
function aboutErrors({ app }: typeof import('electron')): AboutFailureState['errors'] { return (app as typeof app & { aboutFailure: AboutFailureState }).aboutFailure.errors; }

/** About読み込み失敗の注入を解除する。@param electron Electron API @returns なし */
function restoreAboutRead({ app }: typeof import('electron')): void { (app as typeof app & { aboutFailure: AboutFailureState }).aboutFailure.restore(); }

/** OS標準About画面へ渡す表示内容を記録する。@param electron Electron API @returns なし */
function captureAboutPanel({ app }: typeof import('electron')): void {
  const target = app as typeof app & { aboutTestState: NativeAboutState }; target.aboutTestState = { options: null, shown: 0 };
  /** ネイティブ画面へ設定する内容を保持する。@param options 表示内容 @returns なし */
  function configured(options: Electron.AboutPanelOptionsOptions): void { target.aboutTestState.options = options; }
  /** ネイティブ画面の表示要求を数える。@param なし @returns なし */
  function shown(): void { target.aboutTestState.shown++; }
  app.setAboutPanelOptions = configured; app.showAboutPanel = shown;
}

/** About画面への表示要求と実行中のアプリ番号を取得する。@param electron Electron API @returns 表示要求と実行版 */
function aboutPanelState({ app }: typeof import('electron')): NativeAboutState & { version: string } {
  return { ...(app as typeof app & { aboutTestState: NativeAboutState }).aboutTestState, version: app.getVersion() };
}

/** ソース・配布パッケージ・Aboutと実際の保存形式の一致を確認する。@param なし @returns 完了 */
async function nativeAboutWorkflow(): Promise<void> {
  const bundle = 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app', archive = `${bundle}/Contents/Resources/app.asar`;
  const source = JSON.parse(await readFile('package.json', 'utf8')), packed = JSON.parse(extractFile(archive, 'package.json').toString());
  expect(packed.version).toBe(source.version);
  const plist = await readFile(`${bundle}/Contents/Info.plist`, 'utf8');
  expect(plist.match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/)?.[1]).toBe(source.version);
  const format = { formatVersion: 7, subsetVersion: 0 };
  expect(JSON.parse(extractFile(archive, 'dist/about.json').toString()).dataFormat).toEqual(format);
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: `${bundle}/Contents/MacOS/StoryMapEditor`, env });
  /** ネイティブ表示の内容と呼び出し回数を読む。@param なし @returns 表示状態 */
  async function state(): Promise<NativeAboutState & { version: string }> { return application.evaluate(aboutPanelState); }
  try {
    const editor = await application.firstWindow(); await application.evaluate(captureAboutPanel);
    await application.evaluate(invokeMenu, 'about');
    const expected = { version: source.version, options: { applicationName: 'StoryMapEditor', applicationVersion: `${source.version}\nデータフォーマット v${format.formatVersion}.${format.subsetVersion}`, version: '', credits: '' } };
    await expect.poll(state).toMatchObject({ ...expected, shown: 1 });
    await expect(editor.locator('#map-canvas')).toBeHidden();
    const opened = application.waitForEvent('window'); await application.evaluate(invokeMenu, 'new-viewer'); const viewer = await opened; await expect(viewer.locator('body')).toHaveClass(/read-only/);
    await focusPage(application, viewer); await application.evaluate(invokeMenu, 'about'); await expect.poll(state).toMatchObject({ ...expected, shown: 2 });
    await expect(viewer.locator('body')).toHaveClass(/read-only/);
    await application.evaluate(failAboutRead);
    try {
      await application.evaluate(invokeMenu, 'about');
      await expect.poll(/** 読み込み失敗の通知を待つ。@param なし @returns 通知 */ async () => application.evaluate(aboutErrors)).toEqual([{ title: 'バージョン情報を表示できません', message: 'アプリのバージョン情報を読み込めませんでした。アプリを入れ直してから、もう一度お試しください。' }]);
      expect(await state()).toMatchObject({ ...expected, shown: 2 });
    } finally { await application.evaluate(restoreAboutRead); }
    await application.evaluate(invokeMenu, 'about'); await expect.poll(state).toMatchObject({ ...expected, shown: 3 });
  } finally { await application.evaluate(quitApp); await application.close(); }
}
test('Aboutのアプリ番号と対応データフォーマットは配布物・保存処理に一致する', nativeAboutWorkflow);


/** パッケージ版で隧道の保存と削除後の保存を確認する。@param なし @returns 完了 */
async function nativeTunnel():Promise<void>{
  const {point}=await import('../../../src/utils/grid.ts');
  const doc=createDocument(32,32);for(let x=8;x<=48;x++)for(let y=12;y<=16;y++)doc.paint[`${x},${y}`]='road';
  doc.trackLines=[{id:'line',start:point(8,26,4),end:point(48,26,4)}];
  const directory=await mkdtemp(join(tmpdir(),'storymap-tunnel-')),path=join(directory,'tunnel.smepkg'),bytes=encodeFixture(JSON.stringify(doc));await writeFile(path,bytes);
  const env:Record<string,string>={};for(const[key,value]of Object.entries(process.env))if(key!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[key]=value;
  const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
  try{
    const page=await application.firstWindow();await expect(page.locator('#empty-map')).toBeVisible();await focusPage(application,page);await application.evaluate(approveOpen,path);await application.evaluate(invokeMenu,'open');await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);
    await page.getByRole('button',{name:'隧道を設置',exact:true}).click();
    for(const x of [12,44])await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:(x+.5)/4,y:14.5/4})});
    const dot=await canvasPoint(page,{x:26.5/4,y:14.5/4}),box=(await page.locator('#map-canvas').boundingBox())!;await page.mouse.move(box.x+dot.x,box.y+dot.y);await page.mouse.down();await page.mouse.move(box.x+dot.x,box.y+dot.y+8,{steps:4});await page.mouse.up();
    const beforeGuide=await page.locator('#map-canvas').evaluate(/** 変更前のキャンバス画像を取得する。@param canvas 描画先 @returns 画像 */canvas=>(canvas as HTMLCanvasElement).toDataURL());
    const guide=await canvasPoint(page,{x:28.5/4,y:14.5/4});await page.mouse.move(box.x+guide.x,box.y+guide.y+6);await page.mouse.down();await page.mouse.move(box.x+guide.x,box.y+guide.y+8,{steps:4});await page.mouse.up();
    await expect.poll(/** ガイド操作後の画像を確認する。@param なし @returns 画像 */()=>page.locator('#map-canvas').evaluate(/** キャンバス画像を取得する。@param canvas 描画先 @returns 画像 */canvas=>(canvas as HTMLCanvasElement).toDataURL())).not.toBe(beforeGuide);
    await expect(page.getByRole('button',{name:'ガイドを確定',exact:true})).toBeEnabled();await page.getByRole('button',{name:'ガイドを確定',exact:true}).click();await expect(page.locator('#selection-info')).toContainText('隧道\n道路');await expect.poll(/** 保存メニューの同期を待つ。@param なし @returns 有効か */()=>application.evaluate(/** 保存メニューの状態を返す。@param electron Electron API @returns 有効か */({Menu})=>!!Menu.getApplicationMenu()?.getMenuItemById('save')?.enabled)).toBe(true);await application.evaluate(invokeMenu,'save');await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');await mkdir('output/tunnel-preview',{recursive:true});await writeFile('output/tunnel-preview/work-v7.0.smepkg',await readFile(path));const savedTunnel=packageMapDocument(await workRegionStore(new Blob([await readFile(path)])));expect(savedTunnel.tunnels).toHaveLength(1);
    await mkdir('output/tunnel-preview',{recursive:true});await page.screenshot({path:'output/tunnel-preview/native.png'});
    await page.getByRole('button',{name:'隧道を削除',exact:true}).click();
    await page.getByRole('button',{name:'隧道を設置',exact:true}).click();for(const x of [12,44])await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:(x+.5)/4,y:26.5/4})});
    await page.getByRole('button',{name:'選択',exact:true}).click();const portal=await canvasPoint(page,{x:44.5/4,y:26.5/4});await page.locator('#map-canvas').click({position:{x:portal.x,y:portal.y+7}});await expect(page.locator('#selection-info')).toContainText('隧道\n軌道');await page.keyboard.press('Delete');
    await application.evaluate(invokeMenu,'save');await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');
    const work=await WorkPackage.open(new Blob([await readFile(path)])), files=await work.copyFiles();expect(JSON.parse(new TextDecoder().decode(files.get('manifest.json'))).fileInfo.format).toEqual({formatVersion:7,subsetVersion:0});
  }finally{await application.evaluate(quitApp);await application.close();}
}
test('製品版で隧道を保存し削除後も通常保存できる',nativeTunnel);

test('階段撤去で上階とコメントが消えUndo／Redoで一覧も追従する', /** 三階層のコメントと建物の上階削除履歴を製品版で確認する。@param なし @returns 完了 */ async ({}, testInfo) => {
  testInfo.setTimeout(60000);
  const doc = structureDocument(), facility = doc.facilities[0];
  deleteUpperFloor(facility.floorplan!, 3);
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow();
    await page.locator('#file').setInputFiles({ name: 'floors.smepkg', mimeType: 'application/x-smepkg', buffer: encodeFixture(JSON.stringify(doc)) });
    await enterRegionFromWorld(page);
    await selectFacility(page, facility);
    await enterFloorplan(page);
    const dialog = page.getByRole('dialog');
    await page.locator('#plan-tools [data-action=comment-tool]').click();
    await dialog.getByLabel('第1層の名称').fill('話');
    await dialog.getByRole('button', { name: '確定', exact: true }).click();
    for (const floor of [
      { label: '1階', memo: '1階のコメント', at: { x: 2.5, y: 2.5 } },
      { label: '2階', memo: '2階のコメント', at: { x: 2.5, y: 2.5 } },
      { label: '地下1階', memo: '地下のコメント', at: { x: 5.5, y: 6.5 } },
    ]) {
      if (floor.label !== '1階') {
        await page.locator('#plan-tools [data-plan-tool=select]').click();
        await page.getByRole('button', { name: floor.label, exact: true }).click();
        await page.locator('#plan-tools [data-action=comment-tool]').click();
      }
      await page.locator('#map-canvas').click({ position: await canvasPoint(page, floor.at) });
      await dialog.getByLabel('話（整数）').fill('1');
      await dialog.getByLabel('メモ').fill(floor.memo);
      await dialog.getByRole('button', { name: '確定', exact: true }).click();
      await expect(dialog).toBeHidden();
    }
    await page.locator('#plan-tools [data-plan-tool=select]').click();
    await page.getByRole('button', { name: '1階', exact: true }).click();
    const select = page.locator('#plan-tools [data-plan-tool=select]');
    const box = (await select.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect(page.getByRole('menu', { name: '選択モード' })).toBeVisible();
    await page.mouse.up();
    await page.getByRole('menuitem', { name: '構造を選択', exact: true }).click();
    await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 2.75, y: 2.75 }) });
    await dialog.getByRole('combobox', { name: '操作', exact: true }).selectOption('登録');
    await dialog.getByRole('button', { name: '操作を開始', exact: true }).click();
    await dialog.getByRole('textbox', { name: '建物名', exact: true }).fill('小さな建物');
    await dialog.getByRole('button', { name: '確定', exact: true }).click();

    await focusPage(application, page);
    const childEvent = application.waitForEvent('window');
    await application.evaluate(invokeMenu, 'comments-list');
    const child = await childEvent;
    for (const memo of ['地下のコメント', '1階のコメント', '2階のコメント']) await expect(child.getByText(memo, { exact: true })).toBeVisible();

    await focusPage(application, page);
    await select.click();
    await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 3.25, y: 3.25 }) });
    await page.getByRole('button', { name: '接続を撤去', exact: true }).click();
    await expect(dialog).toContainText('上層');
    await dialog.getByRole('button', { name: '上層も削除', exact: true }).click();
    await expect(page.getByRole('button', { name: '2階', exact: true })).toHaveCount(0);
    await expect(child.getByText('2階のコメント', { exact: true })).toHaveCount(0);
    for (const memo of ['地下のコメント', '1階のコメント']) await expect(child.getByText(memo, { exact: true })).toBeVisible();

    await page.locator('#undo').click();
    await expect(page.getByRole('button', { name: '2階', exact: true })).toBeVisible();
    for (const memo of ['地下のコメント', '1階のコメント', '2階のコメント']) await expect(child.getByText(memo, { exact: true })).toBeVisible();
    await page.locator('#redo').click();
    await expect(page.getByRole('button', { name: '2階', exact: true })).toHaveCount(0);
    await expect(child.getByText('2階のコメント', { exact: true })).toHaveCount(0);
    for (const memo of ['地下のコメント', '1階のコメント']) await expect(child.getByText(memo, { exact: true })).toBeVisible();
    await child.close();
  } finally { await application.evaluate(quitApp); await application.close(); }
});

test('製品版のコメント一覧子ウィンドウを開いて更新する', /** ネイティブ子ウィンドウと作品間の通信を確認する。@param なし @returns 完了 */ async ({}, testInfo) => {
  testInfo.setTimeout(60000);
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  console.log('[コメント一覧診断] アプリを起動');
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env, timeout: 15000 });
  let stage = '作品とコメントの作成';
  try {
    const page = await application.firstWindow();
    await expect(page.locator('#empty-map')).toBeVisible();
    await focusPage(application, page);
    await application.evaluate(invokeMenu, 'new');
    await page.getByRole('dialog').getByLabel('作品名').fill('一覧試験'); await page.getByRole('dialog').getByRole('button', { name: '作成' }).click();
    await page.getByRole('button', { name: 'コメント', exact: true }).click(); await page.getByRole('dialog').getByLabel('第1層の名称').fill('話'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
    await page.getByLabel('ワールド表示キャンバス').click({ position: { x: 120, y: 120 } }); await page.getByRole('dialog').getByLabel('話（整数）').fill('1'); await page.getByRole('dialog').getByLabel('メモ').fill('実アプリのコメント'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
    stage = 'コメントとシナリオ構成のUndo／Redo';
    const worldUndo = page.locator('.world-header [data-world-command=undo]');
    const worldRedo = page.locator('.world-header [data-world-command=redo]');
    await worldUndo.click();
    await expect(worldRedo).toBeEnabled();
    await page.getByRole('button', { name: '選択', exact: true }).click();
    await page.getByLabel('ワールド表示キャンバス').click({ position: { x: 120, y: 120 } });
    await expect(page.locator('.world-selection')).not.toContainText('コメント：1');
    await worldUndo.click();
    await expect(worldUndo).toBeDisabled();
    await page.getByRole('button', { name: 'シナリオ構成' }).click();
    await expect(page.getByRole('dialog').getByLabel('第1層の名称')).toHaveValue('');
    await page.getByRole('dialog').getByRole('button', { name: 'キャンセル' }).click();
    await worldRedo.click();
    await expect(worldUndo).toBeEnabled();
    await worldRedo.click();
    await expect(worldRedo).toBeDisabled();
    stage = '編集画面へのフォーカスと一覧表示'; console.log(`[コメント一覧診断] ${stage}`);
    await focusPage(application, page); const childEvent = application.waitForEvent('window', { timeout: 10000 }); await application.evaluate(invokeMenu, 'comments-list'); const child = await childEvent;
    stage = '一覧表示とジャンプ'; console.log(`[コメント一覧診断] ${stage}`);
    await expect(child.getByText('実アプリのコメント', { exact: true })).toBeVisible(); await child.getByRole('button', { name: '位置に移動' }).click(); await expect(page.locator('.world-selection')).toContainText('コメント：1');
    stage = '一覧の移動と編集画面との位置関係'; console.log(`[コメント一覧診断] ${stage}`);
    const windowState = await application.evaluate(/** 一覧を表示可能な別位置へ移動し親子関係を調べる。@param electron Electron API @returns ウィンドウと表示先の状態 */ ({ BrowserWindow, screen }) => {
      const list = BrowserWindow.getAllWindows().find(/** コメント一覧を探す。@param item ウィンドウ @returns 一覧か */ item => item.webContents.getURL().includes('comments='))!, editor = BrowserWindow.getAllWindows().find(/** 編集画面を探す。@param item ウィンドウ @returns 編集画面か */ item => item !== list)!;
      const displays = screen.getAllDisplays(), current = screen.getDisplayMatching(editor.getBounds()), target = displays.find(/** 他のディスプレイを選ぶ。@param display 画面 @returns 別の画面か */ display => display.id !== current.id) ?? current;
      list.setPosition(target.workArea.x + 40, target.workArea.y + 40); return { parent: list.getParentWindow() !== null, target: target.id, separateDisplay: target.id !== current.id };
    });
    expect(windowState.parent).toBe(false); const listBounds = await application.evaluate(/** 一覧の座標と表示状態を取得する。@param electron Electron API @returns 座標と画面ID */ ({ BrowserWindow, screen }) => { const list = BrowserWindow.getAllWindows().find(/** 一覧を探す。@param item ウィンドウ @returns 一覧か */ item => item.webContents.getURL().includes('comments='))!; return { bounds: list.getBounds(), visible: list.isVisible(), display: screen.getDisplayMatching(list.getBounds()).id }; });
    expect(listBounds.visible).toBe(true); if (windowState.separateDisplay) expect(listBounds.display).toBe(windowState.target);
    await application.evaluate(/** 編集画面を移動する。@param electron Electron API @returns なし */ ({ BrowserWindow }) => { const editor = BrowserWindow.getAllWindows().find(/** 編集画面を探す。@param item ウィンドウ @returns 編集画面か */ item => !item.webContents.getURL().includes('comments='))!, bounds = editor.getBounds(); editor.setPosition(bounds.x + 30, bounds.y + 30); });
    await expect.poll(/** 一覧が編集画面の移動に追従しないことを確認する。@param なし @returns 一覧の位置 */ async () => application.evaluate(/** 一覧の位置を取得する。@param electron Electron API @returns 位置 */ ({ BrowserWindow }) => BrowserWindow.getAllWindows().find(/** 一覧を探す。@param item ウィンドウ @returns 一覧か */ item => item.webContents.getURL().includes('comments='))!.getBounds())).toEqual(listBounds.bounds);
    stage = '一覧へのフォーカスと再表示'; console.log(`[コメント一覧診断] ${stage}`);
    await focusPage(application, child); await application.evaluate(invokeMenu, 'comments-list'); expect(await application.windows()).toHaveLength(2);
    stage = '一覧を閉じる'; console.log(`[コメント一覧診断] ${stage}`);
    await child.close();
  } catch (error) {
    console.error(`[コメント一覧診断] 失敗した段階: ${stage}`);
    try {
      const state = await application.evaluate(/** エラー時の画面とディスプレイの状態を取得する。@param electron Electron API @returns 診断情報 */ ({ BrowserWindow, screen }) => ({ windows: BrowserWindow.getAllWindows().map(/** 各ウィンドウの状態を取得する。@param item ウィンドウ @returns 状態 */ item => ({ id: item.id, url: item.webContents.getURL(), bounds: item.getBounds(), focused: item.isFocused(), visible: item.isVisible(), parentId: item.getParentWindow()?.id ?? null })), displays: screen.getAllDisplays().map(/** 各ディスプレイの状態を取得する。@param display ディスプレイ @returns 状態 */ display => ({ id: display.id, bounds: display.bounds, workArea: display.workArea })) }));
      console.error('[コメント一覧診断] 状態:', JSON.stringify(state));
    } catch (diagnosticError) { console.error('[コメント一覧診断] 状態取得に失敗:', diagnosticError); }
    throw error;
  } finally { console.log('[コメント一覧診断] アプリを終了'); await application.evaluate(quitApp); await application.close(); }
});

test('製品版は未保存確認後も終了コード0で通常終了する', /** ウィンドウ復元警告の原因になる異常終了を検出する。@param なし @returns 完了 */ async () => {
  const env: Record<string,string> = {}; for (const [key,value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key]=value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  const page = await application.firstWindow(); await page.locator('#empty-map').getByRole('button', { name:'新規作成', exact:true }).click(); await page.getByRole('dialog').getByLabel('作品名').fill('正常終了試験'); await page.getByRole('dialog').getByRole('button', {name:'作成'}).click();
  const exited = new Promise<{ code:number|null; signal:NodeJS.Signals|null }>(/** 終了コードを記録する。@param resolve 完了通知 @returns なし */ resolve => application.process().once('exit', /** 終了を通知する。@param code 終了値 @param signal シグナル @returns なし */ (code,signal) => resolve({code,signal})));
  await application.evaluate(/** 未保存の破棄を選び、応答後に通常終了する。@param electron Electron API @returns なし */ ({app,dialog}) => { /** 破棄を選択する。@param なし @returns 選択番号 */ function discard():number{return 1;} dialog.showMessageBoxSync=discard; /** 終了を要求する。@param なし @returns なし */ function quit():void{app.quit();} setTimeout(quit,0); });
  expect(await exited).toEqual({code:0,signal:null});
});

test('未保存の共有色をワールドで参照でき、プリセットUndo失敗時は地域に残る', /** 保存前の共有設定と失敗後の画面維持を確認する。@param なし @returns 完了 */ async () => {
  const directory = await mkdtemp(join(tmpdir(), 'storymap-phase19-audit-'));
  const path = join(directory, 'test.smepkg');
  await writeFile(path, encodeFixture(JSON.stringify(packageFixture())));
  const env: Record<string, string> = { TMPDIR: directory };
  for (const [name, value] of Object.entries(process.env)) if (name !== 'TMPDIR' && name !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[name] = value;
  const app = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await app.firstWindow();
    await page.locator('#file').setInputFiles(path);
    await enterRegionFromWorld(page);
    await page.locator('.shell .header [data-action=palette]').click();
    const palette = page.locator('.palette-editor');
    await palette.getByRole('button', { name: '色を追加' }).click();
    await palette.locator('.palette-row').last().locator('[name=name]').fill('未保存の地域色');
    await palette.getByRole('button', { name: '確定', exact: true }).click();
    await page.locator('[data-action=world-back]').click();
    await expect(page.locator('.world-view')).toBeVisible();
    await page.locator('.world-header [data-world-command=palette]').click();
    await palette.getByRole('tab', { name: '地域', exact: true }).click();
    await expect(palette.locator('input[name=name]').last()).toHaveValue('未保存の地域色');
    await palette.getByRole('button', { name: 'キャンセル' }).click();

    await page.locator('.world-header [data-world-command=fixture-presets]').click();
    const fixtures = page.getByRole('dialog', { name: '建具設定' });
    await fixtures.getByRole('button', { name: '追加する' }).click();
    await fixtures.getByLabel('プリセット名').fill('失敗検証用プリセット');
    await fixtures.getByRole('button', { name: '開口部を設ける' }).click();
    await fixtures.getByRole('button', { name: '保存', exact: true }).click();
    await fixtures.getByRole('button', { name: '確定', exact: true }).click();
    await expect(fixtures).toBeHidden();
    await enterRegionFromWorld(page);
    await page.locator('.shell .header [data-action=palette]').click();
    await expect(palette.locator('input[name=name]').last()).toHaveValue('未保存の地域色');
    await palette.getByRole('button', { name: 'キャンセル' }).click();

    const root = join(directory, 'jp.yubird.storymapeditor-workspace');
    const run = join(root, (await readdir(root))[0]);
    let shared = '';
    for (const id of await readdir(run)) if ((await readdir(join(run, id))).includes('shared.json')) shared = join(run, id, 'shared.json');
    expect(shared).not.toBe('');
    await rename(shared, shared + '.saved');
    await mkdir(shared);
    await page.locator('#undo').click();
    await expect(page.locator('#toast')).toContainText(/EISDIR|ディレクトリ/);
    await expect(page.locator('#map-tools')).toBeVisible();
    await expect(page.locator('#undo')).toBeEnabled();
    await expect(fixtures).toBeHidden();
    await rm(shared, { recursive: true });
    await rename(shared + '.saved', shared);
    await page.locator('#undo').click();
    await expect(page.locator('.world-view')).toBeVisible();
    await expect(fixtures).toBeVisible();
    await expect(fixtures.getByRole('button', { name: '失敗検証用プリセット' })).toHaveCount(0);
  } finally {
    await app.evaluate(quitApp);
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});

/** 名前を付けて保存のネイティブ選択をテストから取り消せるようにする。@param electron Electron API @returns なし */
function holdWorldSave({ app, dialog }: typeof import('electron')): void {
  const pending = app as typeof app & { cancelWorldSave?: () => void };
  /** ダイアログの結果を検証が終わるまで保留する。@param なし @returns 保存先の選択結果 */
  async function choose(): Promise<Electron.SaveDialogReturnValue> {
    return new Promise(/** テストが取り消すときに応答する。@param resolve 保存先の選択結果を返す @returns なし */ resolve => {
      pending.cancelWorldSave = /** 保存先の選択を取り消す。@param なし @returns なし */ () => resolve({ canceled: true, filePath: '' });
    });
  }
  dialog.showSaveDialog = choose;
}

test('ワールドの別名保存中は共通表示を出しOSメニューを止め成功時に完了通知を出す', /** ネイティブ保存ダイアログと編集のロックを検証する。@param なし @returns 完了 */ async () => {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const directory = await mkdtemp(join(tmpdir(), 'storymap-save-progress-'));
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow();
    await focusPage(application, page);
    await page.locator('#empty-map').getByRole('button', { name: '新規作成', exact: true }).click();
    await page.getByRole('dialog').getByLabel('作品名').fill('保存中の操作を検証');
    await page.getByRole('dialog').getByRole('button', { name: '作成', exact: true }).click();
    await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
    await application.evaluate(holdWorldSave);
    /** 保存メニューの状態を読む。@param なし @returns メニューの有効状態 */
    function commands(): Promise<{ save: boolean; saveAs: boolean; add: boolean }> {
      return application.evaluate(/** OSの編集メニューを確認する。@param electron Electron API @returns 有効状態 */ ({ Menu }) => {
        const menu = Menu.getApplicationMenu()!;
        return { save: menu.getMenuItemById('save')!.enabled, saveAs: menu.getMenuItemById('save-as')!.enabled, add: menu.getMenuItemById('add-left')!.enabled };
      });
    }
    const enabled = { save: true, saveAs: true, add: true };
    await expect.poll(commands).toEqual(enabled);
    await application.evaluate(invokeMenu, 'save-as');
    const progress = page.locator('#loading-dialog');
    await expect(progress).toHaveAccessibleName('保存しています…');
    await expect.poll(commands).toEqual({ save: false, saveAs: false, add: false });
    await expect.poll(/** ネイティブの保存先選択に進んだか調べる。@param なし @returns 選択中か */ () => application.evaluate(
      /** 選択を取り消せる状態か調べる。@param electron Electron API @returns 選択中か */ ({ app }) => 'cancelWorldSave' in app
    )).toBe(true);
    await application.evaluate(/** 保存ダイアログから取消を返す。@param electron Electron API @returns なし */ ({ app }) => {
      (app as typeof app & { cancelWorldSave: () => void }).cancelWorldSave();
    });
    await expect(progress).toBeHidden();
    await expect.poll(commands).toEqual(enabled);
    await expect(page.locator('.world-name')).toContainText('保存中の操作を検証');
    const toast = page.locator('#toast');
    await expect(toast).toBeHidden();

    const path = join(directory, 'saved.smepkg');
    await application.evaluate(approveSave, path);
    await application.evaluate(invokeMenu, 'save-as');
    await expect(toast).toHaveText('保存ファイルを書き出しました。');
    await expect(toast).toBeVisible();
    await expect(progress).toBeHidden();
    const work = await WorkPackage.open(new Blob([await readFile(path)]));
    expect(work.drawingBase().info.name).toBe('保存中の操作を検証');
  } finally { await application.evaluate(quitApp); await application.close(); await rm(directory, { recursive: true, force: true }); }
});
