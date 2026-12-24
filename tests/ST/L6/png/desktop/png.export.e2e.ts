/**
 * @file PNGの出力先と表示設定、出力前後の未保存状態と操作履歴を確認する。
 * @see [PNG出力](../../../../../docs/specs/L6/png/png.export.md)
 */
import { selectChoice } from '../../../../helpers/dropdown.ts';
import { openContent } from '../../../../helpers/png.ts';
import { namedRegionFixture } from '../../../../helpers/package.ts';
import { encodeFixture } from '../../../../helpers/package-codec.ts';
import { test, expect, _electron } from '@playwright/test';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { quitApp } from '../../../../helpers/desktop-editor.ts';
import { enterRegionFromWorld } from '../../../../helpers/canvas.ts';

/** 保存先の取消・選択・再選択を返し、実行時の二重ダイアログを検出する。@param electron Electron @param path 検証用PNG @returns なし */
function mockPicker({dialog}:typeof import('electron'),path:string):void {
  let picks = 0;
  dialog.showSaveDialog = /** 保存先を順に返す。@param args ダイアログ設定 @returns 選択結果 */ async (...args:unknown[]) => {
    const options = args.at(-1) as Electron.SaveDialogOptions;
    if (!/^\d{4}-\d{2}-\d{2}_.+_試験地域\.png$/.test(options.defaultPath ?? '')) throw new Error(`初期名が不正です：${options.defaultPath}`);
    if (options.filters?.[0].extensions[0] !== 'png' || ++picks > 3) throw new Error('予期しない保存ダイアログです。');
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
    const worldContent=await openContent(page);
    const summary = worldContent.getByRole('switch',{name:'座標概要'});
    await expect(summary).toBeVisible();
    await expect(summary).not.toBeChecked();
    await expect(worldContent.getByRole('switch',{name:'アイコンとアプリ名'})).not.toBeChecked();
    await worldContent.getByRole('switch',{name:'高精細化'}).press('Space');
    await summary.press('Space');
    await worldContent.getByRole('switch',{name:'地域名'}).press('Space');
    await worldContent.getByRole('button',{name:'確定'}).click();
    await worldDialog.getByRole('spinbutton',{name:'倍率（%）'}).fill('75');
    await page.keyboard.press('Escape');
    await expect(worldDialog).toBeHidden();
    await enterRegionFromWorld(page);
    const north = page.locator('#north');
    await expect(north).toHaveValue('top');
    await selectChoice(north, 'right');
    await app.evaluate(mockPicker,path);
    await page.getByRole('button',{name:'PNG出力',exact:true}).click();
    const dialog = page.getByRole('dialog',{name:'PNG出力'}), choose = dialog.getByRole('button',{name:'参照…'}), save = dialog.getByRole('button',{name:'確定'});
    await expect(save).toBeDisabled();
    await choose.click(); await expect(save).toBeDisabled();
    await choose.click();
    const field = dialog.getByRole('textbox',{name:'保存先',exact:true});
    await expect(field).toHaveValue(path);
    await dialog.getByRole('spinbutton',{name:'倍率（%）'}).fill('50');
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog:modal')).toHaveCount(0);
    await expect(readFile(path)).rejects.toMatchObject({code:'ENOENT'});
    await expect(north).toHaveValue('right');
    await page.getByRole('button',{name:'PNG出力',exact:true}).click();
    await expect(field).toHaveValue('');
    await expect(save).toBeDisabled();
    await expect(dialog.getByRole('spinbutton',{name:'倍率（%）'})).toHaveValue('100');
    await choose.click();
    await expect(field).toHaveValue(path);
    await expect(field).toHaveAttribute('readonly','');
    await expect(field).toHaveAttribute('title',path);
    const visibleEnd = await field.evaluate(/** 長いパスの末尾が表示されているか調べる。@param input 保存先入力 @returns 末尾が見えるか */ (input: HTMLInputElement) =>
      input.scrollWidth > input.clientWidth && input.scrollLeft + input.clientWidth >= input.scrollWidth - 1);
    expect(visibleEnd).toBe(true);
    const box = await field.boundingBox(), button = await choose.boundingBox();
    expect(box!.x + box!.width).toBeLessThan(button!.x);
    expect(Math.abs((box!.y + box!.height/2) - (button!.y + button!.height/2))).toBeLessThan(5);
    const settings=await openContent(page);
    await settings.getByRole('switch',{name:'コンパスを表示する'}).press('Space');
    await expect(settings.getByRole('switch',{name:'高精細化'})).toBeChecked();
    await expect(settings.getByRole('switch',{name:'座標概要'})).toBeChecked();
    await expect(settings.getByRole('switch',{name:'地域名'})).toHaveCount(0);
    await settings.getByRole('switch',{name:'アイコンとアプリ名'}).press('Space');
    await settings.getByRole('button',{name:'確定'}).click();
    await expect(dialog.locator('output')).toContainText('3745 × 4096 px');
    await expect(save).toBeEnabled();
    await save.click();
    await expect.poll(/** 出力ファイルの先頭を読む。@param なし @returns PNG識別子 */ async () => {
      try { return (await readFile(path)).subarray(1,4).toString(); } catch { return ''; }
    },{timeout:15000}).toBe('PNG');
    const png=await readFile(path);
    expect([png.readUInt32BE(16),png.readUInt32BE(20)]).toEqual([3745,4096]);
    await page.getByRole('button',{name:'PNG出力',exact:true}).click();
    await expect(field).toHaveValue('');
    await expect(save).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    const other=namedRegionFixture();
    other.name='別の地域';
    const next = { name: 'other.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(other)) };
    // PNG出力後も編集は未保存。出力が履歴を増やさず、方位を一度戻せば別作品に移れる。
    await page.locator('#file').setInputFiles(next);
    const confirm = page.getByRole('dialog', { name: '作品を開く' });
    await expect(confirm).toContainText('保存していない編集があります');
    await confirm.getByRole('button', { name: 'キャンセル' }).click();
    await expect(north).toHaveValue('right');
    await page.locator('#undo').click();
    await expect(north).toHaveValue('top');
    await page.locator('#file').setInputFiles(next);
    await page.locator('.world-header').getByRole('button',{name:'PNG出力',exact:true}).click();
    const reopened=await openContent(page);
    for (const name of ['地域名','座標概要','コンパスを表示する','アイコンとアプリ名']) await expect(reopened.getByRole('switch',{name})).toBeChecked();
  } finally {
    await app.evaluate(quitApp); await app.close(); await rm(directory,{recursive:true,force:true});
  }
}
test('PNG出力の保存先は必須で、取消後に選んだパスへ一度だけ保存する',exportPNG);

/** 編集画面の再作成とアプリの再起動で保持期間を確認する。@param なし @returns 完了 */
async function pngSession():Promise<void> {
  const directory=test.info().outputPath('png-settings');
  await mkdir(directory,{recursive:true});
  const env:Record<string,string>={};
  for (const [key,value] of Object.entries(process.env)) if (key!=='ELECTRON_RUN_AS_NODE' && value!==undefined) env[key]=value;
  env.STORYMAP_SETTINGS_DIR=directory;
  const file={name:'session.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(namedRegionFixture()))};
  for (const firstLaunch of [true,false]) {
    const app=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
    try {
      const page=await app.firstWindow();
      /** 作品を開き、出力項目を表示する。@param なし @returns 設定画面 */
      async function openSettings() {
        await page.locator('#file').setInputFiles(file);
        await page.locator('.world-header').getByRole('button',{name:'PNG出力',exact:true}).click();
        return openContent(page);
      }
      const settings=await openSettings();
      await expect(settings.getByRole('switch',{checked:true})).toHaveCount(0);
      if (firstLaunch) {
        await settings.getByRole('switch',{name:'方眼を表示する'}).press('Space');
        await settings.getByRole('button',{name:'確定'}).click();
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog',{name:'PNG出力'})).toBeHidden();
        await page.reload();
        await expect((await openSettings()).getByRole('switch',{name:'方眼を表示する'})).toBeChecked();
      }
    } finally { await app.evaluate(quitApp); await app.close(); }
  }
}
test('PNG出力の設定は編集画面を開き直しても残り、アプリを再起動すると全てオフに戻る',pngSession);
