import { gunzipSync } from 'node:zlib';
import { test, expect, _electron } from '@playwright/test';
import { mkdtemp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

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
    if (!options.defaultPath?.endsWith('.storymap') || options.filters?.[0].extensions[0] !== 'storymap') throw new Error('独自拡張子の保存ダイアログではありません。');
    return { canceled: false, filePath: path };
  }
  dialog.showSaveDialog = approved;
}
/** ネイティブメニューから操作を実行する。@param electron Electron API @param id 操作ID @returns なし */
function invokeMenu({ Menu, BrowserWindow }: typeof import('electron'), id: string): void {
  const item = Menu.getApplicationMenu()?.getMenuItemById(id); if (!item?.enabled) throw new Error(`メニュー操作が無効です: ${id}`);
  item.click(undefined, BrowserWindow.getFocusedWindow(), undefined);
}
/** メニュー構成と操作の有効状態を取り出す。@param electron Electron API @returns 操作状態 */
function menuStatus({ Menu }: typeof import('electron')): { labels: string[]; save: boolean; undo: boolean; redo: boolean } {
  const menu = Menu.getApplicationMenu()!;
  return { labels: menu.items.map(
    /** メニュー名を読む。@param item メニュー @returns 名称 */
    (item) => item.label
  ), save: menu.getMenuItemById('save')!.enabled, undo: menu.getMenuItemById('undo')!.enabled, redo: menu.getMenuItemById('redo')!.enabled };
}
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
  for (const window of BrowserWindow.getAllWindows()) window.destroy(); app.quit();
}
/** パッケージ版の起動・preload・保存を検証する。@param なし @returns 検証完了 */
async function nativeWorkflow(): Promise<void> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-LOD-darwin-arm64/StoryMapEditor-LOD.app/Contents/MacOS/StoryMapEditor-LOD', env });
  const nativeProcess = application.process();
  try {
    const page = await application.firstWindow(); await expect(page.locator('.brand')).toHaveCount(0); const initialMenus = await application.evaluate(menuStatus); expect(initialMenus.labels).toContain('ファイル'); expect(initialMenus.labels).toContain('編集'); expect(initialMenus.save).toBe(false);
    await expect(page.locator('#map-canvas')).toBeHidden(); await application.evaluate(invokeMenu, 'new');
    const mapNameInput = page.getByRole('dialog').locator('input[name=name]'); await mapNameInput.fill('文字コピー確認'); await mapNameInput.press('Meta+a'); await application.evaluate(invokeMenu, 'copy'); await mapNameInput.fill(''); await application.evaluate(invokeMenu, 'paste'); await expect(mapNameInput).toHaveValue('文字コピー確認'); await mapNameInput.fill('新しい地域マップ');
    await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    await page.getByRole('button', { name: '水域', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 60, y: 60 } });
    await application.evaluate(invokeMenu, 'undo'); await expect(page.locator('#undo')).toBeDisabled(); await expect(page.locator('#redo')).toBeEnabled();
    await application.evaluate(invokeMenu, 'redo'); await expect(page.locator('#undo')).toBeEnabled();
    await expect(page.locator('[data-edge], .edge-bar')).toHaveCount(0); await expect(page.locator('#browser-edit')).toBeHidden();
    for (const id of ['add-left', 'add-right', 'add-top', 'add-bottom']) {
      await application.evaluate(invokeMenu, id); await page.getByRole('dialog').locator('input[name=count]').fill('2'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    }
    await expect(page.locator('#map-info')).toContainText('132列 × 132行');
    for (let count = 0; count < 4; count++) await application.evaluate(invokeMenu, 'undo');
    await expect(page.locator('#map-info')).toContainText('128列 × 128行');
    await application.evaluate(invokeMenu, 'select-all'); await expect(page.locator('#selection-info')).toHaveText('編集領域内をすべて選択');
    expect(await page.evaluate(
      /** ペイン文字が選択されていないか確認する。@param なし @returns 選択文字 */
      () => window.getSelection()?.toString()
    )).toBe(''); await page.keyboard.press('Escape');
    await application.evaluate(cancelSave); await page.getByRole('button', { name: '保存', exact: true }).click(); await expect(page.locator('#map-name')).toContainText('•');
    const directory = await mkdtemp(join(tmpdir(), 'storymap-editor-')), path = join(directory, 'native.storymap');
    await application.evaluate(approveSave, path); await application.evaluate(invokeMenu, 'save'); await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');
    const bytes = await readFile(path); expect([...bytes.subarray(0, 2)]).toEqual([31, 139]); const doc = JSON.parse(gunzipSync(bytes).toString('utf8'));  expect(Object.keys(doc.paint)).toHaveLength(16); await expect(page.locator('#map-name')).not.toContainText('•');
    await page.getByRole('button', { name: '施設を置く／ドラッグ', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 120, y: 120 } });
    await application.evaluate(invokeMenu, 'copy'); await expect(page.locator('#status')).toContainText('コピーしました'); await application.evaluate(invokeMenu, 'paste'); await expect(page.locator('#status')).toContainText('貼り付け先'); await page.locator('#map-canvas').click({ position: { x: 240, y: 120 } }); await expect(page.locator('#status')).toContainText('複製しました'); await application.evaluate(invokeMenu, 'undo');
    await page.locator('#map-canvas').click({ position: { x: 120, y: 120 } });
    await page.getByRole('button', { name: '間取りの編集', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    await expect(page.locator('#map-name')).toContainText('施設 > 1階');
    await application.evaluate(invokeMenu, 'add-bottom'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click(); await expect(page.locator('#map-info')).toContainText('11行');
    await application.evaluate(invokeMenu, 'undo'); await expect(page.locator('#map-info')).toContainText('10行');
    await page.getByRole('button', { name: '畳', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 100, y: 100 } });
    await page.getByRole('button', { name: '保存', exact: true }).click(); await expect(page.locator('#map-name')).not.toContainText('•');
    const project = JSON.parse(gunzipSync(await readFile(path)).toString('utf8')); expect(project.facilities[0].floorplan.site).toHaveLength(1024); expect(Object.keys(project.facilities[0].floorplan.floors)).toHaveLength(16);
    const chooser = page.waitForEvent('filechooser'); await application.evaluate(invokeMenu, 'open'); await (await chooser).setFiles(path); await expect(page.locator('#status')).toContainText('読み込みました');
    await page.locator('#map-canvas').click({ position: { x: 120, y: 120 }, button: 'right' }); await page.locator('#context').getByRole('button', { name: '間取りの編集', exact: true }).click(); await expect(page.locator('#map-name')).toContainText('施設 > 1階');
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
