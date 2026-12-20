import { expectShutterLayout } from '../../../helpers/floorplan-editor.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { test, expect, _electron, type ElectronApplication } from '@playwright/test';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { sampleWorkFiles } from '../../../helpers/world-editor.ts';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createPackageZip } from '../../../../src/features/persistence/package-zip.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';
import { CANVAS_METRICS } from '../../../../src/features/canvas/metrics.ts';
import { canvasPoint, enterFloorplan, selectFacility } from '../../../helpers/canvas.ts';

/** 環境で指定した検証作品、または建具のある12.0試験作品を用意する。@param useConfigured 指定作品を使用するか @returns 一時ファイルのパスと作品 */
async function testWork(useConfigured = true): Promise<{ path: string; work: WorkPackage }> {
  let bytes: Uint8Array;
  if (useConfigured && process.env.PHASE18_WORK) bytes = new Uint8Array(await readFile(process.env.PHASE18_WORK));
  else {
    const { files } = await sampleWorkFiles();
    bytes = new Uint8Array(await (await createPackageZip(files, true)).arrayBuffer());
  }
  const path = join(await mkdtemp(join(tmpdir(), 'storymap-fixture-presets-')), 'work.smepkg'); await writeFile(path, bytes);
  return { path, work: await WorkPackage.open(new Blob([new Uint8Array(bytes)])) };
}

/** 選択画面に一時作品を返す。@param electron Electron API @param path テスト用作品 @returns なし */
function chooseWork({ dialog }: typeof import('electron'), path: string): void {
  /** 一時作品の選択結果を返す。@param なし @returns 選択結果 */
  async function selected(): Promise<Electron.OpenDialogReturnValue> { return { canceled: false, filePaths: [path] }; }
  dialog.showOpenDialog = selected;
}
/** OSメニューで作品を開く。@param electron Electron API @returns なし */
function openWork({ Menu, BrowserWindow }: typeof import('electron')): void {
  const window = BrowserWindow.getAllWindows()[0], item = Menu.getApplicationMenu()!.getMenuItemById('open')!;
  window.focus(); item.click(undefined, window, undefined);
}
/** テスト中の未保存変更を破棄して終了する。@param electron Electron API @returns なし */
function quitWithoutSaving({ app, BrowserWindow }: typeof import('electron')): void {
  /** 終了阻止を解除する。@param event 終了阻止イベント @returns なし */
  function allowUnload(event: Electron.Event): void { event.preventDefault(); }
  for (const window of BrowserWindow.getAllWindows()) { window.webContents.removeAllListeners('will-prevent-unload'); window.webContents.on('will-prevent-unload', allowUnload); }
  app.quit();
}

/** パッケージ版で作品と建具設定を開き、地域へ遷移する。@param なし @returns 完了 */
async function desktopWorkflow(): Promise<void> {
  const { path, work } = await testWork(), env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application: ElectronApplication = await _electron.launch({ executablePath: resolve('release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor'), env });
  try {
    const page = await application.firstWindow(); await expect(page.locator('.extension-panel-rail').getByRole('button', { name: '建具設定' })).toBeDisabled(); await application.evaluate(chooseWork, path); await application.evaluate(openWork);
    await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible({ timeout: 30000 });
    await page.locator('.extension-panel-rail').getByRole('button', { name: '建具設定' }).click(); const dialog = page.getByRole('dialog', { name: '建具設定' });
    await expect(dialog.getByRole('button', { name: '標準的な木戸', exact: true })).toBeVisible();
    await expect(dialog.locator('svg.fixture-preset-preview rect').nth(1)).toHaveAttribute('width', '120'); await expect(dialog.locator('svg.fixture-preset-preview text')).toHaveText(['天井', '床']);
    await dialog.getByRole('button', { name: '追加する' }).click(); await dialog.getByRole('button', { name: '開口部を設ける' }).click();
    await selectChoice(dialog.getByLabel('開口部の処理'), 'materials'); await dialog.getByRole('button', { name: '木板', exact: true }).click();
    await dialog.getByRole('button', { name: '木板を削除', exact: true }).click(); await expect(dialog.locator('svg.fixture-preset-preview image')).toHaveCount(0);
    await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
    await expect(dialog.getByRole('button', { name: '確定', exact: true })).toBeDisabled();
    const before = await readFile(path);
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: '追加する' }).click();
    await dialog.getByLabel('プリセット名').fill('作業中の木戸');
    await dialog.getByRole('button', { name: '開口部を設ける' }).click();
    await dialog.getByRole('button', { name: '確定', exact: true }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: '確定', exact: true })).toBeDisabled();
    expect(await readFile(path)).toEqual(before);
    await page.locator('[data-world-command=undo]').click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: '作業中の木戸', exact: true })).toHaveCount(0);
    await page.locator('[data-world-command=redo]').click();
    await expect(dialog.getByRole('button', { name: '作業中の木戸', exact: true })).toBeVisible();
    await page.locator('.extension-panel-rail [data-panel=fixture-presets]').click();
    const canvas = page.getByLabel('ワールド表示キャンバス'), stage = page.locator('.world-stage');
    const zoom = Number((await page.locator('.world-zoom').locator('input').inputValue()).replace('%', '')) / 100, scale = 16 * zoom;
    const open = page.getByRole('button', { name: '地域を編集', exact: true });
    for (const region of work.regions) {
      await stage.evaluate(/** 対象の地域を中央に表示する。@param node ステージ @param target 表示位置 @returns なし */ (node, target) => node.scrollTo(target.x, target.y), { x: VIEW_MARGIN + CANVAS_METRICS.rulerPx + (region.position.X + .5) * scale - 250, y: VIEW_MARGIN + CANVAS_METRICS.rulerPx + (region.position.Y + .5) * scale - 250 });
      const scroll = await stage.evaluate(/** スクロール位置を得る。@param node ステージ @returns 座標 */ node => ({ x: node.scrollLeft, y: node.scrollTop })), box = (await canvas.boundingBox())!;
      await page.mouse.click(box.x + CANVAS_METRICS.rulerPx + VIEW_MARGIN + (region.position.X + .5) * scale - scroll.x, box.y + CANVAS_METRICS.rulerPx + VIEW_MARGIN + (region.position.Y + .5) * scale - scroll.y);
      await expect(page.locator('.world-selection')).toContainText((await work.regionSummary(region.id)).name, { timeout: 30000 });
      await expect(open).toBeEnabled({ timeout: 120000 });
    }
    await open.click();
    await expect(page.locator('#map-canvas')).toBeVisible({ timeout: 30000 });
    await page.locator('.extension-panel-rail').getByRole('button', { name: '建具設定' }).click(); await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: '作業中の木戸', exact: true })).toBeVisible();
    await page.locator('.extension-panel-rail [data-panel=fixture-presets]').click();
    await page.locator('.shell .header [data-action=save]').click();
    await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
    const saved = await WorkPackage.open(new Blob([await readFile(path)]));
    await application.evaluate(openWork);
    await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible({ timeout: 30000 });
    expect(saved.fixturePresets.doors).toEqual(expect.arrayContaining([expect.objectContaining({ name: '作業中の木戸' })]));
  } finally { await application.evaluate(quitWithoutSaving); await application.close(); }
}
test.setTimeout(180000);
test('12.0作品を配布アプリで開いて建具設定と地域を表示する', desktopWorkflow);

/** 配布アプリで窓を追加し、通常クリックとShiftクリックで同種建具を複数選択する。@param なし @returns 完了 */
async function desktopFixtureSelection(): Promise<void> {
  const { path, work } = await testWork(false), region = work.regions[0], loaded = await work.loadRegion(region.id), facility = loaded.document.facilities.find(/** 間取りを持つ施設を探す。@param item 施設 @returns 対象か */ item => !!item.floorplanId)!;
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: resolve('release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor'), env });
  try {
    const page = await application.firstWindow();
    await expect(page.locator('#empty-map')).toBeVisible();
    await application.evaluate(chooseWork, path); await application.evaluate(openWork); const canvas = page.getByLabel('ワールド表示キャンバス'); await expect(canvas).toBeVisible();
    const stage = page.locator('.world-stage'); await stage.evaluate(/** 地域ポイントのある範囲を表示する。@param node ステージ @param margin 余白 @returns なし */ (node, margin) => node.scrollTo(margin, margin), VIEW_MARGIN);
    const box = (await canvas.boundingBox())!, scale = 16 * Number((await page.locator('.world-zoom').locator('input').inputValue()).replace('%', '')) / 100;
    await page.mouse.click(box.x + CANVAS_METRICS.rulerPx + (region.position.X + .5) * scale, box.y + CANVAS_METRICS.rulerPx + (region.position.Y + .5) * scale);
    const open = page.getByRole('button', { name: '地域を編集', exact: true }); await expect(open).toBeEnabled({ timeout: 30000 }); await open.click(); await expect(page.locator('#map-canvas')).toBeVisible({ timeout: 30000 });
    await selectFacility(page, facility); await enterFloorplan(page);
    await page.locator('#stage').evaluate(/** 間取り左上を表示する。@param node ステージ @param margin 余白 @returns なし */ (node, margin) => node.scrollTo(margin, margin), VIEW_MARGIN);
    await page.getByRole('button', { name: '窓', exact: true }).click();
    const map = (await page.locator('#map-canvas').boundingBox())!, from = await canvasPoint(page, { x: 3, y: 8 }), to = await canvasPoint(page, { x: 4, y: 8 });
    await page.mouse.move(map.x + from.x, map.y + from.y); await page.mouse.down(); await page.mouse.move(map.x + to.x, map.y + to.y, { steps: 8 }); await page.mouse.up();
    await page.locator('#plan-tools').getByRole('button', { name: '選択', exact: true }).click();
    await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 2, y: 1 }) });
    await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 3.5, y: 8 }), modifiers: ['Shift'] });
    await expect(page.locator('#selection-info')).toContainText('複数の窓'); await page.getByRole('button', { name: '建具を設定', exact: true }).click();
    let dialog = page.getByRole('dialog', { name: '建具を設定' }); await expect(dialog.getByRole('heading', { name: '複数の窓' })).toBeVisible(); await expectShutterLayout(page); await expect(dialog.getByRole('switch', { name: '雨戸機構あり', exact: true })).toBeChecked(); await expect(dialog.getByRole('button', { name: 'プリセットを適用', exact: true })).toBeDisabled();
    await expect(dialog.getByRole('button', { name: '編集', exact: true })).toHaveCount(0); await dialog.getByRole('button', { name: '標準的な格子窓', exact: true }).click(); await expect(dialog.getByRole('heading', { name: '選択したプリセット' })).toBeVisible();
    await dialog.getByRole('button', { name: 'プリセットを適用', exact: true }).click(); await dialog.getByRole('switch', { name: '雨戸機構あり', exact: true }).press('Space'); await dialog.getByRole('button', { name: '確定', exact: true }).click();
    await page.getByRole('button', { name: '建具を設定', exact: true }).click(); dialog = page.getByRole('dialog', { name: '建具を設定' }); await expect(dialog.getByRole('switch', { name: '雨戸機構あり', exact: true })).not.toBeChecked(); await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
  } finally { await application.evaluate(quitWithoutSaving); await application.close(); }
}
test('配布アプリで窓をShift複数選択する', desktopFixtureSelection);
