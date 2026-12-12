import { namedRegionFixture } from '../../../../helpers/package.ts';
import { encodeFixture } from '../../../../helpers/package-codec.ts';
import { test, expect, _electron } from '@playwright/test';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { quitApp } from '../../../../helpers/desktop-editor.ts';
import { enterRegionFromWorld } from '../../../../helpers/canvas.ts';

/** 保存先を取り消してから選び、実行時の二重ダイアログを検出する。@param electron Electron @param path 検証用PNG @returns なし */
function mockPicker({dialog}:typeof import('electron'),path:string):void {
  let picks = 0;
  dialog.showSaveDialog = /** 保存先を順に返す。@param args ダイアログ設定 @returns 選択結果 */ async (...args:unknown[]) => {
    const options = args.at(-1) as Electron.SaveDialogOptions;
    if (!/^\d{4}-\d{2}-\d{2}_.+_試験地域\.png$/.test(options.defaultPath ?? '')) throw new Error(`初期名が不正です：${options.defaultPath}`);
    if (options.filters?.[0].extensions[0] !== 'png' || ++picks > 2) throw new Error('予期しない保存ダイアログです。');
    return {canceled:picks===1,filePath:picks===1?'':path};
  };
}

/** 製品版の保存先選択と名前付き地域のPNG出力を確認する。@param なし @returns 完了 */
async function exportPNG():Promise<void> {
  const env: Record<string,string> = {};
  for (const [key,value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const directory = await mkdtemp(join(tmpdir(),'storymap-png-')), folder = join(directory,'long-directory-name-for-export-layout-verification');
  await mkdir(folder);
  const path = join(folder,'範囲.png');
  const app = await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
  try {
    const page = await app.firstWindow();
    await page.locator('#file').setInputFiles({ name: 'png.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(namedRegionFixture())) });
    await page.locator('.world-header').getByRole('button',{name:'PNG出力',exact:true}).click();
    const worldDialog = page.getByRole('dialog',{name:'PNG出力'});
    const summary = worldDialog.getByRole('switch',{name:'描画範囲の概要を含める'});
    await expect(summary).toBeVisible();
    await expect(summary).not.toBeChecked();
    await page.keyboard.press('Escape');
    await expect(worldDialog).toBeHidden();
    await enterRegionFromWorld(page);
    await app.evaluate(mockPicker,path);
    await page.getByRole('button',{name:'PNG出力',exact:true}).click();
    const dialog = page.getByRole('dialog',{name:'PNG出力'}), choose = dialog.getByRole('button',{name:'参照…'}), save = dialog.getByRole('button',{name:'確定'});
    await expect(save).toBeDisabled();
    await choose.click(); await expect(save).toBeDisabled();
    await choose.click();
    const field = dialog.getByRole('textbox',{name:'保存先',exact:true});
    await expect(field).toHaveValue(path);
    await expect(field).toHaveAttribute('readonly','');
    await expect(field).toHaveAttribute('title',path);
    const visibleEnd = await field.evaluate(/** 長いパスの末尾が表示されているか調べる。@param input 保存先入力 @returns 末尾が見えるか */ (input: HTMLInputElement) =>
      input.scrollWidth > input.clientWidth && input.scrollLeft + input.clientWidth >= input.scrollWidth - 1);
    expect(visibleEnd).toBe(true);
    const box = await field.boundingBox(), button = await choose.boundingBox();
    expect(box!.x + box!.width).toBeLessThan(button!.x);
    expect(Math.abs((box!.y + box!.height/2) - (button!.y + button!.height/2))).toBeLessThan(5);
    await dialog.getByRole('switch',{name:'コンパスを表示する'}).press('Space');
    await dialog.getByRole('switch',{name:'描画範囲の概要を含める'}).press('Space');
    await expect(save).toBeEnabled();
    await save.click();
    await expect.poll(/** 出力ファイルの先頭を読む。@param なし @returns PNG識別子 */ async () => {
      try { return (await readFile(path)).subarray(1,4).toString(); } catch { return ''; }
    },{timeout:15000}).toBe('PNG');
  } finally {
    await app.evaluate(quitApp); await app.close(); await rm(directory,{recursive:true,force:true});
  }
}
test('PNG出力の保存先は必須で、取消後に選んだパスへ一度だけ保存する',exportPNG);
