import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { _electron, expect } from '@playwright/test';
import { approveOpen, approveSave, invokeMenu, quitApp, waitForNativeMenu } from '../tests/helpers/desktop-editor.ts';
import { CONVERTER_FORMATS, inspect } from '../src/features/format-converter/package-file.ts';
import { WorkPackage } from '../src/features/persistence/work-package.ts';
import { TILED_WORK_FORMAT } from '../src/features/persistence/work-tiles.ts';
import { officialSamplePath } from './official-sample.ts';
import { formatLabel } from './release-notes.ts';
import { verifyImage } from './dmg.mjs';

const timeout = 60000;

/** DMGからコピーしたアプリを専用の作業領域で起動する。@param root コピー先 @param name アプリ名 @param version 配布版 @param check 試験処理 @returns 試験結果 */
async function withApp(root, name, version, check) {
  const executablePath = join(root, name + '.app', 'Contents', 'MacOS', name);
  const env = { ...process.env, HOME: root, TMPDIR: root };
  delete env.ELECTRON_RUN_AS_NODE;
  const application = await _electron.launch({ executablePath, env });
  try {
    const page = await application.firstWindow();
    const info = await application.evaluate(/** 試験対象の実行情報を得る。@param electron Electron API @returns 実行版と設定先 */ ({ app }) => ({
      version: app.getVersion(), name: app.name, directory: app.getPath('userData'),
    }));
    assert.equal(info.version, version);
    assert.equal(info.name, name);
    return await check(application, page, info.directory);
  } finally {
    await application.evaluate(quitApp);
    await application.close();
  }
}

/** ネイティブメニューから同梱ページを開く。@param app アプリ @param id メニューID @param title 見出しの一部 @returns 検証完了 */
async function checkHelp(app, id, title) {
  const opened = app.waitForEvent('window');
  await app.evaluate(invokeMenu, id);
  const help = await opened;
  await expect(help.locator('h1')).toContainText(title);
  await help.close();
}

/** 本体のAboutでOSへ渡すアプリ版とデータ形式を確認する。@param editor 本体 @param version アプリ版 @returns 検証完了 */
async function checkAbout(editor, version) {
  await editor.evaluate(/** OSに渡す内容を一時記録する。@param electron Electron API @returns なし */ ({ app }) => {
    app.setAboutPanelOptions = /** 表示設定を控える。@param options 表示項目 @returns なし */ options => { app.testAbout = options.applicationVersion; };
    app.showAboutPanel = /** 試験中のモーダル表示を抑える。@param なし @returns なし */ () => {};
  });
  await editor.evaluate(invokeMenu, 'about');
  await expect.poll(/** 表示用の文字列を得る。@param なし @returns アプリ版と保存形式 */ () =>
    editor.evaluate(/** 設定済みの項目を読む。@param electron Electron API @returns 表示内容 */ ({ app }) => app.testAbout)
  ).toBe(version + '\nデータフォーマット ' + formatLabel(TILED_WORK_FORMAT));
}

/** 本体で作品を開き全地域の検証を待つ。@param page 本体の画面 @param file 入力パス @returns 読み込み完了 */
async function openWork(page, file) {
  await page.locator('#file').setInputFiles(file);
  await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible({ timeout });
  await expect(page.locator('#status')).toHaveText('作品を読み込みました。', { timeout });
}

/** 配布版で旧形式を変換し、両アプリの独立性と保存往復を確認する。@param root 試験用コピー先 @param version 配布版 @returns 動作確認完了 */
async function checkWorkflow(root, version) {
  const current = formatLabel(TILED_WORK_FORMAT);
  const latest = resolve(officialSamplePath(TILED_WORK_FORMAT));
  const editorName = 'StoryMapEditor', converterName = 'StoryMapConverter';
  const original = await readFile(latest);
  await withApp(root, editorName, version, /** 本体単独の起動と保存を確認する。@param editor 本体 @param page 画面 @returns 完了 */ async (editor, page) => {
    await checkAbout(editor, version);
    await openWork(page, latest);
    await checkHelp(editor, 'help-guide', '操作ガイド');
    await checkHelp(editor, 'help-licenses', 'ライセンス');
    await saveWork(editor, page, join(root, 'sample.smepkg'));
  });
  assert.ok(original.equals(await readFile(latest)));
  await withApp(root, converterName, version, /** 変換アプリを先に起動してから本体に渡す。@param converter 変換アプリ @param page 変換画面 @param directory 設定先 @returns 連携試験完了 */ async (converter, page, directory) => {
    await expect(page.locator('#version')).toHaveText('v' + version);
    await checkHelp(converter, 'help-licenses', 'ライセンス');
    for (const format of CONVERTER_FORMATS) {
      const label = formatLabel(format);
      const input = resolve(officialSamplePath(format));
      const before = await readFile(input);
      await converter.evaluate(approveOpen, input);
      await page.locator('#open wa-button').click();
      await expect(page.locator('tbody tr').first().locator('td')).toHaveText([label, current], { timeout });
      if (label === current) continue;
      const converted = join(root, 'converted-' + label + '.smepkg');
      await converter.evaluate(approveSave, converted);
      await page.locator('#run wa-button').click();
      await expect(page.locator('#status')).toContainText('保存しました', { timeout });
      assert.ok(before.equals(await readFile(input)));
      const source = await inspect(new Blob([before]));
      const bytes = await readFile(converted);
      const work = await WorkPackage.open(new Blob([bytes]));
      assert.equal(work.drawingBase().info.cellKilometers, source.cellKilometers);
      const saved = join(root, 'saved-' + label + '.smepkg');
      await withApp(root, editorName, version, /** 変換した作品を同時起動した本体で保存する。@param editor 本体 @param window 画面 @param settings 設定先 @returns 完了 */ async (editor, window, settings) => {
        assert.notEqual(settings, directory);
        await openWork(window, converted);
        await saveWork(editor, window, saved);
      });
      assert.ok(bytes.equals(await readFile(converted)));
      const restored = await WorkPackage.open(new Blob([await readFile(saved)]));
      assert.deepEqual(restored.regions, work.regions);
      assert.deepEqual(restored.routes, work.routes);
      assert.deepEqual(restored.commentData, work.commentData);
      await withApp(root, editorName, version, /** 別名保存した作品を再起動後の本体で開く。@param editor 本体 @param window 本体画面 @returns 読み込み完了 */ async (editor, window) => {
        await openWork(window, saved);
      });
      console.log(label + ' → ' + current + '  変換・同時起動・別名保存・再読み込みを確認');
    }
  });
}

/** 本体の別名保存を専用の出力先で試験する。@param editor 本体 @param page 本体画面 @param path 保存先 @returns 完了 */
async function saveWork(editor, page, path) {
  await editor.evaluate(approveSave, path);
  await waitForNativeMenu(editor, 'save-as');
  await editor.evaluate(invokeMenu, 'save-as');
  await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました', { timeout });
  await WorkPackage.open(new Blob([await readFile(path)]));
}

/** 照合ファイルと同じDMGから両アプリをコピーして試験する。@param image DMGの絶対パス @returns 試験完了 */
async function verifyDistribution(image) {
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  assert.equal(basename(image), 'StoryMapEditor-' + version + '-arm64.dmg');
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(image)) hash.update(chunk);
  const digest = hash.digest('hex');
  assert.equal((await readFile(image + '.sha256', 'utf8')).trim(), digest + '  ' + basename(image));
  const root = await mkdtemp(join(dirname(image), '.verify-'));
  try {
    await verifyImage(image, version, root);
    await checkWorkflow(root, version);
    console.log('配布版の確認に成功  ' + version + '  SHA-256 ' + digest);
  } finally { await rm(root, { recursive: true, force: true }); }
}

if (process.argv.length !== 3) throw new Error('試験するDMGを1件指定してください。');
await verifyDistribution(resolve(process.argv[2]));
