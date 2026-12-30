/**
 * @file 製品版での地域の作成、退避、再入場と作品保存を確認する。
 * @see [作業領域](../../../../docs/specs/L2/io.workspace.md)
 *
 * @remarks STORYMAP_TEST_MEASURE=1 で、地域作成・保存、作品読込・図面入場、地域削除のUndoの所要時間（ms）を標準出力に記録する。
 * 作業容量（バイト）や読込時のプロセス別メモリも出力する。未指定または1以外では計測ログを出さず、合否条件は変わらない。
 */
import { buildCandidate } from '../../../../src/features/format-converter/package-file.ts';
import { officialSamplePath } from '../../../../scripts/official-sample.ts';
import { pngPath } from '../../../helpers/evidence.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { selectFacility, enterFloorplan, enterRegionFromWorld, canvasPoint } from '../../../helpers/canvas.ts';
import { CANVAS_METRICS } from '../../../../src/features/canvas/metrics.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { makeTestFixture, encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron } from '@playwright/test';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { packageFloorplanIds, packageMapDocument, loadPackageFloorplan } from '../../../../src/features/persistence/package-file.ts';
import { joinPackage } from '../../../../src/features/persistence/package-schema.ts';
import { parseMapModel } from '../../../../src/features/persistence/map-reader.ts';
import { packageFixture } from '../../../helpers/package.ts';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { TILED_WORK_FORMAT } from '../../../../src/features/persistence/work-tiles.ts';
import { PUBLIC_SAMPLE_FIXTURE, approveOpen, approveSave, rejectSaveDialog, invokeMenu, waitForNativeMenu, replayNativeHistory, savedNativeDocument, menuStatus, buildingMenuState, quitApp, installRasterCounter, nativeRasterCount, resetNativeView, workRegionStore, editMenuState, focusPage } from '../../../helpers/desktop-editor.ts';

for (const fail of [false, true]) test(fail ? '地域から戻る際の退避失敗で編集・移動・保存を停止する' :
  'パッケージ版で地域を作成して作品へ保存する', /** 実アプリの地域作成と保存を確認する。@param なし @returns 完了 */ async () => {
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const directory = await mkdtemp(join(tmpdir(), 'storymap-work-')), path = join(directory, 'work.smepkg');
  env.TMPDIR = directory;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow(); await expect(page.locator('#empty-map')).toBeVisible();
    const measure = page.locator('#map-tools').getByRole('button', { name: '計測', exact: true });
    await expect(measure).toBeDisabled();
    await application.evaluate(approveSave, path); await application.evaluate(invokeMenu, 'new');
    await page.getByRole('dialog').getByLabel('作品名').fill('作品'); await page.getByRole('dialog').getByRole('button', { name: '作成' }).click();
    await page.getByRole('button', { name: '名称範囲', exact: true }).click();
    await page.getByLabel('ワールド表示キャンバス').click({ position: { x: 168, y: 168 } });
    await page.getByRole('dialog').getByLabel('名称', { exact: true }).fill('北方'); await selectChoice(page.getByRole('dialog').getByLabel('文字方向'), '縦書き'); await page.getByRole('dialog').getByRole('switch', { name: '半透明', exact: true }).press('Space'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
    await page.getByRole('button', { name: '地域', exact: true }).click(); await page.getByLabel('ワールド表示キャンバス').click({ position: { x: 104, y: 104 } });
    await page.getByRole('dialog').getByLabel('地域名').fill('地域'); await page.getByRole('dialog').getByRole('button', { name: '作成' }).click();
    const enterAt = performance.now();
    await page.getByRole('button', { name: '地域を編集', exact: true }).click();
    await expect(page.locator('#map-tools')).toBeVisible();
    const enterMs = Math.round(performance.now() - enterAt);
    await expect(measure).toBeEnabled();
    await page.locator('.extension-panel-rail').getByRole('button', { name: 'カラーパレット' }).click();
    const palette = page.locator('.palette-editor:visible'); await expect(palette.getByRole('tab', { name: '地域', exact: true })).toHaveAttribute('aria-selected', 'true');
    await palette.getByRole('tab', { name: 'ワールド' }).click(); await expect(palette.getByRole('button', { name: '追加する' })).toBeDisabled();
    await page.locator('.extension-panel-rail').getByRole('button', { name: 'カラーパレット' }).click(); await expect(palette).toBeHidden();
    await selectChoice(page.locator('#north'), 'right');
    const root = join(directory, 'jp.yubird.storymapeditor-workspace');
    const [run] = await readdir(root), [session] = await readdir(join(root, run));
    const working = join(root, run, session);
    if (fail) {
      const worldFile = JSON.parse(await readFile(join(working, 'world.json'), 'utf8'));
      const firstId = JSON.parse(worldFile.content).regions[0].id;
      const blocked = join(working, `region-${firstId}.json`);
      await mkdir(blocked);
      await page.locator('[data-action=world-back]').click();
      await expect(page.locator('#toast')).toContainText(/EISDIR|ディレクトリ/);
      await expect(page.locator('.shell')).toHaveAttribute('inert', '');
      await rm(blocked, { recursive: true });
      await page.keyboard.press('Meta+z');
      await page.keyboard.press('Meta+s');
      await expect(page.locator('#north')).toHaveValue('right');
      await expect(page.locator('#map-tools')).toBeVisible();
      await expect(page.locator('.shell')).toHaveAttribute('inert', '');
      await expect(readFile(path)).rejects.toMatchObject({ code: 'ENOENT' });
      const buttons = await application.evaluate(
        /** 閉じる確認をキャンセルし選択肢を取得する。@param electron Electron API @returns 確認ダイアログのボタン */
        ({ BrowserWindow, dialog }) => new Promise<string[] | undefined>(
          /** ウィンドウを閉じて確認を待つ。@param resolve 選択肢の通知 @returns なし */
          resolve => {
            const original = dialog.showMessageBoxSync;
            dialog.showMessageBoxSync = /** 先頭のキャンセルを選ぶ。@param args 確認内容と任意の親画面 @returns ボタン番号 */
              (...args: [Electron.MessageBoxSyncOptions] | [Electron.BaseWindow, Electron.MessageBoxSyncOptions]) => {
                dialog.showMessageBoxSync = original;
                resolve((args.length === 1 ? args[0] : args[1]).buttons);
                return 0;
              };
            BrowserWindow.getAllWindows()[0].close();
          }));
      expect(buttons).toEqual(['キャンセル', '保存せず閉じる']);
      await expect(page.locator('.shell')).toHaveAttribute('inert', '');
      await application.evaluate(invokeMenu, 'close-work');
      await page.getByRole('button', { name: '保存せず閉じる' }).click();
      await expect(page.locator('#empty-map')).toBeVisible();
      return;
    }
    await page.locator('[data-action=world-back]').click();
    await expect(page.locator('.world-name')).toBeVisible(); await expect(page.locator('.world-name')).toHaveText('作品');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(readFile(path)).rejects.toMatchObject({ code: 'ENOENT' });
    await page.getByRole('button', { name: '地域', exact: true }).click();
    await page.getByLabel('ワールド表示キャンバス').click({ position: { x: 136, y: 104 } });
    await page.getByRole('dialog').getByLabel('地域名').fill('第二地域');
    await page.getByRole('dialog').getByRole('button', { name: '作成' }).click();
    await page.getByRole('button', { name: '地域を編集', exact: true }).click();
    await selectChoice(page.locator('#north'), 'left');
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
    if (process.env.STORYMAP_TEST_MEASURE === '1') console.info('[地域作成・作品保存]', JSON.stringify({ enterMs, saveMs: Math.round(performance.now() - saveAt), bytes }));
    const work = await WorkPackage.open(new Blob([new Uint8Array(await readFile(path))]));
    const manifest = JSON.parse(new TextDecoder().decode((await work.copyFiles()).get('manifest.json'))); expect(manifest.fileInfo.format).toEqual({ formatVersion: 15, subsetVersion: 1 });
    expect(work.regions).toHaveLength(2); expect((await work.loadRegion(work.regions[1].id)).document.north).toBe('left'); expect((await work.loadRegion(work.regions[0].id)).document.north).toBe('right'); expect(work.drawingBase().drawing.labels[0]).toMatchObject({ name: '北方', writing: 'vertical', translucent: true });
  } finally { await application.evaluate(quitApp); await application.close(); }
});

test('パッケージ版でワールドを作成して表示する', /** 出力アプリの新規作成を検証する。@param なし @returns 完了 */ async () => {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow();
    await focusPage(application, page);
    await expect(page.locator('#empty-map').getByRole('button', { name: '新規作成', exact: true })).toBeVisible();
    await application.evaluate(invokeMenu, 'new');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByLabel('作品名')).toBeVisible();
    await dialog.getByLabel('作品名').fill('世界');
    await dialog.getByRole('button', { name: '作成' }).click();
    await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
    await expect(page.getByText('世界', { exact: true })).toBeVisible();
    await expect.poll(/** 保存メニューが有効か確認する。@param なし @returns メニュー状態 */ async () => (await application.evaluate(menuStatus)).save).toBe(true);
    await page.getByRole('button', { name: '森林', exact: true }).click();
    await expect(page.locator('.world-info').getByText('範囲拡張')).toHaveCount(0);
    for (const command of ['add-left', 'add-right', 'add-top', 'add-bottom']) { await application.evaluate(invokeMenu, command); await expect(page.getByRole('dialog').getByLabel('追加数')).toBeVisible(); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル' }).click(); }
    const canvas = page.getByLabel('ワールド表示キャンバス'); await canvas.click({ position: { x: 96, y: 96 } });
    await page.getByRole('button', { name: '選択', exact: true }).click(); await canvas.click({ position: { x: 96, y: 96 } });
    await expect(page.locator('.world-selection')).toHaveText('森林');
    await waitForNativeMenu(application, 'undo');
    await application.evaluate(invokeMenu, 'undo');
    await waitForNativeMenu(application, 'redo');
    await canvas.click({ position: { x: 96, y: 96 } }); await expect(page.locator('.world-selection')).toHaveText('選択されていません');
    await application.evaluate(invokeMenu, 'redo');
    await expect.poll(/** 最後のRedoが反映されたか調べる。@param なし @returns Redoの可否 */ async () => (await application.evaluate(menuStatus)).redo).toBe(false);
    await canvas.click({ position: { x: 96, y: 96 } }); await expect(page.locator('.world-selection')).toHaveText('森林');
    await page.getByRole('button', { name: '森林', exact: true }).click(); await expect(page.locator('.world-brush-controls')).toBeVisible();
    await expect(page.locator('.world-tools wa-button[data-world-tool=forest] svg')).toHaveCount(1);
    await page.screenshot({ path: pngPath('world-brush-desktop.png') });
    await focusPage(application, page); await page.getByRole('button', { name: '森林', exact: true }).hover(); await page.mouse.down(); await expect(page.getByRole('menu', { name: 'ブラシの描き方' })).toBeVisible(); await page.mouse.up();
    await page.getByRole('menuitemradio', { name: '直線', exact: true }).click(); await expect(page.locator('#tool-tooltip')).toBeHidden();
    await canvas.click({ position: { x: 96, y: 256 } }); await canvas.click({ position: { x: 160, y: 256 } });
    await page.getByRole('button', { name: '選択', exact: true }).click(); await canvas.click({ position: { x: 128, y: 256 } }); await expect(page.locator('.world-selection')).toHaveText('森林');
    await expect(page.locator('.world-tools [data-world-tool=set-route]')).toHaveAttribute('data-icon','arrow-fork');
    await expect(page.locator('.world-tools [data-world-tool=route]')).toBeEnabled();
    for (const name of ['街道', 'その他の道', '線路', 'トンネル', '線路の再接続']) await expect(page.locator('.world-tools').getByRole('button', { name, exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: '目印', exact: true }).click(); await canvas.click({ position: { x: 256, y: 288 } });
    await page.getByRole('dialog').getByLabel('名称', { exact: true }).fill('関所'); await page.getByRole('dialog').getByLabel('補足', { exact: true }).fill('北の目印'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    await expect(page.locator('.world-selection')).toContainText('目印：関所');
    await page.locator('.extension-panel-rail').getByRole('button', { name: 'カラーパレット', exact: true }).click(); await expect(page.getByRole('dialog').getByRole('heading')).toHaveText('カラーパレット');
    await expect(page.getByRole('dialog').getByRole('tab', { name: 'ワールド' })).toHaveAttribute('aria-selected', 'true'); await expect(page.getByRole('dialog').getByRole('tab')).toHaveCount(3);
    await page.screenshot({ path: pngPath('world-palette-desktop.png') });
    const palette = page.getByRole('dialog');
    await expect(palette.getByRole('button', { name: '確定', exact: true })).toBeDisabled();
    await expect(palette.getByRole('button', { name: 'キャンセル', exact: true })).toHaveCount(0);
    await page.locator('.extension-panel-rail').getByRole('button', { name: 'カラーパレット', exact: true }).click();
    await expect(palette).toBeHidden();
    await page.screenshot({ path: pngPath('world-step3-desktop.png') });
    await page.locator('.world-tools [data-world-tool=set-route]').click();
    await canvas.click({position:{x:120,y:120}});await canvas.click({position:{x:360,y:184}});
    await page.locator('.world-pen-actions').getByRole('button', { name: '確定', exact: true }).click();
    await expect(page.locator('.world-tools [data-world-tool=set-route]')).toHaveClass(/active/);
    await page.locator('.world-tools [data-world-tool=route]').click();
    await canvas.click({position:{x:120,y:120}});await canvas.click({position:{x:360,y:184}});
    const result=page.locator('.world-selection');
    await expect(result).toContainText('行程 31.05km');
    await expect(result).toContainText('低速：約10時間20分');
    await expect(result).toContainText('標準：約7時間50分');
    await expect(result).toContainText('高速：約6時間10分');
    await page.screenshot({path:pngPath('world-route-desktop.png')});
  } finally { await application.evaluate(quitApp); await application.close(); }
});

/** ネイティブ保存をキャンセルする。@param electron Electron API @returns なし */
function cancelSave({ dialog }: typeof import('electron')): void {
  const tracked = dialog as typeof dialog & { saveCancelled: boolean };
  tracked.saveCancelled = false;
  /** 保存キャンセル結果を返す。@param なし @returns キャンセル */
  async function cancelled(): Promise<Electron.SaveDialogReturnValue> {
    tracked.saveCancelled = true;
    return { canceled: true, filePath: '' };
  }
  dialog.showSaveDialog = cancelled;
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

/** パッケージ版の起動・preload・保存を検証する。@param なし @returns 検証完了 */
async function nativeWorkflow(): Promise<void> {
  test.setTimeout(120000);
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  const nativeProcess = application.process();
  try {
    const page = await application.firstWindow(); await expect(page.locator('.brand')).toHaveCount(0); const initialMenus = await application.evaluate(menuStatus); expect(initialMenus.labels).toContain('ファイル'); expect(initialMenus.labels).toContain('編集'); expect(initialMenus.save).toBe(false);
    expect(initialMenus.labels).toEqual(['StoryMapEditor', 'ファイル', '編集', 'ウィンドウ', '表示', 'ガイド']);
    expect(initialMenus.about).toBe('StoryMapEditorについて');
    expect(initialMenus.roleLabels).toMatchObject({ quit: 'StoryMapEditorを終了', cut: 'カット', minimize: '最小化', front: 'すべてを手前に移動' });
    expect((await application.evaluate(editMenuState)).cut).toBe(false);
    await expect(page.locator('#map-canvas')).toBeHidden(); await application.evaluate(invokeMenu, 'new');
    const mapNameInput = page.getByRole('dialog').locator('input[name=name]'); await mapNameInput.fill('文字コピー確認'); await mapNameInput.press('Meta+a'); await application.evaluate(invokeMenu, 'copy'); await mapNameInput.fill(''); await application.evaluate(invokeMenu, 'paste'); await expect(mapNameInput).toHaveValue('文字コピー確認');
    /** カットの有効状態を取得する。@param なし @returns 文字入力中ならtrue */
    async function cutEnabled(): Promise<boolean> { return (await application.evaluate(editMenuState)).cut; }
    await expect.poll(cutEnabled).toBe(true); await mapNameInput.press('Meta+a'); await mapNameInput.press('Meta+x'); await expect(mapNameInput).toHaveValue('');
    await application.evaluate(invokeMenu, 'paste'); await expect(mapNameInput).toHaveValue('文字コピー確認'); await mapNameInput.fill('新しい地域マップ');
    await page.getByRole('dialog').getByRole('button', { name: '作成', exact: true }).click();
    await page.getByRole('button', { name: '地域', exact: true }).click(); await page.getByLabel('ワールド表示キャンバス').click({ position: { x: 104, y: 104 } });
    await page.getByRole('dialog').getByLabel('地域名').fill('新しい地域マップ'); await page.getByRole('dialog').getByRole('button', { name: '作成', exact: true }).click(); await page.getByRole('button', { name: '地域を編集', exact: true }).click(); await expect(page.locator('#map-canvas')).toBeVisible();
    await expect.poll(cutEnabled).toBe(false);
    /** 画面から反映された表示メニューの状態を読む。@param なし @returns チェック状態 */
    async function readBuildingMenu():Promise<boolean>{return application.evaluate(buildingMenuState);}
    await expect.poll(readBuildingMenu).toBe(false);
    expect(await application.evaluate(/** 間取り以外では切り替え不可。@param electron OSメニュー @returns 有効か */ ({Menu}) => Menu.getApplicationMenu()?.getMenuItemById('building-names')?.enabled)).toBe(false);
    await page.evaluate(installRasterCounter);
    await page.getByRole('button', { name: '水域', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 60, y: 60 } });
    await expect.poll(readNativeRaster).toBeGreaterThan(0);
    /** パッケージ版のWorkerによる実画像生成数を取得する。@param なし @returns 完成数 */
    async function readNativeRaster(): Promise<number> { return page.evaluate(nativeRasterCount); }
    await waitForNativeMenu(application, 'undo');
    await application.evaluate(invokeMenu, 'undo'); await expect(page.locator('#redo').getByRole('button')).toBeEnabled();
    await expect(page.locator('#map-tools')).toBeVisible(); await expect(page.locator('#undo').getByRole('button')).toBeEnabled();
    await waitForNativeMenu(application, 'undo');
    await application.evaluate(invokeMenu, 'undo'); await expect(page.locator('.world-view')).toBeVisible();
    await expect(page.locator('[data-world-command=undo]').getByRole('button')).toBeDisabled();
    await expect(page.locator('[data-world-command=open-region]')).toBeHidden();
    await waitForNativeMenu(application, 'redo');
    await application.evaluate(invokeMenu, 'redo'); await expect(page.locator('[data-world-command=undo]')).toBeEnabled();
    await page.locator('.world-header [data-world-command=redo]').click();
    await expect(page.locator('#map-tools')).toBeVisible(); await expect(page.locator('#undo').getByRole('button')).toBeEnabled();
    await expect(page.locator('[data-edge], .edge-bar')).toHaveCount(0); await expect(page.locator('#browser-edit')).toBeHidden();
    for (const id of ['add-left', 'add-right', 'add-top', 'add-bottom']) {
      await application.evaluate(invokeMenu, id); await page.getByRole('dialog').locator('input[name=count]').fill('2'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    }
    await expect(page.locator('#map-info')).toContainText('132 × 132');
    for (const size of ['132 × 130', '132 × 128', '130 × 128', '128 × 128']) {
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
    await expect(page.locator('.region-modified')).toBeVisible();
    /** 取消後にネイティブの保存操作が復帰したか確認する。@param なし @returns 保存できるか */
    async function saveEnabled(): Promise<boolean> { return (await application.evaluate(menuStatus)).save; }
    await expect.poll(saveEnabled).toBe(true);
    const directory = await mkdtemp(join(tmpdir(), 'storymap-editor-')), path = join(directory, 'native.smepkg');
    await application.evaluate(approveSave, path); await application.evaluate(invokeMenu, 'save'); await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');
    const bytes = await readFile(path); expect([...bytes.subarray(0, 2)]).toEqual([80, 75]);
    const doc = packageMapDocument(await workRegionStore(new Blob([bytes])), 40);
    expect(Object.keys(doc.paint)).toHaveLength(16); await expect(page.locator('.region-modified')).toBeHidden();
    await application.evaluate(cancelSave); await application.evaluate(invokeMenu, 'save-as'); await page.waitForTimeout(100);
    await application.evaluate(rejectSaveDialog);
    await page.getByRole('button', { name: '施設', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 120, y: 120 } }); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    await focusPage(application, page);
    await waitForNativeMenu(application, 'copy');
    await application.evaluate(invokeMenu, 'copy');
    await expect(page.locator('#status')).toContainText('コピーしました');
    await waitForNativeMenu(application, 'paste');
    await application.evaluate(invokeMenu, 'paste');
    await expect(page.locator('#status')).toContainText('貼り付け先');
    await page.locator('#map-canvas').click({ position: { x: 240, y: 120 } });
    await expect(page.locator('#status')).toContainText('複製しました');
    await replayNativeHistory(application, page, 'undo');
    await page.getByRole('button', { name: '選択', exact: true }).click();
    await page.locator('#map-canvas').click({ position: { x: 120, y: 120 } });
    await expect(page.locator('#selection-info')).toContainText('施設');
    await page.getByRole('button', { name: '間取りを編集', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '作成', exact: true }).click();
    await expect(page.locator('#map-name')).toContainText('施設'); await expect(page.locator('.level-breadcrumb [slot=trigger], .level-breadcrumb:not(:has(wa-dropdown))')).toHaveText('1階'); await page.locator('#stage').evaluate(resetNativeView, VIEW_MARGIN);
    await application.evaluate(invokeMenu, 'add-bottom'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click(); await expect(page.locator('#map-info')).toContainText('10 × 11');
    await replayNativeHistory(application, page, 'undo'); await expect(page.locator('#map-info')).toContainText('10 × 10');
    await page.getByRole('button', { name: '畳', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 100, y: 100 } });
    await page.getByRole('button', { name: '保存', exact: true }).click(); await expect(page.locator('.region-modified')).toBeHidden();
    const savedStore = await workRegionStore(new Blob([await readFile(path)])), savedRegion = packageMapDocument(savedStore, 40);
    const savedPlan = await loadPackageFloorplan(savedRegion, savedRegion.facilities[0], savedStore, false, 40);
    expect(savedPlan.site).toHaveLength(1024); expect(Object.keys(savedPlan.floors)).toHaveLength(16);
    const alternate = join(directory, 'alternate.smepkg'); await application.evaluate(approveSave, alternate); await application.evaluate(invokeMenu, 'save-as'); await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました'); await expect.poll(readAlternate).toBe(true);
    /** 別名保存の完了を確認する。@param なし @returns ファイルが読めるか */
    async function readAlternate(): Promise<boolean> { try { await readFile(alternate); return true; } catch { return false; } }
    await application.evaluate(rejectSaveDialog); await application.evaluate(invokeMenu, 'save'); await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');
    await expect.poll(/** 保存後に開く操作が可能になるまで待つ。@param なし @returns メニューが有効か */ async () => application.evaluate(/** 開く項目の状態を取る。@param electron Electron API @returns 有効か */ ({ Menu }) => !!Menu.getApplicationMenu()?.getMenuItemById('open')?.enabled)).toBe(true);
    await application.evaluate(approveOpen,path); await application.evaluate(invokeMenu, 'open'); await expect(page.locator('#status')).toContainText('読み込みました');
    await page.getByLabel('ワールド表示キャンバス').click({ position: { x: 104, y: 104 } }); await expect(page.getByRole('button', { name: '地域を編集', exact: true })).toBeEnabled(); await page.getByRole('button', { name: '地域を編集', exact: true }).click(); await expect(page.locator('#map-canvas')).toBeVisible();
    await page.evaluate(/** 保存直後の間取り検証をメニュー確認まで保留する。@param なし @returns なし */ () => {
      const NativeWorker = window.Worker;
      window.Worker = class extends NativeWorker {
        /** 間取り検証Workerへの最初の要求だけを保留する。@param url Worker URL @param options 起動設定 @returns Worker */
        constructor(url: URL | string, options?: WorkerOptions) {
          super(url, options);
          if (!String(url).includes('package-validation.worker')) return;
          window.Worker = NativeWorker;
          this.postMessage = /** 検証を再開する操作を登録する。@param request 検証要求 @returns なし */ (request: unknown) => {
            window.releasePackageRead = /** 元のWorkerへ要求を渡す。@param なし @returns なし */ () => super.postMessage(request);
          };
        }
      };
    });
    await application.evaluate(invokeMenu, 'save'); await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');
    await page.locator('#map-canvas').click({ position: { x: 120, y: 120 }, button: 'right' }); const openPlan = page.locator('#context').getByRole('button', { name: '間取りを編集', exact: true });
    await expect(openPlan).toBeDisabled(); await expect(page.locator('#context [role=status]')).toHaveText('間取りを検証中…');
    await page.evaluate(/** 間取りの検証を再開する。@param なし @returns なし */ () => window.releasePackageRead!());
    await expect(openPlan).toBeEnabled(); await expect(page.locator('#context [role=status]')).toHaveCount(0);
    await openPlan.click(); await expect(page.locator('#map-name')).toContainText('施設'); await expect(page.locator('.level-breadcrumb [slot=trigger], .level-breadcrumb:not(:has(wa-dropdown))')).toHaveText('1階'); await page.locator('#stage').evaluate(resetNativeView, VIEW_MARGIN);
    await page.screenshot({ path: pngPath('desktop.png') });
    await page.getByRole('button', { name: '畳', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 132, y: 100 } }); await expect(page.locator('.region-modified')).toBeVisible();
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

/** 製品版のダミーデータでマップの既存操作と間取りの統一操作を検証する。@param なし @returns 完了 */
async function nativeInteractionParity(): Promise<void> {
  const { rectangle, point } = await import('../../../../src/utils/grid.ts');
  const { makeObject } = await import('../../../../src/features/placed-assets/objects.ts');
  const { applyPalette } = await import('../../../../src/features/palette/palette.ts');
  const env: Record<string,string> = {}; for (const [name,value] of Object.entries(process.env)) if (name !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[name] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  const directory = await mkdtemp(join(tmpdir(), 'storymap-interaction-')), path = join(directory, 'dummy.smepkg');
  try {
    const page = await application.firstWindow(), doc = createDocument(32,32), facility = addFacility(doc,2,2);
    doc.labels = [{ id:'dummy-label', name:'ダミー範囲', cells:rectangle({x:24,y:24},{x:31,y:31}), label:point(28,28,4), fontSize:20 }];
    const plan = createFloorplan(doc,facility,false); facility.floorplan = plan; plan.entrances = []; plan.site = rectangle({x:0,y:0},{x:47,y:47}); plan.cols = 12; plan.rows = 12; plan.labels = [{ id: 'plan-dummy-label', name: '室内範囲', cells: rectangle({x:8,y:24},{x:15,y:31}), label: point(12,28,4), fontSize:20 }];
    for (const value of rectangle({x:0,y:0},{x:23,y:47})) plan.floors[value] = 'wood';
    for (const [kind,x] of [['furniture',2],['landscape',7]] as const) { const item = makeObject(kind,x,2,4); applyPalette(doc,'floorplan',item,doc.palettes.floorplan[0].id); plan.objects.push(item); }
    await page.locator('#file').setInputFiles({name:'dummy.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});
    await expect(page.locator('#status')).toContainText('読み込みました');
    await enterRegionFromWorld(page);
    await focusPage(application, page);
    await application.evaluate(approveSave,path);
    await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);
    /** 分割セル座標で実ウィンドウをドラッグする。@param a 始点 @param b 終点 @param confirmRegionPoint 地域の座標表示で終点への到達を待つか @returns 完了 */
    async function dragNative(a: number[], b: number[], confirmRegionPoint = false): Promise<void> {
      await page.locator('#stage').evaluate(resetNativeView, VIEW_MARGIN);
      const box = (await page.locator('#map-canvas').boundingBox())!;
      const start = await canvasPoint(page, { x: a[0] / doc.division, y: a[1] / doc.division });
      const end = await canvasPoint(page, { x: b[0] / doc.division, y: b[1] / doc.division });
      await page.mouse.move(box.x + start.x, box.y + start.y);
      await page.mouse.down();
      try {
        await page.mouse.move(box.x + end.x, box.y + end.y, { steps: 8 });
        if (confirmRegionPoint) {
          const target = point(Math.floor(b[0]), Math.floor(b[1]), doc.division);
          await expect(page.locator('#coordinates')).toContainText(`X=${target.X} SX=${target.SX} Y=${target.Y} SY=${target.SY}`);
        }
      } finally {
        await page.mouse.up();
      }
    }
    /** 分割セル中央を実ウィンドウでクリックする。@param x 横 @param y 縦 @param shift 消去 @returns 完了 */
    async function clickNative(x:number,y:number,shift=false):Promise<void>{await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);await page.locator('#map-canvas').click({position:{x:32+(x+.5)*8,y:32+(y+.5)*8},modifiers:shift?['Shift']:[]});}
    /** ネイティブ保存後のダミー文書を読む。@param なし @returns 文書 */
    async function snapshot(): Promise<typeof doc> {
      const saved = await savedNativeDocument(application, path);
      await expect(page.locator('#loading-dialog')).toBeHidden();
      return saved;
    }
    await clickNative(10,10);
    await dragNative([12,12],[16,16]); expect((await snapshot()).facilities[0].cells).toHaveLength(81);
    await dragNative([10.5, 10.5], [14.5, 10.5], true);
    const moved = (await snapshot()).facilities[0]; expect(moved.origin.SX).toBe(0);expect(moved.origin.X).toBe(3);
    await replayNativeHistory(application,page,'undo'); expect((await snapshot()).facilities[0].origin.X).toBe(2);
    await replayNativeHistory(application,page,'redo'); expect((await snapshot()).facilities[0].origin.X).toBe(3);
    await clickNative(14,10); await page.getByRole('button',{name:'形状を変更',exact:true}).click();
    const beforeBrush=(await snapshot()).facilities[0].cells;
    await clickNative(22,10); expect((await snapshot()).facilities[0].cells).toEqual(beforeBrush);
    await page.getByRole('group', { name: '形状変更パレット' }).getByRole('button', { name: '消しゴム', exact: true }).click();
    await clickNative(22,10);
    await page.getByRole('button',{name:'形状を確定',exact:true}).click();
    expect((await snapshot()).facilities[0].cells).toEqual(beforeBrush);
    await dragNative([21,17],[22,18]); expect((await snapshot()).facilities[0].cells).toHaveLength(121);
    await replayNativeHistory(application,page,'undo'); expect((await snapshot()).facilities[0].cells).toHaveLength(81);
    await clickNative(14,10);
    await page.getByRole('button',{name:'形状を変更',exact:true}).click();
    await page.locator('#brush-size').focus(); await page.keyboard.press('Home');
    await page.getByRole('group', { name: '形状変更パレット' }).getByRole('button', { name: '消しゴム', exact: true }).click();
    await clickNative(16,12);
    await page.getByRole('button',{name:'形状を確定',exact:true}).click();
    const holed = (await snapshot()).facilities[0].cells; expect(holed).toHaveLength(80);
    await dragNative([21,17],[22,18]); expect((await snapshot()).facilities[0].cells).toEqual(holed);
    await clickNative(14,10); await page.getByRole('button',{name:'形状を変更',exact:true}).click();
    await page.locator('#brush-size').focus(); await page.keyboard.press('Home'); await clickNative(16,12);
    await page.getByRole('button',{name:'形状を確定',exact:true}).click();
    await dragNative([21,17],[22,18]); expect((await snapshot()).facilities[0].cells).toHaveLength(121);
    await replayNativeHistory(application,page,'undo');
    await clickNative(26,26); await dragNative([32,32],[34.5,34.5],true);
    const resizedLabel=(await snapshot()).labels[0];expect(resizedLabel.cells).toHaveLength(121);
    await dragNative([26,26],[30,26]);expect((await snapshot()).labels[0].cells).toContain('28,24');
    await page.locator('#map-canvas').click({position:{x:32+30*8,y:32+26*8},button:'right'});await page.locator('#context').getByRole('button',{name:'形状を変更',exact:true}).click();
    const shapePalette = page.getByRole('group', { name: '形状変更パレット' });
    await expect(shapePalette).toBeVisible();
    await clickNative(40,28);
    await expect(page.locator('#undo').getByRole('button')).toBeEnabled();
    expect((await snapshot()).labels[0].cells).not.toContain('40,28');
    await expect(shapePalette).toBeVisible();
    await expect(page.locator('#selection-actions wa-button')).toHaveText(['形状を確定', '形状編集をキャンセル']);
    await page.getByRole('button',{name:'形状編集をキャンセル',exact:true}).click();
    expect((await snapshot()).labels[0].cells).not.toContain('40,28');
    await page.screenshot({path:pngPath('native-map-interaction.png')});
    const mapBeforePlan=await snapshot();
    await clickNative(14,10);await page.getByRole('button',{name:'間取りを編集',exact:true}).click();

    await expect(page.locator('#plan-tools')).toBeVisible();await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);
    /** ダミー文書から対象設置物を取り出す。@param current 保存文書 @param id 設置物ID @returns 設置物 @throws 対象がなければ例外 */
    function objectIn(current: typeof doc, id: string): typeof plan.objects[number] { for (const object of current.facilities[0].floorplan!.objects) if (object.id === id) return object; throw new Error('設置物がありません。'); }
    for (const item of plan.objects) {
      await clickNative(item.kind==='furniture'?9:29,9);await expect(page.locator('#selection-details')).toContainText('面積');
      await page.getByRole('button',{name:'形状を変更',exact:true}).click();await expect(page.getByRole('group', { name: '形状変更パレット' })).toBeVisible();
      const x=item.kind==='furniture'?14:34, before=objectIn(await snapshot(),item.id).cells;
      await clickNative(x,9);expect(objectIn(await snapshot(),item.id).cells).toEqual(before);
      await page.getByRole('group', { name: '形状変更パレット' }).getByRole('button', { name: '消しゴム', exact: true }).click();
      await clickNative(x,9);
      await page.getByRole('button',{name:'形状を確定',exact:true}).click();
      expect(objectIn(await snapshot(),item.id).cells).toEqual(before);
      const left=item.kind==='furniture'?8:28;
      await dragNative([left+4,12],[left+6,14]);expect(objectIn(await snapshot(),item.id).cells).toHaveLength(36);
      await replayNativeHistory(application,page,'undo');expect(objectIn(await snapshot(),item.id).cells).toHaveLength(16);
    }
    await page.locator('#map-canvas').click({position:{x:32+10*8,y:32+26*8},button:'right'});
    await page.locator('#context').getByRole('button',{name:'形状を変更',exact:true}).click();
    await expect(page.getByRole('button',{name:'形状を確定',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'形状を確定',exact:true}).click();
    const after=await snapshot();expect(after.labels).toEqual(mapBeforePlan.labels);expect(after.facilities[0].cells).toEqual(mapBeforePlan.facilities[0].cells);expect(after.facilities[0].origin).toEqual(mapBeforePlan.facilities[0].origin);
    await page.screenshot({path:pngPath('native-plan-interaction.png')});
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
    await page.locator('#file').setInputFiles({name:'no-selection-list.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});
    await expect(page.locator('#status')).toContainText('読み込みました');await expect(page.locator('#objects')).toHaveCount(0);
    await enterRegionFromWorld(page);
    await expect(page.getByText('施設・名称・行き先を選択',{exact:true})).toHaveCount(0);
    await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);
    await page.locator('#map-canvas').click({position:{x:112,y:112}});await expect(page.locator('#selection-info')).toContainText('選択確認用施設');
    await page.getByRole('button',{name:'間取りを編集',exact:true}).click();
    await expect(page.locator('#plan-tools')).toBeVisible();await expect(page.locator('#objects')).toHaveCount(0);
    await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);
    await page.getByRole('button',{name:'板張り',exact:true}).click();await page.locator('#map-canvas').click({position:{x:112,y:112}});
    await page.locator('#plan-tools').getByRole('button',{name:'選択',exact:true}).click();await page.locator('#map-canvas').click({position:{x:112,y:112}});
    await expect(page.locator('#selection-info')).toHaveText('板張り');await expect(page.getByRole('button',{name:'形状を変更',exact:true})).toBeVisible();
  } finally {await application.evaluate(quitApp);await application.close();}
}

test('選択プルダウンを削除しても両モードのキャンバス選択は利用できる',nativeWithoutSelectionList);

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

/** 製品版でパッケージを編集し、保存・再読込・取消・別名保存を確認する。@param なし @returns 検証完了 */
async function nativePackageOpen(): Promise<void> {
  const doc = packageFixture(), facility = doc.facilities[0], directory = await mkdtemp(join(tmpdir(), 'smepkg-desktop-')), path = join(directory, 'test.smepkg');
  const { point } = await import('../../../../src/utils/grid.ts');
  const plan = facility.floorplan!;
  const wall = {id:crypto.randomUUID(),kind:'wall' as const,start:point(4,4,4),end:point(12,4,4)};
  plan.walls.push(wall);
  plan.fixtures.push({...makeTestFixture(wall,4,'window',1,4),sourcePresetName:'中庭の窓'});
  const original = await encodeFixture(JSON.stringify(doc)); await writeFile(path, original);
  const originalStore = await workRegionStore(new Blob([new Uint8Array(original)])), ids = packageFloorplanIds(originalStore.region);
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow(); await page.locator('#file').setInputFiles(path);
    /** 保存メニューが使えるようになってから一度だけ実行する。@param mode 保存方法 @returns 起動完了 */
    async function invokeSave(mode: 'save' | 'save-as'): Promise<void> {
      await focusPage(application, page);
      await waitForNativeMenu(application, mode);
      await application.evaluate(invokeMenu, mode);
    }
    await expect(page.locator('#status')).toContainText('作品を読み込みました'); await enterRegionFromWorld(page); await expect(page.locator('#map-name')).toContainText(doc.name);
    await application.evaluate(rejectSaveDialog);
    await selectFacility(page, facility); await enterFloorplan(page); await expect(page.locator('#map-name')).toContainText(facility.name);
    await page.getByRole('button', { name: '敷地', exact: true }).click(); await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 1.5, y: 1.5 }) });
    await page.locator('[data-action=map-back]').click();

    await expect(page.locator('#map-tools')).toBeVisible(); await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('#status')).toBeEmpty();
    expect(await readFile(path)).toEqual(Buffer.from(original));
    await selectFacility(page, facility); await enterFloorplan(page); await expect(page.locator('#map-name')).toContainText(facility.name);
    await page.locator('[data-action=map-back]').click(); await expect(page.locator('#map-tools')).toBeVisible();
    await invokeSave('save'); await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
    const stored = await workRegionStore(new Blob([await readFile(path)])), saved = parseMapModel(JSON.stringify(joinPackage(await stored.allDocuments())));
    const untouched = doc.facilities[1], untouchedId = ids.get(untouched.id)!;
    expect(await stored.floorplan(untouchedId, untouched.id)).toEqual(await originalStore.floorplan(untouchedId, untouched.id));
    expect(saved.facilities[0].floorplan!.fixtures[0].sourcePresetName).toBe('中庭の窓');
    expect(packageFloorplanIds(stored.region)).toEqual(ids); expect(saved.facilities[0].floorplan!.site.length).toBeGreaterThan(facility.floorplan!.site.length); expect(saved.facilities[1].floorplan!.objects[0].name).toBe('棚');
    await selectFacility(page, facility); await enterFloorplan(page);
    await page.getByRole('button', { name: '敷地', exact: true }).click(); await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 3.5, y: 1.5 }) });
    const beforeFailure = await readFile(path); await application.evaluate(approvePackageSave, join(directory, 'missing', 'failure.smepkg')); await invokeSave('save-as');
    await expect(page.locator('#toast')).toContainText('ENOENT'); await expect(page.locator('#loading-dialog')).toBeHidden(); await expect(page.locator('#plan-tools')).toBeVisible(); await expect(page.locator('#undo').getByRole('button')).toBeEnabled(); expect(await readFile(path)).toEqual(beforeFailure);
    await page.evaluate(/** 次回保存で保存先の選択を必要にする。@param なし @returns 完了 */ async () => { await window.desktop!.setProjectFile(null); }); await application.evaluate(cancelSave);
    await invokeSave('save-as');
    await expect.poll(
      /** 保存ダイアログが実際に取り消されたか調べる。@param なし @returns 取消済みか */
      () => application.evaluate(
        /** ダイアログの取消結果を読む。@param electron Electron API @returns 取消済みか */
        ({ dialog }) => (dialog as typeof dialog & { saveCancelled: boolean }).saveCancelled
      )
    ).toBe(true);
    await expect(page.locator('#loading-dialog')).toBeHidden(); await expect(page.locator('#plan-tools')).toBeVisible(); await expect(page.locator('#undo').getByRole('button')).toBeEnabled();
    const copied = join(directory, 'copy.smepkg'); await application.evaluate(approvePackageSave, copied);
    await invokeSave('save-as'); await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
    await page.locator('[data-action=map-back]').click(); await expect(page.locator('#map-tools')).toBeVisible();
    await expect(page.locator('#status')).toBeEmpty();
    const copyStore = await workRegionStore(new Blob([await readFile(copied)])); expect(packageFloorplanIds(copyStore.region)).toEqual(ids);
    const copyDoc = parseMapModel(JSON.stringify(joinPackage(await copyStore.allDocuments()))); expect(copyDoc.facilities[0].floorplan!.site.length).toBeGreaterThan(saved.facilities[0].floorplan!.site.length);
    expect(copyDoc.facilities[0].floorplan!.fixtures[0].sourcePresetName).toBe('中庭の窓');
    const another = join(directory, 'save-as.smepkg'); await application.evaluate(approvePackageSave, another); await invokeSave('save-as');
    /** 別名保存したファイルの書き込み完了を待つ。@param なし @returns 完了したか */
    async function savedAsReady(): Promise<boolean> { try { await workRegionStore(new Blob([await readFile(another)])); return true; } catch { return false; } }
    await expect.poll(savedAsReady).toBe(true); await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
    const anotherStore = await workRegionStore(new Blob([await readFile(another)])); expect(packageFloorplanIds(anotherStore.region)).toEqual(ids);
    expect(parseMapModel(JSON.stringify(joinPackage(await anotherStore.allDocuments())))).toEqual(copyDoc);
    await page.locator('#file').setInputFiles(another); await expect(page.locator('#status')).toHaveText('作品を読み込みました。'); await enterRegionFromWorld(page); await selectFacility(page, doc.facilities[1]); await enterFloorplan(page); await expect(page.locator('#map-name')).toContainText('第二施設');
    await page.locator('[data-action=map-back]').click(); await expect(page.locator('#map-tools')).toBeVisible(); await selectFacility(page, doc.facilities[1]);
    await page.getByRole('button', { name: '施設を削除', exact: true }).click(); await application.evaluate(rejectSaveDialog); await invokeSave('save');
    /** 保存済みファイルの間取り数を取得する。@param なし @returns 間取り数、処理中なら負数 */
    async function savedPlanCount(): Promise<number> { try { return packageFloorplanIds((await workRegionStore(new Blob([await readFile(another)]))).region).size; } catch { return -1; } }
    await expect.poll(savedPlanCount).toBe(1); await expect(page.locator('#loading-dialog')).toBeHidden();
    await application.evaluate(invokeMenu, 'undo');
    await expect(page.locator('#redo').getByRole('button')).toBeEnabled();
    await invokeSave('save'); await expect.poll(savedPlanCount).toBe(2);
    const restoredStore = await workRegionStore(new Blob([await readFile(another)])), restored = parseMapModel(JSON.stringify(joinPackage(await restoredStore.allDocuments())));
    expect(restored.facilities[1].floorplan).toEqual(copyDoc.facilities[1].floorplan);
  } finally { await application.evaluate(quitApp); await application.close(); }
}

test('製品版でパッケージの保存・取消・アンロード後の再表示・別名保存を行う', nativePackageOpen);

/** 固定テスト用セーブを製品版Workerで検証し、全施設の間取りと復帰を確認する。@param path 検証する作品 @param source 変換前の原本 @returns 検証完了 */
async function nativeReferencePackage(path: string, source?: string): Promise<void> {
  test.setTimeout(120000);
  const before = await readFile(path);
  const work = await WorkPackage.open(new Blob([before])), regionId = work.regions[0].id, store = await work.regionStore(regionId), doc = packageMapDocument(store);
  expect(work.regions).toHaveLength(7);
  expect(work.commentData.comments).toHaveLength(28);
  expect(doc.name).toBe('岡山城下');
  const referenceFacility=doc.facilities.find(/** 大規模な登録棟を含む施設を探す。@param facility 施設 @returns 対象か */ facility=>facility.name==='備前藩営勧業所');
  expect(referenceFacility).toBeDefined();
  const referenceFloor=await loadPackageFloorplan(doc,referenceFacility!,store);
  expect(referenceFloor.tunnels ?? []).toHaveLength(0);
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const temporary = await mkdtemp(join(tmpdir(), 'storymap-reference-workspace-'));
  env.TMPDIR = temporary;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow();
    if (source) {
      await page.locator('#file').setInputFiles(source);
      await expect(page.locator('#status')).toContainText('StoryMapConverterで変換してください。対応形式はv15.0・v15.1です。');
    }
    const started = performance.now();
    await page.locator('#file').setInputFiles(path);
    await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
    const worldAt = performance.now();
    await expect(page.locator('#status')).toHaveText('作品を読み込みました。');
    const worldCanvas=page.getByLabel('ワールド表示キャンバス');
    /** 保存時の表示範囲と倍率に合わせて対象地域を画面内に出して選ぶ。@param region 選択する地域 @returns 選択完了 */
    async function selectReferenceRegion(region: typeof work.regions[number]):Promise<void> {
      const scale=16*Number(await page.locator('.world-zoom input').inputValue())/100;
      const {X,Y}=region.position, origin=CANVAS_METRICS.rulerPx+VIEW_MARGIN;
      const point={x:origin+(X+.5)*scale,y:origin+(Y+.5)*scale};
      const position=await page.locator('.world-stage').evaluate(/** 地域を表示枠内に収める。@param stage 表示枠 @param at 地域の位置 @returns キャンバス上の位置 */ (stage,at)=>{
        stage.scrollTo(at.x-stage.clientWidth/2,at.y-stage.clientHeight/2);
        return {x:at.x-stage.scrollLeft,y:at.y-stage.scrollTop};
      },point);
      await worldCanvas.click({position});
    }
    await expect(page.locator('.world-region-validation.checking')).toHaveCount(0, {timeout: 60000});
    await expect(page.locator('.world-region-validation.error')).toHaveCount(0);
    const openRegion = page.getByRole('button', { name: '地域を編集', exact: true });
    const floorplanTimes: number[] = [];
    /** 検証済みの地域を選んで開く。@param region 地域ポイント @param map 保存された地域 @returns 入場可能時刻と地域表示時刻 */
    async function enterReferenceRegion(region: typeof work.regions[number], map: typeof doc): Promise<{readyAt:number,regionAt:number}> {
      await selectReferenceRegion(region);
      await expect(page.locator('.world-info [data-selection-details]')).not.toContainText('検証中', { timeout: 30000 });
      await expect(page.locator('.world-info [data-selection-details]')).not.toContainText('検証失敗');
      await expect(openRegion).toBeEnabled({ timeout: 30000 });
      const readyAt = performance.now();
      await openRegion.click();
      await expect(page.locator('#map-tools')).toBeVisible({ timeout: 30000 });
      await expect(page.locator('#map-name')).toContainText(map.name);
      return { readyAt, regionAt: performance.now() };
    }
    /** 地域内の間取りを持つ全施設を開き、都度地域へ戻る。@param map 保存された地域 @returns 入場した施設数 */
    async function visitFloorplans(map: typeof doc): Promise<number> {
      const plans=map.facilities.filter(/** 間取りを持つ施設を選ぶ。@param facility 施設 @returns 間取りの有無 */ facility=>facility.floorplanId);
      if (!plans.length) return 0;
      await page.getByRole('button', { name: '全体表示', exact: true }).click();
      for (let count = 0; count < 20; count++) await page.getByRole('button', { name: '拡大', exact: true }).click();
      await expect(page.locator('#zoom input')).toHaveValue('300');
      for (const facility of plans) {
        await selectFacility(page, facility, map.division);
        await expect(page.locator('#selection-info')).toContainText(facility.name);
        await expect(page.locator('#selection-actions [data-action=floorplan]')).toBeEnabled({ timeout: 20000 });
        const floorplanAt = performance.now();
        await enterFloorplan(page);
        await expect(page.locator('#map-name')).toContainText(facility.name);
        floorplanTimes.push(Math.round(performance.now() - floorplanAt));
        await page.locator('[data-action=map-back]').click();
        await expect(page.locator('#map-tools')).toBeVisible({ timeout: 30000 });
      }
      await expect(page.locator('.plan-validation')).toHaveCount(0);
      return plans.length;
    }
    const { readyAt, regionAt } = await enterReferenceRegion(work.regions[0], doc);
    const root = join(temporary, 'jp.yubird.storymapeditor-workspace');
    const [run] = await readdir(root), runDirectory = join(root, run);
    let working: string | undefined;
    for (const session of await readdir(runDirectory)) {
      const candidate = join(runDirectory, session);
      const key = `floorplan-${referenceFacility!.floorplanId}`;
      if ((await readdir(candidate)).includes('prepared-' + key)) working = candidate;
    }
    expect(working).toBeDefined();
    const regionDirectory = join(working!, `prepared-region-${regionId}`), planDirectory = join(working!, `prepared-floorplan-${referenceFacility!.floorplanId}`);
    const savedRegion = JSON.parse(await readFile(join(regionDirectory, 'model.json'), 'utf8'));
    const savedPlan = JSON.parse(await readFile(join(planDirectory, 'model.json'), 'utf8'));
    expect(JSON.parse(savedRegion.content)).not.toHaveProperty('paint');
    expect(JSON.parse(savedPlan.content)).not.toHaveProperty('floors');
    const originalFiles = await work.copyFiles();
    for (const [directory, names] of [[regionDirectory, savedRegion.names], [planDirectory, savedPlan.names]] as [string, string[]][]) {
      expect(names.some(/** 目録のパスを探す。@param name パス @returns 目録か */ name => name.endsWith('/index.json'))).toBe(true);
      for (const name of names) expect(new Uint8Array(await readFile(join(directory, name)))).toEqual(originalFiles.get(name));
    }
    let visited = await visitFloorplans(doc);
    expect(visited).toBe(2);
    if (process.env.STORYMAP_TEST_MEASURE === '1') {
      let bytes = 0;
      for (const file of await readdir(working!, { recursive: true, withFileTypes: true })) if (file.isFile()) bytes += (await stat(join(file.parentPath, file.name))).size;
      const memory = await application.evaluate(/** Electronのプロセス別メモリを読む。@param electron Electron API @returns プロセス別メモリ */ ({ app }) => app.getAppMetrics());
      console.info('[作品読込・図面入場]', JSON.stringify({ worldMs: Math.round(worldAt - started), readyMs: Math.round(readyAt - worldAt), regionMs: Math.round(regionAt - readyAt), floorplanMs: floorplanTimes, bytes, memory }));
    }
    const savedPath=join(temporary,'sample.smepkg');
    await focusPage(application,page); await application.evaluate(approveSave,savedPath); await savedNativeDocument(application,savedPath,'save-as');
    const savedWork=await WorkPackage.open(new Blob([await readFile(savedPath)])), saved=await savedWork.regionStore(regionId);
    const savedFiles=await savedWork.copyFiles(), manifest=JSON.parse(new TextDecoder().decode(savedFiles.get('manifest.json')));
    expect(manifest.fileInfo.format).toEqual(TILED_WORK_FORMAT);
    expect(packageMapDocument(saved).tunnels).toEqual(doc.tunnels);
    expect(savedWork.commentData).toEqual(work.commentData);
    expect(savedWork.fixturePresets).toEqual(work.fixturePresets);
    expect(savedWork.regions).toEqual(work.regions);
    expect(savedWork.travelModes).toEqual(work.travelModes);
    expect(savedWork.drawingBase().drawing.routes).toEqual(work.drawingBase().drawing.routes);
    for (const region of work.regions) {
      const original=await work.regionStore(region.id), copy=await savedWork.regionStore(region.id);
      expect(packageMapDocument(copy).routes).toEqual(packageMapDocument(original).routes);
      expect(packageFloorplanIds(copy.region)).toEqual(packageFloorplanIds(original.region));
      for(const id of packageFloorplanIds(original.region).values()) expect(await copy.floorplanBytes(id)).toEqual(await original.floorplanBytes(id));
    }
    await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。', { timeout: 30000 });
    await focusPage(application, page);
    await waitForNativeMenu(application, 'add-left');
    await application.evaluate(invokeMenu, 'add-left');
    await page.getByRole('dialog').locator('input[name=count]').fill('1');
    await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    await expect(page.locator('#map-info dd').first()).toHaveText(`${doc.cols + 1} × ${doc.rows}`);
    const shiftedPath = join(temporary, 'shifted.smepkg');
    await application.evaluate(approveSave, shiftedPath);
    await application.evaluate(/** 保存先を選んでいる間に編集ウィンドウから離れた状態を再現する。@param electron Electron API @returns なし */ ({ BrowserWindow, dialog }) => {
      const choosePath = dialog.showSaveDialog;
      /** この保存だけウィンドウを背面にして、通常の試験用保存先を返す。@param args 保存ダイアログの引数 @returns 保存先 */
      dialog.showSaveDialog = function (...args: unknown[]): Promise<Electron.SaveDialogReturnValue> {
        dialog.showSaveDialog = choosePath;
        BrowserWindow.getFocusedWindow()?.blur();
        return Reflect.apply(choosePath, dialog, args);
      };
    });
    await savedNativeDocument(application, shiftedPath, 'save-as');
    const shifted = await WorkPackage.open(new Blob([await readFile(shiftedPath)])), files = await shifted.copyFiles();
    const prefix = `tiles/regions/${regionId}/`;
    const indexPath = prefix + 'index.json', decoder = new TextDecoder();
    const originalTiles = JSON.parse(decoder.decode(savedFiles.get(indexPath))).layers.terrain.tiles;
    const after = JSON.parse(decoder.decode(files.get(indexPath))).layers.terrain.tiles;
    expect(after).toEqual(originalTiles.map(/** 追加列の分だけタイルを移動する。@param tile タイル @returns 編集後のタイル */ (tile: { x: number }) => ({ ...tile, x: tile.x + 4 })));
    for (const tile of originalTiles) {
      const name = prefix + 'terrain/' + tile.tileId + '.png';
      expect(Buffer.compare(Buffer.from(savedFiles.get(name)!), Buffer.from(files.get(name)!))).toBe(0);
    }
    await replayNativeHistory(application, page, 'undo');
    await expect(page.locator('#map-info dd').first()).toHaveText(`${doc.cols} × ${doc.rows}`);
    await page.locator('[data-action=world-back]').click();
    await expect(worldCanvas).toBeVisible();
    await selectReferenceRegion(work.regions[0]);
    const removeRegion = page.locator('.world-info [data-world-command=delete]');
    await expect(removeRegion).toBeEnabled();
    await removeRegion.click();
    await page.getByRole('dialog').getByRole('button', { name: '地域を削除', exact: true }).click();
    await expect(removeRegion).toBeHidden();
    const restoreAt = performance.now();
    await page.locator('[data-world-command=undo]').click();
    await expect(page.locator('.world-header [data-world-command=redo]')).not.toHaveAttribute('disabled', '');
    await expect(page.locator('.world-view')).not.toHaveAttribute('inert', '');
    const restoreMs = Math.round(performance.now() - restoreAt);
    const regionButton = page.getByRole('button', { name: '地域を編集', exact: true });
    await selectReferenceRegion(work.regions[0]);
    await expect(regionButton).toBeEnabled();
    await regionButton.click();
    await expect(page.locator('#map-tools')).toBeVisible({ timeout: 30000 });
    const reenteredMs = Math.round(performance.now() - restoreAt);
    for (const region of work.regions.slice(1)) {
      await page.locator('[data-action=world-back]').click();
      await expect(worldCanvas).toBeVisible();
      const map = packageMapDocument(await work.regionStore(region.id));
      await enterReferenceRegion(region, map);
      visited += await visitFloorplans(map);
    }
    expect(visited).toBe(5);
    if (process.env.STORYMAP_TEST_MEASURE === '1') console.info('[地域削除のUndo]', JSON.stringify({ restoreMs, reenteredMs }));
    expect(await readFile(path)).toEqual(before);
  } finally {
    await application.evaluate(quitApp); await application.close();
    await rm(temporary, { recursive: true, force: true });
  }
}

test('製品版Workerでv15.0の公式サンプルを直接開き全間取りを確認してv15.1へ別名保存する',
  /** 旧版を変換せずに直接開き原本を保護する。@param なし @returns 完了 */
  () => nativeReferencePackage(officialSamplePath({ formatVersion: 15, subsetVersion: 0 })));

test('製品版Workerで公式サンプルの全地域を検証し全間取りへの入退場と別名保存を行う', /** 固定セーブで入退場を検証する。@param なし @returns 完了 */ () => nativeReferencePackage(PUBLIC_SAMPLE_FIXTURE));

for (const version of [12,14]) test('v'+version+'.0の公式サンプルをv15.1に変換して製品版Workerで検証し別名保存する', /** 旧形式の案内と移行後の入退場・保存を検証する。@param fixtures 実行環境 @param info 出力先 @returns 完了 */ async ({}, info) => {
  const path = officialSamplePath({ formatVersion: version, subsetVersion: 0 });
  const original = await readFile(path);
  const output = info.outputPath('converted.smepkg');
  const migrated = await buildCandidate(new Blob([original]), { migrate: true, scale: 2, approve: false, check: true });
  await writeFile(output, new Uint8Array(await migrated.arrayBuffer()));
  await nativeReferencePackage(output,path);
  expect(await readFile(path)).toEqual(original);
});

test('地域のルートを退避しワールドから保存して開き直す', /** 未表示の地域からの移動手段参照、履歴、再入場を検証する。@param なし @returns 完了 */ async () => {
  const env: Record<string,string> = {};
  for (const [key,value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const directory = await mkdtemp(join(tmpdir(), 'storymap-routes-')), path = join(directory, 'routes.smepkg');
  const input = join(directory, 'empty.smepkg');
  await writeFile(input, await encodeFixture(JSON.stringify(createDocument(16,16))));
  const app = await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
  try {
    const page = await app.firstWindow();
    await expect(page.locator('#empty-map')).toBeVisible();
    await focusPage(app,page);
    const toggle = page.locator('[data-panel=travel-modes]'), panel = page.locator('.extension-panel');
    /** 保存ファイルを開き地域の検証を待つ。@param file 保存先 @returns 完了 */
    async function open(file:string):Promise<void> {
      await app.evaluate(approveOpen,file); await app.evaluate(invokeMenu,'open');
      await expect(page.locator('#status')).toHaveText('作品を読み込みました。');
      await expect(page.locator('.world-region-validation.checking')).toHaveCount(0);
      await expect(page.locator('.world-region-validation.error')).toHaveCount(0);
    }
    await open(input);
    await enterRegionFromWorld(page);
    await toggle.click();
    await panel.getByRole('button',{name:'追加する'}).click();
    await panel.locator('wa-input input').fill('馬車');
    await panel.locator('wa-number-input input').last().fill('15');
    await panel.getByRole('button',{name:'確定'}).click();
    await toggle.click();
    const canvas = page.locator('#map-canvas');
    await page.locator('#map-tools [data-tool=set-route]').click();
    await canvas.click({ position: await canvasPoint(page,{x:2.125,y:3.125}) });
    await canvas.click({ position: await canvasPoint(page,{x:8.125,y:3.125}) });
    await canvas.dragTo(canvas, {
      sourcePosition: await canvasPoint(page,{x:5.125,y:3.125}),
      targetPosition: await canvasPoint(page,{x:5.125,y:5.125})
    });
    await expect(page.locator('#selection-info')).toContainText('制御点 1個');
    await page.locator('#selection-actions').getByRole('button', { name: '確定', exact: true }).click();
    await expect(page.locator('#map-tools [data-tool=set-route]')).toHaveClass(/active/);
    await page.getByRole('button',{name:'移動手段を設定'}).click();
    const dialog = page.locator('dialog:modal');
    await expect(dialog.getByRole('heading',{name:'移動手段を設定',exact:true})).toBeVisible();
    await dialog.getByRole('button',{name:'移動手段を選択'}).click();
    await dialog.locator('wa-dropdown-item').filter({hasText:'馬車'}).click();
    await dialog.locator('wa-number-input input').fill('120');
    await expect(dialog.getByRole('table',{name:'移動速度（km/h）'}).getByRole('cell')).toHaveText(['3.6','4.8','18']);
    await dialog.getByRole('button',{name:'確定'}).click();
    await expect(page.locator('#selection-info')).toContainText('馬車　120%');
    await page.getByRole('button',{name:'ルートを編集'}).click();
    await expect(page.locator('#selection-info')).toContainText('制御点 1個');
    await page.locator('#selection-actions').getByRole('button',{name:'確定',exact:true}).click();
    await expect(page.locator('#map-tools [data-tool=select]')).toHaveClass(/active/);
    await expect(page.locator('#selection-info')).toContainText('馬車　120%');
    await page.locator('[data-action=world-back]').click();
    await expect(page.locator('.world-name')).toBeVisible();
    await toggle.click();
    /** 使用本数と置換先を確認し、一覧の削除を確定する。@param なし @returns 完了 */
    async function removeCarriage(): Promise<void> {
      await panel.getByRole('button',{name:'馬車を削除'}).click();
      await expect(dialog).toContainText(/地域「.+」\s*1本/);
      await expect(dialog).toContainText('「徒歩」');
      await expect(dialog).toContainText('速度比率は維持');
      await dialog.getByRole('button',{name:'削除',exact:true}).click();
      await panel.getByRole('button',{name:'確定',exact:true}).click();
      await expect(panel.locator('.fixture-preset-name')).toHaveText(['徒歩']);
    }
    await removeCarriage();
    await replayNativeHistory(app,page,'undo');
    await expect(panel.getByRole('button',{name:'馬車を削除'})).toBeEnabled();
    await toggle.click();
    await app.evaluate(approveSave,path); await waitForNativeMenu(app,'save-as'); await app.evaluate(invokeMenu,'save-as');
    await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');
    const saved = await WorkPackage.open(new Blob([new Uint8Array(await readFile(path))]));
    expect(saved.travelModes[1].speeds).toEqual([3,4,15]);
    const region = (await saved.loadRegion(saved.regions[0].id)).document;
    expect(region.routes).toMatchObject([{travelModeId:saved.travelModes[1].id,speedPercent:120}]);
    expect(region.routes![0].points).toEqual([{x:8.5,y:12.5},{x:20.5,y:20.5},{x:32.5,y:12.5}]);
    await open(path);
    await toggle.click();
    await removeCarriage();
    await toggle.click();
    const replaced = join(directory,'walk.smepkg');
    await app.evaluate(approveSave,replaced); await waitForNativeMenu(app,'save-as'); await app.evaluate(invokeMenu,'save-as');
    await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');
    const onFoot = await WorkPackage.open(new Blob([new Uint8Array(await readFile(replaced))]));
    expect(onFoot.travelModes).toHaveLength(1);
    expect((await onFoot.loadRegion(saved.regions[0].id)).document.routes).toEqual([{...region.routes![0],travelModeId:'walk'}]);
    await replayNativeHistory(app,page,'undo');
    await replayNativeHistory(app,page,'redo');
    await enterRegionFromWorld(page);
    await canvas.click({position:await canvasPoint(page,{x:5.125,y:5.125})});
    await expect(page.locator('#selection-info')).toContainText('徒歩　120%');
    await replayNativeHistory(app,page,'undo');
    await expect(page.locator('.world-name')).toBeVisible();
    await toggle.click();
    await expect(panel.getByRole('button',{name:'馬車を削除'})).toBeEnabled();
    await toggle.click();
    await enterRegionFromWorld(page);
    await canvas.click({ position: await canvasPoint(page,{x:5.125,y:5.125}) });
    await expect(page.locator('#selection-info')).toContainText('馬車　120%');
    await toggle.click();
    await removeCarriage();
    await expect(page.locator('#selection-info')).toContainText('徒歩　120%');
    await toggle.click();
    await replayNativeHistory(app,page,'undo');
    await enterRegionFromWorld(page);
    await canvas.click({position:await canvasPoint(page,{x:5.125,y:5.125})});
    await expect(page.locator('#selection-info')).toContainText('馬車　120%');
    await page.getByRole('button',{name:'ルートを削除'}).click();
    await replayNativeHistory(app,page,'undo');
    await canvas.click({ position: await canvasPoint(page,{x:5.125,y:5.125}) });
    await expect(page.locator('#selection-info')).toContainText('馬車　120%');
  } finally { await app.evaluate(quitApp); await app.close(); }
});
test('退避済みと未入場の地域で軌道ルートを一括削除し、保存を挟んでUndo・Redoする',
  /** 削除対象の警告、停車設定と並び順、通常ルートの置換と対象外の保持を照合する。@param なし @returns 完了 */
  async()=>{
    const {RailNetwork}=await import('../../../../src/features/routing/rail-path.ts');
    const {point}=await import('../../../../src/utils/grid.ts');
    const {addEntrance}=await import('../../../../src/features/placed-assets/entrances.ts');
    const mode={id:crypto.randomUUID(),name:'電車',instant:false,railEligible:true,speeds:[20,40,60]};
    const keep={...mode,id:crypto.randomUUID(),name:'気動車'};
    const ship={id:crypto.randomUUID(),name:'渡し船',instant:false,speeds:[6,8,10]};
    const data=await encodeFixture(JSON.stringify(createDocument(16,16)),{worldRoutes:[],modes:[mode,keep,ship]});
    const base=await WorkPackage.open(new Blob([data])),state=base.drawingBase();
    const first=state.regions[0].id,second=crypto.randomUUID();
    state.regions.push({id:second,position:{X:9,Y:2,SX:0,SY:0,anchor:'center'}});
    const updates:import('../../../../src/features/persistence/work-package.ts').WorkRegionUpdate[]=[];
    for(const id of [first,second]){
      const doc=createDocument(16,16);
      doc.name=id===first?'北地域':'南地域';
      const ids:string[]=[];
      for(const x of [2,5,8]){
        const station=addFacility(doc,x,4,'station');
        if(ids.length)doc.trackLines!.push({id:crypto.randomUUID(),start:point((x-2)*4,17,4),end:point(x*4-1,17,4),startConnection:{stationId:ids.at(-1)!},endConnection:{stationId:station.id}});
        ids.push(station.id);
      }
      const station=doc.facilities[0];
      addEntrance(station,4);
      const entranceId=station.entrances[0].id=crypto.randomUUID();
      doc.routes=[{id:crypto.randomUUID(),travelModeId:ship.id,speedPercent:120,points:[{x:10,y:20,stationEntrance:{stationId:station.id,entranceId}},{x:10.5,y:38.5}]}];
      const {legs}=new RailNetwork(doc).path(ids[0],ids[2])!;
      const rapid={id:crypto.randomUUID(),name:doc.name+'快速',travelModeId:mode.id,defaultMinutes:3,legs,
        stops:[{stationId:ids[0],pass:false},{stationId:ids[1],pass:true},{stationId:ids[2],pass:false}]};
      const local={...structuredClone(rapid),id:crypto.randomUUID(),name:'各駅停車',travelModeId:keep.id,defaultMinutes:2};
      Object.assign(local.stops[1],{pass:false,minutes:0});
      doc.railRoutes=id===first?[rapid,local]:[local,rapid];
      updates.push({id,doc,ids:new Map(),sources:new Map(),thumbnail:await base.thumbnailBytes(first)});
    }
    const source=await base.encodeRegions(updates,new Date().toISOString(),new Set(),state);
    const env:Record<string,string>={};
    for(const [key,value] of Object.entries(process.env))if(key!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[key]=value;
    const directory=await mkdtemp(join(tmpdir(),'storymap-rail-history-')),input=join(directory,'input.smepkg');
    await writeFile(input,new Uint8Array(await source.arrayBuffer()));
    const app=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
    try{
      const page=await app.firstWindow();
      await expect(page.locator('#empty-map')).toBeVisible();
      await focusPage(app,page);
      await app.evaluate(approveOpen,input);await app.evaluate(invokeMenu,'open');
      await expect(page.locator('#status')).toHaveText('作品を読み込みました。');
      await expect(page.locator('.world-region-validation.checking')).toHaveCount(0);
      await expect(page.locator('.world-region-validation.error')).toHaveCount(0);
      await enterRegionFromWorld(page);
      await selectChoice(page.locator('#north'),'right');
      await page.locator('[data-action=world-back]').click();
      await expect(page.locator('.world-name')).toBeVisible();
      const toggle=page.locator('[data-panel=travel-modes]'),panel=page.locator('#extension-panel'),dialog=page.locator('dialog:modal');
      await toggle.click();
      await panel.locator('.fixture-preset-name').filter({hasText:'渡し船'}).click();
      await panel.getByRole('button',{name:'編集',exact:true}).click();
      await panel.locator('.travel-rail-toggle').click();
      await expect(panel.locator('.travel-rail-toggle')).toHaveJSProperty('checked',false);
      await expect(panel.getByRole('status')).toContainText(/地域「北地域」\s*1本.*地域「南地域」\s*1本/);
      await expect(panel.getByRole('button',{name:'確定',exact:true})).toBeDisabled();
      await panel.getByRole('button',{name:'一覧に戻る',exact:true}).click();
      await panel.getByRole('button',{name:'電車を削除'}).click();
      await expect(dialog).toContainText(/地域「北地域」\s*北地域快速/);
      await expect(dialog).toContainText(/地域「南地域」\s*南地域快速/);
      await expect(dialog).not.toContainText('各駅停車');
      await dialog.getByRole('button',{name:'削除',exact:true}).click();
      await panel.getByRole('button',{name:'確定',exact:true}).click();
      await expect(panel.locator('.fixture-preset-name')).toHaveText(['徒歩','気動車','渡し船']);
      await toggle.click();
      /** 別名保存した両地域のルートを本体で読み直す。@param name 保存先 @param restored 復元後か @returns 完了 */
      async function checkSave(name:string,restored:boolean){
        const path=join(directory,name+'.smepkg');
        await app.evaluate(approveSave,path);await savedNativeDocument(app,path,'save-as');
        const saved=await WorkPackage.open(new Blob([await readFile(path)]));
        expect(saved.travelModes.slice(1)).toEqual(restored?[mode,keep,ship]:[keep,ship]);
        for(const {id,doc} of updates){
          const actual=(await saved.loadRegion(id)).document;
          expect(actual.north).toBe(id===first?'right':doc.north);
          expect(actual.facilities).toEqual(doc.facilities);
          expect(actual.trackLines).toEqual(doc.trackLines);
          expect(actual.routes).toEqual(doc.routes);
          const remaining=doc.railRoutes!.filter(/** 削除対象外の手段だけを残す。@param route 路線 @returns 対象外か */route=>route.travelModeId===keep.id);
          expect(actual.railRoutes).toEqual(restored?doc.railRoutes:remaining);
        }
      }
      await checkSave('removed',false);
      await replayNativeHistory(app,page,'undo');
      await checkSave('restored',true);
      await replayNativeHistory(app,page,'redo');
      await checkSave('redone',false);
      await enterRegionFromWorld(page);
      await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:2.375,y:4.375})});
      await page.getByRole('button',{name:'接続済み軌道ルート'}).click();
      await expect(dialog.locator('select[name=route] option')).toHaveText(['1. 各駅停車']);
    }finally{
      await app.evaluate(quitApp);await app.close();
      await rm(directory,{recursive:true,force:true});
    }
  });
