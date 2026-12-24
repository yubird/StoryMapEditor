/**
 * @file 製品版の作業領域の所有者分離と検証済みデータの利用、終了時の整理を確認する。
 * @see [作品の作業領域](../../../../docs/specs/L2/io.workspace.md)
 */
import { namedRegionFixture } from '../../../helpers/package.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron } from '@playwright/test';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('製品版の作業領域をIPCで読み書きし、終了時に整理する', /** パッケージ版の作業領域を検証する。@param なし @returns 完了 */ async () => {
  const directory = await mkdtemp(join(tmpdir(), 'storymap-workspace-desktop-'));
  const env = { ...process.env, TMPDIR: directory };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  try {
    const settings = join(test.info().project.outputDir, 'app-settings');
    expect(process.env.STORYMAP_SETTINGS_DIR).toBe(settings);
    expect(process.env.STORYMAP_MCP_TOKEN === undefined).toBe(true);
    const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
    const root = join(directory, 'jp.yubird.storymapeditor-workspace');
    try {
      const page = await application.firstWindow();
      expect(await readdir(settings)).toContain('mcp-owner.sqlite');
      const result = await page.evaluate(/** 文書画面から正規のIPCを利用する。@param なし @returns 読み戻した値 */ async () => {
        const workspace = window.desktop!.workspace!;
        const first = await workspace.create();
        const second = await workspace.create();
        await workspace.write(first, 'world', 0, '作業中');
        await workspace.release(second);
        return { session: first, data: await workspace.read(first, 'world') };
      });
      expect(result.data).toEqual({ generation: 1, content: '作業中' });
      const other = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
      try {
        const secondPage = await other.firstWindow();
        await secondPage.evaluate(/** 別プロセスで独立した領域を作る。@param なし @returns 完了 */ async () => {
          const workspace = window.desktop!.workspace!;
          await workspace.write(await workspace.create(), 'world', 0, '別作品');
        });
        expect(await readdir(root)).toHaveLength(2);
        const isolated = secondPage.evaluate(/** 他プロセスのセッションを指定する。@param id 先に開いた作品のセッション @returns 読み込み結果 */
          id => window.desktop!.workspace!.read(id, 'world'), result.session);
        await expect(isolated).rejects.toThrow('作業セッションが無効です。');
      } finally { await other.close(); }
      const original = await page.evaluate(/** 元ウィンドウのデータを再確認する。@param id セッションID @returns 作業データ */ (id) => window.desktop!.workspace!.read(id, 'world'), result.session);
      expect(original).toEqual(result.data);
      const updated = await page.evaluate(/** 他プロセス終了後も書き込めるか調べる。@param id セッションID @returns 更新後の作業データ */ async id => {
        const workspace = window.desktop!.workspace!;
        await workspace.write(id, 'world', 1, '更新後');
        return workspace.read(id, 'world');
      }, result.session);
      expect(updated).toEqual({ generation: 2, content: '更新後' });
      expect(await readdir(root)).toHaveLength(1);
    } finally {
      await application.close();
    }
    expect(await readdir(root)).toEqual([]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('作業領域の初期化に失敗した地域は入場できず、作品を開き直すと再試行できる', /** 元作品を保護して起動済みアプリ内で再試行する。@param なし @returns 完了 */ async () => {
  const directory = await mkdtemp(join(tmpdir(), 'storymap-workspace-retry-'));
  const path = join(directory, 'workspace.smepkg');
  const before = await encodeFixture(JSON.stringify(namedRegionFixture()));
  await writeFile(path, before);
  const root = join(directory, 'jp.yubird.storymapeditor-workspace');
  await writeFile(root, '作業ディレクトリ作成を妨げるファイル');
  const env = { ...process.env, TMPDIR: directory };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  try {
    const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
    try {
      const page = await application.firstWindow();
      const canvas = page.getByLabel('ワールド表示キャンバス');
      const openRegion = page.getByRole('button', { name: '地域を編集', exact: true });
      /** 試験作品の地域点を選ぶ。@param なし @returns 完了 */
      async function selectRegion(): Promise<void> {
        await canvas.click({ position: { x: 72, y: 72 } });
      }
      await page.locator('#file').setInputFiles(path);
      await selectRegion();
      await expect(page.locator('.world-info [data-selection-details]')).toContainText('検証済みデータを作業領域へ保存できません', { timeout: 30000 });
      await expect(openRegion).toBeDisabled();
      await rm(root);
      const previousCanvas = await canvas.elementHandle();
      await page.locator('#file').setInputFiles(path);
      await previousCanvas!.waitForElementState('hidden');
      await selectRegion();
      await expect(openRegion).toBeEnabled({ timeout: 30000 });
      expect(await readFile(path)).toEqual(before);
    } finally {
      await application.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
