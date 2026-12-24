/**
 * @file 製品版でワールドを別名保存する間の進行表示とOSメニューの抑止、成功時の通知を確認する。
 * @see [地域と間取りの入場制限](../../../../docs/specs/L4/ui.region-entry.md)
 */
import { test, expect, _electron } from '@playwright/test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { approveSave, focusPage, invokeMenu, quitApp } from '../../../helpers/desktop-editor.ts';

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
    await page.keyboard.press('Tab');
    await application.evaluate(invokeMenu, 'save-as');
    const progress = page.locator('#loading-dialog');
    await expect.poll(commands).toEqual({ save: false, saveAs: false, add: false });
    await expect.poll(/** ネイティブの保存先選択に進んだか調べる。@param なし @returns 選択中か */ () => application.evaluate(
      /** 選択を取り消せる状態か調べる。@param electron Electron API @returns 選択中か */ ({ app }) => 'cancelWorldSave' in app
    )).toBe(true);
    await expect(progress).toBeHidden();
    await application.evaluate(/** 保存ダイアログから取消を返す。@param electron Electron API @returns なし */ ({ app }) => {
      (app as typeof app & { cancelWorldSave: () => void }).cancelWorldSave();
    });
    await expect(progress).toBeHidden();
    await focusPage(application, page);
    await expect.poll(commands).toEqual(enabled);
    await expect(page.locator('.world-name')).toContainText('保存中の操作を検証');
    const toast = page.locator('#toast');
    await expect(toast).toBeHidden();

    const path = join(directory, 'saved.smepkg');
    await application.evaluate(approveSave, path);
    await application.evaluate(/** 選択した作品の置換直前で書き込みを保留する。@param electron Electron API @param path 保存先 @returns なし */
      ({ app }, path) => {
        const fs = process.getBuiltinModule('node:fs/promises')!;
        const { syncBuiltinESMExports } = process.getBuiltinModule('node:module')!;
        const rename = fs.rename;
        fs.rename = /** 保存先の置換だけを待機させる。@param from 一時ファイル @param to 保存先 @returns 置換完了 */ async (from, to) => {
          if (to === path) {
            fs.rename = rename;
            syncBuiltinESMExports();
            await new Promise<void>(/** 進行表示の検証後に再開する。@param resolve 再開する処理 @returns なし */ resolve => {
              (app as typeof app & { resumeSave: () => void }).resumeSave = resolve;
            });
          }
          return rename(from, to);
        };
        syncBuiltinESMExports();
      }, path);
    await application.evaluate(invokeMenu, 'save-as');
    await expect.poll(/** 置換待ちを確認する。@param なし @returns 保存中か */ () => application.evaluate(
      /** 保存先が確定し書き込みが進んだか調べる。@param electron Electron API @returns 保留中か */ ({ app }) => 'resumeSave' in app
    )).toBe(true);
    await expect(progress).toBeVisible();
    await expect(progress).toHaveAccessibleName('保存しています…');
    await expect(progress).toBeFocused();
    await expect(progress).toHaveCSS('outline-style', 'none');
    await expect.poll(commands).toEqual({ save: false, saveAs: false, add: false });
    await application.evaluate(/** 作品の置換を再開する。@param electron Electron API @returns なし */ ({ app }) => {
      (app as typeof app & { resumeSave: () => void }).resumeSave();
    });
    await expect(toast).toHaveText('保存ファイルを書き出しました。');
    await expect(toast).toBeVisible();
    await expect(progress).toBeHidden();
    const work = await WorkPackage.open(new Blob([await readFile(path)]));
    expect(work.drawingBase().info.name).toBe('保存中の操作を検証');
  } finally { await application.evaluate(quitApp); await application.close(); await rm(directory, { recursive: true, force: true }); }
});
