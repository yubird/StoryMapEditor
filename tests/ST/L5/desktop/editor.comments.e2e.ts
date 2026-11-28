import { selectChoice } from '../../../helpers/dropdown.ts';
import { writeFile } from 'node:fs/promises';
import { switchFloor, selectFacility, enterFloorplan, enterRegionFromWorld, canvasPoint } from '../../../helpers/canvas.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron } from '@playwright/test';
import { deleteUpperFloor } from '../../../../src/features/floorplan/levels.ts';
import { structureDocument } from '../../../helpers/structure.ts';
import { invokeMenu, quitApp, focusPage } from '../../../helpers/desktop-editor.ts';

test('階段撤去で上階とコメントが消えUndo／Redoで一覧も追従する', /** 三階層のコメントと建物の上階削除履歴を製品版で確認する。@param なし @returns 完了 */ async ({}, testInfo) => {
  testInfo.setTimeout(60000);
  const doc = structureDocument(), facility = doc.facilities[0];
  deleteUpperFloor(facility.floorplan!, 3);
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow();
    await page.locator('#file').setInputFiles({ name: 'floors.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) });
    await enterRegionFromWorld(page);
    await selectFacility(page, facility);
    await enterFloorplan(page);
    const dialog = page.locator('dialog:modal');
    await page.locator('#plan-tools [data-action=comment-tool]').click();
    const scenario = page.getByRole('dialog', { name: 'シナリオ構成' });
    await scenario.getByLabel('第1層の名称').fill('話');
    await scenario.getByRole('button', { name: '確定', exact: true }).click();
    await page.locator('.extension-panel-rail').getByRole('button', { name: 'シナリオ構成', exact: true }).click();
    for (const floor of [
      { label: '1階', memo: '1階のコメント', at: { x: 2.5, y: 2.5 } },
      { label: '2階', memo: '2階のコメント', at: { x: 2.5, y: 2.5 } },
      { label: '地下1階', memo: '地下のコメント', at: { x: 5.5, y: 6.5 } },
    ]) {
      if (floor.label !== '1階') {
        await page.locator('#plan-tools [data-plan-tool=select]').click();
        await switchFloor(page, floor.label);
        await page.locator('#plan-tools [data-action=comment-tool]').click();
      }
      await page.locator('#map-canvas').click({ position: await canvasPoint(page, floor.at) });
      await dialog.getByLabel('話（整数）').fill('1');
      await dialog.getByLabel('メモ').fill(floor.memo);
      await dialog.getByRole('button', { name: '確定', exact: true }).click();
      await expect(dialog).toBeHidden();
    }
    await page.locator('#plan-tools [data-plan-tool=select]').click();
    await switchFloor(page, '1階');
    const select = page.locator('#plan-tools [data-plan-tool=select]');
    const box = (await select.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect(page.getByRole('menu', { name: '選択モード' })).toBeVisible();
    await page.mouse.up();
    await page.getByRole('menuitem', { name: '構造を選択', exact: true }).click();
    await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 2.75, y: 2.75 }) });
    await selectChoice(dialog.getByRole('combobox', { includeHidden: true, name: '操作', exact: true }), '登録');
    await dialog.getByRole('button', { name: '操作を開始', exact: true }).click();
    await dialog.getByRole('textbox', { name: '建物名', exact: true }).fill('小さな建物');
    await dialog.getByRole('button', { name: '確定', exact: true }).click();

    await focusPage(application, page);
    await page.locator('.extension-panel-rail [data-panel=comments-list]').click();
    const list = page.locator('.comment-list');
    for (const memo of ['地下のコメント', '1階のコメント', '2階のコメント']) await expect(list.getByText(memo, { exact: true })).toBeVisible();

    await focusPage(application, page);
    await select.click();
    await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 3.25, y: 3.25 }) });
    await page.locator('#selection-actions').getByRole('button', { name: /^(階段|梯子)を削除$/, exact: true }).click();
    await expect(dialog).toContainText('上層');
    await dialog.getByRole('button', { name: '上層も削除', exact: true }).click();
    await expect(page.getByRole('button', { name: '2階', exact: true })).toHaveCount(0);
    await expect(list.getByText('2階のコメント', { exact: true })).toHaveCount(0);
    for (const memo of ['地下のコメント', '1階のコメント']) await expect(list.getByText(memo, { exact: true })).toBeVisible();

    await page.locator('#undo').click();
    await expect(page.locator('#floor-levels wa-dropdown-item[value=plan-level-2]')).toHaveCount(1);
    for (const memo of ['地下のコメント', '1階のコメント', '2階のコメント']) await expect(list.getByText(memo, { exact: true })).toBeVisible();
    await page.locator('#redo').click();
    await expect(page.getByRole('button', { name: '2階', exact: true })).toHaveCount(0);
    await expect(list.getByText('2階のコメント', { exact: true })).toHaveCount(0);
    for (const memo of ['地下のコメント', '1階のコメント']) await expect(list.getByText(memo, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'コメント一覧', exact: true }).click();
    await expect(list).toBeHidden();
  } finally { await application.evaluate(quitApp); await application.close(); }
});

test('製品版は右端のボタンでコメント一覧を開く', /** メニュー項目の廃止と右端からの開閉・移動を確認する。@param fixtures 未使用のテスト環境 @param testInfo テストの実行情報 @returns 完了 */ async ({}, testInfo) => {
  testInfo.setTimeout(60000);
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env, timeout: 15000 });
  let stage = '作品とコメントの作成';
  try {
    const page = await application.firstWindow();
    await expect(page.locator('#empty-map')).toBeVisible();
    await focusPage(application, page);
    await application.evaluate(invokeMenu, 'new');
    await page.getByRole('dialog').getByLabel('作品名').fill('一覧試験'); await page.getByRole('dialog').getByRole('button', { name: '作成' }).click();
    const scenarioToggle = page.locator('.extension-panel-rail').getByRole('button', { name: 'シナリオ構成', exact: true });
    await page.getByRole('button', { name: 'コメント', exact: true }).click();
    const scenario = page.getByRole('dialog', { name: 'シナリオ構成' });
    await scenario.getByLabel('第1層の名称').fill('話');
    await scenario.getByRole('button', { name: '確定', exact: true }).click();
    await scenarioToggle.click();
    await page.getByLabel('ワールド表示キャンバス').click({ position: { x: 120, y: 120 } }); await page.locator('dialog:modal').getByLabel('話（整数）').fill('1'); await page.locator('dialog:modal').getByLabel('メモ').fill('実アプリのコメント'); await page.locator('dialog:modal').getByRole('button', { name: '確定' }).click();
    stage = 'コメントとシナリオ構成のUndo／Redo';
    const worldUndo = page.locator('.world-header [data-world-command=undo]');
    const worldRedo = page.locator('.world-header [data-world-command=redo]');
    await worldUndo.click();
    await expect(worldRedo.getByRole('button')).toBeEnabled();
    await page.getByRole('button', { name: '選択', exact: true }).click();
    await page.getByLabel('ワールド表示キャンバス').click({ position: { x: 120, y: 120 } });
    await expect(page.locator('.world-selection')).not.toContainText('コメント：1');
    await worldUndo.click();
    await expect(worldUndo.getByRole('button')).toBeDisabled();
    await scenarioToggle.click();
    await expect(scenario.getByLabel('第1層の名称', { exact: true })).toHaveValue('');
    await scenarioToggle.click();
    await worldRedo.click();
    await expect(worldUndo.getByRole('button')).toBeEnabled();
    await worldRedo.click();
    await expect(worldRedo.getByRole('button')).toBeDisabled();
    stage = 'ウィンドウメニューと右端ボタン';
    const windowItems = await application.evaluate(/** ウィンドウメニューの表示名を得る。@param electron Electron API @returns メニュー項目名 */ ({ Menu }) =>
      Menu.getApplicationMenu()?.items.find(/** ウィンドウメニューを探す。@param item メニュー @returns 一致するか */ item => item.label === 'ウィンドウ')?.submenu?.items.map(/** 項目名を返す。@param item 項目 @returns 表示名 */ item => item.label) ?? []);
    expect(windowItems).toContain('閲覧専用ウィンドウを開く');
    expect(windowItems).not.toContain('コメント一覧');
    const button = page.locator('.extension-panel-rail [data-panel=comments-list]');
    await button.click();
    const list = page.locator('.world-main .extension-panel .comment-list');
    stage = '一覧表示とジャンプ';
    await expect(list.getByText('実アプリのコメント', { exact: true })).toBeVisible();
    expect(application.windows()).toHaveLength(1);
    await list.getByRole('button', { name: '位置に移動' }).click();
    await expect(page.locator('.world-selection')).toContainText('コメント：1');
    await button.click();
    await expect(list).toBeHidden();
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await button.click();
    await expect(list).toBeVisible();
    expect(application.windows()).toHaveLength(1);
  } catch (error) {
    let diagnostic: unknown;
    try {
      diagnostic = await application.evaluate(/** エラー時の画面とディスプレイの状態を取得する。@param electron Electron API @returns 診断情報 */ ({ BrowserWindow, screen }) => ({ windows: BrowserWindow.getAllWindows().map(/** 各ウィンドウの状態を取得する。@param item ウィンドウ @returns 状態 */ item => ({ id: item.id, url: item.webContents.getURL(), bounds: item.getBounds(), focused: item.isFocused(), visible: item.isVisible(), parentId: item.getParentWindow()?.id ?? null })), displays: screen.getAllDisplays().map(/** 各ディスプレイの状態を取得する。@param display ディスプレイ @returns 状態 */ display => ({ id: display.id, bounds: display.bounds, workArea: display.workArea })) }));
    } catch (diagnosticError) { diagnostic = { error: String(diagnosticError) }; }
    await writeFile(testInfo.outputPath('comment-list-diagnostic.json'), JSON.stringify({ stage, diagnostic }, null, 2), 'utf8');
    throw error;
  } finally { await application.evaluate(quitApp); await application.close(); }
});
