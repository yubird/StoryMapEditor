/**
 * @file 保存の成否とモードをまたぐ履歴位置、分岐後の保存結果を製品版で照合する。
 * @see [作品の履歴](../../../../docs/specs/L5/editor.work-history.md)
 * @see [上書き保護](../../../../docs/specs/L1/io.package-file.md#デスクトップでの上書き保護)
 *
 * @remarks STORYMAP_TEST_MEASURE=1 で、地域からワールドに戻るUndoの所要時間（ms）と同期後の履歴ファイル容量（バイト）を標準出力に記録する。
 * 未指定または1以外では計測ログを出さず、合否条件は変わらない。
 */
import { selectChoice } from '../../../helpers/dropdown.ts';
import { returnToMap, switchFloor, selectFacility, enterFloorplan, enterRegionFromWorld, canvasPoint } from '../../../helpers/canvas.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron } from '@playwright/test';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { packageFixture, readPackageModel } from '../../../helpers/package.ts';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { draftDocument } from '../../../../src/features/persistence/serialization.ts';
import type { Floorplan } from '../../../../src/features/floorplan/model.ts';
import { emptyFloor } from '../../../../src/features/floorplan/floors.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { replayNativeHistory, savedNativeDocument, quitApp, focusPage, approveSave, invokeMenu, waitForNativeMenu } from '../../../helpers/desktop-editor.ts';

/** 検証済みデータと区別して編集用のセッションを取得する。@param directory テストの作業先 @returns 編集用ディレクトリ */
async function editingDirectory(directory: string): Promise<string> {
  const root = join(directory, 'jp.yubird.storymapeditor-workspace'), [run] = await readdir(root);
  for (const id of await readdir(join(root, run))) {
    const session = join(root, run, id);
    if ((await readdir(session)).includes('world.json')) return session;
  }
  throw new Error('編集用セッションがありません。');
}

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
    const working = await editingDirectory(directory);
    const historyFile = join(working, 'history.json');
    await expect.poll(/** 2回のUndo後の履歴ファイルを確認する。@param なし @returns 履歴位置 */ async () => {
      const stored = JSON.parse(await readFile(historyFile, 'utf8'));
      return JSON.parse(stored.content).cursor;
    }).toBe(0);
    if (process.env.STORYMAP_TEST_MEASURE === '1') {
      console.info('[履歴同期]', JSON.stringify({ undoMs, historyBytes: (await stat(historyFile)).size }));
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
    await page.getByRole('button', { name: '敷地', exact: true }).click();
    await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 1.5, y: 1.5 }) });
    await switchFloor(page, '2階');
    await expect(page.locator('#map-name')).toContainText('2階');
    const planId = saved.floorplans.get(saved.regions[0].id)![0];
    const draftPath = join(working, `floorplan-${planId}.json`);
    await expect(stat(draftPath)).rejects.toMatchObject({ code: 'ENOENT' });
    await page.locator('#undo').click();
    await expect(page.locator('#map-name')).toContainText('1階');
    await page.locator('#redo').click();
    await returnToMap(page);
    const draft = draftDocument<Floorplan>(JSON.parse(await readFile(draftPath, 'utf8')).content);
    expect(draft.upperFloors).toHaveLength(1);
    expect(draft.site.length).toBeGreaterThan(facility.floorplan!.site.length);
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

test('置換前の失敗と置換後の応答途絶を区別し、Undo分岐後の別名保存を開き直す',
  /** 同一作品で退避、再入場、保存位置、原本と分岐先を照合する。@param なし @returns 完了 */ async () => {
    const directory = await mkdtemp(join(tmpdir(), 'storymap-save-confirm-'));
    const path = join(directory, 'work.smepkg'), copy = join(directory, 'branch.smepkg');
    const doc = packageFixture();
    doc.paint['1,1'] = 'water';
    doc.labels.push(
      { id: 'a', name: '範囲A', cells: ['2,1','1,1'], label: { X: 0, Y: 0, SX: 2, SY: 1 }, fontSize: 12 },
      { id: 'b', name: '範囲B', cells: ['1,1','1,2'], label: { X: 0, Y: 0, SX: 1, SY: 1 }, fontSize: 12 });
    const original = await encodeFixture(JSON.stringify(doc));
    await writeFile(path, original);
    const env: Record<string, string> = { TMPDIR: directory };
    for (const [key, value] of Object.entries(process.env)) if (key !== 'TMPDIR' && key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
    const app = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
    try {
      const page = await app.firstWindow(), save = page.locator('.shell .header [data-action=save]');
      await page.locator('#file').setInputFiles(path);
      await enterRegionFromWorld(page);
      await selectChoice(page.locator('#north'), 'right');
      await page.locator('[data-action=world-back]').click();
      await enterRegionFromWorld(page);
      await expect(page.locator('#north')).toHaveValue('right');
      await app.evaluate(/** この作品の初回置換を拒否し、次の置換の完了通知だけを途絶させる。@param electron Electron @param path 試験作品 @returns なし */
        (_electron, path) => {
          const fs = process.getBuiltinModule('node:fs/promises')!;
          const { syncBuiltinESMExports } = process.getBuiltinModule('node:module')!;
          const rename = fs.rename, unlink = fs.unlink;
          let replaced: string | undefined, first = true;
          fs.rename = /** 試験作品の置換を追跡する。@param from 一時ファイル @param to 保存先 @returns 完了 */ async (from, to) => {
            if (to === path && first) { first = false; throw new Error('置換前の失敗'); }
            await rename(from, to);
            if (to === path) replaced = String(from);
          };
          fs.unlink = /** 置換済みの後処理だけを失敗させる。@param file 一時ファイル @returns 完了 */ async file => {
            if (file !== replaced) return unlink(file);
            fs.rename = rename; fs.unlink = unlink; syncBuiltinESMExports();
            throw new Error('置換後の応答途絶');
          };
          syncBuiltinESMExports();
        }, path);
      await save.click();
      await expect(page.locator('#toast')).toContainText('置換前の失敗');
      await expect(page.locator('.region-modified')).toBeVisible();
      expect(await readFile(path)).toEqual(original);
      await save.click();
      await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
      await expect(page.locator('.region-modified')).toBeHidden();
      const saved = await readFile(path);
      expect((await readPackageModel(new Blob([saved]))).north).toBe('right');
      await page.locator('#undo').click();
      await expect(page.locator('.region-modified')).toBeVisible();
      await selectChoice(page.locator('#north'), 'left');
      await expect(page.locator('#redo').getByRole('button')).toBeDisabled();
      await app.evaluate(approveSave, copy);
      await waitForNativeMenu(app, 'save-as');
      await app.evaluate(invokeMenu, 'save-as');
      await expect(page.locator('.region-modified')).toBeHidden();
      expect(await readFile(path)).toEqual(saved);
      const branch = await readPackageModel(new Blob([await readFile(copy)]));
      expect(branch.north).toBe('left');
      expect(branch.paint['1,1']).toBe('water');
      // 名称範囲の一覧順と重複所属を比較する。各PNG内のセルは集合として扱う。
      expect(branch.labels.map(/** 名称範囲の順と所属を取り出す。@param label 名称範囲 @returns 名前と座標一覧 */
        label => [label.name, [...label.cells].sort()])).toEqual([['範囲A',['1,1','2,1']], ['範囲B',['1,1','1,2']]]);
      expect(branch.facilities[1].floorplan).toEqual((await readPackageModel(new Blob([original]))).facilities[1].floorplan);
      await page.locator('#file').setInputFiles(copy);
      await enterRegionFromWorld(page);
      await expect(page.locator('#north')).toHaveValue('left');
      await expect(page.locator('#undo').getByRole('button')).toBeDisabled();
      await expect(page.locator('.region-modified')).toBeHidden();
    } finally {
      await app.evaluate(quitApp); await app.close(); await rm(directory, { recursive: true, force: true });
    }
  });

test('ワールドの別名保存を再照合できない場合は未保存を保ち、別の保存先を選べる',
  /** 置換と照合の間の外部変更を上書きしない。@param なし @returns 完了 */ async () => {
    const directory = await mkdtemp(join(tmpdir(), 'storymap-save-unknown-'));
    const path = join(directory, 'original.smepkg'), changed = join(directory, 'changed.smepkg'), next = join(directory, 'next.smepkg');
    const original = await encodeFixture(JSON.stringify(packageFixture()));
    await writeFile(path, original);
    const env: Record<string, string> = { TMPDIR: directory };
    for (const [key, value] of Object.entries(process.env)) if (key !== 'TMPDIR' && key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
    const app = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
    try {
      const page = await app.firstWindow();
      await page.locator('#file').setInputFiles(path);
      await page.locator('[data-world-tool=water]').click();
      await page.getByLabel('ワールド表示キャンバス').click({ position: { x: 120, y: 120 } });
      await app.evaluate(approveSave, changed);
      await app.evaluate(/** 試験用の別名保存先だけを置換後に変更する。@param electron Electron @param path 対象 @returns なし */
        (_electron, path) => {
          const fs = process.getBuiltinModule('node:fs/promises')!;
          const { syncBuiltinESMExports } = process.getBuiltinModule('node:module')!;
          const unlink = fs.unlink;
          fs.unlink = /** 作業用ファイルの整理中に外部の変更を再現する。@param file 一時ファイル @returns 完了 */ async file => {
            if (!String(file).startsWith(path.replace('/changed.smepkg', '/.changed.smepkg.'))) return unlink(file);
            fs.unlink = unlink; syncBuiltinESMExports();
            await fs.writeFile(path, 'external');
            throw new Error('置換後の応答途絶');
          };
          syncBuiltinESMExports();
        }, changed);
      await waitForNativeMenu(app, 'save-as');
      await app.evaluate(invokeMenu, 'save-as');
      await expect(page.locator('.world-status')).toContainText('保存結果を確認できません');
      await expect(page.locator('.world-modified')).toBeVisible();
      await page.locator('[data-world-command=save]').click();
      await expect(page.locator('#loading-dialog')).toBeHidden();
      await expect(page.locator('.world-modified')).toBeVisible();
      await app.evaluate(approveSave, next);
      await waitForNativeMenu(app, 'save-as');
      await app.evaluate(invokeMenu, 'save-as');
      await expect(page.locator('.world-modified')).toBeHidden();
      expect((await WorkPackage.open(new Blob([await readFile(next)]))).drawingBase().drawing.paint['5,5']).toBe('water');
      expect(await readFile(changed, 'utf8')).toBe('external');
      expect(await readFile(path)).toEqual(original);
    } finally {
      await app.evaluate(quitApp); await app.close(); await rm(directory, { recursive: true, force: true });
    }
  });

test('未編集の第二施設から第一施設へUndo・Redoし全階の退避をワールドで保存する',
  /** 別施設からの履歴移動と保存後の両施設を照合する。@param なし @returns 完了 */ async () => {
    const directory = await mkdtemp(join(tmpdir(), 'storymap-plan-history-')), path = join(directory, 'work.smepkg');
    const fixture = packageFixture(), [first, second] = fixture.facilities;
    first.floorplan!.upperFloors = [emptyFloor(first.floorplan!, 2)];
    const original = Buffer.from(await encodeFixture(JSON.stringify(fixture)));
    await writeFile(path, original);
    const env: Record<string, string> = {};
    for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
    env.TMPDIR = directory;
    const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
    try {
      const page = await application.firstWindow();
      await page.locator('#file').setInputFiles(path);
      await enterRegionFromWorld(page);
      await selectFacility(page, first);
      await enterFloorplan(page);
      await page.getByRole('button', { name: '敷地', exact: true }).click();
      await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 1.5, y: 1.5 }) });
      await returnToMap(page);
      const work = await WorkPackage.open(new Blob([original])), regionId = work.regions[0].id;
      const [planId, otherId] = work.floorplans.get(regionId)!;
      const working = await editingDirectory(directory);
      /** 地域と施設を別々に読み、退避時点の全階を取り出す。@param key 退避キー @returns 編集データ */
      async function staged(key: string): Promise<string> {
        return JSON.parse(await readFile(join(working, key + '.json'), 'utf8')).content;
      }
      const index = draftDocument(await staged('region-' + regionId)).facilities[0];
      expect(index.floorplan).toBeUndefined();
      expect(index.floorplanId).toBe(planId);
      expect(index.floorplanFurnitureNames).toEqual(['机']);
      const edited = draftDocument<Floorplan>(await staged('floorplan-' + planId));
      expect(edited.site.length).toBeGreaterThan(first.floorplan!.site.length);
      for (const action of ['undo', 'redo']) {
        await selectFacility(page, second);
        await enterFloorplan(page);
        await expect(page.locator('#map-name')).toContainText(second.name);
        await page.locator('#' + action).click();
        await expect(page.locator('#map-name')).toContainText(first.name);
        await returnToMap(page);
        const draft = draftDocument<Floorplan>(await staged('floorplan-' + planId));
        expect([...draft.site]).toEqual(action === 'undo' ? first.floorplan!.site : [...edited.site]);
        expect(draft.upperFloors).toHaveLength(1);
        await expect(stat(join(working, `floorplan-${otherId}.json`))).rejects.toMatchObject({ code: 'ENOENT' });
      }
      expect(await readFile(path)).toEqual(original);
      await page.locator('[data-action=world-back]').click();
      await page.locator('.world-header [data-world-command=save]').click();
      await expect(page.locator('.world-status')).toHaveText('作品を保存しました。');
      const saved = await readPackageModel(new Blob([await readFile(path)]));
      // PNGからは座標順に復元される。退避中の追加順は上のUndo・Redoで照合する。
      expect([...saved.facilities[0].floorplan!.site].sort()).toEqual([...edited.site].sort());
      expect(saved.facilities[0].floorplan!.upperFloors).toHaveLength(1);
      expect(saved.facilities[1].floorplan).toEqual((await readPackageModel(new Blob([original]))).facilities[1].floorplan);
    } finally {
      await application.evaluate(quitApp); await application.close();
      await rm(directory, { recursive: true, force: true });
    }
  });
