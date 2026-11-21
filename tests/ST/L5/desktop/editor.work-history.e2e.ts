import { selectFacility, enterFloorplan, enterRegionFromWorld, canvasPoint } from '../../../helpers/canvas.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron } from '@playwright/test';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { packageFixture } from '../../../helpers/package.ts';
import { basename, join } from 'node:path';
import { tmpdir } from 'node:os';
import { extractFile } from '@electron/asar';
import { emptyFloor } from '../../../../src/features/floorplan/floors.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { replayNativeHistory, savedNativeDocument, quitApp, focusPage } from '../../../helpers/desktop-editor.ts';

test('UndoとRedoはワールドと地域をまたぎ保存時点に戻る', /** 作品内の操作順と画面遷移を検証する。@param なし @returns 完了 */ async () => {
  const directory = await mkdtemp(join(tmpdir(), 'storymap-history-desktop-')), path = join(directory, 'work.smepkg');
  const fixture = packageFixture(), facility = fixture.facilities[0];
  facility.floorplan!.upperFloors = [emptyFloor(facility.floorplan!, 2)];
  const original = Buffer.from(encodeFixture(JSON.stringify(fixture)));
  await writeFile(path, original);
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  env.TMPDIR = directory;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow();
    await page.locator('#file').setInputFiles(path);
    const canvas = page.getByLabel('ワールド表示キャンバス');
    await expect(canvas).toBeVisible();
    await page.locator('[data-world-tool=water]').click();
    await canvas.click({ position: { x: 120, y: 120 } });
    await page.locator('[data-world-tool=select]').click();
    await enterRegionFromWorld(page);
    await page.getByRole('button', { name: '水域', exact: true }).click();
    await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 1.5, y: 1.5 }) });
    await page.locator('#undo').click();
    await expect(page.locator('#map-tools')).toBeVisible();
    const undoAt = performance.now();
    await page.locator('#undo').click();
    await expect(canvas).toBeVisible();
    const undoMs = Math.round(performance.now() - undoAt);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('.world-modified')).toBeHidden();
    expect(await readFile(path)).toEqual(original);
    const root = join(directory, 'jp.yubird.storymapeditor-workspace');
    const [run] = await readdir(root);
    const runDirectory = join(root, run);
    const sessions = await readdir(runDirectory);
    let historyFile: string | undefined;
    for (const session of sessions) {
      if ((await readdir(join(runDirectory, session))).includes('world.json')) historyFile = join(runDirectory, session, 'history.json');
    }
    expect(historyFile).toBeDefined();
    await expect.poll(/** 2回のUndo後の履歴ファイルを確認する。@param なし @returns 履歴位置 */ async () => {
      const stored = JSON.parse(await readFile(historyFile!, 'utf8'));
      return JSON.parse(stored.content).cursor;
    }).toBe(0);
    if (process.env.STORYMAP_PHASE19_MEASURE === '1') {
      console.info('[Phase.19 履歴同期]', JSON.stringify({ undoMs, historyBytes: (await stat(historyFile!)).size }));
    }
    await page.locator('[data-world-command=redo]').click();
    await expect(canvas).toBeVisible();
    await expect(page.locator('.world-modified')).toBeVisible();
    await page.locator('[data-world-command=redo]').click();
    await expect(page.locator('#map-tools')).toBeVisible();
    await page.locator('.shell .header [data-action=save]').click();
    await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
    const saved = await WorkPackage.open(new Blob([await readFile(path)]));
    expect(saved.drawingBase().drawing.paint['5,5']).toBe('water');
    expect(Object.values((await saved.loadRegion(saved.regions[0].id)).document.paint)).toContain('water');
    await page.locator('#undo').click();
    await expect(page.locator('#map-name')).toContainText('•');
    await page.locator('#redo').click();
    await expect(page.locator('#map-name')).not.toContainText('•');
    await page.locator('#undo').click();
    await page.locator('#north').selectOption('right');
    await expect(page.locator('#redo')).toBeDisabled();
    await selectFacility(page, facility);
    await enterFloorplan(page);
    await page.getByRole('button', { name: '敷地を塗る', exact: true }).click();
    await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 1.5, y: 1.5 }) });
    await page.locator('[data-action=plan-level-2]').click();
    await expect(page.locator('#map-name')).toContainText('2階');
    await page.locator('#undo').click();
    await expect(page.locator('#map-name')).toContainText('1階');
    await page.locator('#redo').click();
    await page.locator('[data-action=map-back]').click();
    await expect(page.locator('#map-tools')).toBeVisible();
    await page.locator('[data-action=world-back]').click();
    await expect(canvas).toBeVisible();
    await page.locator('[data-world-tool=select]').click();
    await canvas.click({ position: { x: 72, y: 72 } });
    await page.locator('.world-info [data-world-command=delete]').click();
    await page.getByRole('dialog').getByRole('button', { name: '地域を削除', exact: true }).click();
    await page.locator('.world-header [data-world-command=save]').click();
    await page.getByRole('dialog').getByRole('button', { name: '削除して保存', exact: true }).click();
    await expect(page.locator('.world-status')).toHaveText('作品を保存しました。');
    expect((await WorkPackage.open(new Blob([await readFile(path)]))).regions).toHaveLength(0);
    await page.locator('[data-world-command=undo]').click();
    await enterRegionFromWorld(page);
    await selectFacility(page, facility);
    await enterFloorplan(page);
    await expect(page.locator('#map-name')).toContainText(facility.name);
    await page.locator('#redo').click();
    await expect(canvas).toBeVisible();
    await expect(page.locator('.world-modified')).toBeHidden();
  } finally {
    await application.evaluate(quitApp); await application.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('履歴上限を3件にしてワールドと施設削除をまたぐUndo・Redoを確認する', /** 実画面で上限と分岐後の保存結果を確認する。@param なし @returns 完了 */ async () => {
  const directory = await mkdtemp(join(tmpdir(), 'storymap-history-limit-')), path = join(directory, 'work.smepkg');
  const fixture = packageFixture(), facility = fixture.facilities[0];
  await writeFile(path, encodeFixture(JSON.stringify(fixture)));
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow();
    let patched = false;
    await page.route('**/assets/*.js', /** 読み込むアプリの履歴上限だけをテスト中に変更する。@param route 読み込み要求 @returns 完了 */ async route => {
      const asset = join('dist/assets', basename(new URL(route.request().url()).pathname));
      const source = extractFile('release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/Resources/app.asar', asset).toString('utf8');
      const changed = source.replace(/([,;])([A-Za-z_$][\w$]*)=40,([A-Za-z_$][\w$]*)=16777216,/,
        /** 件数制限を3へ差し替える。@param match 一致箇所 @param separator 区切り @param count 件数定数 @param bytes 容量定数 @returns 置換後 */ (match, separator: string, count: string, bytes: string) => {
          patched = true;
          return `${separator}${count}=3,${bytes}=16777216,`;
        });
      await route.fulfill({ contentType: 'text/javascript', body: changed });
    });
    await page.reload();
    expect(patched).toBe(true);
    await page.locator('#file').setInputFiles(path);
    const canvas = page.getByLabel('ワールド表示キャンバス');
    await expect(canvas).toBeVisible();
    await page.locator('[data-world-tool=water]').click();
    await canvas.click({ position: { x: 120, y: 120 } });
    await canvas.click({ position: { x: 136, y: 120 } });
    await page.locator('[data-world-tool=select]').click();
    await enterRegionFromWorld(page);
    await selectFacility(page, facility);
    await page.getByRole('button', { name: '選択した対象を削除', exact: true }).click();
    const dialog = page.getByRole('dialog');
    if (await dialog.isVisible()) await dialog.getByRole('button', { name: /削除/ }).last().click();
    await replayNativeHistory(application, page, 'undo');
    await selectFacility(page, facility);
    await replayNativeHistory(application, page, 'redo');
    await page.locator('#north').selectOption('right');
    await expect(page.locator('#redo')).toBeDisabled();
    await replayNativeHistory(application, page, 'undo');
    await expect(page.locator('#north')).toHaveValue('top');
    await replayNativeHistory(application, page, 'undo');
    await selectFacility(page, facility);
    await page.locator('#undo').click();
    await expect(canvas).toBeVisible();
    await expect(page.locator('[data-world-command=undo]')).toBeDisabled();
    await page.locator('[data-world-command=redo]').click();
    await expect(page.locator('[data-world-command=redo]')).toBeEnabled();
    await page.locator('[data-world-command=redo]').click();
    await expect(page.locator('#map-tools')).toBeVisible();
    await page.locator('#north').selectOption('left');
    await expect(page.locator('#redo')).toBeDisabled();
    await focusPage(application, page);
    const saved = await savedNativeDocument(application, path);
    expect(saved.north).toBe('left');
    expect(saved.facilities.map(/** 保存された施設名を取る。@param item 施設 @returns 名前 */ item => item.name)).not.toContain(facility.name);
    const work = await WorkPackage.open(new Blob([await readFile(path)]));
    expect(work.drawingBase().drawing.paint['5,5']).toBe('water');
    expect(work.drawingBase().drawing.paint['6,5']).toBe('water');
  } finally { await application.evaluate(quitApp); await application.close(); await rm(directory, { recursive: true, force: true }); }
});
