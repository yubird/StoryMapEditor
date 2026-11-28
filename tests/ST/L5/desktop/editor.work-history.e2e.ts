import { selectChoice } from '../../../helpers/dropdown.ts';
import { switchFloor, selectFacility, enterFloorplan, enterRegionFromWorld, canvasPoint } from '../../../helpers/canvas.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron } from '@playwright/test';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { packageFixture } from '../../../helpers/package.ts';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { emptyFloor } from '../../../../src/features/floorplan/floors.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { replayNativeHistory, savedNativeDocument, quitApp, focusPage } from '../../../helpers/desktop-editor.ts';

test('UndoとRedoはワールドと地域をまたぎ保存時点に戻る', /** 作品内の操作順と画面遷移を検証する。@param なし @returns 完了 */ async () => {
  const directory = await mkdtemp(join(tmpdir(), 'storymap-history-desktop-')), path = join(directory, 'work.smepkg');
  const fixture = packageFixture(), facility = fixture.facilities[0];
  facility.floorplan!.upperFloors = [emptyFloor(facility.floorplan!, 2)];
  const original = Buffer.from(await encodeFixture(JSON.stringify(fixture)));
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
    await page.locator('[data-action=world-back]').click();
    await expect(canvas).toBeVisible();
    await enterRegionFromWorld(page);
    await page.locator('#map-tools [data-tool=select]').click();
    await selectFacility(page, facility);
    await expect(page.locator('#selection-actions [data-action=floorplan]')).toBeEnabled();
    await expect(page.locator('.plan-validation[data-state=checking]')).toHaveCount(0);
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
    await expect(page.locator('.region-modified')).toBeVisible();
    await page.locator('#redo').click();
    await expect(page.locator('.region-modified')).toBeHidden();
    await page.locator('#undo').click();
    await selectChoice(page.locator('#north'), 'right');
    await expect(page.locator('#redo').getByRole('button')).toBeDisabled();
    await selectFacility(page, facility);
    await enterFloorplan(page);
    await page.getByRole('button', { name: '敷地を塗る', exact: true }).click();
    await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 1.5, y: 1.5 }) });
    await switchFloor(page, '2階');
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

test('本体の履歴上限40件とワールド・施設削除をまたぐUndo・Redoを確認する', /** 実画面で上限と分岐後の保存結果を確認する。@param なし @returns 完了 */ async () => {
  test.setTimeout(90_000);
  const directory = await mkdtemp(join(tmpdir(), 'storymap-history-limit-')), path = join(directory, 'work.smepkg');
  const fixture = packageFixture(), facility = fixture.facilities[0];
  await writeFile(path, await encodeFixture(JSON.stringify(fixture)));
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow();
    await page.locator('#file').setInputFiles(path);
    const canvas = page.getByLabel('ワールド表示キャンバス');
    await expect(canvas).toBeVisible();
    await page.locator('[data-world-tool=water]').click();
    await canvas.click({ position: { x: 120, y: 120 } });
    // 最古の塗りと、地域へ移る直前の塗りの間に37件を積む。
    const intermediateEdits = 37;
    for (let index = 0; index < intermediateEdits; index++) {
      await canvas.click({ position: { x: 88 + 16 * (index % 10), y: 152 + 16 * Math.floor(index / 10) } });
    }
    await canvas.click({ position: { x: 136, y: 120 } });
    await page.locator('[data-world-tool=select]').click();
    await enterRegionFromWorld(page);
    await selectFacility(page, facility);
    await page.getByRole('button', { name: '施設を削除', exact: true }).click();
    const dialog = page.getByRole('dialog');
    if (await dialog.isVisible()) await dialog.getByRole('button', { name: /削除/ }).last().click();
    await replayNativeHistory(application, page, 'undo');
    await selectFacility(page, facility);
    await expect(page.locator('#selection-info')).toContainText(facility.name);
    await page.locator('#map-canvas').focus();
    await replayNativeHistory(application, page, 'redo');
    await selectChoice(page.locator('#north'), 'right');
    await expect(page.locator('#redo').getByRole('button')).toBeDisabled();
    await replayNativeHistory(application, page, 'undo');
    await expect(page.locator('#north')).toHaveValue('top');
    await replayNativeHistory(application, page, 'undo');
    await selectFacility(page, facility);
    await page.locator('#undo').click();
    await expect(canvas).toBeVisible();
    const worldUndo = page.locator('[data-world-command=undo]'), worldRedo = page.locator('[data-world-command=redo]');
    for (let index = 0; index < intermediateEdits; index++) await worldUndo.click();
    await expect(worldUndo.getByRole('button')).toBeDisabled();
    for (let index = 0; index <= intermediateEdits; index++) await worldRedo.click();
    await expect(worldRedo).toBeEnabled();
    await worldRedo.click();
    await expect(page.locator('#map-tools')).toBeVisible();
    await selectChoice(page.locator('#north'), 'left');
    await expect(page.locator('#redo').getByRole('button')).toBeDisabled();
    await focusPage(application, page);
    const saved = await savedNativeDocument(application, path);
    expect(saved.north).toBe('left');
    expect(saved.facilities.map(/** 保存された施設名を取る。@param item 施設 @returns 名前 */ item => item.name)).not.toContain(facility.name);
    const work = await WorkPackage.open(new Blob([await readFile(path)]));
    expect(work.drawingBase().drawing.paint['5,5']).toBe('water');
    expect(work.drawingBase().drawing.paint['6,5']).toBe('water');
  } finally { await application.evaluate(quitApp); await application.close(); await rm(directory, { recursive: true, force: true }); }
});
