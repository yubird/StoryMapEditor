import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createPackageZip } from '../../../../src/features/persistence/package-zip.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';
import { CANVAS_METRICS } from '../../../../src/features/canvas/metrics.ts';
import { canvasPoint, enterFloorplan, selectFacility } from '../../../helpers/canvas.ts';

/** 環境で指定した検証作品、またはv7.0サンプルのコピーを用意する。@param useConfigured 指定作品を使用するか @returns 一時ファイルのパスと作品 */
async function testWork(useConfigured = true): Promise<{ path: string; work: WorkPackage }> {
  let bytes: Uint8Array;
  if (useConfigured && process.env.PHASE18_WORK) bytes = new Uint8Array(await readFile(process.env.PHASE18_WORK));
  else {
    const root = new URL('../../../../formats/smepkg/v7.0/sample_smepkg/', import.meta.url), files = new Map<string, Uint8Array<ArrayBuffer>>();
    /** サンプルを再帰して収集する。@param path 相対ディレクトリ @returns なし */
    function visit(path: string): void { for (const item of readdirSync(new URL(path, root), { withFileTypes: true })) { const name = path + item.name; if (item.isDirectory()) visit(`${name}/`); else files.set(name, new Uint8Array(readFileSync(new URL(name, root)))); } }
    visit(''); bytes = new Uint8Array(await (await createPackageZip(files)).arrayBuffer());
  }
  const path = join(await mkdtemp(join(tmpdir(), 'storymap-v7-check-')), 'work.smepkg'); await writeFile(path, bytes);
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
/** 実アプリで雨戸のチェック欄が文字の左隣に並ぶことを確認する。@param page 画面 @returns なし */
async function expectShutterLayout(page: Page): Promise<void> {
  const checkbox = page.getByRole('dialog', { name: '建具を確認' }).getByLabel('雨戸機構あり');
  const geometry = await checkbox.evaluate(/** チェック欄と文字列の矩形を読む。@param input チェック欄 @returns 位置 */ input => {
    const label = input.closest('label')!, text = [...label.childNodes].find(/** 文字ノードを探す。@param node 子ノード @returns 文字か */ node => node.nodeType === Node.TEXT_NODE && !!node.textContent?.trim())!;
    const range = document.createRange(); range.selectNodeContents(text); const box = input.getBoundingClientRect(), textBox = range.getBoundingClientRect();
    return { right: box.right, centerY: box.top + box.height / 2, textLeft: textBox.left, textCenterY: textBox.top + textBox.height / 2 };
  });
  expect(geometry.textLeft - geometry.right).toBeGreaterThanOrEqual(0); expect(geometry.textLeft - geometry.right).toBeLessThanOrEqual(16); expect(Math.abs(geometry.centerY - geometry.textCenterY)).toBeLessThanOrEqual(3);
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
    await dialog.getByLabel('開口部の処理').selectOption('materials'); await dialog.getByRole('button', { name: '木板', exact: true }).click();
    await dialog.getByRole('button', { name: '木板を削除', exact: true }).click(); await expect(dialog.locator('svg.fixture-preset-preview image')).toHaveCount(0);
    await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click(); await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
    const before = await readFile(path);
    await page.locator('.extension-panel-rail').getByRole('button', { name: '建具設定' }).click();
    await dialog.getByRole('button', { name: '追加する' }).click();
    await dialog.getByLabel('プリセット名').fill('作業中の木戸');
    await dialog.getByRole('button', { name: '開口部を設ける' }).click();
    await dialog.getByRole('button', { name: '保存', exact: true }).click();
    await dialog.getByRole('button', { name: '確定', exact: true }).click();
    await expect(dialog).toBeHidden();
    expect(await readFile(path)).toEqual(before);
    await page.locator('[data-world-command=undo]').click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: '作業中の木戸', exact: true })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
    await page.locator('[data-world-command=redo]').click();
    await expect(dialog.getByRole('button', { name: '作業中の木戸', exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
    const canvas = page.getByLabel('ワールド表示キャンバス'), stage = page.locator('.world-stage');
    const zoom = Number((await page.locator('.world-zoom').innerText()).replace('%', '')) / 100, scale = 16 * zoom;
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
    await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
    await page.locator('.shell .header [data-action=save]').click();
    await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
    const saved = await WorkPackage.open(new Blob([await readFile(path)]));
    expect(saved.fixturePresets.doors).toEqual(expect.arrayContaining([expect.objectContaining({ name: '作業中の木戸' })]));
  } finally { await application.evaluate(quitWithoutSaving); await application.close(); }
}
test.setTimeout(180000);
test('v7.0作品を配布アプリで開いて建具設定と地域を表示する', desktopWorkflow);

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
    const box = (await canvas.boundingBox())!, scale = 16 * Number((await page.locator('.world-zoom').innerText()).replace('%', '')) / 100;
    await page.mouse.click(box.x + CANVAS_METRICS.rulerPx + (region.position.X + .5) * scale, box.y + CANVAS_METRICS.rulerPx + (region.position.Y + .5) * scale);
    const open = page.getByRole('button', { name: '地域を編集', exact: true }); await expect(open).toBeEnabled({ timeout: 30000 }); await open.click(); await expect(page.locator('#map-canvas')).toBeVisible({ timeout: 30000 });
    await selectFacility(page, facility); await enterFloorplan(page);
    await page.locator('#stage').evaluate(/** 間取り左上を表示する。@param node ステージ @param margin 余白 @returns なし */ (node, margin) => node.scrollTo(margin, margin), VIEW_MARGIN);
    await page.getByRole('button', { name: '窓を置く', exact: true }).click();
    const map = (await page.locator('#map-canvas').boundingBox())!, from = await canvasPoint(page, { x: 3, y: 8 }), to = await canvasPoint(page, { x: 4, y: 8 });
    await page.mouse.move(map.x + from.x, map.y + from.y); await page.mouse.down(); await page.mouse.move(map.x + to.x, map.y + to.y, { steps: 8 }); await page.mouse.up();
    await page.locator('#plan-tools').getByRole('button', { name: '選択', exact: true }).click();
    await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 2, y: 1 }) });
    await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 3.5, y: 8 }), modifiers: ['Shift'] });
    await expect(page.locator('#selection-info')).toContainText('複数の窓'); await page.getByRole('button', { name: '建具を確認', exact: true }).click();
    let dialog = page.getByRole('dialog', { name: '建具を確認' }); await expect(dialog.getByRole('heading', { name: '複数の窓' })).toBeVisible(); await expectShutterLayout(page); await expect(dialog.getByLabel('雨戸機構あり')).toBeChecked(); await expect(dialog.getByRole('button', { name: 'プリセットを適用', exact: true })).toBeDisabled();
    await expect(dialog.getByRole('button', { name: '編集', exact: true })).toHaveCount(0); await dialog.getByRole('button', { name: '標準的な格子窓', exact: true }).click(); await expect(dialog.getByRole('heading', { name: '選択したプリセット' })).toBeVisible();
    await dialog.getByRole('button', { name: 'プリセットを適用', exact: true }).click(); await dialog.getByLabel('雨戸機構あり').uncheck(); await dialog.getByRole('button', { name: '確定', exact: true }).click();
    await page.getByRole('button', { name: '建具を確認', exact: true }).click(); dialog = page.getByRole('dialog', { name: '建具を確認' }); await expect(dialog.getByLabel('雨戸機構あり')).not.toBeChecked(); await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
  } finally { await application.evaluate(quitWithoutSaving); await application.close(); }
}
test('配布アプリで窓をShift複数選択する', desktopFixtureSelection);

/** 閲覧用の右端ボタン列から共有設定を開き、参照操作だけが可能なことを確認する。@param page 画面 @param initialTab 初期表示するパレット @returns 完了 */
async function expectReadOnlySettings(page: Page, initialTab: string): Promise<void> {
  const toolbar = page.locator('.extension-panel-rail');
  await toolbar.getByRole('button', { name: 'カラーパレット', exact: true }).click();
  const palette = page.locator('.palette-editor');
  await expect(palette.getByRole('tab', { name: initialTab, exact: true })).toHaveAttribute('aria-selected', 'true');
  for (const [tab, name, color] of [['ワールド', '標準色', '#86ab70'], ['地域', '水色', '#7faac4'], ['間取り', '家具色', '#99704e']]) {
    await palette.getByRole('tab', { name: tab, exact: true }).click();
    const row = palette.locator('.palette-row').last();
    await expect(row.getByLabel(`色 ${name}`)).toBeVisible();
    await expect(row.getByLabel(`色 ${name}`)).toHaveValue(color);
    await expect(row.getByLabel(`色 ${name}`)).toBeDisabled();
    await expect(row.getByLabel(`名称 ${name}`)).toHaveValue(name);
    await expect(row.getByLabel(`名称 ${name}`)).toBeDisabled();
    if (tab !== 'ワールド') {
      await expect(row.locator('[data-palette-move=up]')).toBeDisabled();
      await expect(row.locator('[data-palette-move=down]')).toBeDisabled();
      await expect(row.locator('[data-palette-remove]')).toBeDisabled();
    }
  }
  for (const name of ['色を追加', 'インポート', 'エクスポート', '確定']) {
    const button = palette.getByRole('button', { name, exact: true });
    await expect(button).toBeVisible();
    await expect(button).toBeDisabled();
  }
  await palette.getByRole('button', { name: '閉じる' }).click();

  await toolbar.getByRole('button', { name: '建具設定', exact: true }).click();
  const fixtures = page.getByRole('dialog', { name: '建具設定' });
  await fixtures.getByRole('button', { name: '閲覧用の戸', exact: true }).click();
  await expect(fixtures.getByRole('img', { name: '戸の正面図' })).toBeVisible();
  await expect(fixtures.getByText('開口高さ 170 cm', { exact: true })).toBeVisible();
  await expect(fixtures.getByRole('button')).toHaveText(['標準的な木戸', '閲覧用の戸', '閉じる']);
  await fixtures.getByRole('tab', { name: '窓' }).click();
  await expect(fixtures.getByRole('img', { name: '窓の正面図' })).toBeVisible();
  await expect(fixtures.getByText('開口下端 80 cm・高さ 60 cm', { exact: true })).toBeVisible();
  await fixtures.getByRole('button', { name: '閉じる' }).click();

  await toolbar.getByRole('button', { name: 'シナリオ構成', exact: true }).click();
  const scenario = page.getByRole('dialog', { name: 'シナリオ構成' });
  await expect(scenario.getByLabel('第1層の名称')).toHaveValue('章');
  await expect(scenario.getByLabel('第2層の名称')).toHaveValue('話');
  await expect(scenario.getByLabel('第1層の型（変更不可）')).toHaveValue('整数');
  await expect(scenario.getByLabel('第2層の型（変更不可）')).toHaveValue('整数');
  await expect(scenario.getByLabel('第2層は任意入力')).toBeChecked();
  for (const field of await scenario.locator('input:visible, select:visible').all()) await expect(field).toBeDisabled();
  await expect(scenario.getByRole('button', { name: '確定' })).toBeDisabled();
  await scenario.getByRole('button', { name: '閉じる' }).click();
}

for (const standalone of [false, true]) {
  test(`配布アプリの${standalone ? '独立ウィンドウ' : '通常ウィンドウ'}で閲覧専用の拡張パネルを使う`, /** 3画面の設定参照とコメントジャンプを確認する。@param なし @returns 完了 */ async () => {
    const { path, work } = await testWork(false), files = await work.copyFiles(), encoder = new TextEncoder();
    const world = JSON.parse(new TextDecoder().decode(files.get('world.json')));
    world.scenarioLayers[1].optional = true;
    files.set('world.json', encoder.encode(JSON.stringify(world)));
    files.set('fixture-presets.json', encoder.encode(JSON.stringify({
      doors: [{ id: '4ae18a84-47e9-4cce-b0a7-96ad8c294cf7', name: '閲覧用の戸', configuration: { sillHeightCm: 0, openingHeightCm: 170, treatment: 'opening' } }], windows: [],
    })));
    const original = Buffer.from(await (await createPackageZip(files)).arrayBuffer());
    await writeFile(path, original);
    const env: Record<string, string> = {};
    for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
    const application = await _electron.launch({ executablePath: resolve('release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor'), env });
    try {
      let page = await application.firstWindow();
      if (standalone) {
        const opened = application.waitForEvent('window');
        await application.evaluate(/** 閲覧専用ウィンドウを開く。@param electron Electron API @returns なし */ ({ BrowserWindow, Menu }) => {
          const item = Menu.getApplicationMenu()!.getMenuItemById('new-viewer')!;
          item.click(undefined, BrowserWindow.getAllWindows()[0], undefined);
        });
        page = await opened;
      }
      await application.evaluate(chooseWork, path);
      await page.locator('#empty-map').getByRole('button', { name: standalone ? '作品を開く' : '作品を閲覧専用で開く', exact: true }).click();
      await expect(page.locator('.world-view')).toHaveClass(/world-read-only/);
      await expectReadOnlySettings(page, 'ワールド');

      await page.getByRole('button', { name: 'コメント一覧', exact: true }).click();
      const comments = page.locator('.comment-list');
      const rows = comments.locator('.comment-list-row');
      await expect(rows).toHaveCount(3);
      await expect(comments.locator('summary[draggable=true], .comment-list-row[draggable=true]')).toHaveCount(0);
      const worldMemo = comments.locator('[data-id="40000000-0000-4000-8000-000000000001"] .comment-list-memo');
      await expect(worldMemo.locator('.comment-list-text')).toHaveText('地域を訪れる。');
      await worldMemo.click();
      await expect(worldMemo).toHaveAttribute('aria-expanded', 'true');
      await expect(comments.getByText('chapter1/002.txt', { exact: true })).toBeVisible();

      for (const [id, tools, tab] of [
        ['40000000-0000-4000-8000-000000000003', '#map-tools', '地域'],
        ['40000000-0000-4000-8000-000000000002', '#plan-tools', '間取り'],
      ]) {
        await comments.locator(`[data-id="${id}"]`).getByRole('button', { name: '位置に移動' }).click();
        await expect(page.locator(tools)).toBeVisible();
        await expect(comments).toBeVisible();
        await expectReadOnlySettings(page, tab);
        await page.locator('.extension-panel-rail').getByRole('button', { name: 'コメント一覧', exact: true }).click();
        await expect(rows).toHaveCount(3);
      }
      await comments.getByRole('button', { name: '閉じる', exact: true }).click();
      await expect(comments).toBeHidden();
      expect(await readFile(path)).toEqual(original);
    } finally { await application.evaluate(quitWithoutSaving); await application.close(); }
  });
}
