import { selectFacility, enterFloorplan, enterRegionFromWorld, canvasPoint } from '../../../helpers/canvas.ts';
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
