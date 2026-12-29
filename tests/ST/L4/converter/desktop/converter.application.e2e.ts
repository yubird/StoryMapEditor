/**
 * @file 製品版の変換アプリでメニュー、変換の同時実行防止、保存先の選択と取消、出力の再読込を確認する。
 * @see [StoryMapConverterの画面と操作制御](../../../../../docs/specs/L4/converter/converter.application.md)
 * @see [StoryMapConverterの変換・修復と出力](../../../../../docs/specs/L5/converter/converter.conversion.md)
 */
import { openForConversion } from '../../../../../src/features/format-converter/package-file.ts';
import { expect, test } from '@playwright/test';
import { extractFile, listPackage } from '@electron/asar';
import { launchConverter, recordSaveDialogs } from '../../../../helpers/desktop-converter.ts';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { aboutPanelState, captureAboutPanel, approveOpen, approveSave, invokeMenu, expectHelpTitleBar } from '../../../../helpers/desktop-editor.ts';
import { pngPath } from '../../../../helpers/evidence.ts';
import { selectChoice } from '../../../../helpers/dropdown.ts';
import { officialSamplePath } from '../../../../../scripts/official-sample.ts';
import { createPackageZip } from '../../../../../src/features/persistence/package-zip.ts';
import { TILED_WORK_FORMAT } from '../../../../../src/features/persistence/package-format.ts';
import { WorkPackage } from '../../../../../src/features/persistence/work-package.ts';

test('変換アプリのOSメニューは日本語で必要な操作だけを表示する', /** 製品版のメニュー構成とAboutの版・変換先を照合する。@param なし @returns 完了 */ async () => {
  const app = await launchConverter();
  try {
    await app.firstWindow();
    const menus = await app.evaluate(/** メニュー名と操作を取得する。@param electron Electron API @returns メニュー別の項目 */ ({ Menu }) => {
      const result: Record<string, string[]> = {};
      for (const menu of Menu.getApplicationMenu()!.items) {
        result[menu.label] = [];
        for (const item of menu.submenu!.items) if (item.type !== 'separator') result[menu.label].push(item.label);
      }
      return result;
    });
    expect(menus).toEqual({
      StoryMapConverter: ['StoryMapConverterについて', 'ライセンス', 'StoryMapConverterを隠す', 'StoryMapConverterを終了'],
      編集: ['カット', 'コピー', 'ペースト', 'すべて選択'],
      ウィンドウ: ['最小化', 'ウィンドウを閉じる'],
    });
    const archive = 'release/StoryMapConverter-darwin-arm64/StoryMapConverter.app/Contents/Resources/app.asar';
    const { version } = JSON.parse(await readFile('package.json', 'utf8'));
    expect(JSON.parse(extractFile(archive, 'dist/about.json').toString())).toEqual({
      applicationVersion: version, dataFormat: TILED_WORK_FORMAT,
    });
    await app.evaluate(captureAboutPanel);
    await app.evaluate(invokeMenu, 'about');
    const { formatVersion, subsetVersion } = TILED_WORK_FORMAT;
    await expect.poll(/** OSに渡したバージョン表示を読む。@param なし @returns 表示状態 */ () => app.evaluate(aboutPanelState)).toMatchObject({
      shown: 1, version,
      options: {
        applicationName: 'StoryMapConverter',
        applicationVersion: `${version}\n変換先フォーマット v${formatVersion}.${subsetVersion}`,
        version: '', credits: '',
      },
    });
  } finally { await app.close(); }
});

test('アプリメニューから共通ライセンスと同梱通知を開く', /** 操作ガイドを含めず通知を単独で表示する。@param なし @returns 完了 */ async () => {
  const archive = 'release/StoryMapConverter-darwin-arm64/StoryMapConverter.app/Contents/Resources/app.asar';
  const entries = listPackage(archive, { isPack: false });
  expect(entries).not.toContain('/dist/help/index.html');
  expect(extractFile(archive, 'dist/help/licenses.html')).toEqual(await readFile('src/assets/help/licenses.html'));
  expect(extractFile(archive, 'dist/help/third-party/wasm-zstd-notices.txt')).toEqual(await readFile('node_modules/@hpcc-js/wasm-zstd/THIRD-PARTY-NOTICES.txt'));
  const app = await launchConverter();
  try {
    const main = await app.firstWindow();
    const opened = app.waitForEvent('window');
    await app.evaluate(invokeMenu, 'help-licenses');
    const licenses = await opened;
    await expect(licenses.getByRole('heading', { level: 1 })).toHaveText('StoryMapEditor・StoryMapConverter - ライセンス');
    await expectHelpTitleBar(app, licenses);
    await licenses.getByRole('navigation').getByRole('link', { name: '商用利用と成果物' }).click();
    await expect(licenses.locator('#commercial')).toBeInViewport();
    await licenses.getByRole('navigation').getByRole('link', { name: '利用条件', exact: true }).click();
    await expect(licenses.locator('#application')).toContainText('StoryMapEditorとStoryMapConverterは無償');
    await expect(licenses.locator('#commercial')).toContainText('StoryMapConverterの使用表記は不要');
    await expect(licenses.locator('#redistribution')).toContainText('StoryMapEditorとStoryMapConverterの公式版');
    await licenses.screenshot({ path: pngPath('converter-licenses.png') });
    for (const frame of await licenses.locator('#third-party iframe').all()) {
      const src = await frame.getAttribute('src');
      expect(src).toMatch(/^\.\/third-party\//);
      expect(entries).toContain('/dist/help/' + src!.slice(2));
    }
    const electron = licenses.locator('iframe[src="./third-party/electron.txt"]');
    await licenses.locator('details').filter({ has: electron }).locator('summary').click();
    await expect(electron.contentFrame().locator('body')).toContainText('Electron contributors');
    await app.evaluate(invokeMenu, 'help-licenses');
    expect(app.windows()).toHaveLength(2);
    await expect(electron).toBeVisible();
    await licenses.close();
    expect(main.isClosed()).toBe(false);
  } finally { await app.close(); }
});

test('通常の形式変換では再検証成功後にだけ保存先を一度確認する', /** 事前検査オフでも変換失敗時には保存先を尋ねない。@param fixtures 実行環境 @param info 試験用出力先 @returns 完了 */ async ({}, info) => {
  test.setTimeout(60000);
  const original = resolve(officialSamplePath({ formatVersion: 13, subsetVersion: 0 }));
  const work = await openForConversion(new Blob([await readFile(original)]));
  const files = await work.copyFiles(), invalid = info.outputPath('invalid.smepkg'), path = info.outputPath('converted.smepkg');
  // 目録とワールドは有効なまま、変換結果の地域検証で失敗させる。
  files.set('regions/' + work.regions[0].id + '/region.json', new TextEncoder().encode('{}'));
  await writeFile(invalid, new Uint8Array(await (await createPackageZip(files)).arrayBuffer()));
  const app = await launchConverter();
  try {
    const page = await app.firstWindow(), open = page.locator('#open wa-button'), run = page.locator('#run wa-button');
    await app.evaluate(approveSave, path);
    const prompts = await app.evaluateHandle(recordSaveDialogs);
    await app.evaluate(approveOpen, invalid);
    await open.click();
    await page.locator('#switches wa-switch').last().click();
    await run.click();
    await expect(page.locator('#status')).toContainText('変換できませんでした', { timeout: 25000 });
    expect(await prompts.jsonValue()).toEqual([]);
    await app.evaluate(approveOpen, original);
    await open.click();
    await run.click();
    await expect(page.locator('#status')).toHaveText('保存しました　' + path, { timeout: 30000 });
    expect(await prompts.jsonValue()).toEqual([original.replace(/\.smepkg$/, '-v15.1-2km.smepkg')]);
    expect((await WorkPackage.open(new Blob([await readFile(path)]))).drawingBase().info).toEqual(work.drawingBase().info);
  } finally { await app.close(); }
});

test('独立起動・保存取消・実行の排他・1kmへの移行と再読込', /** 公式サンプルを別名保存する。@param fixtures 実行環境 @param info 出力先 @returns 完了 */ async ({}, info) => {
  test.setTimeout(90000);
  const app = await launchConverter();
  try {
    const page = await app.firstWindow();
    const original = resolve(officialSamplePath({ formatVersion: 12, subsetVersion: 0 }));
    const before = await readFile(original), path = info.outputPath('result.smepkg');
    await app.evaluate(approveOpen, original);
    await page.locator('#open wa-button').click();
    await expect(page.locator('tbody tr').first()).toContainText('v12.0');
    await expect(page.locator('tbody tr').first()).toContainText('v15.1');
    await selectChoice(page.locator('#scale'), '1');
    await expect(page.locator('wa-dropdown-item').last()).toBeHidden();
    await expect(page.locator('tbody')).toContainText('940 × 580');
    await page.screenshot({ path: pngPath('converter-preview.png') });
    await app.evaluate(/** 保存先選択を取り消す。@param electron Electron API @returns なし */ ({ dialog }) => {
      dialog.showSaveDialog = /** 取消結果を返す。@param なし @returns 取消 */ async () => ({ canceled: true, filePath: '' });
    });
    const cancelled = await app.evaluateHandle(recordSaveDialogs);
    const run = page.locator('#run wa-button');
    await run.click();
    await expect(page.locator('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Enter');
    await expect(page.locator('#status')).toContainText('取り消し', { timeout: 30000 });
    expect(await cancelled.jsonValue()).toHaveLength(1);
    await app.evaluate(approveSave, path);
    const prompts = await app.evaluateHandle(recordSaveDialogs);
    await run.dblclick();
    await expect(page.locator('#status')).toContainText('保存しました', { timeout: 40000 });
    expect(await prompts.jsonValue()).toEqual([original.replace(/\.smepkg$/, '-v15.1-1km.smepkg')]);
    const result = await WorkPackage.open(new Blob([await readFile(path)]));
    expect(result.drawingBase().info).toMatchObject({ cellKilometers: 1, cols: 940, rows: 580 });
    expect(before.equals(await readFile(original))).toBeTruthy();
  } finally { await app.close(); }
});
