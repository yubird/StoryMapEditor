import { selectChoice } from '../../../helpers/dropdown.ts';
import { selectFacility, enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { createDocument } from '../../../../src/features/map/document.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron } from '@playwright/test';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { packageMapDocument } from '../../../../src/features/persistence/package-file.ts';
import { packageFixture } from '../../../helpers/package.ts';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { quitApp, workRegionStore, viewerMenu } from '../../../helpers/desktop-editor.ts';

/** パレット専用の保存形式・保存名を検証して一時ファイルへ出力する。@param electron Electron API @param path 保存先 @returns なし */
function approvePaletteSave({ dialog }: typeof import('electron'), path: string): void {
  /** パレット用の保存ダイアログへ保存先を返す。@param args ダイアログ引数 @returns 保存先 */
  async function approved(...args: unknown[]): Promise<Electron.SaveDialogReturnValue> {
    const options = args[args.length - 1] as Electron.SaveDialogOptions;
    if (!options.defaultPath?.endsWith('.smepalette') || options.filters?.[0].extensions[0] !== 'smepalette') throw new Error('パレット専用の保存ダイアログではありません。');
    return { canceled: false, filePath: path };
  }
  dialog.showSaveDialog = approved;
}

/** アプリの上部ボタンから地域パレットを操作する。@param なし @returns 検証完了 */
async function nativePalette(): Promise<void> {
  const environment: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) environment[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env: environment });
  try {
    const page = await application.firstWindow();
    await page.locator('#file').setInputFiles({ name: 'palette.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(createDocument())) }); await enterRegionFromWorld(page);
    expect(await application.evaluate(/** 編集メニューに廃止した項目がないことを調べる。@param electron Electron API @returns 存在するか */ ({ Menu }) => !!Menu.getApplicationMenu()?.getMenuItemById('palette'))).toBe(false);
    await page.locator('.extension-panel-rail').getByRole('button', { name: 'カラーパレット', exact: true }).click(); await expect(page.getByRole('dialog').getByRole('heading')).toHaveText('カラーパレット');
    await expect(page.getByRole('dialog').locator('.palette-row')).toHaveCount(1);
    await page.getByRole('dialog').locator('input[readonly]').focus();
    await expect.poll(/** 読み取り専用の名称欄ではカットを禁止する。@param なし @returns 有効状態 */ async () => (await application.evaluate(viewerMenu)).cut).toBe(false);
    await page.getByRole('dialog').getByRole('button', { name: '色を追加', exact: true }).click();
    await page.getByRole('dialog').locator('.palette-row').last().locator('input[name=name]').fill('ネイティブ色');
    await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    await expect(page.getByRole('dialog').getByRole('status')).toContainText('カラーパレットを反映しました');
    const toggle = page.locator('.extension-panel-rail').getByRole('button', { name: 'カラーパレット', exact: true });
    await toggle.click(); await expect(page.locator('.palette-editor')).toBeHidden();
    await toggle.click(); await expect(page.getByRole('dialog').locator('.palette-row').last().locator('input[name=name]')).toHaveValue('ネイティブ色');
    const directory = await mkdtemp(join(tmpdir(), 'storymap-palette-')), palettePath = join(directory, '共有色.smepalette'); await application.evaluate(approvePaletteSave, palettePath);
    await page.getByRole('dialog').getByRole('button', { name: 'エクスポート', exact: true }).click(); await expect(page.getByRole('dialog').getByRole('status')).toContainText('エクスポートしました');
    const exported = JSON.parse(await readFile(palettePath, 'utf8')); expect(exported.palettes.map[1].name).toBe('ネイティブ色'); expect(exported.palettes.floorplan).toHaveLength(1);
    await toggle.click(); await expect(page.locator('.palette-editor')).toBeHidden();
    await expect(page.locator('#named-palette-panel').getByRole('button', { name: '色を追加', exact: true })).toHaveCount(0);
  } finally { await application.evaluate(quitApp); await application.close(); }
}

test('右端のカラーパレット一覧・追加・再表示とネイティブメニューの廃止', nativePalette);

test('共有色の削除は作品への明示保存で反映する', /** 作業状態の色削除と同一作品への保存を確認する。@param なし @returns 完了 */ async () => {
  const directory = await mkdtemp(join(tmpdir(), 'smepkg-desktop-palette-'));
  const path = join(directory, 'work.smepkg');
  const doc = packageFixture(), facility = doc.facilities[0];
  doc.palettes.map.push({ id: 'used', name: '使用色', color: '#123456' });
  facility.paletteId = 'used'; facility.fillColor = '#123456';
  const original = Buffer.from(await encodeFixture(JSON.stringify(doc)));
  await writeFile(path, original);
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow();
    await page.locator('#file').setInputFiles(path);
    await enterRegionFromWorld(page);
    await page.getByRole('button', { name: 'カラーパレット', exact: true }).click();
    const palette = page.locator('.palette-editor');
    await palette.getByRole('button', { name: '使用色を削除', exact: true }).click();
    await page.getByRole('dialog').filter({ hasText: '使用中の色を削除' }).getByRole('button', { name: '削除', exact: true }).click();
    await palette.getByRole('button', { name: '確定', exact: true }).click();
    await expect(palette).toBeVisible();
    await expect(palette.getByRole('status')).toContainText('カラーパレットを反映しました');
    await expect(page.locator('#undo').getByRole('button')).toBeEnabled();
    expect(await readFile(path)).toEqual(original);
    await page.locator('[data-action=world-back]').click();

    await page.locator('.world-header [data-world-command=save]').click();
    await expect(page.locator('.world-status')).toHaveText('作品を保存しました。');
    const saved = packageMapDocument(await workRegionStore(new Blob([await readFile(path)])));
    expect(saved.palettes.map).toEqual([doc.palettes.map[0]]);
    expect(saved.facilities[0].paletteId).toBe(doc.palettes.map[0].id);
  } finally { await application.evaluate(quitApp); await application.close(); }
});

test('共有の間取り色を削除して保存しても他地域の参照をUndoで戻せる', /** 複数地域と未展開間取りの共有色を保存往復で確認する。@param なし @returns 完了 */ async () => {
  const directory = await mkdtemp(join(tmpdir(), 'smepkg-palette-history-')), path = join(directory, 'work.smepkg');
  const doc = packageFixture(), work = await WorkPackage.open(new Blob([new Uint8Array(await encodeFixture(JSON.stringify(doc)))]));
  const firstId = work.regions[0].id, secondId = crypto.randomUUID(), world = work.drawingBase();
  world.regions.push({ id: secondId, position: { X: 4, Y: 4, SX: 0, SY: 0 } });
  doc.name = '第二地域';
  const original = Buffer.from(await (await work.encodeRegion(secondId, doc, new Map(), new Map(), await work.thumbnailBytes(firstId), new Date().toISOString(), world)).arrayBuffer());
  await writeFile(path, original);
  const env: Record<string, string> = { TMPDIR: directory };
  for (const [key, value] of Object.entries(process.env)) if (key !== 'TMPDIR' && key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow();
    await page.locator('#file').setInputFiles(path);
    const canvas = page.getByLabel('ワールド表示キャンバス');
    await canvas.click({ position: { x: 104, y: 104 } });
    const enter = page.getByRole('button', { name: '地域を編集', exact: true });
    await expect(enter).toBeEnabled();
    await enter.click();
    await expect(page.locator('#map-name')).toContainText('第二地域');
    await selectChoice(page.locator('#north'), 'right');
    await page.locator('[data-action=world-back]').click();
    await enterRegionFromWorld(page);
    await selectFacility(page, doc.facilities[0]);
    await enterFloorplan(page);
    await page.getByRole('button', { name: 'カラーパレット', exact: true }).click();
    const palette = page.locator('.palette-editor');
    await palette.getByRole('button', { name: '試験色を削除', exact: true }).click();
    await page.getByRole('dialog').filter({ hasText: '使用中の色を削除' }).getByRole('button', { name: '削除', exact: true }).click();
    await palette.getByRole('button', { name: '確定', exact: true }).click();
    await expect(page.locator('#undo').getByRole('button')).toBeEnabled();
    expect(await readFile(path)).toEqual(original);
    const save = page.locator('.shell .header [data-action=save]');
    /** 保存前のファイルが更新され、画面が編集に戻るまで待つ。@param なし @returns 完了 */
    async function saveAndWait(): Promise<void> {
      const previous = (await stat(path, { bigint: true })).mtimeNs;
      await save.click();
      await expect.poll(/** 保存先ファイルの更新時刻を取得する。@param なし @returns 更新時刻 */ async () => (await stat(path, { bigint: true })).mtimeNs).not.toBe(previous);
      await expect(page.locator('#loading-dialog')).toBeHidden();
      await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
    }
    await saveAndWait();
    const removed = await WorkPackage.open(new Blob([await readFile(path)]));
    expect(await removed.paletteUsages('floorplan', 'custom')).toEqual([]);
    await page.locator('#undo').click();
    await expect(page.locator('#loading-dialog')).toBeVisible();
    await expect(page.locator('#loading-detail')).toHaveText('パレットの使用箇所を更新しています');
    await expect(palette).toBeVisible();
    await page.locator('.extension-panel-rail [data-panel=palette]').click();
    await saveAndWait();
    const restored = await WorkPackage.open(new Blob([await readFile(path)]));
    expect(await restored.paletteUsages('floorplan', 'custom')).toEqual(await workPaletteUsages());
    expect((await restored.loadRegion(secondId)).document.north).toBe('right');
    await page.locator('#redo').click();
    await expect(page.locator('#loading-dialog')).toBeVisible();
    await expect(page.locator('#loading-detail')).toHaveText('パレットの使用箇所を更新しています');
    await expect(palette).toBeVisible();
    await page.locator('.extension-panel-rail [data-panel=palette]').click();
    await saveAndWait();
    expect(await (await WorkPackage.open(new Blob([await readFile(path)]))).paletteUsages('floorplan', 'custom')).toEqual([]);

    await page.locator('[data-action=world-back]').click();
    await canvas.click({ position: { x: 104, y: 104 } });
    await expect(enter).toBeEnabled();
    await enter.click();
    await expect(page.locator('#map-name')).toContainText('第二地域');
    await expect(page.locator('#north')).toHaveValue('right');
    const savedBytes = await readFile(path);
    await application.evaluate(/** 他地域の色参照を書き込む段階だけ容量不足にする。@param electron Electron API @param name 地域名 @returns なし */ ({ app }, name) => {
      const fileSystem = process.getBuiltinModule('node:fs/promises')!;
      const { syncBuiltinESMExports } = process.getBuiltinModule('node:module')!;
      const original = fileSystem.writeFile;
      fileSystem.writeFile = /** 該当する作業領域の書き込みを一度だけ失敗させる。@param file 書き込み先 @param data 書き込み内容 @param options 保存設定 @returns 完了 */ async (file, data, options) => {
        if (typeof file === 'string' && file.startsWith(app.getPath('temp')) && file.includes('/pending-') && typeof data === 'string') {
          if (JSON.parse(JSON.parse(data).content).name === name) {
            fileSystem.writeFile = original;
            syncBuiltinESMExports();
            throw Object.assign(new Error('ENOSPC: 色参照の作業ファイルへの書き込みに失敗'), { code: 'ENOSPC' });
          }
        }
        return original(file, data, options);
      };
      syncBuiltinESMExports();
    }, '第二地域');
    await page.locator('#undo').click();
    await expect(page.locator('#toast')).toContainText('ENOSPC: 色参照の作業ファイルへの書き込みに失敗');
    await expect(page.locator('#map-name')).toContainText('第二地域');
    await expect(page.locator('#north')).toHaveValue('right');
    await expect(page.locator('#undo').getByRole('button')).toBeEnabled();
    await expect(page.locator('#redo').getByRole('button')).toBeDisabled();
    await expect(palette).toBeHidden();
    expect(await readFile(path)).toEqual(savedBytes);
    await page.locator('#undo').click();
    await expect(palette).toBeVisible();
    await expect(page.locator('#map-name')).toContainText(doc.facilities[0].name);
    await page.locator('.extension-panel-rail [data-panel=palette]').click();
    await saveAndWait();
    const retried = await WorkPackage.open(new Blob([await readFile(path)]));
    expect(await retried.paletteUsages('floorplan', 'custom')).toEqual(await workPaletteUsages());
    expect((await retried.loadRegion(secondId)).document.north).toBe('right');
  } finally {
    await application.evaluate(quitApp); await application.close();
    await rm(directory, { recursive: true, force: true });
  }

  /** 削除前の両地域の参照一覧を得る。@param なし @returns 色の使用箇所 */
  async function workPaletteUsages(): Promise<string[]> {
    return (await WorkPackage.open(new Blob([original]))).paletteUsages('floorplan', 'custom');
  }
});

test('未保存の共有色をワールドで参照でき、プリセットUndo失敗時は地域に残る', /** 保存前の共有設定と失敗後の画面維持を確認する。@param なし @returns 完了 */ async () => {
  const directory = await mkdtemp(join(tmpdir(), 'storymap-phase19-audit-'));
  const path = join(directory, 'test.smepkg');
  await writeFile(path, await encodeFixture(JSON.stringify(packageFixture())));
  const env: Record<string, string> = { TMPDIR: directory };
  for (const [name, value] of Object.entries(process.env)) if (name !== 'TMPDIR' && name !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[name] = value;
  const app = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await app.firstWindow();
    await page.locator('#file').setInputFiles(path);
    await enterRegionFromWorld(page);
    await page.locator('.extension-panel-rail [data-panel=palette]').click();
    const palette = page.locator('.palette-editor');
    await palette.getByRole('button', { name: '色を追加' }).click();
    await palette.locator('.palette-row').last().locator('input[name=name]').fill('未保存の地域色');
    await palette.getByRole('button', { name: '確定', exact: true }).click();
    await page.locator('[data-action=world-back]').click();
    await expect(page.locator('.world-view')).toBeVisible();
    await expect(palette).toBeVisible();
    await expect(palette.getByRole('tab', { name: 'ワールド', exact: true })).toHaveAttribute('aria-selected', 'true');
    await palette.getByRole('tab', { name: '地域', exact: true }).click();
    await expect(palette.locator('input[name=name]').last()).toHaveValue('未保存の地域色');
    await page.locator('.extension-panel-rail [data-panel=palette]').click();

    await page.locator('.extension-panel-rail [data-panel=fixture-presets]').click();
    const fixtures = page.getByRole('dialog', { name: '建具設定' });
    await fixtures.getByRole('button', { name: '追加する' }).click();
    await fixtures.getByLabel('プリセット名').fill('失敗検証用プリセット');
    await fixtures.getByRole('button', { name: '開口部を設ける' }).click();
    await fixtures.getByRole('button', { name: '一覧に反映', exact: true }).click();
    await fixtures.getByRole('button', { name: '確定', exact: true }).click();
    await expect(fixtures.getByRole('button', { name: '確定', exact: true })).toBeDisabled();
    await page.locator('.extension-panel-rail [data-panel=fixture-presets]').click();
    await enterRegionFromWorld(page);
    await page.locator('.extension-panel-rail [data-panel=palette]').click();
    await expect(palette.locator('input[name=name]').last()).toHaveValue('未保存の地域色');
    await page.locator('.extension-panel-rail [data-panel=palette]').click();

    const root = join(directory, 'jp.yubird.storymapeditor-workspace');
    const run = join(root, (await readdir(root))[0]);
    let shared = '';
    for (const id of await readdir(run)) if ((await readdir(join(run, id))).includes('shared.json')) shared = join(run, id, 'shared.json');
    expect(shared).not.toBe('');
    await rename(shared, shared + '.saved');
    await mkdir(shared);
    await page.locator('#undo').click();
    await expect(page.locator('#toast')).toContainText(/EISDIR|ディレクトリ/);
    await expect(page.locator('#map-tools')).toBeVisible();
    await expect(page.locator('#undo').getByRole('button')).toBeEnabled();
    await expect(fixtures).toBeHidden();
    await rm(shared, { recursive: true });
    await rename(shared + '.saved', shared);
    await page.locator('#undo').click();
    await expect(page.locator('.world-view')).toBeVisible();
    await expect(fixtures).toBeVisible();
    await expect(fixtures.getByRole('button', { name: '失敗検証用プリセット' })).toHaveCount(0);
  } finally {
    await app.evaluate(quitApp);
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
