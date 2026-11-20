import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createPackageZip } from '../../../src/features/persistence/package-zip.ts';
import { WorkPackage } from '../../../src/features/persistence/work-package.ts';
import { scenarioPath } from '../../../src/features/comments/editing.ts';

test('ワールドの設定、広域制限、表示と破棄', /** 新規作成の操作を確認する。@param page ブラウザ画面 @returns 完了 */ async ({ page }) => {
  await page.goto('/');
  await page.locator('#empty-map').getByRole('button', { name: '新規作成', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('作品名')).toHaveValue('');
  await expect(dialog.getByLabel('1セルの縮尺').locator('option')).toHaveText(['2 km（地域間を細かく描く）', '4 km（複数地域を描く）', '8 km（広い範囲を描く）', '16 km（大陸規模を大まかに描く）']);
  await expect(dialog.getByText('描画範囲：512 km × 512 km')).toBeVisible();
  await dialog.getByLabel('作品名').fill('試験ワールド');
  await dialog.getByLabel('1セルの縮尺').selectOption('4');
  await expect(dialog.getByText('描画範囲：1024 km × 1024 km')).toBeVisible();
  await expect(dialog.getByRole('row', { name: /騎乗.*10 km\/h.*24分/ })).toBeVisible();
  await expect(dialog.getByLabel('列数')).toHaveAttribute('max', '2048');
  await dialog.getByLabel('広域ワールドを許可（最大4096セル）').check();
  await expect(dialog.getByLabel('列数')).toHaveAttribute('max', '4096');
  await dialog.getByLabel('列数').fill('2049');
  await dialog.getByLabel('広域ワールドを許可（最大4096セル）').uncheck();
  await dialog.getByRole('button', { name: '作成' }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('広域ワールドを許可（最大4096セル）').check();
  await dialog.getByRole('button', { name: '作成' }).click();
  await expect(page.getByText('試験ワールド', { exact: true })).toBeVisible();
  await expect(page.getByText('2049列 × 256行', { exact: false })).toBeVisible();
  await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
  await page.getByRole('button', { name: '全体表示' }).click();
  await page.locator('.world-header').getByRole('button', { name: '新規作成' }).click();
  await page.getByRole('dialog').getByLabel('閉じる前の操作').selectOption('変更を破棄して閉じる'); await page.getByRole('dialog').getByRole('button', { name: '実行' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'キャンセル' }).click();
  await expect(page.locator('#empty-map')).toBeVisible();
});

import type { Page } from '@playwright/test';
import { selectFacility, enterFloorplan } from '../../helpers/canvas.ts';

/** 上部操作のアイコンと名称の表示を確認する。@param page 画面 @param selector 対象ヘッダー @returns 完了 */
async function expectHeaderIcons(page: Page, selector: string): Promise<void> {
  for (const [name, icon] of [['カラーパレット', 'palette'], ['シナリオ構成', 'book'], ['コメント一覧', 'message']]) {
    const button = page.locator(selector).getByRole('button', { name, exact: true }); await expect(button).toHaveAttribute('data-icon', icon); await expect(button.locator('svg')).toBeVisible(); await expect(button).toHaveCSS('width', '36px'); await expect(button).toHaveCSS('height', '36px'); await button.hover(); await expect(page.getByRole('tooltip')).toContainText(name);
  }
}

/** ファイル操作と履歴のボタンを順にホバーして説明を確認する。@param page 画面 @param selector 対象ヘッダー @returns 完了 */
async function expectFileCommandTooltips(page: Page, selector: string): Promise<void> {
  const header = page.locator(selector);
  const tooltip = page.getByRole('tooltip');
  for (const [name, shortcut] of [
    ['新規作成', '⌘N'], ['作品を開く', '⌘O'], ['作品を閲覧専用で開く', ''],
    ['保存', '⌘S'], ['PNG出力', '⌘⇧E'], ['戻す', '⌘Z'], ['やり直す', '⌘⇧Z'],
  ]) {
    const button = header.getByRole('button', { name, exact: true });
    await button.hover();
    await expect(tooltip.locator('.tool-tooltip-name')).toHaveText(name);
    if (shortcut) await expect(tooltip.locator('.tool-tooltip-detail')).toHaveText(shortcut);
  }
  await header.locator('.toolbar-separator').hover();
  await expect(tooltip).toHaveCount(0);
}

test('三つのモードで共通パレットを開き現在のタブだけ編集する', /** モードごとのタブと実際の共有色を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { region, files } = await sampleWorkFiles(), blob = await createPackageZip(files), work = await WorkPackage.open(blob), document = (await work.loadRegion(region)).document;
  const facility = document.facilities.find(/** 間取りを持つ施設を選ぶ。@param item 施設 @returns 間取りがあるか */ item => !!item.floorplanId)!;
  await page.goto('/'); const chooser = page.waitForEvent('filechooser'); await page.locator('#empty-map').getByRole('button', { name: '作品を開く', exact: true }).click();
  await (await chooser).setFiles({ name: 'work.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
  await expect(page.locator('.world-header').getByRole('button', { name: 'ワールドを閉じる' })).toHaveCount(0);
  await expectHeaderIcons(page, '.world-header');
  await page.locator('.world-header').getByRole('button', { name: 'カラーパレット' }).click();
  let dialog = page.locator('.palette-editor:visible'); await expect(dialog.getByRole('tab', { name: 'ワールド' })).toHaveAttribute('aria-selected', 'true');
  expect(await dialog.evaluate(/** モーダル表示か判定する。@param element パレット @returns モーダルか */ element => element.matches(':modal'))).toBe(false);
  const zoom = await page.locator('.world-zoom').textContent(); await page.locator('.world-toolbar').getByRole('button', { name: '拡大' }).click(); expect(await page.locator('.world-zoom').textContent()).not.toBe(zoom);
  await page.locator('.world-toolbar').getByRole('button', { name: '縮小' }).click();
  await dialog.getByRole('button', { name: '色を追加' }).click(); await dialog.locator('.palette-row').last().locator('[name=name]').fill('ワールド色');
  await dialog.getByRole('tab', { name: '地域', exact: true }).click(); await expect(dialog.getByRole('button', { name: '色を追加' })).toBeDisabled(); await expect(dialog.locator('.palette-row')).toHaveCount(2);
  await dialog.getByRole('tab', { name: '間取り', exact: true }).click(); await expect(dialog.getByRole('button', { name: '色を追加' })).toBeDisabled(); await dialog.getByRole('button', { name: '確定' }).click();
  await clickWorld(page, 8, 12); await expect(page.getByRole('button', { name: '地域を編集' })).toBeEnabled(); await page.getByRole('button', { name: '地域を編集' }).click();
  await expect(page.locator('#map-tools .section h3')).toHaveText(['操作','地形','通行','設置物','名称範囲']); await expect(page.locator('#map-tools [data-action=comment-tool]')).toHaveAttribute('data-icon','message-circle');
  await expectHeaderIcons(page, '.shell .header');
  await expect(page.locator('#named-palette-panel').getByRole('button', { name: 'カラーパレットを表示' })).toHaveCount(0);
  await page.locator('.shell .header').getByRole('button', { name: 'カラーパレット' }).click(); dialog = page.locator('.palette-editor:visible');
  await expect(dialog.getByRole('tab', { name: '地域', exact: true })).toHaveAttribute('aria-selected', 'true'); await expect(dialog.getByRole('button', { name: '色を追加' })).toBeEnabled();
  await dialog.getByRole('tab', { name: 'ワールド' }).click(); await expect(dialog.locator('.palette-row').last().locator('[name=name]')).toHaveValue('ワールド色'); await expect(dialog.getByRole('button', { name: '色を追加' })).toBeDisabled(); await dialog.getByRole('button', { name: 'キャンセル' }).click();
  await selectFacility(page, facility); await enterFloorplan(page); await expect(page.locator('#plan-tools .section h3')).toHaveText(['操作','地形','通行','建築','床材','設置物','名称範囲']); await expect(page.locator('#plan-tools [data-action=comment-tool]')).toHaveAttribute('data-icon','message-circle'); await expectHeaderIcons(page, '.shell .header'); await page.locator('.shell .header').getByRole('button', { name: 'カラーパレット' }).click(); dialog = page.locator('.palette-editor:visible');
  await expect(dialog.getByRole('tab', { name: '間取り', exact: true })).toHaveAttribute('aria-selected', 'true'); await expect(dialog.getByRole('button', { name: '色を追加' })).toBeEnabled();
  await dialog.getByRole('tab', { name: 'ワールド' }).click(); await expect(dialog.locator('.palette-row').last().locator('[name=name]')).toHaveValue('ワールド色'); await expect(dialog.getByRole('button', { name: '色を追加' })).toBeDisabled(); await dialog.getByRole('button', { name: 'キャンセル' }).click();
});

test('新規ワールドから地域を作り編集して作品を保存し再読込する', /** 地域作成から保存・再読込まで確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await page.addInitScript(/** キャンバスに描かれた名称を記録する。@param なし @returns なし */ () => {
    const original = CanvasRenderingContext2D.prototype.fillText, names: string[] = []; (window as unknown as { drawnNames: string[] }).drawnNames = names;
    CanvasRenderingContext2D.prototype.fillText = /** 描画文字を記録して元の描画を行う。@param text 文字列 @param x 横位置 @param y 縦位置 @param maxWidth 最大幅 @returns なし */ function (text: string, x: number, y: number, maxWidth?: number): void { names.push(text); if (maxWidth === undefined) original.call(this, text, x, y); else original.call(this, text, x, y, maxWidth); };
  });
  await page.goto('/'); await page.locator('#empty-map').getByRole('button', { name: '新規作成', exact: true }).click();
  await page.getByRole('dialog').getByLabel('作品名').fill('保存試験'); await page.getByRole('dialog').getByRole('button', { name: '作成' }).click();
  await expect(page.locator('.world-header').getByRole('button', { name: '保存', exact: true })).toBeVisible();
  await expect(page.locator('.world-header').getByRole('button', { name: '新規作成', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '地域', exact: true }).click(); await clickWorld(page, 3, 3);
  await expect(page.getByRole('dialog').getByLabel('列数')).toHaveValue('128'); await expect(page.getByRole('dialog').getByLabel('行数')).toHaveValue('128');
  await page.getByRole('dialog').getByLabel('地域名').fill('最初の地域'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  await expect(page.locator('.world-selection')).toContainText('最初の地域');
  await expect.poll(/** 地域名がキャンバスに描かれたか調べる。@param なし @returns 描画済みか */ async () => page.evaluate(/** 描画された名称を返す。@param なし @returns 名称一覧 */ () => (window as unknown as { drawnNames: string[] }).drawnNames.includes('最初の地域'))).toBe(true);
  await page.locator('[data-world-command=settings]').click(); await page.getByRole('dialog').getByLabel('名称').fill('変更した地域'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  await page.getByLabel('表示位置').selectOption('top'); await page.getByLabel('文字方向').selectOption('vertical');
  await page.locator('[data-world-command=label-font]').click(); await page.getByRole('dialog').getByLabel('フォントサイズ（8〜72）').fill('28'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  await page.getByRole('button', { name: '地域を編集', exact: true }).click(); await expect(page.locator('#map-name')).toContainText('変更した地域');
  await page.locator('#north').selectOption('right'); await page.locator('[data-action=world-back]').click();
  const pending = page.waitForEvent('download'); await page.getByRole('dialog').getByRole('button', { name: '実行' }).click();
  const saved = await pending, savedPath = await saved.path(); expect(savedPath).not.toBeNull();
  const work = await WorkPackage.open(new Blob([new Uint8Array(await readFile(savedPath!))]));
  const savedManifest = JSON.parse(new TextDecoder().decode((await work.copyFiles()).get('manifest.json'))); expect(savedManifest.fileInfo.format).toEqual({ formatVersion: 7, subsetVersion: 0 });
  expect(work.regions).toHaveLength(1); expect((await work.loadRegion(work.regions[0].id)).document.north).toBe('right'); expect((await work.loadRegion(work.regions[0].id)).document.name).toBe('変更した地域');
  expect(work.regions[0]).toMatchObject({ fontSize: 28, labelSide: 'top', writing: 'vertical' });
  await expect(page.locator('.world-name')).toHaveText('保存試験');
  const previousWorld = await page.locator('.world-view').elementHandle(); const chooser = page.waitForEvent('filechooser'); await page.locator('.world-header').getByRole('button', { name: '作品を開く' }).click();
  await (await chooser).setFiles({ name: 'saved.smepkg', mimeType: 'application/x-smepkg', buffer: await readFile(savedPath!) }); await expect.poll(/** 新しいワールドに切り替わるまで待つ。@param なし @returns 旧画面が残るか */ async () => previousWorld!.evaluate(/** 旧画面の接続状態を調べる。@param element 旧画面 @returns 接続中か */ element => element.isConnected)).toBe(false); await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible(); await clickWorld(page, 3, 3);
  await expect(page.locator('.world-selection')).toContainText('変更した地域');
  const point = await worldCell(page, 3, 3); await page.mouse.click(point.x, point.y, { button: 'right' });
  await expect(page.locator('.world-context').getByRole('button', { name: '名称を設定' })).toBeVisible(); await page.locator('.world-context').getByRole('button', { name: '地域を編集' }).click();
  await expect(page.locator('#north')).toHaveValue('right');
  await page.locator('#map-name [data-action=map-back]').click({ button: 'right' }); await page.locator('#context').getByRole('button', { name: '名前変更' }).click();
  await page.getByRole('dialog').getByLabel('名前').fill('地域側で変更'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  const renameDownload = page.waitForEvent('download'); await page.locator('[data-action=world-back]').click(); await page.getByRole('dialog').getByRole('button', { name: '実行' }).click(); await renameDownload;
  await clickWorld(page, 3, 3); await expect(page.locator('.world-selection')).toContainText('地域側で変更');
  await page.getByRole('button', { name: '選択した対象を削除' }).click(); await page.getByRole('dialog').getByRole('button', { name: '地域を削除' }).click();
  await page.locator('.world-header').getByRole('button', { name: '戻す', exact: true }).click(); await clickWorld(page, 3, 3);
  await expect(page.locator('.world-selection')).toContainText('地域側で変更');
  await page.getByRole('button', { name: '選択した対象を削除' }).click(); await page.getByRole('dialog').getByRole('button', { name: '地域を削除' }).click();
  const deletedDownload = page.waitForEvent('download'); await page.locator('.world-header').getByRole('button', { name: '保存', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '削除して保存' }).click();
  const deletedPath = await (await deletedDownload).path(); expect((await WorkPackage.open(new Blob([new Uint8Array(await readFile(deletedPath!))]))).regions).toHaveLength(0);
  await page.locator('.world-header').getByRole('button', { name: '戻す', exact: true }).click();
  const restoredDownload = page.waitForEvent('download'); await page.locator('.world-header').getByRole('button', { name: '保存', exact: true }).click();
  const restoredPath = await (await restoredDownload).path(); expect((await WorkPackage.open(new Blob([new Uint8Array(await readFile(restoredPath!))]))).regions).toHaveLength(1);
});

test('検証中はワールドパレットを削除できない', /** 削除制限を表示して色を保持する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await page.goto('/'); await page.evaluate(/** 削除制限付きのパレットを開く。@param なし @returns 完了 */ async () => {
    const path = '/src/features/palette/editor.ts', module = await import(/* @vite-ignore */ path), standard = [{ id: 'standard', name: '標準色', color: '#86ab70' }];
    void new module.PaletteEditor().open({ map: standard, floorplan: standard }, 'world', 40, { entries: [...standard, { id: 'a', name: '色', color: '#123456' }], deletionIssue: /** 削除制限を返す。@param なし @returns 理由 */ () => '地域を検証中のため削除できません。' });
  });
  const dialog = page.locator('.palette-editor:visible'); await dialog.locator('[data-palette-remove]').last().click(); await expect(dialog.getByRole('status')).toContainText('検証中'); await expect(dialog.locator('.palette-row')).toHaveCount(2); await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
});

test('作品用パレット編集は標準色込み40色で追加を止める', /** 40色の編集と確定を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await page.goto('/');
  await page.evaluate(/** 作品用の上限で編集画面を開く。@param なし @returns 完了 */ async () => {
    const path = '/src/features/palette/editor.ts', module = await import(/* @vite-ignore */ path);
    const map = [{ id: 'standard', name: '標準色', color: '#86ab70' }];
    for (let i = 1; i < 40; i++) map.push({ id: `color${i}`, name: `色${i}`, color: '#123456' });
    void new module.PaletteEditor().open({ map, floorplan: [map[0]] }, 'map', 40);
  });
  const dialog = page.locator('.palette-editor').last(); await expect(dialog.locator('.palette-row')).toHaveCount(40); await expect(dialog.getByRole('button', { name: '色を追加' })).toBeDisabled();
  await expect(dialog.locator('.palette-row').first().locator('[name=color]')).toBeDisabled();
  await dialog.locator('.palette-row').last().locator('[data-palette-remove]').click(); await expect(dialog.getByRole('button', { name: '色を追加' })).toBeEnabled();
  await dialog.getByRole('button', { name: '色を追加' }).click(); await expect(dialog.locator('.palette-row')).toHaveCount(40);
  await expect(dialog.locator('.palette-row').first().locator('[name=color]')).toBeDisabled();
  await dialog.getByRole('button', { name: '確定', exact: true }).click(); await expect(dialog).not.toBeVisible();
});

/** 作品サンプルのファイルを読み込む。@param なし @returns 地域IDとファイル一覧 */
async function sampleWorkFiles(): Promise<{ region: string; paths: string[]; files: Map<string, Uint8Array<ArrayBuffer>> }> {
  const root = new URL('../../../formats/smepkg/v7.0/sample_smepkg/', import.meta.url), region = '20000000-0000-4000-8000-000000000001', plan = '10000000-0000-4000-8000-000000000001';
  const paths = ['manifest.json', 'world.json', 'palettes.json', 'comments.json', 'fixture-presets.json', `regions/${region}/region.json`, `regions/${region}/thumbnail.png`, `regions/${region}/floorplans/${plan}.json`];
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  for (const path of paths) files.set(path, new Uint8Array(await readFile(new URL(path, root))));
  return { region, paths, files };
}

test('地域Aの編集保存後も未表示の地域Bと間取りを保持する', /** 複数地域の保存と再読込を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const { region, files } = await sampleWorkFiles(), plan = '10000000-0000-4000-8000-000000000001';
  const regionB = '20000000-0000-4000-8000-000000000002', planB = '10000000-0000-4000-8000-000000000002';
  const encoder = new TextEncoder(), decoder = new TextDecoder(), manifest = JSON.parse(decoder.decode(files.get('manifest.json'))), world = JSON.parse(decoder.decode(files.get('world.json')));
  manifest.regions.push({ regionId: regionB, floorplans: [planB] }); world.drawingData.regionPoints.push({ regionId: regionB, position: { X: 12, Y: 12, SX: 0, SY: 0 } });
  world.indexes.furnitureNames[planB] = world.indexes.furnitureNames[plan];
  const regionData = JSON.parse(decoder.decode(files.get(`regions/${region}/region.json`))), floor = JSON.parse(decoder.decode(files.get(`regions/${region}/floorplans/${plan}.json`)));
  regionData.mapInfo.name = '地域B'; for (const facility of regionData.drawingData.facilities) if (facility.floorplanId === plan) facility.floorplanId = planB; floor.id = planB;
  files.set('manifest.json', encoder.encode(JSON.stringify(manifest))); files.set('world.json', encoder.encode(JSON.stringify(world)));
  const regionPath = `regions/${regionB}/region.json`, floorPath = `regions/${regionB}/floorplans/${planB}.json`, thumbnailPath = `regions/${regionB}/thumbnail.png`;
  files.set(regionPath, encoder.encode(JSON.stringify(regionData))); files.set(floorPath, encoder.encode(JSON.stringify(floor))); files.set(thumbnailPath, files.get(`regions/${region}/thumbnail.png`)!);
  const original = await createPackageZip(files); await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'two-regions.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await original.arrayBuffer()) });
  await clickWorld(page, 8, 12); await expect(page.getByRole('button', { name: '地域を編集', exact: true })).toBeEnabled(); await page.getByRole('button', { name: '地域を編集', exact: true }).click();
  await expect(page.locator('#map-canvas')).toBeVisible(); await page.getByRole('button', { name: '水域', exact: true }).click(); await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 10.125, y: 10.125 }) }); await expect(page.locator('#undo')).toBeEnabled();
  await page.locator('[data-action=world-back]').click(); const download = page.waitForEvent('download'); await page.getByRole('dialog').getByRole('button', { name: '実行', exact: true }).click();
  const bytes = await readFile((await (await download).path())!), saved = await WorkPackage.open(new Blob([bytes])), savedFiles = await saved.copyFiles();
  for (const path of [regionPath, floorPath, thumbnailPath]) expect(savedFiles.get(path)).toEqual(files.get(path));
  const savedManifest = JSON.parse(decoder.decode(savedFiles.get('manifest.json'))); expect(savedManifest.regions).toContainEqual({ regionId: regionB, floorplans: [planB] });
  expect((await saved.loadRegion(region)).document.paint).not.toEqual((await (await WorkPackage.open(original)).loadRegion(region)).document.paint);
  const previousWorld = await page.locator('.world-header').elementHandle();
  await page.locator('#file').setInputFiles({ name: 'saved.smepkg', mimeType: 'application/x-smepkg', buffer: bytes });
  await page.waitForFunction(/** 前のワールド画面が破棄されたか確認する。@param header 前のヘッダー @returns 破棄されたか */ header => !header.isConnected, previousWorld); await expect(page.locator('#loading-dialog')).toBeHidden();
  await clickWorld(page, 12, 12); await expect(page.getByRole('button', { name: '地域を編集', exact: true })).toBeEnabled(); await page.getByRole('button', { name: '地域を編集', exact: true }).click();
  await expect(page.locator('#map-name')).toContainText('地域B'); const loadedB = await saved.loadRegion(regionB), facility = loadedB.document.facilities.find(/** 間取りのある施設を選ぶ。@param item 施設 @returns 間取りがあるか */ item => !!item.floorplanId)!;
  await selectFacility(page, facility); await enterFloorplan(page); await expect(page.locator('#plan-tools')).toBeVisible();
  await expect(page.locator('#map-name')).toContainText(`${facility.name} > 1階`);
  await expect(page.locator('#status')).toHaveText('作品を読み込みました。');
  await page.locator('[data-action=map-back]').click();
  await expect(page.locator('#map-name')).toHaveText(/地域B$/);
  await expect(page.locator('#status')).toHaveText('作品を読み込みました。');
  await page.locator('[data-action=world-back]').click();
  await clickWorld(page, 8, 12);
  await page.getByRole('button', { name: '地域を編集', exact: true }).click();
  await expect(page.locator('#map-name')).toHaveText(/形式参照用の地域$/);
  await expect(page.locator('#status')).toHaveText('作品を読み込みました。');
});

for (const readOnly of [false, true]) {
  test(`作品読込後の状態表示と${readOnly ? '閲覧用のフロート操作' : '編集用パレット'}を確認する`, /** 作品から地域に移るまでの画面を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
    const { files } = await sampleWorkFiles(), blob = await createPackageZip(files); await page.goto('/');
    const chooser = page.waitForEvent('filechooser'); await page.locator('#empty-map').getByRole('button', { name: readOnly ? '作品を閲覧専用で開く' : '作品を開く', exact: true }).click();
    await (await chooser).setFiles({ name: 'work.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) }); await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
    await expect.poll(/** 初期の図面位置を調べる。@param なし @returns 表示位置 */ () => page.locator('.world-stage').evaluate(/** スクロール位置を取る。@param stage 表示枠 @returns 左上 */ stage => [stage.scrollLeft, stage.scrollTop])).toEqual([480, 480]);
    await expect(page.locator('.world-status')).not.toContainText('読み込んでいます'); await expect(page.locator('#status')).toHaveText('作品を読み込みました。'); await expect(page.locator('#toast')).toBeHidden();
    const tools = page.locator('.world-tools'), main = page.locator('.world-main'), map = page.locator('.world-map-area'), info = page.locator('.world-info');
    if (readOnly) {
      await expect(tools).toHaveCSS('position', 'absolute'); const mainBox = (await main.boundingBox())!, mapBox = (await map.boundingBox())!, toolBox = (await tools.boundingBox())!, infoBox = (await info.boundingBox())!;
      expect(mapBox.x).toBe(mainBox.x); expect(infoBox.x).toBe(mapBox.x + mapBox.width); expect(toolBox.x).toBeGreaterThan(mapBox.x); expect(toolBox.x + toolBox.width).toBeLessThan(infoBox.x);
      const visible = tools.locator('button:visible'); await expect(visible).toHaveCount(2);
      for (const name of ['選択', '計測']) await expect(tools.getByRole('button', { name, exact: true })).toBeVisible();
      await tools.getByRole('button', { name: '計測', exact: true }).click(); await expect(tools.getByRole('button', { name: '計測', exact: true })).toHaveClass(/active/);
      await tools.getByRole('button', { name: '選択', exact: true }).click();
    } else {
      await expect(tools).toHaveCSS('position', 'static'); const mainBox = (await main.boundingBox())!, mapBox = (await map.boundingBox())!; expect(mapBox.x).toBeGreaterThan(mainBox.x);
      const header = page.locator('.world-header');
      await expect(header.getByRole('button', { name: '戻す', exact: true })).toBeDisabled();
      await expect(header.getByRole('button', { name: 'やり直す', exact: true })).toBeDisabled();
      await expectFileCommandTooltips(page, '.world-header');
    }
    await clickWorld(page, 8, 12); const open = page.getByRole('button', { name: readOnly ? '地域を閲覧' : '地域を編集', exact: true }); await expect(open).toBeEnabled(); await open.click();
    const status = page.locator('#status');
    await expect(page.locator('#map-tools')).toBeVisible(); await expect(status).toHaveText('作品を読み込みました。'); await expect(page.locator('#toast')).toBeHidden();
    if (!readOnly) await expectFileCommandTooltips(page, '.shell .header');
    const work = await WorkPackage.open(blob), facility = (await work.loadRegion(work.regions[0].id)).document.facilities.find(/** 間取り付き施設を探す。@param item 施設 @returns 間取りがあるか */ item => !!item.floorplanId)!;
    await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 2.5, y: 2.5 }) });
    await page.getByRole('button', { name: readOnly ? '間取りを閲覧' : '間取りの編集', exact: true }).click();
    await expect(page.locator('#plan-tools')).toBeVisible();
    if (!readOnly) await expectFileCommandTooltips(page, '.shell .header');
    await expect(page.locator('#map-name')).toContainText(`${facility.name} > 1階`);
    await expect(status).toHaveText('作品を読み込みました。');
    await expect(page.locator('#toast')).toBeHidden();
    await page.locator('[data-action=plan-level-2]').click();
    await expect(page.locator('#map-name')).toContainText(`${facility.name} > 2階`);
    await expect(status).toHaveText('作品を読み込みました。');
    await page.locator('[data-action=map-back]').click();
    await expect(page.locator('#map-tools')).toBeVisible();
    await expect(page.locator('#map-name')).toHaveText(/形式参照用の地域$/);
    await expect(status).toHaveText('作品を読み込みました。');
    await expect(page.locator('#toast')).toBeHidden();
  });
}

test('閲覧専用で未設定のシナリオ構成を確認する', /** 未設定の構成で入力を生成せず閉じられることを確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { files } = await sampleWorkFiles(), encoder = new TextEncoder();
  const world = JSON.parse(new TextDecoder().decode(files.get('world.json')));
  world.scenarioLayers = [];
  files.set('world.json', encoder.encode(JSON.stringify(world)));
  files.set('comments.json', encoder.encode(JSON.stringify({ scenarioItems: [], comments: [] })));
  const blob = await createPackageZip(files);
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.locator('#empty-map').getByRole('button', { name: '作品を閲覧専用で開く', exact: true }).click();
  await (await chooser).setFiles({ name: 'work.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
  await page.locator('.world-header').getByRole('button', { name: 'シナリオ構成', exact: true }).click();
  const scenario = page.getByRole('dialog', { name: 'シナリオ構成' });
  await expect(scenario.getByText('シナリオ構成は未設定です。')).toBeVisible();
  await expect(scenario.locator('input, select')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(scenario).toHaveCount(0);
});

/** 各階のコメントを含む試験作品を開く。@param page 画面 @param twoPlans 間取りを二つ用意するか @returns 対象地域と間取りの情報 */
async function openCommentFixture(page: import('@playwright/test').Page, twoPlans = false): Promise<{ region: string; plan: string; facility: import('../../../src/models/map.ts').Facility }> {
  const { region, files } = await sampleWorkFiles(), comments = JSON.parse(new TextDecoder().decode(files.get('comments.json')));
  comments.comments[2].position = { X: 0, Y: 0, SX: 0, SY: 0 };
  comments.comments.push({ ...comments.comments[1], commentId: '40000000-0000-4000-8000-000000000004', floorId: 2, memo: '2階コメント', order: 2 });
  if (twoPlans) {
    const plan = '10000000-0000-4000-8000-000000000001', otherPlan = '10000000-0000-4000-8000-000000000002', otherFacility = '00000000-0000-4000-8000-000000000002', regionPath = `regions/${region}/region.json`, planPath = `regions/${region}/floorplans/${plan}.json`;
    const manifest = JSON.parse(new TextDecoder().decode(files.get('manifest.json'))), world = JSON.parse(new TextDecoder().decode(files.get('world.json'))), map = JSON.parse(new TextDecoder().decode(files.get(regionPath))), floor = JSON.parse(new TextDecoder().decode(files.get(planPath)));
    const facility = structuredClone(map.drawingData.facilities[0]); facility.id = otherFacility; facility.floorplanId = otherPlan; facility.origin.X = 10; facility.label.X = 10; map.drawingData.facilities.push(facility);
    floor.id = otherPlan; floor.facilityId = otherFacility; manifest.regions[0].floorplans.push(otherPlan); world.indexes.furnitureNames[otherPlan] = world.indexes.furnitureNames[plan];
    comments.comments.push({ ...comments.comments[1], commentId: '40000000-0000-4000-8000-000000000005', floorplanId: otherPlan, memo: '別の間取り', order: 3 });
    for (const [path, value] of [['manifest.json', manifest], ['world.json', world], [regionPath, map], [`regions/${region}/floorplans/${otherPlan}.json`, floor]] as const) files.set(path, new TextEncoder().encode(JSON.stringify(value)));
  }
  files.set('comments.json', new TextEncoder().encode(JSON.stringify(comments)));
  const blob = await createPackageZip(files), work = await WorkPackage.open(blob), facility = (await work.loadRegion(region)).document.facilities.find(/** 間取りを持つ施設を選ぶ。@param item 施設 @returns 対象か */ item => !!item.floorplanId)!;
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'comments.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
  await clickWorld(page, 8, 12); await expect(page.getByRole('button', { name: '地域を編集', exact: true })).toBeEnabled();
  return { region, plan: facility.floorplanId!, facility };
}

/** 現在の画面から作品を保存して読み直す。@param page 画面 @param world ワールド画面か @returns 保存作品 */
async function saveCommentFixture(page: import('@playwright/test').Page, world = false): Promise<WorkPackage> {
  const pending = page.waitForEvent('download'); await page.locator(world ? '.world-header [data-world-command=save]' : '.shell .header [data-action=save]').click();
  if (world && await page.getByRole('dialog').getByRole('button', { name: '削除して保存' }).isVisible()) await page.getByRole('dialog').getByRole('button', { name: '削除して保存' }).click();
  return WorkPackage.open(new Blob([new Uint8Array(await readFile((await (await pending).path())!))]));
}

for (const mode of ['region', 'floorplan', 'readonly', 'readonly-floorplan'] as const) {
  test(`${mode}から作品を開くとき編集状態に応じて確認する`, /** 現在の画面からの作品切替を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
    const { region, files } = await sampleWorkFiles(), original = await createPackageZip(files), work = await WorkPackage.open(original), facility = (await work.loadRegion(region)).document.facilities.find(/** 間取り付き施設を探す。@param item 施設 @returns 対象か */ item => !!item.floorplanId)!;
    const nextFiles = new Map(files), world = JSON.parse(new TextDecoder().decode(nextFiles.get('world.json'))); world.worldInfo.name = '切替先'; nextFiles.set('world.json', new TextEncoder().encode(JSON.stringify(world))); const next = Buffer.from(await (await createPackageZip(nextFiles)).arrayBuffer());
    const readOnly = mode.startsWith('readonly');
    await page.goto('/'); const initial = page.waitForEvent('filechooser'); await page.locator('#empty-map').getByRole('button', { name: readOnly ? '作品を閲覧専用で開く' : '作品を開く', exact: true }).click(); await (await initial).setFiles({ name: 'old.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await original.arrayBuffer()) });
    await clickWorld(page, 8, 12); const openRegion = page.getByRole('button', { name: readOnly ? '地域を閲覧' : '地域を編集', exact: true }); await expect(openRegion).toBeEnabled();
    if (mode === 'region') { await page.locator('.world-toolbar').getByRole('button', { name: '拡大' }).click(); await page.locator('.world-stage').evaluate(/** 地域に入る前の表示位置を変更する。@param node 表示枠 @returns なし */ node => node.scrollTo(80, 90)); }
    const worldView = await page.locator('.world-stage').evaluate(/** ワールドの表示位置を記録する。@param node 表示枠 @returns 位置 */ node => ({ left: node.scrollLeft, top: node.scrollTop }));
    await openRegion.click(); await expect(page.locator('#map-tools')).toBeVisible();
    if (mode === 'floorplan') { await selectFacility(page, facility); await enterFloorplan(page); await page.locator('#plan-tools [data-action=comment-tool]').click(); await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 1.125, y: 1.125 }) }); await page.getByRole('dialog').getByLabel('章（整数）').fill('3'); await page.getByRole('dialog').getByLabel('話（整数）').fill('4'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click(); }
    else if (mode === 'region') await page.locator('#north').selectOption('right');
    if (mode === 'readonly-floorplan') { await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 2.5, y: 2.5 }) }); await page.getByRole('button', { name: '間取りを閲覧', exact: true }).click(); await expect(page.locator('#plan-tools')).toBeVisible(); }
    const chooser = page.waitForEvent('filechooser'); await page.locator('.shell .header').getByRole('button', { name: readOnly ? '作品を閲覧専用で開く' : '作品を開く', exact: true }).click(); await (await chooser).setFiles({ name: 'next.smepkg', mimeType: 'application/x-smepkg', buffer: next });
    if (!readOnly) {
      const dialog = page.getByRole('dialog'); await expect(dialog).toContainText('保存していない編集があります'); await dialog.getByLabel('現在の編集').selectOption(mode === 'region' ? '保存して開く' : '破棄して開く');
      const download = mode === 'region' ? page.waitForEvent('download') : null; await dialog.getByRole('button', { name: '確定' }).click(); if (download) { const saved = await WorkPackage.open(new Blob([new Uint8Array(await readFile((await (await download).path())!))])); expect((await saved.loadRegion(region)).document.north).toBe('right'); expect(saved.drawingBase().viewport).toEqual({ zoom: 1.25, ...worldView }); }
    }
    await expect(page.locator('.world-name')).toHaveText('切替先'); await expect(page.locator('.world-view')).toHaveClass(readOnly ? /world-read-only/ : /^world-view$/);
  });
}

test('間取りの各階のコメント移動は階IDを変えず、2階削除時はその階だけ消える', /** 階ごとの移動と削除の保存結果を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { region, plan, facility } = await openCommentFixture(page); await page.getByRole('button', { name: '地域を編集', exact: true }).click(); await expect(page.locator('#loading-dialog')).toBeHidden(); await expect(page.locator('#map-tools')).toBeVisible(); await selectFacility(page, facility); await enterFloorplan(page);
  for (const floor of [1, 2]) {
    if (floor === 2) { await page.locator('#plan-tools [data-plan-tool=select]').click(); await page.getByRole('button', { name: '2階', exact: true }).click(); }
    await page.locator('#plan-tools [data-plan-tool=select]').click();
    const from = await canvasPoint(page, { x: 2.125, y: 3.125 }), to = await canvasPoint(page, { x: 2.625, y: 3.625 }), box = (await page.locator('#map-canvas').boundingBox())!;
    await page.mouse.move(box.x + from.x, box.y + from.y); await page.mouse.down(); await page.mouse.move(box.x + to.x, box.y + to.y, { steps: 3 }); await page.mouse.up();
    const work = await saveCommentFixture(page), comment = work.commentData.comments.find(/** 対象の階を探す。@param item コメント @returns 一致するか */ item => item.floorId === floor)!;
    expect(comment).toMatchObject({ regionId: region, floorplanId: plan, floorId: floor, position: { X: 2, Y: 3, SX: 2, SY: 2 } });
    await page.locator('#undo').click();
    const undone = await saveCommentFixture(page);
    expect(undone.commentData.comments.find(/** 対象の階を探す。@param item コメント @returns 一致するか */ item => item.floorId === floor)).toMatchObject({ position: { X: 2, Y: 3, SX: 0, SY: 0 } });
    await page.locator('#redo').click();
    const redone = await saveCommentFixture(page);
    expect(redone.commentData.comments.find(/** 対象の階を探す。@param item コメント @returns 一致するか */ item => item.floorId === floor)).toMatchObject({ position: { X: 2, Y: 3, SX: 2, SY: 2 } });
  }
  await page.locator('#plan-tools [data-plan-tool=select]').click(); await page.getByRole('button', { name: '1階', exact: true }).click();
  const select = page.locator('#plan-tools [data-plan-tool=select]'), box = (await select.boundingBox())!; await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await expect(page.getByRole('menu', { name: '選択モード' })).toBeVisible(); await page.mouse.up(); await page.getByRole('menuitem', { name: '構造を選択', exact: true }).click();
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 4.125, y: 3.125 }) }); await page.getByRole('dialog').getByRole('button', { name: '操作を開始', exact: true }).click(); await page.getByRole('dialog').getByLabel('建物名').fill('試験建物'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: '2階', exact: true }).click(); await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await expect(page.getByRole('menu', { name: '選択モード' })).toBeVisible(); await page.mouse.up(); await page.getByRole('menuitem', { name: '構造を選択', exact: true }).click();
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 4.125, y: 3.125 }) }); await page.getByRole('dialog').getByRole('combobox', { name: '操作', exact: true }).selectOption('この階の構造を削除'); await page.getByRole('dialog').getByRole('button', { name: '操作を開始', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: 'この階の構造を削除', exact: true }).click();
  const deleted = await saveCommentFixture(page), savedPlan = JSON.parse(new TextDecoder().decode(await deleted.floorplanBytes(region, plan))); expect(savedPlan.floorplan.upperFloors).toHaveLength(0); expect(deleted.commentData.comments.map(/** 残ったIDを返す。@param item コメント @returns ID */ item => item.commentId).sort()).toEqual(['40000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000003']);
});

test('施設の削除は間取りの全階のコメントを削除し、地域とワールドは残す', /** 施設削除後の作品を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { facility, region, plan } = await openCommentFixture(page); await page.getByRole('button', { name: '地域を編集', exact: true }).click(); await expect(page.locator('#loading-dialog')).toBeHidden(); await expect(page.locator('#map-tools')).toBeVisible(); await selectFacility(page, facility);
  await page.getByRole('button', { name: '選択した対象を削除', exact: true }).click();
  const dialog = page.getByRole('dialog'); if (await dialog.isVisible()) await dialog.getByRole('button', { name: /削除/ }).last().click();
  const saved = await saveCommentFixture(page); expect(saved.floorplans.get(region)).not.toContain(plan); expect(saved.commentData.comments.map(/** 対象を得る。@param item コメント @returns 対象種別 */ item => item.commentTarget).sort()).toEqual(['region', 'world']);
});

test('地域の削除は地域と全間取りのコメントを削除しワールドを残す', /** 地域削除後とUndo後の保存内容を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await openCommentFixture(page, true); await page.getByRole('button', { name: '選択した対象を削除', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '地域を削除' }).click();
  const saved = await saveCommentFixture(page, true); expect(saved.regions).toHaveLength(0); expect(saved.commentData.comments.map(/** 対象を得る。@param item コメント @returns 対象種別 */ item => item.commentTarget)).toEqual(['world']);
  await page.locator('.world-header [data-world-command=undo]').click(); const restored = await saveCommentFixture(page, true); expect(restored.commentData.comments).toHaveLength(5);
});

test('作品パッケージを開いて地域ポイントを表示する', /** 作品からワールドと地域ポイントを開く。@param page 画面 @returns 完了 */ async ({ page }) => {
  await page.addInitScript(/** 検証Workerの生成を記録する。@param なし @returns なし */ () => {
    const target = window as unknown as { workerUrls: string[] }; target.workerUrls = [];
    const OriginalWorker = window.Worker;
    window.Worker = class extends OriginalWorker {
      /** Worker生成を記録する。@param url スクリプト @param options 起動設定 @returns Worker */
      constructor(url: string | URL, options?: WorkerOptions) { super(url, options); target.workerUrls.push(String(url)); }
    };
  });
  const { paths, files } = await sampleWorkFiles();
  const bytes = Buffer.from(await (await createPackageZip(files)).arrayBuffer());
  await page.goto('/'); const chooser = page.waitForEvent('filechooser');
  await page.locator('#empty-map').getByRole('button', { name: '作品を開く', exact: true }).click();
  await (await chooser).setFiles({ name: 'work.smepkg', mimeType: 'application/x-smepkg', buffer: bytes });
  await expect(page.locator('.world-name')).toHaveText('形式参照用の作品');
  await clickWorld(page, 8, 12); await expect(page.locator('.world-selection')).toContainText('地域：形式参照用の地域');
  await expect(page.locator('.world-selection')).toContainText('16列 × 16行');
  await expect(page.locator('.world-selection')).toContainText('128 m × 128 m');
  await expect(page.locator('.world-selection')).not.toContainText('地域を検証中');
  await expect(page.locator('.world-selection')).not.toContainText('検証失敗');
  const thumbnail = page.getByRole('img', { name: '地域のサムネイル' }); await expect(thumbnail).toBeVisible();
  await expect.poll(/** 画像の元寸法を確認する。@param なし @returns 画像寸法 */ async () => thumbnail.evaluate(/** 元画像の寸法を取得する。@param image 画像 @returns 縦横 */ image => [(image as HTMLImageElement).naturalWidth, (image as HTMLImageElement).naturalHeight])).toEqual([16, 16]);
  await dragWorld(page, [8, 12], [9, 12]);
  const pending = page.waitForEvent('download'); await page.locator('.world-header').getByRole('button', { name: '保存', exact: true }).click();
  const saved = await pending, savedPath = await saved.path(); expect(savedPath).not.toBeNull();
  const updated = await WorkPackage.open(new Blob([new Uint8Array(await readFile(savedPath!))]));
  assertRegionPosition(updated.regions[0].position, 9, 12);
  const copied = await updated.copyFiles();
  for (const path of paths.filter(/** 未編集ファイルを選ぶ。@param item パス @returns 元の内容を維持するか */ item => item.startsWith('regions/') || item === 'comments.json')) expect(copied.get(path)).toEqual(files.get(path));
  await page.getByRole('button', { name: '地域を編集', exact: true }).click();
  await expect(page.locator('#map-name')).toContainText('形式参照用の作品 > 形式参照用の地域');
  await expect(page.locator('#map-canvas')).toBeVisible(); await expect(page.locator('body')).not.toHaveClass(/read-only/); await expect(page.locator('#north')).toBeEnabled();
  const workers = await page.evaluate(/** 起動したWorkerを返す。@param なし @returns URL一覧 */ () => (window as unknown as { workerUrls: string[] }).workerUrls);
  expect(workers.filter(/** 間取り検証Workerを抽出する。@param url URL @returns 対象か */ url => url.includes('package-validation.worker'))).toHaveLength(0);
  expect(workers.filter(/** 作品検証Workerを抽出する。@param url URL @returns 対象か */ url => url.includes('region-validation.worker'))).toHaveLength(1);
  await page.locator('#north').selectOption('right'); await page.locator('[data-action=world-back]').click(); await expect(page.getByRole('dialog')).toBeVisible(); await page.keyboard.press('Escape');
  await expect(page.locator('#map-canvas')).toBeVisible(); await page.locator('[data-action=world-back]').click(); await page.getByRole('dialog').getByLabel('地域の変更').selectOption('変更を破棄して戻る'); await page.getByRole('dialog').getByRole('button', { name: '実行' }).click();
  await expect(page.locator('.world-name')).toHaveText('形式参照用の作品'); await clickWorld(page, 9, 12); await expect(page.locator('.world-selection')).toContainText('地域：形式参照用の地域');
  await page.getByRole('button', { name: '地域を編集', exact: true }).click(); await expect(page.locator('#map-canvas')).toBeVisible();
  const afterReentry = await page.evaluate(/** 再入場後のWorkerを取得する。@param なし @returns URL一覧 */ () => (window as unknown as { workerUrls: string[] }).workerUrls);
  expect(afterReentry.filter(/** 検証Workerを抽出する。@param url URL @returns 対象か */ url => url.includes('validation.worker'))).toEqual(workers.filter(/** 検証Workerを抽出する。@param url URL @returns 対象か */ url => url.includes('validation.worker')));
});

test('地域の検証状態と遷移中の読み込みを表示する', /** 検証待ちと地域への移行中の表示を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await page.addInitScript(/** 地域検証Workerの開始を制御する。@param なし @returns なし */ () => {
    const original = Worker.prototype.postMessage;
    Worker.prototype.postMessage = /** 地域検証の開始を保留する。@param message 送信内容 @param options 送信設定 @returns なし */ function (message: unknown, options?: StructuredSerializeOptions | Transferable[]): void {
      if (message && typeof message === 'object' && 'blob' in message && message.blob instanceof Blob) { (window as unknown as { releaseRegion: () => void }).releaseRegion = /** 保留した検証を開始する。@param なし @returns なし */ () => original.call(this, message); return; }
      Reflect.apply(original, this, options === undefined ? [message] : [message, options]);
    };
  });
  const { region, files } = await sampleWorkFiles(); await page.goto('/'); const chooser = page.waitForEvent('filechooser');
  await page.locator('#empty-map').getByRole('button', { name: '作品を開く', exact: true }).click();
  await (await chooser).setFiles({ name: 'work.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await (await createPackageZip(files)).arrayBuffer()) });
  const marker = page.locator(`.world-region-validation[data-region-id="${region}"]`); await expect(marker).toHaveAttribute('data-state', 'checking');
  await expect.poll(/** スピナーのアニメーションを調べる。@param なし @returns アニメーション名 */ async () => marker.evaluate(/** 疑似要素の表示を調べる。@param element マーカー @returns アニメーション名 */ element => getComputedStyle(element, '::before').animationName)).toBe('plan-validation-spin');
  await expect(marker).toHaveCSS('width', '16px'); await expect(marker).toHaveCSS('height', '16px');
  await marker.evaluate(/** 現在の要素とアニメーションを記録する。@param element 表示要素 @returns なし */ element => { const target = window as unknown as { regionMarker: Element; regionAnimation: Animation }; target.regionMarker = element; target.regionAnimation = element.getAnimations({ subtree: true })[0]; });
  await clickWorld(page, 8, 12); await expect(page.getByRole('button', { name: '地域を編集' })).toBeDisabled();
  await expect.poll(/** 更新後も要素とアニメーションが維持されるか調べる。@param なし @returns 同一か */ async () => marker.evaluate(/** 再描画後の同一性を確認する。@param element 表示要素 @returns 同一か */ element => { const target = window as unknown as { regionMarker: Element; regionAnimation: Animation }; return element === target.regionMarker && element.getAnimations({ subtree: true })[0] === target.regionAnimation; })).toBe(true);
  const beforeScroll = await marker.evaluate(/** 移動前の位置を取る。@param element 表示要素 @returns 横位置 */ element => (element as HTMLElement).style.left);
  await page.locator('.world-stage').evaluate(/** 表示をスクロールする。@param stage 表示領域 @returns なし */ stage => { stage.scrollLeft += 24; });
  await expect.poll(/** マーカーがスクロールへ追従したか調べる。@param なし @returns 横位置 */ async () => marker.evaluate(/** 現在位置を取る。@param element 表示要素 @returns 横位置 */ element => (element as HTMLElement).style.left)).not.toBe(beforeScroll);
  expect(await marker.evaluate(/** スクロール後もアニメーションが維持されるか調べる。@param element 表示要素 @returns 同一か */ element => { const target = window as unknown as { regionMarker: Element; regionAnimation: Animation }; return element === target.regionMarker && element.getAnimations({ subtree: true })[0] === target.regionAnimation; })).toBe(true);
  await page.evaluate(/** 地域検証を開始する。@param なし @returns なし */ () => (window as unknown as { releaseRegion: () => void }).releaseRegion());
  await expect(marker).toHaveCount(0); await expect(page.getByRole('button', { name: '地域を編集' })).toBeEnabled();
  await page.evaluate(/** 読込表示の描画フレームを保留する。@param なし @returns なし */ () => {
    const original = window.requestAnimationFrame;
    window.requestAnimationFrame = /** 次の描画を保留する。@param callback 描画処理 @returns フレームID */ function (callback: FrameRequestCallback): number {
      window.requestAnimationFrame = original;
      (window as unknown as { releaseLoad: () => void }).releaseLoad = /** 保留した描画を再開する。@param なし @returns なし */ () => { original.call(window, callback); };
      return 0;
    };
  });
  await page.getByRole('button', { name: '地域を編集' }).click(); await expect(page.locator('#loading-dialog')).toBeVisible(); await expect(page.locator('#loading-message')).toHaveText('読み込んでいます…'); await expect(page.locator('#toast')).toBeHidden();
  await expect.poll(/** 描画が保留されたか調べる。@param なし @returns 再開可能か */ async () => page.evaluate(/** 再開処理の有無を調べる。@param なし @returns 準備済みか */ () => typeof (window as unknown as { releaseLoad?: () => void }).releaseLoad === 'function')).toBe(true);
  await page.evaluate(/** 保留した描画を再開する。@param なし @returns なし */ () => (window as unknown as { releaseLoad: () => void }).releaseLoad());
  await expect(page.locator('#loading-dialog')).toBeHidden(); await expect(page.locator('#map-canvas')).toBeVisible();
});

test('地域の検証Worker停止後に届いた結果では入場を許可しない', /** 停止後の通知と遅延結果を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await page.addInitScript(/** 地域の検証開始を止め、停止前のWorkerを保持する。@param なし @returns なし */ () => {
    const original = Worker.prototype.postMessage;
    Worker.prototype.postMessage = /** 地域検証の開始を保留する。@param message 検証要求 @param options 送信設定 @returns なし */ function (message: unknown, options?: StructuredSerializeOptions | Transferable[]): void {
      if (message && typeof message === 'object' && 'blob' in message && message.blob instanceof Blob) {
        (window as Window & { stoppedRegionWorker?: Worker }).stoppedRegionWorker = this;
        return;
      }
      Reflect.apply(original, this, options === undefined ? [message] : [message, options]);
    };
  });
  const { region, files } = await sampleWorkFiles();
  const blob = await createPackageZip(files);
  await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'stopped-worker.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
  await clickWorld(page, 8, 12);
  const open = page.getByRole('button', { name: '地域を編集', exact: true });
  await expect(open).toBeDisabled();
  await page.evaluate(/** 検証停止と遅れて届く成功を送る。@param id 地域ID @returns なし */ id => {
    const worker = (window as Window & { stoppedRegionWorker?: Worker }).stoppedRegionWorker!;
    worker.dispatchEvent(new ErrorEvent('error', { message: '検証Workerテスト停止' }));
    worker.dispatchEvent(new MessageEvent('message', { data: { id, status: 'ready', plans: [] } }));
  }, region);
  await expect(page.locator('.world-selection')).toContainText('検証Workerテスト停止');
  await expect(open).toBeDisabled();
});

test('地域の検証失敗を表示しパレット削除を拒否する', /** 不正な地域を開いた際の制限を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { region, files } = await sampleWorkFiles(), decoder = new TextDecoder(), encoder = new TextEncoder(), path = `regions/${region}/region.json`;
  const raw = JSON.parse(decoder.decode(files.get(path))); raw.drawingData.paint['0,0'] = 'invalid'; files.set(path, encoder.encode(JSON.stringify(raw)));
  const colors = JSON.parse(decoder.decode(files.get('palettes.json'))); colors.world.push({ id: 'extra', name: '追加色', color: '#123456' }); files.set('palettes.json', encoder.encode(JSON.stringify(colors)));
  await page.goto('/'); const chooser = page.waitForEvent('filechooser'); await page.locator('#empty-map').getByRole('button', { name: '作品を開く', exact: true }).click();
  await (await chooser).setFiles({ name: 'broken-region.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await (await createPackageZip(files)).arrayBuffer()) });
  await expect(page.locator('.world-name')).toHaveText('形式参照用の作品'); await clickWorld(page, 8, 12); await expect(page.locator('.world-selection')).toContainText('検証失敗');
  await expect(page.locator('.world-status')).toContainText('地域の検証に失敗しました。形式参照用の地域');
  await expect(page.locator(`.world-region-validation[data-region-id="${region}"]`)).toHaveAttribute('data-state', 'error');
  await expect(page.locator(`.world-region-validation[data-region-id="${region}"]`)).toHaveText('⚠️');
  await page.getByRole('button', { name: 'カラーパレット', exact: true }).click(); const dialog = page.locator('.palette-editor:visible'); await dialog.locator('[data-palette-remove]').last().click();
  await expect(dialog.getByRole('status')).toContainText('検証に失敗した地域'); await expect(dialog.locator('.palette-row')).toHaveCount(2);
});

for (const headerBroken of [false, true]) test(`壊れた地域サムネイルを検証で拒否しワールド保存では引き継ぐ（${headerBroken ? 'ヘッダー' : '画像本体'}）`, /** 検証での拒否と未変更バイト列の保持を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { region, files } = await sampleWorkFiles(), path = `regions/${region}/thumbnail.png`;
  const thumbnail = files.get(path)!.slice(0, 33);
  if (headerBroken) thumbnail[0] = 0;
  files.set(path, thumbnail);
  await page.goto('/'); const chooser = page.waitForEvent('filechooser'); await page.locator('#empty-map').getByRole('button', { name: '作品を開く', exact: true }).click();
  await (await chooser).setFiles({ name: 'broken-thumbnail.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await (await createPackageZip(files)).arrayBuffer()) });
  await expect(page.locator('.world-name')).toHaveText('形式参照用の作品'); await clickWorld(page, 8, 12);
  await expect(page.locator('.world-selection')).toContainText('検証失敗'); await expect(page.getByRole('img', { name: '地域のサムネイル' })).toBeHidden();
  await page.locator('[data-world-command=rename]').click();
  await page.getByRole('dialog').getByLabel('作品名').fill('保存後の作品');
  await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  const download = page.waitForEvent('download');
  await page.locator('.world-header [data-world-command=save]').click();
  const saved = await WorkPackage.open(new Blob([await readFile((await (await download).path())!)]));
  expect(saved.drawingBase().info.name).toBe('保存後の作品');
  expect((await saved.copyFiles()).get(path)).toEqual(thumbnail);
});

test('配下の間取りが不正な地域への遷移をワールドで止める', /** 間取りの検証が地域への遷移前に実行されることを確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { files, paths } = await sampleWorkFiles(), path = paths.find(/** 間取りファイルを選ぶ。@param value パス @returns 間取りか */ value => value.includes('/floorplans/'))!;
  const raw = JSON.parse(new TextDecoder().decode(files.get(path))); raw.floorplan.division = 3; files.set(path, new TextEncoder().encode(JSON.stringify(raw)));
  await page.goto('/'); const chooser = page.waitForEvent('filechooser'); await page.locator('#empty-map').getByRole('button', { name: '作品を開く', exact: true }).click();
  await (await chooser).setFiles({ name: 'broken-floor.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await (await createPackageZip(files)).arrayBuffer()) });
  await expect(page.locator('.world-name')).toHaveText('形式参照用の作品'); await clickWorld(page, 8, 12);
  await expect(page.locator('.world-selection')).toContainText('検証失敗'); await expect(page.getByRole('button', { name: '地域を編集', exact: true })).toBeDisabled();
});

test('建具設定が欠けたv7地域への遷移をWorkerで止める', /** 建具の必須設定の欠落を検出する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { files, paths } = await sampleWorkFiles(), path = paths.find(/** 間取りファイルを選ぶ。@param value パス @returns 間取りか */ value => value.includes('/floorplans/'))!;
  const raw = JSON.parse(new TextDecoder().decode(files.get(path))); for (const fixture of raw.floorplan.fixtures) delete fixture.configuration;
  files.set(path, new TextEncoder().encode(JSON.stringify(raw))); await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'missing-settings.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await (await createPackageZip(files)).arrayBuffer()) });
  await expect(page.locator('.world-name')).toHaveText('形式参照用の作品'); await clickWorld(page, 8, 12);
  await expect(page.locator('.world-selection')).toContainText('検証失敗'); await expect(page.getByRole('button', { name: '地域を編集', exact: true })).toBeDisabled();
});

/** 地域ポイントの保存座標を確認する。@param position 座標 @param x 基準列 @param y 基準行 @returns なし */
function assertRegionPosition(position: { X: number; Y: number; SX: number; SY: number }, x: number, y: number): void { expect(position).toEqual({ X: x, Y: y, SX: 0, SY: 0 }); }

test('ワールドを保存して開き直す', /** ワールドの地形を保存して復元する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page); await page.getByRole('button', { name: '森林・林', exact: true }).click(); await clickWorld(page, 2, 2);
  const pending = page.waitForEvent('download'); await page.locator('.world-header').getByRole('button', { name: '保存', exact: true }).click();
  const saved = await pending, path = await saved.path(); expect(path).not.toBeNull();
  const chooser = page.waitForEvent('filechooser'); await page.locator('.world-header').getByRole('button', { name: '作品を開く' }).click();
  await (await chooser).setFiles({ name: 'work.smepkg', mimeType: 'application/x-smepkg', buffer: await readFile(path!) });
  await expect(page.locator('.world-name')).toHaveText('編集テスト');
  await page.getByRole('button', { name: '選択', exact: true }).click(); await clickWorld(page, 2, 2); await expect(page.locator('.world-selection')).toHaveText('森林・林');
});

test('未保存のワールドを閉じる際に取消と保存を選べる', /** 閉じる確認の取消と保存を検証する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page); await page.getByRole('button', { name: '森林・林', exact: true }).click(); await clickWorld(page, 2, 2);
  await page.locator('.world-header').getByRole('button', { name: '新規作成' }).click(); await expect(page.getByRole('dialog')).toBeVisible(); await page.keyboard.press('Escape');
  await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
  await page.locator('.world-header').getByRole('button', { name: '新規作成' }).click();
  const saved = page.waitForEvent('download'); await page.getByRole('dialog').getByRole('button', { name: '実行' }).click(); await saved;
  await expect(page.getByRole('dialog').getByLabel('作品名')).toBeVisible(); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル' }).click(); await expect(page.locator('#empty-map')).toBeVisible();
});

test('保存ショートカット後もUndoして再保存できる', /** 保存後の編集履歴と保存結果を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page); await page.getByRole('button', { name: '森林・林', exact: true }).click(); await clickWorld(page, 2, 2);
  let pending = page.waitForEvent('download'); await page.keyboard.press('Control+s'); await pending;
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  pending = page.waitForEvent('download'); await page.keyboard.press('Control+s'); const saved = await pending, path = await saved.path(); expect(path).not.toBeNull();
  const work = await WorkPackage.open(new Blob([new Uint8Array(await readFile(path!))])); expect(work.drawingBase().drawing.paint['2,2']).toBeUndefined();
  await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  await page.getByRole('button', { name: '選択', exact: true }).click(); await clickWorld(page, 2, 2); await expect(page.locator('.world-selection')).toHaveText('森林・林');
});

/** 新規ワールドを作成する。@param page 画面 @param cols 列数 @returns 完了 */
async function beginWorld(page: Page, cols = 256): Promise<void> {
  await page.goto('/'); await page.locator('#empty-map').getByRole('button', { name: '新規作成', exact: true }).click();
  const dialog = page.getByRole('dialog'); await dialog.getByLabel('作品名').fill('編集テスト'); await dialog.getByLabel('列数').fill(String(cols)); await dialog.getByRole('button', { name: '作成' }).click();
  await expect(page.locator('.world-tools')).toBeVisible();
}
test('新規ワールドはルーラーに接して表示し余白へのパンもできる', /** 描画とスクロールおよび先頭セルの操作を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page, 64); const stage = page.locator('.world-stage'), canvas = page.getByLabel('ワールド表示キャンバス');
  await expect.poll(/** 初期のスクロールを調べる。@param なし @returns 座標 */ () => stage.evaluate(/** 左上を取得する。@param node 表示枠 @returns 座標 */ node => [node.scrollLeft, node.scrollTop])).toEqual([480, 480]);
  await expect.poll(/** ルーラー直下の図面を確認する。@param なし @returns 画素 */ () => canvas.evaluate(/** 画素の色を取る。@param node 描画面 @returns RGBA */ node => { const c = node as HTMLCanvasElement, r = c.width / c.clientWidth; return Array.from(c.getContext('2d')!.getImageData(40 * r, 40 * r, 1, 1).data); })).toEqual([255, 254, 249, 255]);
  await page.getByRole('button', { name: '森林・林', exact: true }).click(); await clickWorld(page, 0, 0); await page.getByRole('button', { name: '選択', exact: true }).click(); await clickWorld(page, 0, 0); await expect(page.locator('.world-selection')).toHaveText('森林・林');
  await stage.evaluate(/** 余白を表示する。@param node 表示枠 @returns なし */ node => node.scrollTo(0, 0)); await expect.poll(/** 余白へパンできるか調べる。@param なし @returns 座標 */ () => stage.evaluate(/** 左上を取得する。@param node 表示枠 @returns 座標 */ node => [node.scrollLeft, node.scrollTop])).toEqual([0, 0]);
});

test('ワールドは四辺の外へ地域と同じ余白を表示し端のセルを編集できる', /** 余白と描画・クリック座標の一致を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page, 64); const stage = page.locator('.world-stage');
  await stage.evaluate(/** 左上の余白へ移動する。@param node 表示枠 @returns なし */ node => node.scrollTo(0, 0));
  await expect.poll(/** スクロール位置を読む。@param なし @returns 座標 */ () => stage.evaluate(/** 位置を読む。@param node 表示枠 @returns 座標 */ node => [node.scrollLeft, node.scrollTop])).toEqual([0, 0]);
  await page.getByRole('button', { name: '森林・林', exact: true }).click(); await clickWorld(page, 0, 0);
  await stage.evaluate(/** 右下の余白へ移動する。@param node 表示枠 @returns なし */ node => node.scrollTo(node.scrollWidth, node.scrollHeight));
  const limits = await stage.evaluate(/** 右下のスクロール上限を読む。@param node 表示枠 @returns 各寸法 */ node => ({ x: node.scrollLeft, y: node.scrollTop, width: node.clientWidth, height: node.clientHeight }));
  expect(limits.x + limits.width - (512 + 64 * 16)).toBeGreaterThanOrEqual(480); expect(limits.y + limits.height - (512 + 256 * 16)).toBeGreaterThanOrEqual(480);
  await stage.evaluate(/** 末尾のセルを画面内へ戻す。@param node 表示枠 @returns なし */ node => node.scrollBy(-480, -480)); await clickWorld(page, 63, 255);
  const pending = page.waitForEvent('download'); await page.locator('.world-header [data-world-command=save]').click();
  const work = await WorkPackage.open(new Blob([new Uint8Array(await readFile((await (await pending).path())!))])); expect(work.drawingBase().drawing.paint['0,0']).toBe('forest'); expect(work.drawingBase().drawing.paint['63,255']).toBe('forest');
});

test('ワールドの表示位置は保存して開き直せ、Option移動中に手のカーソルになる', /** 倍率とスクロールの保存往復を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page); const canvas = page.getByLabel('ワールド表示キャンバス'), stage = page.locator('.world-stage');
  await page.locator('.world-toolbar').getByRole('button', { name: '拡大' }).click(); await stage.evaluate(/** 表示位置を変える。@param node 表示枠 @returns なし */ node => node.scrollTo(200, 300));
  const box = (await canvas.boundingBox())!; await page.keyboard.down('Alt'); await page.mouse.move(box.x + 300, box.y + 200); await expect(canvas).toHaveCSS('cursor', 'grab'); await page.mouse.down(); await expect(canvas).toHaveCSS('cursor', 'grabbing'); await page.mouse.move(box.x + 280, box.y + 180); await page.mouse.up(); await page.keyboard.up('Alt');
  const view = await stage.evaluate(/** スクロールを取る。@param node 表示枠 @returns 座標 */ node => ({ left: node.scrollLeft, top: node.scrollTop })); const pending = page.waitForEvent('download'); await page.locator('.world-header [data-world-command=save]').click(); const bytes = await readFile((await (await pending).path())!);
  const work = await WorkPackage.open(new Blob([new Uint8Array(bytes)])); expect(work.drawingBase().viewport).toEqual({ zoom: 1.25, ...view });
  await page.locator('#file').setInputFiles({ name: 'view.smepkg', mimeType: 'application/x-smepkg', buffer: bytes }); await expect(page.locator('.world-zoom')).toHaveText('125%'); await expect.poll(/** 復元されたスクロールを取る。@param なし @returns 座標 */ () => stage.evaluate(/** 左上を取得する。@param node 表示枠 @returns 座標 */ node => ({ left: node.scrollLeft, top: node.scrollTop }))).toEqual(view);
});
/** セルの中心の画面位置を返す。@param page 画面 @param x 基準列 @param y 基準行 @returns 画面座標 */
async function worldCell(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
  const box = (await page.getByLabel('ワールド表示キャンバス').boundingBox())!;
  const scroll = await page.locator('.world-stage').evaluate(/** スクロール位置を取得する。@param stage 表示枠 @returns オフセット */ stage => ({ x: stage.scrollLeft, y: stage.scrollTop }));
  return { x: box.x + 512 + (x + .5) * 16 - scroll.x, y: box.y + 512 + (y + .5) * 16 - scroll.y };
}
/** 基準セルをクリックする。@param page 画面 @param x 列 @param y 行 @returns 完了 */
async function clickWorld(page: Page, x: number, y: number): Promise<void> { const p = await worldCell(page, x, y); await page.mouse.click(p.x, p.y); }
/** 基準セル間をドラッグする。@param page 画面 @param start 始点 @param end 終点 @returns 完了 */
async function dragWorld(page: Page, start: [number, number], end: [number, number]): Promise<void> {
  const a = await worldCell(page, ...start), b = await worldCell(page, ...end); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 12 }); await page.mouse.up();
}

/** 表示倍率と端末倍率を考慮してセル中央の色を読む。@param page 画面 @param x 列 @param y 行 @returns RGBA */
async function worldPixel(page: Page, x: number, y: number): Promise<number[]> {
  return page.getByLabel('ワールド表示キャンバス').evaluate(/** Canvasの実画素を読む。@param canvas 描画面 @param at セル位置 @returns RGBA */ (canvas, at) => {
    const target = canvas as HTMLCanvasElement, ratio = target.width / target.getBoundingClientRect().width;
    const stage = target.closest<HTMLElement>('.world-stage')!;
    return Array.from(target.getContext('2d')!.getImageData(Math.floor((512 + (at.x + .5) * 16 - stage.scrollLeft) * ratio), Math.floor((512 + (at.y + .5) * 16 - stage.scrollTop) * ratio), 1, 1).data);
  }, { x, y });
}

test('地域ポイントを選択して移動しUndoする', /** 地域の重なりを拒否し移動とUndoを検証する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await page.goto('/');
  await page.evaluate(/** 地域を含む編集状態を画面に開く。@param なし @returns 完了 */ async () => {
    const editingPath = '/src/features/world/editing.ts', viewPath = '/src/modes/world/view.ts';
    const editing = await import(/* @vite-ignore */ editingPath), view = await import(/* @vite-ignore */ viewPath);
    const state = editing.worldState({ name: '地域テスト', cols: 64, rows: 64, cellKilometers: 2, north: 'top', wideWorldApproved: false });
    state.regions.push({ id: 'a', position: { X: 2, Y: 2, SX: 0, SY: 0 } }, { id: 'b', position: { X: 5, Y: 2, SX: 0, SY: 0 } });
    state.landmarks.push({ id: 'marker', name: '目印', subtitle: '', paletteId: 'standard', position: { X: 2, Y: 2, SX: 0, SY: 0 } });
    view.showWorld(state, /** 画面を閉じる通知。@param なし @returns なし */ () => {});
  });
  await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
  await clickWorld(page, 2, 2); await expect(page.locator('.world-selection')).toHaveText('地域');
  const origin = await worldCell(page, 2, 2), cancelTarget = await worldCell(page, 4, 4);
  await page.mouse.move(origin.x, origin.y); await page.mouse.down(); await page.mouse.move(cancelTarget.x, cancelTarget.y); await page.keyboard.press('Escape'); await page.mouse.up();
  await clickWorld(page, 2, 2); await expect(page.locator('.world-selection')).toHaveText('地域');
  await dragWorld(page, [2, 2], [3, 4]); await expect(page.locator('.world-selection')).toHaveText('地域');
  await clickWorld(page, 2, 2); await expect(page.locator('.world-selection')).toContainText('目印：目印');
  await clickWorld(page, 3, 4); await expect(page.locator('.world-selection')).toHaveText('地域');
  const start = await worldCell(page, 3, 4), occupied = await worldCell(page, 5, 2);
  await page.mouse.move(start.x, start.y); await page.mouse.down(); await page.mouse.move(occupied.x, occupied.y); await page.mouse.up();
  await clickWorld(page, 3, 4); await expect(page.locator('.world-selection')).toHaveText('地域');
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  await clickWorld(page, 2, 2); await expect(page.locator('.world-selection')).toHaveText('地域');
});

test('ワールドのブラシ・履歴・計測・名称範囲と拡張の座標追従', /** 編集手順と結果を検証する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page);
  await page.getByRole('button', { name: '森林・林', exact: true }).click(); await clickWorld(page, 2, 2);
  await expect.poll(/** ブラシが画面へ反映されるまで待つ。@param なし @returns RGBA */ () => worldPixel(page, 2, 2)).toEqual([226, 239, 217, 255]);
  await page.getByRole('button', { name: '選択', exact: true }).click(); await clickWorld(page, 2, 2); await expect(page.locator('.world-selection')).toHaveText('森林・林');
  await page.getByRole('button', { name: '戻す', exact: true }).click(); await clickWorld(page, 2, 2); await expect(page.locator('.world-selection')).toHaveText('選択なし');
  await expect.poll(/** Undo後の描画を確認する。@param なし @returns RGBA */ () => worldPixel(page, 2, 2)).toEqual([255, 254, 249, 255]);
  await page.getByRole('button', { name: 'やり直す', exact: true }).click(); await clickWorld(page, 2, 2); await expect(page.locator('.world-selection')).toHaveText('森林・林');
  await page.getByRole('button', { name: '計測', exact: true }).click(); await dragWorld(page, [2, 4], [5, 8]); await expect(page.locator('.world-status')).toHaveText('距離：5 セル / 10 km'); await expect(page.locator('.world-selection')).toHaveText('5 セル / 10 km');
  await page.screenshot({ path: 'test-results/world-measurement.png' });
  await page.getByLabel('ワールド表示キャンバス').press('Escape');
  await expect(page.locator('[data-world-tool=select]')).toHaveClass(/active/); await expect(page.locator('[data-world-tool=measure]')).not.toHaveClass(/active/);
  await expect(page.locator('.world-selection')).toHaveText('選択なし'); await expect(page.locator('.world-status')).toHaveText('計測を解除しました。');
  await page.getByRole('button', { name: '四角形で範囲選択', exact: true }).click(); await dragWorld(page, [2, 10], [6, 12]); await page.getByRole('button', { name: '範囲に名称を設定', exact: true }).click();
  await page.getByRole('dialog').getByLabel('名称', { exact: true }).fill('北の国'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: '選択', exact: true }).click(); await dragWorld(page, [3, 11], [5, 12]); await expect(page.locator('.world-selection')).toHaveText('名称範囲：北の国');
  await clickWorld(page, 2, 10); await expect(page.locator('.world-selection')).toHaveText('選択なし');
  await clickWorld(page, 5, 12); await expect(page.locator('.world-selection')).toHaveText('名称範囲：北の国');
  await page.locator('.world-header').getByRole('button', { name: '編集', exact: true }).click(); await page.getByRole('menuitem', { name: '左に列を追加', exact: true }).click(); await page.getByRole('dialog').getByLabel('追加数').fill('2'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  await expect(page.locator('.world-dimensions')).toContainText('258列 × 256行'); await clickWorld(page, 4, 2); await expect(page.locator('.world-selection')).toHaveText('森林・林');
  await page.locator('.world-stage').evaluate(/** 描画と選択のスクロール追従を検証する。@param stage 表示枠 @returns なし */ stage => { stage.scrollLeft = 32; stage.scrollTop = 16; });
  await clickWorld(page, 4, 2); await expect(page.locator('.world-selection')).toHaveText('森林・林');
  await page.getByRole('button', { name: '消しゴム', exact: true }).click(); await clickWorld(page, 4, 2);
  await page.getByRole('button', { name: '選択', exact: true }).click(); await clickWorld(page, 4, 2); await expect(page.locator('.world-selection')).toHaveText('選択なし');
  await page.locator('.world-view').getByLabel('北の向き', { exact: true }).selectOption('right'); await expect(page.locator('.world-view').getByLabel('北の向き', { exact: true })).toHaveValue('right');
  await page.getByRole('button', { name: '全体表示', exact: true }).click(); await expect(page.locator('.world-zoom')).not.toHaveText('100%');
});

test('ワールドの名称範囲を共通設定で編集し保存して戻す', /** 表示設定・文字移動・ブラシ編集と保存を検証する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page); await page.getByRole('button', { name: '四角形で範囲選択', exact: true }).click(); await dragWorld(page, [3, 3], [6, 6]); await page.getByRole('button', { name: '範囲に名称を設定', exact: true }).click();
  let dialog = page.getByRole('dialog'); await dialog.getByLabel('名称', { exact: true }).fill('北方'); await dialog.getByLabel('補足', { exact: true }).fill('山地');
  await dialog.getByLabel('文字方向').selectOption('縦書き'); await dialog.getByLabel('半透明').check(); await dialog.getByLabel('フォントサイズ（8〜72）').fill('24'); await dialog.getByRole('button', { name: '確定' }).click();
  await expect(page.locator('.world-selection')).toContainText('名称範囲：北方（山地）');
  await page.locator('[data-world-command=settings]').click(); dialog = page.getByRole('dialog'); await expect(dialog.getByLabel('半透明')).toBeChecked(); await expect(dialog.getByLabel('文字方向')).toHaveValue('縦書き'); await dialog.getByRole('button', { name: 'キャンセル' }).click();
  const from = await worldCell(page, 4, 4), to = await worldCell(page, 5, 4); await page.keyboard.down('Meta'); await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 4 }); await page.mouse.up(); await page.keyboard.up('Meta');
  let pending = page.waitForEvent('download'); await page.locator('.world-header').getByRole('button', { name: '保存', exact: true }).click(); let path = await (await pending).path();
  let work = await WorkPackage.open(new Blob([new Uint8Array(await readFile(path!))])), label = work.drawingBase().drawing.labels[0];
  expect(label).toMatchObject({ name: '北方', subtitle: '山地', writing: 'vertical', translucent: true, fontSize: 24, label: { X: 6, Y: 5, SX: 0, SY: 0 } }); expect(label.cells).toHaveLength(16);
  await page.getByRole('button', { name: '名称範囲を編集' }).click(); await page.getByRole('button', { name: 'ブラシで範囲選択' }).click(); await clickWorld(page, 7, 5); await page.getByRole('button', { name: '範囲編集を終了' }).click();
  pending = page.waitForEvent('download'); await page.locator('.world-header').getByRole('button', { name: '保存', exact: true }).click(); path = await (await pending).path(); work = await WorkPackage.open(new Blob([new Uint8Array(await readFile(path!))])); label = work.drawingBase().drawing.labels[0]; expect(label.cells).toContain('7,5');
  await page.locator('.world-header').getByRole('button', { name: '戻す', exact: true }).click(); pending = page.waitForEvent('download'); await page.locator('.world-header').getByRole('button', { name: '保存', exact: true }).click(); path = await (await pending).path(); work = await WorkPackage.open(new Blob([new Uint8Array(await readFile(path!))])); expect(work.drawingBase().drawing.labels[0].cells).not.toContain('7,5');
  await clickWorld(page, 4, 4); const anchor = await worldCell(page, 7, 7), end = await worldCell(page, 8, 8); await page.mouse.move(anchor.x - 8, anchor.y - 8); await page.mouse.down(); await page.mouse.move(end.x, end.y, { steps: 4 }); await page.mouse.up();
  pending = page.waitForEvent('download'); await page.locator('.world-header').getByRole('button', { name: '保存', exact: true }).click(); path = await (await pending).path(); work = await WorkPackage.open(new Blob([new Uint8Array(await readFile(path!))])); expect(work.drawingBase().drawing.labels[0].cells).toHaveLength(36);
  await page.getByRole('button', { name: '名称範囲を編集' }).click(); await page.getByRole('button', { name: 'ブラシで範囲選択' }).click();
  const erase = await worldCell(page, 8, 8); await page.keyboard.down('Shift'); await page.mouse.click(erase.x, erase.y); await page.keyboard.up('Shift'); await page.getByRole('button', { name: '範囲編集を終了' }).click();
  pending = page.waitForEvent('download'); await page.locator('.world-header').getByRole('button', { name: '保存', exact: true }).click(); path = await (await pending).path(); work = await WorkPackage.open(new Blob([new Uint8Array(await readFile(path!))])); expect(work.drawingBase().drawing.labels[0].cells).not.toContain('8,8'); expect(work.drawingBase().drawing.labels[0].cells).toHaveLength(35);
});



test('2049セルへの拡張は初回のみ明示承認を要求する', /** 承認取消・上限・Undo後の承認を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page, 2048);
  await page.locator('.world-header').getByRole('button', { name: '編集', exact: true }).click(); await page.getByRole('menuitem', { name: '右に列を追加', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  await expect(page.getByRole('dialog').getByRole('heading')).toHaveText('広域ワールドへの拡張'); await page.getByRole('dialog').getByRole('button', { name: '拡張', exact: true }).click();
  await expect(page.locator('.world-dimensions')).toContainText('2048列');
  await page.locator('.world-header').getByRole('button', { name: '編集', exact: true }).click(); await page.getByRole('menuitem', { name: '右に列を追加', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  await page.getByRole('dialog').getByRole('checkbox').check(); await page.getByRole('dialog').getByRole('button', { name: '拡張', exact: true }).click();
  await expect(page.locator('.world-dimensions')).toContainText('2049列'); await page.getByRole('button', { name: '戻す', exact: true }).click();
  await page.locator('.world-header').getByRole('button', { name: '編集', exact: true }).click(); await page.getByRole('menuitem', { name: '右に列を追加', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0); await expect(page.locator('.world-dimensions')).toContainText('2049列');
});

test('ワールドの共通アイコンパレットと描画域右上のブラシ操作', /** 選択ツールと表示位置の関係を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page);
  const panel = page.locator('.world-brush-controls'), tools = page.locator('.world-tools');
  await expect(tools.getByRole('button', { name: '石垣', exact: true })).toHaveCount(0);
  await expect(panel).toBeHidden();
  for (const button of await tools.locator('[data-world-tool]').all()) { await expect(button).toHaveClass(/icon-tool/); await expect(button.locator('svg')).toHaveCount(1); }
  for (const button of await tools.locator('[data-world-command=name-make], [data-world-command=name-clear]').all()) { await expect(button).toHaveClass(/icon-tool/); await expect(button.locator('svg')).toHaveCount(1); }
  await tools.getByRole('button', { name: '森林・林', exact: true }).hover(); await expect(page.getByRole('tooltip')).toContainText('森林・林');
  await tools.getByRole('button', { name: '森林・林', exact: true }).click(); await expect(panel).toBeVisible();
  await expect(panel.locator('.world-active-tool')).toHaveText('森林・林 · フリー'); await expect(panel.getByRole('group', { name: '消去対象' })).toBeHidden();
  await panel.getByRole('slider', { name: 'ブラシサイズ' }).fill('3'); await expect(panel.locator('.world-brush-info')).toHaveText('3 × 3セル（6 km × 6 km）');
  const area = (await page.locator('.world-map-area').boundingBox())!, box = (await panel.boundingBox())!;
  expect(area.x + area.width - box.x - box.width).toBeCloseTo(22, 0); expect(box.y - area.y).toBeCloseTo(12, 0);
  await tools.getByRole('button', { name: '消しゴム', exact: true }).click(); await expect(panel.getByRole('group', { name: '消去対象' })).toBeVisible();
  for (const name of ['選択', '四角形で範囲選択', '計測']) { await tools.getByRole('button', { name, exact: true }).click(); await expect(panel).toBeHidden(); }
  await page.setViewportSize({ width: 1000, height: 720 }); await tools.getByRole('button', { name: '水域', exact: true }).click(); await expect(panel).toBeVisible();
  const narrowArea = (await page.locator('.world-map-area').boundingBox())!, narrowPanel = (await panel.boundingBox())!;
  expect(narrowArea.x + narrowArea.width - narrowPanel.x - narrowPanel.width).toBeCloseTo(22, 0);
});



/** 共通の長押しメニューから描き方を選ぶ。@param page 画面 @param tool ブラシ名 @param mode 描き方 @returns 完了 */
async function worldBrushMode(page: Page, tool: string, mode: string): Promise<void> {
  await page.locator('.world-tools').getByRole('button', { name: tool, exact: true }).hover(); await page.mouse.down();
  await expect(page.getByRole('menu', { name: 'ブラシの描き方' })).toBeVisible(); await page.mouse.up();
  await page.getByRole('menuitemradio', { name: mode, exact: true }).click();
  await expect(page.getByLabel('ワールド表示キャンバス')).toHaveAttribute('data-brush-mode', mode === '直線' ? 'line' : mode === 'ペン曲線' ? 'pen' : mode === '塗りつぶし' ? 'fill' : 'free');
}

test('ワールドの共通ブラシで直線・ペン曲線・閉塞塗りつぶしとUndoを使う', /** 確定前の一時状態、確定と取消を検証する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page);
  await worldBrushMode(page, '森林・林', '直線'); await clickWorld(page, 2, 2); await clickWorld(page, 8, 2);
  await expect.poll(/** 直線の途中セルの描画を待つ。@param なし @returns RGBA */ () => worldPixel(page, 5, 2)).toEqual([226, 239, 217, 255]);
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  await expect.poll(/** 一操作のUndoで線が消えるか確認する。@param なし @returns RGBA */ () => worldPixel(page, 5, 2)).toEqual([255, 254, 249, 255]);
  await clickWorld(page, 2, 4); await page.getByLabel('ワールド表示キャンバス').press('Escape');
  await expect.poll(/** 取消で塗りが残らないか確認する。@param なし @returns RGBA */ () => worldPixel(page, 2, 4)).toEqual([255, 254, 249, 255]);
  await worldBrushMode(page, '森林・林', 'ペン曲線');
  await clickWorld(page, 2, 8); await clickWorld(page, 6, 8); await clickWorld(page, 6, 12); await clickWorld(page, 2, 12); await clickWorld(page, 2, 8);
  await expect(page.locator('.world-pen-actions .pen-controls')).toContainText('閉じたパス');
  await page.getByLabel('閉じたパスの描画', { exact: true }).selectOption('fill'); await page.locator('.world-pen-actions').getByRole('button', { name: '確定', exact: true }).click();
  await expect.poll(/** ペンの内部を含む確定を確認する。@param なし @returns RGBA */ () => worldPixel(page, 4, 10)).toEqual([226, 239, 217, 255]);
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  await expect.poll(/** ペン全体のUndoを確認する。@param なし @returns RGBA */ () => worldPixel(page, 4, 10)).toEqual([255, 254, 249, 255]);
  await worldBrushMode(page, '森林・林', 'フリー');
  await dragWorld(page, [12, 6], [18, 6]); await dragWorld(page, [18, 6], [18, 12]); await dragWorld(page, [18, 12], [12, 12]); await dragWorld(page, [12, 12], [12, 6]);
  await worldBrushMode(page, '森林・林', '塗りつぶし'); await clickWorld(page, 15, 9);
  await expect.poll(/** 閉じた内側の塗りを確認する。@param なし @returns RGBA */ () => worldPixel(page, 15, 9)).toEqual([226, 239, 217, 255]);
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  await expect.poll(/** 境界を残して内部の塗りだけ戻す。@param なし @returns RGBA */ () => worldPixel(page, 15, 9)).toEqual([255, 254, 249, 255]);
  await clickWorld(page, 1, 20); await expect(page.locator('.world-status')).toContainText('閉じた範囲の内側');
  await page.locator('.world-header').getByRole('button', { name: '新規作成' }).click(); await page.getByRole('dialog').getByLabel('閉じる前の操作').selectOption('変更を破棄して閉じる'); await page.getByRole('dialog').getByRole('button', { name: '実行' }).click();
  await page.getByRole('dialog').getByLabel('作品名').fill('次のワールド'); await page.getByRole('dialog').getByRole('button', { name: '作成' }).click();
  await worldBrushMode(page, '森林・林', '直線'); await clickWorld(page, 2, 2); await clickWorld(page, 4, 2);
  await expect.poll(/** 再作成後も以前のイベントに妨げられず塗れるか確認する。@param なし @returns RGBA */ () => worldPixel(page, 3, 2)).toEqual([226, 239, 217, 255]);
});



test('計測はEscapeで表示を消し、地域と同じく直前のツールに戻る', /** ブラシからの計測とドラッグ途中の取消を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page); await page.getByRole('button', { name: '森林・林', exact: true }).click(); await page.getByRole('button', { name: '計測', exact: true }).click();
  const start = await worldCell(page, 2, 4), end = await worldCell(page, 5, 8);
  await page.mouse.move(start.x, start.y); await page.mouse.down(); await page.mouse.move(end.x, end.y, { steps: 5 }); await expect(page.locator('.world-selection')).toHaveText('5 セル / 10 km');
  await page.keyboard.press('Escape'); await page.mouse.up();
  await expect(page.locator('[data-world-tool=forest]')).toHaveClass(/active/); await expect(page.locator('[data-world-tool=measure]')).not.toHaveClass(/active/);
  await expect(page.locator('.world-selection')).not.toContainText(' km'); await expect(page.locator('.world-brush-controls')).toBeVisible();
});

test('目印の配置・名称補足・ワールド色・移動・拡張・削除Undo', /** 地域を作らずに目印を操作する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await page.addInitScript(/** 描画した文字を記録する。@param なし @returns なし */ () => {
    const draw = CanvasRenderingContext2D.prototype.fillText, rendered: string[] = []; (window as unknown as { landmarkText: string[] }).landmarkText = rendered;
    CanvasRenderingContext2D.prototype.fillText = /** 描画文字を記録し元の描画を行う。@param text 文字列 @param x 横位置 @param y 縦位置 @param maxWidth 最大幅 @returns なし */ function (text: string, x: number, y: number, maxWidth?: number): void { rendered.push(text); if (maxWidth === undefined) draw.call(this, text, x, y); else draw.call(this, text, x, y, maxWidth); };
  });
  await beginWorld(page); await page.getByRole('button', { name: 'カラーパレット', exact: true }).click();
  let palette = page.getByRole('dialog');
  await expect(palette.getByRole('heading')).toHaveText('カラーパレット — ワールド');
  await expect(palette.locator('.palette-row').first().locator('[name=color]')).toBeDisabled(); await expect(palette.locator('.palette-row').first().locator('[name=name]')).toHaveAttribute('readonly', '');
  await palette.getByRole('button', { name: '色を追加', exact: true }).click(); await palette.locator('.palette-row').last().locator('[name=name]').fill('関所色'); await palette.locator('.palette-row').last().locator('[name=color]').fill('#c74635'); await palette.getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: '目印', exact: true }).click(); await expect(page.locator('.world-brush-controls')).toBeHidden(); await clickWorld(page, 5, 5);
  let settings = page.getByRole('dialog'); await settings.getByLabel('名称', { exact: true }).fill('関所'); await settings.getByLabel('補足', { exact: true }).fill('国境の検問'); await settings.getByRole('button', { name: '関所色', exact: true }).click(); await settings.getByRole('button', { name: '確定', exact: true }).click();
  await expect(page.locator('.world-selection')).toHaveText('目印：関所（国境の検問）\n色：関所色');
  await expect.poll(/** 目印名が描画されるか調べる。@param なし @returns 描画済みか */ async () => page.evaluate(/** 記録された文字を確認する。@param なし @returns 名称の有無 */ () => (window as unknown as { landmarkText: string[] }).landmarkText.includes('関所'))).toBe(true);
  expect(await page.evaluate(/** 補足が描画されたか確認する。@param なし @returns 補足の有無 */ () => (window as unknown as { landmarkText: string[] }).landmarkText.includes('国境の検問'))).toBe(false);
  await page.screenshot({ path: 'test-results/world-landmark.png' });
  await page.getByRole('button', { name: '選択', exact: true }).click(); await dragWorld(page, [5, 5], [7, 6]);
  await clickWorld(page, 5, 5); await expect(page.locator('.world-selection')).toHaveText('選択なし'); await clickWorld(page, 7, 6); await expect(page.locator('.world-selection')).toContainText('目印：関所');
  await page.getByRole('button', { name: '設定を編集', exact: true }).click(); settings = page.getByRole('dialog'); await expect(settings.getByLabel('補足', { exact: true })).toHaveValue('国境の検問'); await settings.getByLabel('補足', { exact: true }).fill('北門'); await settings.getByRole('button', { name: '確定', exact: true }).click(); await expect(page.locator('.world-selection')).toContainText('北門');
  await page.locator('.world-header').getByRole('button', { name: '編集', exact: true }).click(); await page.getByRole('menuitem', { name: '左に列を追加', exact: true }).click(); await page.getByRole('dialog').getByLabel('追加数').fill('2'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await clickWorld(page, 7, 6); await expect(page.locator('.world-selection')).toHaveText('選択なし'); await clickWorld(page, 9, 6); await expect(page.locator('.world-selection')).toContainText('目印：関所');
  await page.getByRole('button', { name: '選択した対象を削除', exact: true }).click(); await clickWorld(page, 9, 6); await expect(page.locator('.world-selection')).toHaveText('選択なし'); await page.getByRole('button', { name: '戻す', exact: true }).click(); await clickWorld(page, 9, 6); await expect(page.locator('.world-selection')).toContainText('目印：関所');
  await page.getByRole('button', { name: 'カラーパレット', exact: true }).click(); palette = page.getByRole('dialog'); await palette.locator('.palette-row').last().locator('[name=name]').fill('赤色'); await palette.getByRole('button', { name: '確定', exact: true }).click(); await expect(page.locator('.world-selection')).toHaveText('目印：関所（北門）\n色：赤色');
  await page.getByRole('button', { name: 'カラーパレット', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '赤色を削除', exact: true }).click();
  const confirmation = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: '使用中の色を削除', exact: true }) });
  await expect(confirmation).toContainText('目印：関所'); await confirmation.getByRole('button', { name: '削除', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click(); await expect(page.locator('.world-selection')).toContainText('色：標準色');
  await page.getByRole('button', { name: '戻す', exact: true }).click(); await clickWorld(page, 9, 6); await expect(page.locator('.world-selection')).toContainText('色：赤色');
  await page.getByLabel('表示位置').selectOption('left'); await page.getByLabel('文字方向').selectOption('vertical');
  await page.locator('[data-world-command=label-font]').click(); await page.getByRole('dialog').getByLabel('フォントサイズ（8〜72）').fill('24'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  const pending = page.waitForEvent('download'); await page.locator('.world-header').getByRole('button', { name: '保存', exact: true }).click();
  const savedPath = await (await pending).path(), saved = await WorkPackage.open(new Blob([new Uint8Array(await readFile(savedPath!))]));
  expect(saved.landmarks[0]).toMatchObject({ name: '関所', subtitle: '北門', fontSize: 24, labelSide: 'left', writing: 'vertical' });
});

test('シナリオ構成で最大3層を一覧から設定する', /** 必須名称と複数層の一括設定を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page);
  await page.getByRole('button', { name: 'シナリオ構成' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('第1層の名称')).toBeVisible();
  await expect(dialog.getByLabel('第2層を追加')).toBeVisible();
  await expect(dialog.getByLabel('第3層を追加')).toBeVisible();
  await dialog.getByRole('button', { name: '確定' }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('第1層の名称').fill('章');
  await dialog.getByLabel('第2層を追加').check();
  await dialog.getByLabel('第3層を追加').check();
  await dialog.getByRole('button', { name: '確定' }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('第2層の名称').fill('話');
  await dialog.getByLabel('第3層の名称').fill('場面');
  await dialog.getByLabel('第3層の型').selectOption('文字列');
  await dialog.getByRole('button', { name: '確定' }).click();
  await page.getByRole('button', { name: 'シナリオ構成' }).click();
  await expect(dialog.getByLabel('第2層の名称')).toHaveValue('話');
  await expect(dialog.getByLabel('第3層の名称')).toHaveValue('場面');
  await expect(dialog.getByLabel('第3層の型（変更不可）')).toHaveValue('文字列');
  await dialog.getByLabel('第3層を削除').check(); await dialog.getByRole('button', { name: '確定' }).click();
  await page.getByRole('button', { name: 'シナリオ構成' }).click(); await expect(dialog.getByLabel('第3層を追加')).toBeVisible();
  await dialog.getByRole('button', { name: 'キャンセル' }).click();
});

test('Scenario未設定でコメントツールを選ぶと設定画面を開く', /** 設定の取消と確定後の配置を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page);
  const tool = page.getByRole('button', { name: 'コメント', exact: true }), dialog = page.getByRole('dialog');
  await tool.click();
  await expect(dialog.getByRole('heading')).toHaveText('シナリオ構成');
  await dialog.getByRole('button', { name: 'キャンセル' }).click();
  await expect(tool).not.toHaveClass(/active/);
  await tool.click();
  await dialog.getByLabel('第1層の名称').fill('章');
  await dialog.getByRole('button', { name: '確定' }).click();
  await expect(tool).toHaveClass(/active/);
  await clickWorld(page, 4, 5);
  await expect(dialog.getByLabel('章（整数）')).toBeVisible();
});

test('任意入力のコメントは入力した最下層に所属し保存される', /** 任意欄、一覧と保存往復を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page); await page.getByRole('button', { name: 'コメント', exact: true }).click();
  const dialog = page.getByRole('dialog'); await dialog.getByLabel('第1層の名称').fill('章');
  await dialog.getByLabel('第2層を追加').check(); await dialog.getByLabel('第2層の名称').fill('話');
  await expect(dialog.getByLabel('第2層は任意入力')).not.toBeChecked();
  await dialog.getByLabel('第3層を追加').check(); await dialog.getByLabel('第3層の名称').fill('シーン'); await dialog.getByLabel('第3層の型').selectOption('文字列');
  await dialog.getByLabel('第3層は任意入力').check(); await dialog.getByRole('button', { name: '確定' }).click();
  await clickWorld(page, 4, 5); await dialog.getByLabel('章（整数）').fill('1'); await dialog.getByLabel('話（整数）').fill('2'); await dialog.getByLabel('メモ').fill('場面なし'); await dialog.getByRole('button', { name: '確定' }).click();
  await clickWorld(page, 6, 5); await dialog.getByLabel('章（整数）').fill('1'); await dialog.getByLabel('話（整数）').fill('2'); await dialog.getByLabel('シーン（文字列）（任意）').fill('出会い'); await dialog.getByLabel('メモ').fill('場面あり'); await dialog.getByRole('button', { name: '確定' }).click();
  const popupEvent = page.waitForEvent('popup'); await page.locator('.world-header').getByRole('button', { name: 'コメント一覧', exact: true }).click(); const popup = await popupEvent;
  const episode = popup.getByText('話：2', { exact: true }).locator('..');
  await expect(episode.locator(':scope > .comment-list-row')).toContainText('場面なし'); await expect(episode.locator(':scope > details > .comment-list-row')).toContainText('場面あり');
  const pending = page.waitForEvent('download'); await page.locator('.world-header').getByRole('button', { name: '保存', exact: true }).click(); const saved = await pending;
  const work = await WorkPackage.open(new Blob([new Uint8Array(await readFile((await saved.path())!))]));
  expect(work.drawingBase().scenarioLayers).toEqual([{ name: '章', type: 'integer' }, { name: '話', type: 'integer', optional: false }, { name: 'シーン', type: 'string', optional: true }]);
  const data = work.drawingBase().commentData; expect(scenarioPath(data, data.comments[0].scenarioItemId)).toEqual([1, 2]); expect(scenarioPath(data, data.comments[1].scenarioItemId)).toEqual([1, 2, '出会い']);
});

test('コメントには設定済みの全層を型に応じて入力する', /** 必須欄と型、メモの表示行数を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page);
  await page.getByRole('button', { name: 'コメント', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('第1層の名称').fill('章');
  await dialog.getByLabel('第2層を追加').check();
  await dialog.getByLabel('第2層の名称').fill('場面');
  await dialog.getByLabel('第2層の型').selectOption('文字列');
  await dialog.getByRole('button', { name: '確定' }).click();
  await clickWorld(page, 4, 5);
  const chapter = dialog.getByLabel('章（整数）'), scene = dialog.getByLabel('場面（文字列）');
  await expect(chapter).toHaveAttribute('type', 'number');
  await expect(scene).toHaveAttribute('type', 'text');
  await expect(dialog.getByLabel('メモ')).toHaveAttribute('rows', '5');
  await chapter.fill('1');
  await dialog.getByRole('button', { name: '確定' }).click();
  await expect(dialog).toBeVisible();
  expect(await scene.evaluate(/** 必須欄が未入力か確認する。@param input 入力欄 @returns 未入力か */ (input: HTMLInputElement) => input.validity.valueMissing)).toBe(true);
  await scene.fill('出会い');
  await dialog.getByLabel('メモ').fill(`  短い\nメモ  `);
  await dialog.getByRole('button', { name: '確定' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: '選択', exact: true }).click(); await clickWorld(page, 4, 5);
  await expect(page.locator('.world-selection')).toContainText('コメント：1/出会い');
  const lines = page.locator('.world-comment-preview-line');
  await expect(lines).toHaveText(['短い', 'メモ']);
  expect(await lines.nth(0).evaluate(/** 短い行が省略されないか確認する。@param node 表示行 @returns はみ出すか */ node => node.scrollWidth > node.clientWidth)).toBe(false);
  expect(await lines.nth(1).evaluate(/** 短い行が省略されないか確認する。@param node 表示行 @returns はみ出すか */ node => node.scrollWidth > node.clientWidth)).toBe(false);
  await page.locator('[data-world-command=settings]').click();
  await expect(dialog.getByLabel('章（整数）')).toHaveValue('1');
  await expect(dialog.getByLabel('場面（文字列）')).toHaveValue('出会い');
  await dialog.getByLabel('メモ').fill(`${'あああ'.repeat(20)}\nいいい\n\nうううう`);
  await dialog.getByRole('button', { name: '確定' }).click();
  await expect(lines).toHaveText(['あああ'.repeat(20), 'いいい']);
  await expect(lines.nth(0)).toHaveCSS('text-overflow', 'ellipsis');
  expect(await lines.nth(0).evaluate(/** 長い1行目だけ省略されるか確認する。@param node 表示行 @returns はみ出すか */ node => node.scrollWidth > node.clientWidth)).toBe(true);
  expect(await lines.nth(1).evaluate(/** 収まる2行目が省略されないか確認する。@param node 表示行 @returns はみ出すか */ node => node.scrollWidth > node.clientWidth)).toBe(false);
  await page.getByRole('button', { name: 'シナリオ構成' }).click();
  await expect(dialog.getByLabel('第2層を削除')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'キャンセル' }).click();
});

test('コメント一覧は先頭行を省略し展開で全文とファイル名を表示する', /** コメント一覧の折り返しとアイコンを確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { files } = await sampleWorkFiles(), data = JSON.parse(new TextDecoder().decode(files.get('comments.json'))), original = `${'長い行'.repeat(80)}\n二行目\n三行目`;
  data.comments[0].memo = original; data.comments[0].fileName = 'chapter/001.txt'; data.comments[1].fileName = undefined;
  files.set('comments.json', new TextEncoder().encode(JSON.stringify(data))); const blob = await createPackageZip(files);
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'list.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) }); await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
  const pending = page.waitForEvent('popup'); await page.locator('.world-header').getByRole('button', { name: 'コメント一覧', exact: true }).click(); const popup = await pending;
  await expect(popup).toHaveTitle('コメント一覧'); await expect(popup.getByRole('heading', { name: 'コメント一覧' })).toHaveCount(0);
  const row = popup.locator(`[data-id="${data.comments[0].commentId}"]`), memo = row.locator('.comment-list-memo'), text = row.locator('.comment-list-text'), file = row.locator('.comment-list-file'), jump = row.getByRole('button', { name: '位置に移動' });
  await expect(text).toHaveText(original.split('\n')[0]); await expect(text).toHaveCSS('text-overflow', 'ellipsis'); await expect(text).toHaveCSS('white-space', 'nowrap');
  expect(await text.evaluate(/** 先頭行が表示幅を超えるか調べる。@param node 表示行 @returns はみ出すか */ node => node.scrollWidth > node.clientWidth)).toBe(true); const collapsedHeight = await text.evaluate(/** 折りたたみ時の高さを取る。@param node 表示行 @returns 高さ */ node => node.getBoundingClientRect().height); await expect(file).toBeHidden();
  await expect(jump).toHaveAttribute('data-icon', 'arrow-forward-up'); await expect(jump.locator('svg')).toBeVisible(); await expect(jump).toHaveCSS('width', '36px'); await expect(jump).toHaveCSS('height', '36px'); await jump.hover(); await expect(popup.getByRole('tooltip')).toContainText('位置に移動');
  await memo.click(); await expect(memo).toHaveAttribute('aria-expanded', 'true'); await expect(text).toHaveText(original); await expect(text).toHaveCSS('white-space', 'pre-wrap'); await expect(file).toHaveText('chapter/001.txt'); await expect(file).toBeVisible(); await expect(file).toHaveCSS('border-top-style', 'solid');
  const expandedHeight = await text.evaluate(/** 全文の折り返し高さを調べる。@param node 表示欄 @returns 高さ */ node => node.getBoundingClientRect().height); expect(expandedHeight).toBeGreaterThan(collapsedHeight * 3);
  await memo.click(); await expect(file).toBeHidden(); await expect(text).toHaveText(original.split('\n')[0]);
  const noFile = popup.locator(`[data-id="${data.comments[1].commentId}"]`); await noFile.locator('.comment-list-memo').click(); await expect(noFile.locator('.comment-list-file')).toHaveCount(0); await popup.close();
});

test('ワールドでScenarioとコメントを作成し保存して読み直す', /** 画面操作と保存内容を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await page.goto('/');
  await page.locator('#empty-map').getByRole('button', { name: '新規作成', exact: true }).click();
  await page.getByRole('dialog').getByLabel('作品名').fill('コメント試験');
  await page.getByRole('dialog').getByRole('button', { name: '作成' }).click();
  await page.getByRole('button', { name: 'シナリオ構成' }).click();
  await page.getByRole('dialog').getByLabel('第1層の名称').fill('章');
  await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  await page.getByRole('button', { name: 'コメント', exact: true }).click();
  await clickWorld(page, 4, 5);
  await page.getByRole('dialog').getByLabel('章（整数）').fill('3');
  await page.getByRole('dialog').getByLabel('メモ').fill('一行目\n二行目');
  await page.getByRole('dialog').getByLabel('ファイル名').fill('chapter/3.txt');
  await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  await page.getByRole('button', { name: '選択', exact: true }).click(); await clickWorld(page, 4, 5);
  await expect(page.locator('.world-selection')).toContainText('一行目');
  await page.locator('.world-header [data-world-command=undo]').click();
  await clickWorld(page, 4, 5);
  await expect(page.locator('.world-selection')).not.toContainText('一行目');
  await page.locator('.world-header [data-world-command=undo]').click();
  await page.getByRole('button', { name: 'シナリオ構成' }).click();
  await expect(page.getByRole('dialog').getByLabel('第1層の名称')).toHaveValue('');
  await page.getByRole('dialog').getByRole('button', { name: 'キャンセル' }).click();
  await page.locator('.world-header [data-world-command=redo]').click();
  await page.locator('.world-header [data-world-command=redo]').click();
  await clickWorld(page, 4, 5);
  await expect(page.locator('.world-selection')).toContainText('一行目');
  const pending = page.waitForEvent('download'); await page.locator('.world-header').getByRole('button', { name: '保存', exact: true }).click();
  const saved = await pending, bytes = await readFile((await saved.path())!);
  const work = await WorkPackage.open(new Blob([new Uint8Array(bytes)]));
  expect(work.drawingBase().scenarioLayers).toEqual([{ name: '章', type: 'integer' }]);
  expect(work.drawingBase().commentData.comments[0]).toMatchObject({ commentTarget: 'world', position: { X: 4, Y: 5, SX: 0, SY: 0 }, memo: '一行目\n二行目', fileName: 'chapter/3.txt' });
});

import { canvasPoint } from '../../helpers/canvas.ts';
test('地域と間取りで初回シナリオ構成・コメント保存・一覧ジャンプを行う', /** 三モードの所属と保存往復を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { region, files } = await sampleWorkFiles();
  const world = JSON.parse(new TextDecoder().decode(files.get('world.json'))); world.scenarioLayers = [];
  files.set('world.json', new TextEncoder().encode(JSON.stringify(world))); files.set('comments.json', new TextEncoder().encode(JSON.stringify({ scenarioItems: [], comments: [] })));
  const blob = await createPackageZip(files), work = await WorkPackage.open(blob), document = (await work.loadRegion(region)).document;
  const facility = document.facilities.find(/** 間取りを持つ施設を選ぶ。@param item 施設 @returns 間取りがあるか */ item => !!item.floorplanId)!;
  await page.goto('/'); const chooser = page.waitForEvent('filechooser'); await page.locator('#empty-map').getByRole('button', { name: '作品を開く', exact: true }).click(); await (await chooser).setFiles({ name: 'comments.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
  await clickWorld(page, 8, 12); await expect(page.getByRole('button', { name: '地域を編集' })).toBeEnabled(); await page.getByRole('button', { name: '地域を編集' }).click();
  await page.locator('#map-tools [data-action=comment-tool]').click(); const dialog = page.getByRole('dialog'); await expect(dialog.getByRole('heading')).toHaveText('シナリオ構成'); await dialog.getByLabel('第1層の名称').fill('話'); await dialog.getByRole('button', { name: '確定' }).click();
  await expect(page.locator('#map-tools [data-action=comment-tool]')).toHaveClass(/active/); await expect(page.locator('#map-tools [data-tool=select]')).not.toHaveClass(/active/);
  const p = await canvasPoint(page, { x: 1.125, y: 1.125 }); await page.locator('#map-canvas').click({ position: p }); await dialog.getByLabel('話（整数）').fill('1'); await dialog.getByLabel('メモ').fill('地域コメント'); await dialog.getByRole('button', { name: '確定' }).click();
  await expect(page.locator('#selection-info')).toContainText('コメント：1');
  let pending = page.waitForEvent('download'); await page.locator('.shell .header [data-action=save]').click(); let saved = await WorkPackage.open(new Blob([new Uint8Array(await readFile((await (await pending).path())!))]));
  expect(saved.commentData.comments[0]).toMatchObject({ commentTarget: 'region', regionId: region, position: { X: 1, Y: 1, SX: 0, SY: 0 }, memo: '地域コメント' });
  await page.locator('#map-tools [data-tool=select]').click();
  const moved = await canvasPoint(page, { x: 1.625, y: 1.625 }); await page.locator('#map-canvas').click({ position: p });
  await page.getByRole('button', { name: '選択したコメントを削除' }).click(); await page.locator('#undo').click(); await page.locator('#map-canvas').click({ position: p });
  await expect(page.locator('#selection-info')).toContainText('地域コメント');
  const canvasBox = (await page.locator('#map-canvas').boundingBox())!; await page.mouse.move(canvasBox.x + p.x, canvasBox.y + p.y); await page.mouse.down(); await page.mouse.move(canvasBox.x + moved.x, canvasBox.y + moved.y, { steps: 3 }); await page.mouse.up();
  await expect(page.locator('#selection-info')).toContainText('地域コメント');
  await selectFacility(page, facility); await enterFloorplan(page);
  await page.locator('#plan-tools [data-action=comment-tool]').click();
  await expect(page.locator('#plan-tools [data-action=comment-tool]')).toHaveClass(/active/); await expect(page.locator('#plan-tools [data-plan-tool=select]')).not.toHaveClass(/active/);
  const q = await canvasPoint(page, { x: 2.125, y: 2.125 }); await page.locator('#map-canvas').click({ position: q }); await dialog.getByLabel('話（整数）').fill('2'); await dialog.getByLabel('メモ').fill('間取りコメント'); await dialog.getByRole('button', { name: '確定' }).click();
  pending = page.waitForEvent('download'); await page.locator('.shell .header [data-action=save]').click(); saved = await WorkPackage.open(new Blob([new Uint8Array(await readFile((await (await pending).path())!))]));
  expect(saved.commentData.comments[1]).toMatchObject({ commentTarget: 'floorplan', regionId: region, floorplanId: facility.floorplanId, floorId: 1, memo: '間取りコメント' });
  const popupEvent = page.waitForEvent('popup'); await page.locator('.shell [data-action=comments-list]').click(); const popup = await popupEvent; await expect(popup.getByText('間取りコメント', { exact: true })).toBeVisible();
  await popup.locator('.comment-list-row').filter({ hasText: '間取りコメント' }).getByRole('button', { name: '位置に移動' }).click(); await expect(page.locator('#selection-info')).toContainText('コメント：2');
  await popup.locator('.comment-list-row').filter({ hasText: '地域コメント' }).getByRole('button', { name: '位置に移動' }).click(); await expect(page.locator('#map-tools')).toBeVisible(); await expect(page.locator('#selection-info')).toContainText('コメント：1');
  await popup.locator('.comment-list-row').filter({ hasText: '間取りコメント' }).getByRole('button', { name: '位置に移動' }).click(); await expect(page.locator('#plan-tools')).toBeVisible(); await expect(page.locator('#selection-info')).toContainText('コメント：2');
  expect(saved.commentData.comments[0].position).toEqual({ X: 1, Y: 1, SX: 2, SY: 2 });
  await popup.close();
});

test('間取りから初めてコメントを設定するとシナリオ構成を開く', /** 間取りでの初回設定と取消を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { region, files } = await sampleWorkFiles(), world = JSON.parse(new TextDecoder().decode(files.get('world.json'))); world.scenarioLayers = [];
  files.set('world.json', new TextEncoder().encode(JSON.stringify(world))); files.set('comments.json', new TextEncoder().encode(JSON.stringify({ scenarioItems: [], comments: [] })));
  const blob = await createPackageZip(files), work = await WorkPackage.open(blob), document = (await work.loadRegion(region)).document, facility = document.facilities.find(/** 間取りを選ぶ。@param item 施設 @returns 間取りありか */ item => !!item.floorplanId)!;
  await page.goto('/'); const chooser = page.waitForEvent('filechooser'); await page.locator('#empty-map').getByRole('button', { name: '作品を開く', exact: true }).click(); await (await chooser).setFiles({ name: 'work.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
  await clickWorld(page, 8, 12); await expect(page.getByRole('button', { name: '地域を編集' })).toBeEnabled(); await page.getByRole('button', { name: '地域を編集' }).click(); await expect(page.locator('#map-tools')).toBeVisible(); await expect(page.locator('#loading-dialog')).toBeHidden(); await selectFacility(page, facility); await enterFloorplan(page);
  const tool = page.locator('#plan-tools [data-action=comment-tool]'); await tool.click(); const dialog = page.getByRole('dialog'); await expect(dialog.getByRole('heading')).toHaveText('シナリオ構成'); await dialog.getByRole('button', { name: 'キャンセル' }).click(); await expect(tool).not.toHaveClass(/active/);
  await tool.click(); await dialog.getByLabel('第1層の名称').fill('場面'); await dialog.getByLabel('第1層の型').selectOption('文字列'); await dialog.getByRole('button', { name: '確定' }).click();
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 2.125, y: 2.125 }) }); await expect(dialog.getByLabel('場面（文字列）')).toHaveAttribute('type', 'text');
  await dialog.getByRole('button', { name: 'キャンセル' }).click();
  const floorBrush = page.locator('#plan-tools [data-plan-tool=floor-tatami]');
  await floorBrush.hover(); await page.mouse.down(); await expect(page.getByRole('menu', { name: 'ブラシの描き方' })).toBeVisible(); await page.mouse.up();
  await page.getByRole('menuitemradio', { name: '塗りつぶし', exact: true }).click();
  await tool.click();
  await expect(tool).toHaveClass(/active/); await expect(floorBrush).not.toHaveClass(/active/); await expect(page.locator('#brush-controls')).toBeHidden();
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 2.125, y: 2.125 }) });
  await expect(dialog.getByLabel('場面（文字列）')).toBeVisible();
});

test('コメント一覧でも検証失敗した地域と間取りへのジャンプを止める', /** 検証失敗が一覧へ反映されることを確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { files, paths } = await sampleWorkFiles(), path = paths.find(/** 間取りを選ぶ。@param value パス @returns 対象か */ value => value.includes('/floorplans/'))!, raw = JSON.parse(new TextDecoder().decode(files.get(path))); raw.floorplan.division = 3; files.set(path, new TextEncoder().encode(JSON.stringify(raw)));
  await page.goto('/'); const chooser = page.waitForEvent('filechooser'); await page.locator('#empty-map').getByRole('button', { name: '作品を開く', exact: true }).click(); await (await chooser).setFiles({ name: 'broken.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await (await createPackageZip(files)).arrayBuffer()) });
  await clickWorld(page, 8, 12); await expect(page.locator('.world-selection')).toContainText('検証失敗');
  const pending = page.waitForEvent('popup'); await page.locator('.world-header').getByRole('button', { name: 'コメント一覧', exact: true }).click(); const popup = await pending;
  const data = JSON.parse(new TextDecoder().decode(files.get('comments.json'))) as { comments: { commentId: string; commentTarget: string }[] }; await expect(popup.getByRole('button', { name: '位置に移動' })).toHaveCount(data.comments.length);
  for (const comment of data.comments) { const button = popup.locator(`[data-id="${comment.commentId}"]`).getByRole('button', { name: '位置に移動' }); if (comment.commentTarget === 'world') await expect(button).toBeEnabled(); else await expect(button).toBeDisabled(); } await popup.close();
});

test('ワールドのパレットは共通グループ順と指定アイコンを表示する', /** グループ順とコメントを確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page);
  await expect(page.locator('.world-tools .section h3')).toHaveText(['操作','地形','設置物','名称範囲']);
  await expect(page.locator('.world-tools [data-world-tool=comment]')).toHaveAttribute('data-icon', 'message-circle'); await expect(page.locator('.world-tools [data-world-tool=comment] svg')).toBeVisible();
  await expect(page.locator('.world-tools [data-world-tool=stone]')).toHaveCount(0);
  for (const name of ['街道', 'その他の道', '隧道を設置', '軌道を描く', '軌道を再接続', 'ルート探索']) await expect(page.locator('.world-tools').getByRole('button', { name, exact: true })).toHaveCount(0);
});
