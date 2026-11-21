import { test, expect, _electron, type ElectronApplication } from '@playwright/test';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { formatSample } from '../../../helpers/format-conv.ts';
import { documentsBlob, inspectPackage, jsonObject } from '../../../../src/tools/format-conv/conversion.ts';

/** OSの選択ダイアログをテストファイルに向ける。@param electron Electron API @param path 選択先 @returns なし */
function chooseFile({ dialog }: typeof import('electron'), path: string): void {
  /** 1ファイルの選択結果を返す。@param なし @returns 選択結果 */
  async function selected(): Promise<Electron.OpenDialogReturnValue> { return { canceled: false, filePaths: [path] }; }
  dialog.showOpenDialog = selected;
}
/** OSの保存先を固定し、提案ファイル名を確認する。@param electron Electron API @param path 保存先 @returns なし */
function saveFile({ dialog }: typeof import('electron'), path: string): void {
  /** 保存先選択の結果を返す。@param args ダイアログ引数 @returns 保存先 */
  async function selected(...args: unknown[]): Promise<Electron.SaveDialogReturnValue> {
    const options = args.at(-1) as Electron.SaveDialogOptions;
    if (!options.defaultPath?.endsWith('_v5.0.smepkg') || options.filters?.[0].extensions[0] !== 'smepkg') throw new Error('保存先の提案が不正です。');
    return { canceled: false, filePath: path };
  }
  dialog.showSaveDialog = selected;
}
/** 保存先選択を取り消す。@param electron Electron API @returns なし */
function cancelSave({ dialog }: typeof import('electron')): void {
  /** 取消を返す。@param なし @returns 取消結果 */
  async function canceled(): Promise<Electron.SaveDialogReturnValue> { return { canceled: true, filePath: '' }; }
  dialog.showSaveDialog = canceled;
}
/** ファイル選択を取り消す。@param electron Electron API @returns なし */
function cancelOpen({ dialog }: typeof import('electron')): void {
  /** 取消結果を返す。@param なし @returns 選択取消 */
  async function canceled(): Promise<Electron.OpenDialogReturnValue> { return { canceled: true, filePaths: [] }; }
  dialog.showOpenDialog = canceled;
}
/** 日本語のファイルメニューから開く操作を実行する。@param electron Electron API @returns なし */
function invokeOpen({ Menu }: typeof import('electron')): void {
  const item = Menu.getApplicationMenu()?.getMenuItemById('format-conv-open');
  if (!item?.enabled) throw new Error('ファイルを開くメニューが利用できません。');
  item.click();
}
/** Electronを起動する。@param なし @returns アプリ */
async function launch(): Promise<ElectronApplication> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const packaged = test.info().project.name === 'packaged';
  return _electron.launch({ executablePath: packaged ? 'release/StoryMapConv-darwin-arm64/StoryMapConv.app/Contents/MacOS/StoryMapConv' : undefined, args: packaged ? [] : ['dist-format-conv'], env });
}

/** 選択・変換・上書き拒否・取消・形式別表示を確認する。@param なし @returns 検証完了 */
async function workflow(): Promise<void> {
  const app = await launch();
  try {
    const page = await app.firstWindow(), directory = await mkdtemp(join(tmpdir(), 'storymap-conv-ui-'));
    const source = join(directory, 'source.smepkg'), output = join(directory, 'converted.smepkg');
    await writeFile(source, new Uint8Array(await (await documentsBlob(await formatSample())).arrayBuffer()));
    await expect(page.getByRole('heading', { name: '.smepkgをここにドロップ' })).toBeVisible();
    await page.evaluate(/** OSパス付きFileを受け取る検証用入力を置く。@param なし @returns なし */ () => { const input = document.createElement('input'); input.type = 'file'; input.id = 'test-drop'; input.hidden = true; document.body.append(input); });
    await page.locator('#test-drop').setInputFiles(source);
    await page.locator('#test-drop').evaluate(/** 入力で取得したOSファイルをドロップする。@param input 検証用入力 @returns なし */ input => { const dataTransfer = new DataTransfer(); dataTransfer.items.add((input as HTMLInputElement).files![0]); document.getElementById('drop-zone')!.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer })); });
    await expect(page.locator('#format')).toHaveText('データフォーマット v4.0', { timeout: 30000 });
    await expect(page.getByRole('button', { name: '最新のデータフォーマットに変換', exact: true })).toBeVisible();
    await app.evaluate(cancelSave); await page.locator('#convert').click(); await expect(page.getByRole('status')).toHaveText('保存を取り消しました。');
    await app.evaluate(saveFile, output); await page.locator('#convert').click(); await expect(page.getByRole('status')).toContainText('v5.0として保存しました', { timeout: 30000 });
    const bytes = await readFile(output); assertLatest(await inspectPackage(new Blob([bytes]), 'output.smepkg'));
    await page.locator('#convert').click(); await expect(page.getByRole('status')).toContainText('既存ファイルには上書きできません'); expect(await readFile(output)).toEqual(bytes);
    await app.evaluate(chooseFile, output); await page.locator('#choose').click(); await expect(page.locator('#message')).toHaveText('既に最新のデータフォーマットです。', { timeout: 30000 });
    await expect(page.locator('#note')).toContainText('この変換アプリが対応する範囲'); await expect(page.locator('#convert')).toBeHidden();
    const newer = await inspectPackage(new Blob([bytes]), 'newer'); jsonObject(jsonObject(newer.documents['manifest.json']).fileInfo).format = { formatVersion: 5, subsetVersion: 1 };
    const newerPath = join(directory, 'newer.smepkg'); await writeFile(newerPath, new Uint8Array(await (await documentsBlob(newer.documents)).arrayBuffer()));
    await app.evaluate(chooseFile, newerPath); await page.locator('#choose').click(); await expect(page.locator('#update')).toBeVisible(); await expect(page.locator('#update')).toBeDisabled();
    await page.screenshot({ path: 'test-results/format-conv-newer.png' });
    await app.evaluate(chooseFile, source); await page.locator('#choose').click(); await expect(page.locator('#convert')).toBeVisible({ timeout: 30000 });
    await page.screenshot({ path: 'test-results/format-conv-ready.png' });
    await page.evaluate(/** 複数ファイルのドロップを試す。@param なし @returns なし */ () => { const dataTransfer = new DataTransfer(); dataTransfer.items.add(new File(['a'], 'a.smepkg')); dataTransfer.items.add(new File(['b'], 'b.smepkg')); document.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer })); });
    await expect(page.getByRole('status')).toHaveText('.smepkgを1ファイルずつドロップしてください。');
  } finally { await app.close(); }
}
/** 変換結果が最新形式か確認する。@param result 検査結果 @returns なし */
function assertLatest(result: Awaited<ReturnType<typeof inspectPackage>>): void { expect(result.summary.status).toBe('latest'); }
test('変換アプリで形式表示・保存・上書き拒否・最新形式・更新案内を操作する', workflow);

/** エラー除去の説明と保存後の結果を確認する。@param なし @returns 検証完了 */
async function repairWorkflow(): Promise<void> {
  const app = await launch();
  try {
    const page = await app.firstWindow(), directory = await mkdtemp(join(tmpdir(), 'storymap-conv-repair-'));
    const input = await inspectPackage(await documentsBlob(await formatSample()), 'damaged');
    const id = (jsonObject(input.documents['manifest.json']).floorplans as string[])[0];
    const floor = jsonObject(jsonObject(input.documents[`floorplans/${id}.json`]).floorplan);
    jsonObject((floor.fixtures as unknown[])[0]).fixtureVersion = 999;
    const source = join(directory, 'damaged.smepkg'), output = join(directory, 'repaired.smepkg');
    await writeFile(source, new Uint8Array(await (await documentsBlob(input.documents)).arrayBuffer()));
    const before = await readFile(source); await app.evaluate(chooseFile, source); await page.locator('#choose').click();
    await expect(page.locator('#issue-summary')).toContainText('施設「雛形の家」に制約上のエラーが1件', { timeout: 30000 });
    await expect(page.locator('#issues')).toBeHidden(); await expect(page.locator('#convert')).toBeHidden();
    await page.screenshot({ path: 'test-results/format-conv-error-summary.png' });
    await page.getByRole('button', { name: '詳細を見る', exact: true }).click();
    await page.getByRole('button', { name: '閉じる', exact: true }).click(); await expect(page.getByRole('dialog')).toBeHidden();
    await page.getByRole('button', { name: '詳細を見る', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible(); await expect(page.locator('#issues')).toContainText('建具1件');
    await expect(page.locator('#issues')).toContainText('1階'); await expect(page.locator('#issues')).not.toContainText('間取り全体');
    await expect(page.locator('#repair')).toBeVisible();
    await page.screenshot({ path: 'test-results/format-conv-repair.png' });
    await app.evaluate(saveFile, output); await page.locator('#repair').click(); await expect(page.getByRole('status')).toContainText('除去した内容', { timeout: 30000 });
    expect(await readFile(source)).toEqual(before);
    const result = await inspectPackage(new Blob([await readFile(output)]), 'repaired'); assertLatest(result);
    expect(jsonObject(result.documents['manifest.json']).floorplans).toEqual([id]);
    expect(jsonObject(jsonObject(result.documents[`floorplans/${id}.json`]).floorplan).fixtures).toHaveLength(0);
    const fatal = await inspectPackage(await documentsBlob(await formatSample()), 'fatal'); jsonObject(jsonObject(fatal.documents['region.json']).mapInfo).cols = 0;
    const fatalPath = join(directory, 'fatal.smepkg'); await writeFile(fatalPath, new Uint8Array(await (await documentsBlob(fatal.documents)).arrayBuffer()));
    await app.evaluate(chooseFile, fatalPath); await page.locator('#choose').click();
    await expect(page.locator('#issue-summary')).toContainText('パッケージの構造・参照にエラーが1件');
    await page.locator('#details').click(); await expect(page.locator('#repair')).toBeHidden();
    await expect(page.locator('#repair-note')).toContainText('変換を中止');
  } finally { await app.close(); }
}
test('警告と除去範囲を表示して明示的な除去操作から別ファイルへ保存する', repairWorkflow);

/** メニューの日本語表記、不要項目の不在、開く・取消・閉じた画面の復元を確認する。@param なし @returns 検証完了 */
async function nativeMenus(): Promise<void> {
  const application = await launch();
  try {
    const page = await application.firstWindow(); await expect(page.locator('#choose')).toBeVisible();
    await expect(page).toHaveTitle('StoryMapConv'); await expect(page.getByRole('heading',{name:'StoryMapConv',exact:true})).toBeVisible();
    expect(await application.evaluate(/** アプリ名を取得する。@param electron Electron API @returns アプリ名 */({app})=>app.getName())).toBe('StoryMapConv');
    const menu = await application.evaluate(/** メニュー構成を取得する。@param electron Electron API @returns メニューの表示内容 */ ({ Menu }) => Menu.getApplicationMenu()!.items.map(/** メニュー項目を列挙する。@param item メニュー @returns 表示名と子項目 */ item => ({ label: item.label, children: item.submenu?.items.map(/** 子項目の名前を返す。@param child 子項目 @returns 表示名 */ child => child.label) })));
    expect(menu.map(/** 上位メニュー名を返す。@param item メニュー @returns 表示名 */ item => item.label)).toEqual(['StoryMapConv', 'ファイル', 'ウィンドウ']);
    expect(menu[0].children).toContain('StoryMapConvについて'); expect(menu[0].children).toContain('StoryMapConvを終了'); expect(menu[1].children).toEqual(['開く…']);
    expect(menu[2].children).toContain('最小化'); expect(menu[2].children).toContain('拡大／縮小'); expect(menu[2].children).toContain('すべてを手前に移動');
    expect(await application.evaluate(/** 開く操作のショートカットを返す。@param electron Electron API @returns キー割当 */ ({ Menu }) => Menu.getApplicationMenu()!.getMenuItemById('format-conv-open')!.accelerator)).toBe('CmdOrCtrl+O');
    await application.evaluate(cancelOpen); await application.evaluate(invokeOpen); await expect(page.getByRole('status')).toHaveText('選択を取り消しました。');
    const directory = await mkdtemp(join(tmpdir(), 'storymap-conv-menu-')), source = join(directory, 'menu.smepkg');
    await writeFile(source, new Uint8Array(await (await documentsBlob(await formatSample())).arrayBuffer()));
    await application.evaluate(chooseFile, source); await application.evaluate(invokeOpen);
    await expect(page.locator('#file-name')).toHaveText('menu.smepkg'); await expect(page.locator('#convert')).toBeVisible({ timeout: 30000 });
    await page.close();
    const next = application.waitForEvent('window'); await application.evaluate(invokeOpen); const reopened = await next;
    await expect(reopened.locator('#file-name')).toHaveText('menu.smepkg'); await expect(reopened.locator('#convert')).toBeVisible({ timeout: 30000 });
  } finally { await application.close(); }
}
test('日本語メニューの開く・取消・ウィンドウ再作成を操作する', nativeMenus);
