/**
 * @file ワールドの作成、地域や目印の配置、編集と保存後の再読込を確認する。
 * @see [ワールド](../../../../docs/specs/L5/editor.world.md)
 */
import { pngPath } from '../../../helpers/evidence.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createPackageZip } from '../../../../src/features/persistence/package-zip.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import type { Page } from '@playwright/test';
import { selectFacility, enterFloorplan } from '../../../helpers/canvas.ts';
import { canvasPoint } from '../../../helpers/canvas.ts';
import { sampleWorkFiles, beginWorld, worldCell, clickWorld, dragWorld } from '../../../helpers/world-editor.ts';

test('ワールドの設定、広域制限、表示と破棄', /** 新規作成の操作を確認する。@param page ブラウザ画面 @returns 完了 */ async ({ page }) => {
  await page.goto('/');
  await page.locator('#empty-map').getByRole('button', { name: '新規作成', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('作品名', { exact: true })).toHaveValue('');
  await expect(dialog.getByLabel('1セルの縮尺', { exact: true }).locator('option')).toHaveText(['1 km（近隣の地域を詳しく描く）', '2 km（地域間を細かく描く）', '4 km（複数地域を描く）', '8 km（広い範囲を描く）', '16 km（大陸規模を大まかに描く）']);
  const dropdown = dialog.locator('wa-dropdown'), trigger = dropdown.getByRole('button', { name: '1セルの縮尺を選択' });
  await trigger.click();
  await expect(dropdown.getByRole('menu')).toBeVisible();
  const widths = await dropdown.evaluate(/** メニューと開閉ボタンの外寸を比較する。@param node ドロップダウン @returns それぞれの幅 */ node => [node.querySelector<HTMLElement>('[slot=trigger]')!.offsetWidth, node.shadowRoot!.querySelector<HTMLElement>('[part=menu]')!.offsetWidth]);
  expect(widths[1]).toBe(widths[0]);
  await page.keyboard.press('Escape');
  const columns = dialog.locator('wa-number-input[name=cols]');
  const increment = columns.locator('[part~=stepper-increment]');
  await expect(columns.locator('[slot=increment-icon]')).toHaveText('+');
  await expect(columns.locator('[slot=decrement-icon]')).toHaveText('−');
  await expect(increment).toHaveCSS('color', 'rgb(228, 232, 237)');
  await increment.click(); await expect(dialog.getByLabel('列数')).toHaveValue('257');
  await columns.locator('[part~=stepper-decrement]').click();
  await expect(dialog.getByText('描画範囲：512 km × 512 km')).toBeVisible();
  await dialog.getByLabel('作品名').fill('試験ワールド');
  await selectChoice(dialog.getByLabel('1セルの縮尺'), '1');
  await expect(dialog.getByText('描画範囲：256 km × 256 km')).toBeVisible();
  await expect(dialog.getByRole('row', { name: /徒歩.*4 km\/h.*15分/ })).toBeVisible();
  await selectChoice(dialog.getByLabel('1セルの縮尺'), '4');
  await expect(dialog.getByText('描画範囲：1024 km × 1024 km')).toBeVisible();
  await expect(dialog.getByRole('row', { name: /騎乗.*10 km\/h.*24分/ })).toBeVisible();
  await expect(dialog.getByLabel('列数')).toHaveAttribute('max', '2048');
  await dialog.getByRole('switch', { name: '広域ワールドを許可（最大4096セル）', exact: true }).press('Space');
  await expect(dialog.getByLabel('列数')).toHaveAttribute('max', '4096');
  await dialog.getByLabel('列数').fill('2049');
  await dialog.getByRole('switch', { name: '広域ワールドを許可（最大4096セル）', exact: true }).press('Space');
  await dialog.getByRole('button', { name: '作成' }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('switch', { name: '広域ワールドを許可（最大4096セル）', exact: true }).press('Space');
  await dialog.getByRole('button', { name: '作成' }).click();
  await expect(page.getByText('試験ワールド', { exact: true })).toBeVisible();
  await expect(page.locator('.world-dimensions dd').filter({ hasText: '2049 × 256' })).toBeVisible();
  await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
  await page.getByRole('button', { name: '全体表示' }).click();
  await page.locator('.world-header').getByRole('button', { name: '新規作成' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '保存せず作成' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'キャンセル' }).click();
  await expect(page.locator('#empty-map')).toBeVisible();
});

test('地域作成の途中で失敗しても同じ位置に再作成でき、履歴は一件だけ残る',
  /** 作品の組み立て後に一度だけ失敗させ、再試行と保存結果を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
    await beginWorld(page);
    await page.evaluate(/** 地域の書出し結果を一度だけ破棄する。@param なし @returns 完了 */ async () => {
      const path = '/src/features/persistence/work-package.ts';
      const { WorkPackage } = await import(/* @vite-ignore */ path) as typeof import('../../../../src/features/persistence/work-package.ts');
      const original = WorkPackage.prototype.encodeRegion;
      WorkPackage.prototype.encodeRegion = /** 候補生成後に失敗する。@param args 地域の書出し引数 @returns 例外 */
        async function (...args): Promise<never> {
          WorkPackage.prototype.encodeRegion = original;
          await original.apply(this, args);
          throw new Error('地域候補の作成に失敗');
        };
    });
    const undo = page.locator('.world-header [data-world-command=undo]');
    const redo = page.locator('.world-header [data-world-command=redo]');
    /** 同じ位置に指定した名前の地域を作成する。@param name 地域名 @returns 入力完了 */
    async function createRegion(name: string): Promise<void> {
      await page.getByRole('button', { name: '地域', exact: true }).click();
      await clickWorld(page, 3, 3);
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel('地域名').fill(name);
      await dialog.getByRole('button', { name: '作成', exact: true }).click();
    }
    await createRegion('失敗した地域');
    await expect(page.locator('.world-status')).toContainText('地域候補の作成に失敗');
    await expect(undo).toHaveAttribute('disabled', '');
    await expect(redo).toHaveAttribute('disabled', '');
    await createRegion('再作成した地域');
    await expect(page.locator('.world-selection')).toContainText('再作成した地域');
    await undo.click();
    await expect(undo).toHaveAttribute('disabled', '');
    await expect(page.locator('.world-selection')).not.toContainText('再作成した地域');
    await redo.click();
    await clickWorld(page, 3, 3);
    await expect(page.getByRole('button', { name: '地域を編集', exact: true })).toBeEnabled();
    const pending = page.waitForEvent('download');
    await page.locator('.world-header [data-world-command=save]').click();
    const path = await (await pending).path();
    const work = await WorkPackage.open(new Blob([new Uint8Array(await readFile(path!))]));
    expect(work.regions).toHaveLength(1);
    expect((await work.loadRegion(work.regions[0].id)).document.name).toBe('再作成した地域');
  });

test('新規ワールドから地域を作り編集して作品を保存し再読込する', /** 地域作成から保存・再読込まで確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await page.addInitScript(/** キャンバスに描かれた名称を記録する。@param なし @returns なし */ () => {
    const original = CanvasRenderingContext2D.prototype.fillText, names: string[] = []; (window as unknown as { drawnNames: string[] }).drawnNames = names;
    CanvasRenderingContext2D.prototype.fillText = /** 描画文字を記録して元の描画を行う。@param text 文字列 @param x 横位置 @param y 縦位置 @param maxWidth 最大幅 @returns なし */ function (text: string, x: number, y: number, maxWidth?: number): void { names.push(text); if (maxWidth === undefined) original.call(this, text, x, y); else original.call(this, text, x, y, maxWidth); };
  });
  await page.goto('/'); await page.locator('#empty-map').getByRole('button', { name: '新規作成', exact: true }).click();
  await selectChoice(page.getByRole('dialog').getByLabel('1セルの縮尺'), '1');
  await page.getByRole('dialog').getByLabel('作品名').fill('保存試験'); await page.getByRole('dialog').getByRole('button', { name: '作成' }).click();
  await expect(page.locator('.world-header').getByRole('button', { name: '保存', exact: true })).toBeVisible();
  await expect(page.locator('.world-header').getByRole('button', { name: '新規作成', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '地域', exact: true }).click(); await clickWorld(page, 3, 3);
  await expect(page.getByRole('dialog').getByLabel('列数（16〜2048）', { exact: true })).toHaveValue('128'); await expect(page.getByRole('dialog').getByLabel('行数（16〜2048）', { exact: true })).toHaveValue('128');
  await page.getByRole('dialog').getByLabel('地域名').fill('最初の地域'); await page.getByRole('dialog').getByRole('button', { name: '作成' }).click();
  await expect(page.locator('.world-selection')).toContainText('最初の地域');
  await expect.poll(/** 地域名がキャンバスに描かれたか調べる。@param なし @returns 描画済みか */ async () => page.evaluate(/** 描画された名称を返す。@param なし @returns 名称一覧 */ () => (window as unknown as { drawnNames: string[] }).drawnNames.includes('最初の地域'))).toBe(true);
  await expect(page.locator('.world-info .inspector-edit wa-button:visible')).toHaveText(['地域を編集', '表示を設定', '地域を削除']);
  await page.locator('[data-world-command=settings]').click();
  const nameSettings = page.getByRole('dialog');
  await nameSettings.getByLabel('名称').fill('変更した地域');
  await nameSettings.getByRole('switch', {name:'名称を常に表示'}).press('Space');
  await selectChoice(nameSettings.getByLabel('文字方向'), '縦書き');
  await nameSettings.getByLabel('フォントサイズ（8〜72）').fill('28');
  await selectChoice(nameSettings.getByLabel('表示位置'), '上');
  await nameSettings.getByLabel('オフセット量').fill('6');
  await nameSettings.getByRole('button', { name: '確定' }).click();
  await page.getByRole('button', { name: '地域を編集', exact: true }).click(); await expect(page.locator('#map-name')).toContainText('変更した地域');
  await selectChoice(page.locator('#north'), 'right'); await page.locator('[data-action=world-back]').click();
  const pending = page.waitForEvent('download'); await page.locator('.world-header [data-world-command=save]').click();
  const saved = await pending, savedPath = await saved.path(); expect(savedPath).not.toBeNull();
  const work = await WorkPackage.open(new Blob([new Uint8Array(await readFile(savedPath!))]));
  const savedManifest = JSON.parse(new TextDecoder().decode((await work.copyFiles()).get('manifest.json'))); expect(savedManifest.fileInfo.format).toEqual({ formatVersion: 15, subsetVersion: 1 });
  expect(work.drawingBase().drawing.cellMeters).toBe(1000);
  expect(work.regions[0].position).toEqual({ X: 3, Y: 3, SX: 0, SY: 0 });
  expect(work.regions).toHaveLength(1); expect((await work.loadRegion(work.regions[0].id)).document.north).toBe('right'); expect((await work.loadRegion(work.regions[0].id)).document.name).toBe('変更した地域');
  expect(work.regions[0]).toMatchObject({ labelGap: 6, showLabel: false, fontSize: 28, labelSide: 'top', writing: 'vertical' });
  await expect(page.locator('.world-name')).toHaveText('保存試験');
  const previousWorld = await page.locator('.world-view').elementHandle(); const chooser = page.waitForEvent('filechooser'); await page.locator('.world-header').getByRole('button', { name: '作品を開く' }).click();
  await (await chooser).setFiles({ name: 'saved.smepkg', mimeType: 'application/x-smepkg', buffer: await readFile(savedPath!) }); await expect.poll(/** 新しいワールドに切り替わるまで待つ。@param なし @returns 旧画面が残るか */ async () => previousWorld!.evaluate(/** 旧画面の接続状態を調べる。@param element 旧画面 @returns 接続中か */ element => element.isConnected)).toBe(false); await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible(); await clickWorld(page, 3, 3);
  await expect(page.locator('.world-selection')).toContainText('変更した地域');
  const point = await worldCell(page, 3, 3); await page.mouse.click(point.x, point.y, { button: 'right' });
  await expect(page.locator('.world-context').getByRole('button', { name: '表示を設定' })).toBeVisible(); await page.locator('.world-context').getByRole('button', { name: '地域を編集' }).click();
  await expect(page.locator('#north')).toHaveValue('right');
  await page.locator('#map-name [data-action=rename]').click();
  await page.getByRole('dialog').getByLabel('名前').fill('地域側で変更'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  await page.locator('[data-action=world-back]').click(); await expect(page.locator('.world-view')).toBeVisible();
  await clickWorld(page, 3, 3); await expect(page.locator('.world-selection')).toContainText('地域側で変更');
  await page.getByRole('button', { name: '地域を削除' }).click(); await page.getByRole('dialog').getByRole('button', { name: '地域を削除' }).click();
  await page.locator('.world-header').getByRole('button', { name: '戻す', exact: true }).click(); await clickWorld(page, 3, 3);
  await expect(page.locator('.world-selection')).toContainText('地域側で変更');
  await page.getByRole('button', { name: '地域を削除' }).click(); await page.getByRole('dialog').getByRole('button', { name: '地域を削除' }).click();
  const deletedDownload = page.waitForEvent('download'); await page.locator('.world-header').getByRole('button', { name: '保存', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '削除して保存' }).click();
  const deletedPath = await (await deletedDownload).path(); expect((await WorkPackage.open(new Blob([new Uint8Array(await readFile(deletedPath!))]))).regions).toHaveLength(0);
  await page.locator('.world-header').getByRole('button', { name: '戻す', exact: true }).click();
  const restoredDownload = page.waitForEvent('download'); await page.locator('.world-header').getByRole('button', { name: '保存', exact: true }).click();
  const restoredPath = await (await restoredDownload).path(); expect((await WorkPackage.open(new Blob([new Uint8Array(await readFile(restoredPath!))]))).regions).toHaveLength(1);
});

test('地域Aの編集保存後も未表示の地域Bと間取りを保持する', /** 複数地域の保存と再読込を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const { region, files } = await sampleWorkFiles(), plan = '10000000-0000-4000-8000-000000000001';
  const regionB = '20000000-0000-4000-8000-000000000002', planB = '10000000-0000-4000-8000-000000000002';
  const encoder = new TextEncoder(), decoder = new TextDecoder(), manifest = JSON.parse(decoder.decode(files.get('manifest.json'))), world = JSON.parse(decoder.decode(files.get('world.json')));
  manifest.regions.push({ regionId: regionB, floorplans: [planB] }); world.drawingData.regionPoints.push({ regionId: regionB, labelGap: 0, position: { anchor: 'center', X: 12, Y: 12, SX: 0, SY: 0 } });
  world.indexes.furnitureNames[planB] = world.indexes.furnitureNames[plan];
  const regionData = JSON.parse(decoder.decode(files.get(`regions/${region}/region.json`))), floor = JSON.parse(decoder.decode(files.get(`regions/${region}/floorplans/${plan}.json`)));
  regionData.mapInfo.name = '地域B'; for (const facility of regionData.drawingData.facilities) if (facility.floorplanId === plan) facility.floorplanId = planB; floor.id = planB;
  files.set('manifest.json', encoder.encode(JSON.stringify(manifest))); files.set('world.json', encoder.encode(JSON.stringify(world)));
  const regionPath = `regions/${regionB}/region.json`, floorPath = `regions/${regionB}/floorplans/${planB}.json`, thumbnailPath = `regions/${regionB}/thumbnail.png`;
  files.set(regionPath, encoder.encode(JSON.stringify(regionData))); files.set(floorPath, encoder.encode(JSON.stringify(floor))); files.set(thumbnailPath, files.get(`regions/${region}/thumbnail.png`)!);
  const prefix = `tiles/regions/${region}/`, target = `tiles/regions/${regionB}/`, copiedTiles: string[] = [];
  for (const [path, bytes] of files) if (path.startsWith(prefix)) {
    const destination = target + path.slice(prefix.length).replace(`floorplans/${plan}/`, `floorplans/${planB}/`);
    files.set(destination, bytes); copiedTiles.push(destination);
  }
  const original = await createPackageZip(files); await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'two-regions.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await original.arrayBuffer()) });
  await clickWorld(page, 8, 12); await expect(page.getByRole('button', { name: '地域を編集', exact: true })).toBeEnabled(); await page.getByRole('button', { name: '地域を編集', exact: true }).click();
  await expect(page.locator('#map-canvas')).toBeVisible(); await page.getByRole('button', { name: '水域', exact: true }).click(); await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 10.125, y: 10.125 }) }); await expect(page.locator('#undo').getByRole('button')).toBeEnabled();
  await page.locator('[data-action=world-back]').click(); const download = page.waitForEvent('download'); await page.locator('.world-header [data-world-command=save]').click();
  const bytes = await readFile((await (await download).path())!), saved = await WorkPackage.open(new Blob([bytes])), savedFiles = await saved.copyFiles();
  for (const path of [regionPath, floorPath, thumbnailPath, ...copiedTiles]) expect(savedFiles.get(path)).toEqual(files.get(path));
  const savedManifest = JSON.parse(decoder.decode(savedFiles.get('manifest.json'))); expect(savedManifest.regions).toContainEqual({ regionId: regionB, floorplans: [planB] });
  expect((await saved.loadRegion(region)).document.paint).not.toEqual((await (await WorkPackage.open(original)).loadRegion(region)).document.paint);
  const previousWorld = await page.locator('.world-header').elementHandle();
  await page.locator('#file').setInputFiles({ name: 'saved.smepkg', mimeType: 'application/x-smepkg', buffer: bytes });
  await page.waitForFunction(/** 前のワールド画面が破棄されたか確認する。@param header 前のヘッダー @returns 破棄されたか */ header => !header.isConnected, previousWorld); await expect(page.locator('#loading-dialog')).toBeHidden();
  await clickWorld(page, 12, 12); await expect(page.getByRole('button', { name: '地域を編集', exact: true })).toBeEnabled(); await page.getByRole('button', { name: '地域を編集', exact: true }).click();
  await expect(page.locator('#map-name')).toContainText('地域B'); const loadedB = await saved.loadRegion(regionB), facility = loadedB.document.facilities.find(/** 間取りのある施設を選ぶ。@param item 施設 @returns 間取りがあるか */ item => !!item.floorplanId)!;
  await selectFacility(page, facility); await enterFloorplan(page); await expect(page.locator('#plan-tools')).toBeVisible();
  await expect(page.locator('#map-name')).toContainText(`${facility.name}`); await expect(page.locator('.level-breadcrumb [slot=trigger], .level-breadcrumb:not(:has(wa-dropdown))')).toHaveText('1階');
  await expect(page.locator('#status')).toBeEmpty();
  await page.locator('[data-action=map-back]').click();
  await expect(page.locator('#map-name [data-action=rename]')).toHaveText('地域B');
  await expect(page.locator('#status')).toBeEmpty();
  await page.locator('[data-action=world-back]').click();
  await clickWorld(page, 8, 12);
  await page.getByRole('button', { name: '地域を編集', exact: true }).click();
  await expect(page.locator('#map-name [data-action=rename]')).toHaveText('形式参照用の地域');
  await expect(page.locator('#status')).toBeEmpty();
});

test('ワールドを保存して開き直す', /** ワールドの地形を保存して復元する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page); await page.getByRole('button', { name: '森林', exact: true }).click(); await clickWorld(page, 2, 2);
  const pending = page.waitForEvent('download'); await page.locator('.world-header').getByRole('button', { name: '保存', exact: true }).click();
  const saved = await pending, path = await saved.path(); expect(path).not.toBeNull();
  const chooser = page.waitForEvent('filechooser'); await page.locator('.world-header').getByRole('button', { name: '作品を開く' }).click();
  await (await chooser).setFiles({ name: 'work.smepkg', mimeType: 'application/x-smepkg', buffer: await readFile(path!) });
  await expect(page.locator('.world-name')).toHaveText('編集テスト');
  await page.getByRole('button', { name: '選択', exact: true }).click(); await clickWorld(page, 2, 2); await expect(page.locator('.world-selection')).toHaveText('森林');
});

test('新規ワールドはルーラーに接して表示し余白へのパンもできる', /** 描画とスクロールおよび先頭セルの操作を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page, 64); const stage = page.locator('.world-stage'), canvas = page.getByLabel('ワールド表示キャンバス');
  await expect.poll(/** 初期のスクロールを調べる。@param なし @returns 座標 */ () => stage.evaluate(/** 左上を取得する。@param node 表示枠 @returns 座標 */ node => [node.scrollLeft, node.scrollTop])).toEqual([480, 480]);
  await expect.poll(/** ルーラー直下の図面を確認する。@param なし @returns 画素 */ () => canvas.evaluate(/** 画素の色を取る。@param node 描画面 @returns RGBA */ node => { const c = node as HTMLCanvasElement, r = c.width / c.clientWidth; return Array.from(c.getContext('2d')!.getImageData(40 * r, 40 * r, 1, 1).data); })).toEqual([255, 254, 249, 255]);
  await page.getByRole('button', { name: '森林', exact: true }).click(); await clickWorld(page, 0, 0); await page.getByRole('button', { name: '選択', exact: true }).click(); await clickWorld(page, 0, 0); await expect(page.locator('.world-selection')).toHaveText('森林');
  await stage.evaluate(/** 余白を表示する。@param node 表示枠 @returns なし */ node => node.scrollTo(0, 0)); await expect.poll(/** 余白へパンできるか調べる。@param なし @returns 座標 */ () => stage.evaluate(/** 左上を取得する。@param node 表示枠 @returns 座標 */ node => [node.scrollLeft, node.scrollTop])).toEqual([0, 0]);
});

test('ワールドは四辺の外へ地域と同じ余白を表示し端のセルを編集できる', /** 余白と描画・クリック座標の一致を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page, 64); const stage = page.locator('.world-stage');
  await stage.evaluate(/** 左上の余白へ移動する。@param node 表示枠 @returns なし */ node => node.scrollTo(0, 0));
  await expect.poll(/** スクロール位置を読む。@param なし @returns 座標 */ () => stage.evaluate(/** 位置を読む。@param node 表示枠 @returns 座標 */ node => [node.scrollLeft, node.scrollTop])).toEqual([0, 0]);
  await page.getByRole('button', { name: '森林', exact: true }).click(); await clickWorld(page, 0, 0);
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
  await page.locator('#file').setInputFiles({ name: 'view.smepkg', mimeType: 'application/x-smepkg', buffer: bytes }); await expect(page.locator('.world-zoom').locator('input')).toHaveValue('125'); await expect.poll(/** 復元されたスクロールを取る。@param なし @returns 座標 */ () => stage.evaluate(/** 左上を取得する。@param node 表示枠 @returns 座標 */ node => ({ left: node.scrollLeft, top: node.scrollTop }))).toEqual(view);
});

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
    view.showWorld(state, /** 試験画面では保存処理をそのまま実行する。@param save 保存処理 @returns 保存結果 */ (save: () => Promise<boolean>) => save());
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
  await page.getByRole('button', { name: '森林', exact: true }).click();
  await dragWorld(page, [2, 2], [18, 2]);
  await expect.poll(/** 終点の描画を確認する。@param なし @returns RGBA */ () => worldPixel(page, 18, 2)).toEqual([145, 197, 143, 255]);
  await expect.poll(/** ブラシが画面へ反映されるまで待つ。@param なし @returns RGBA */ () => worldPixel(page, 2, 2)).toEqual([145, 197, 143, 255]);
  await page.getByRole('button', { name: '選択', exact: true }).click(); await clickWorld(page, 2, 2); await expect(page.locator('.world-selection')).toHaveText('森林');
  await page.getByRole('button', { name: '戻す', exact: true }).click(); await clickWorld(page, 2, 2); await expect(page.locator('.world-selection')).toHaveText('選択されていません');
  await expect.poll(/** 1回で終点まで元に戻る。@param なし @returns RGBA */ () => worldPixel(page, 18, 2)).toEqual([255, 254, 249, 255]);
  await expect.poll(/** Undo後の描画を確認する。@param なし @returns RGBA */ () => worldPixel(page, 2, 2)).toEqual([255, 254, 249, 255]);
  await page.getByRole('button', { name: 'やり直す', exact: true }).click(); await clickWorld(page, 2, 2); await expect(page.locator('.world-selection')).toHaveText('森林');
  await expect.poll(/** 1回で終点まで再適用される。@param なし @returns RGBA */ () => worldPixel(page, 18, 2)).toEqual([145, 197, 143, 255]);
  await page.getByRole('button', { name: '計測', exact: true }).click(); await dragWorld(page, [2, 4], [5, 8]); await expect(page.locator('.world-status')).toHaveText('距離：5 セル / 10 km'); await expect(page.locator('.world-selection-distance')).toHaveText('5 セル / 10 km');
  await page.screenshot({ path: pngPath('world-measurement.png') });
  await page.getByLabel('ワールド表示キャンバス').press('Escape');
  await expect(page.locator('[data-world-tool=measure]')).toHaveClass(/active/);
  await expect(page.locator('.world-selection-distance')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-world-tool=select]')).toHaveClass(/active/); await expect(page.locator('[data-world-tool=measure]')).not.toHaveClass(/active/);
  await expect(page.locator('.world-selection')).toHaveText('選択されていません'); await expect(page.locator('.world-status')).toHaveText('計測を解除しました。');
  await page.getByRole('button', { name: '名称範囲', exact: true }).click(); await clickWorld(page, 2, 10);
  await expect(page.locator('.world-status')).toBeEmpty();
  await page.getByRole('dialog').getByLabel('名称', { exact: true }).fill('北の国'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await dragWorld(page, [2.5, 10.5], [6, 12]);
  await page.getByRole('button', { name: '選択', exact: true }).click(); await dragWorld(page, [3, 11], [5, 12]); await expect(page.locator('.world-selection')).toHaveText('名称範囲：北の国');
  await clickWorld(page, 2, 10); await expect(page.locator('.world-selection')).toHaveText('選択されていません');
  await clickWorld(page, 5, 12); await expect(page.locator('.world-selection')).toHaveText('名称範囲：北の国');
  await page.locator('.world-header').getByRole('button', { name: '編集', exact: true }).click(); await page.getByRole('menuitem', { name: '左に列を追加', exact: true }).click(); await page.getByRole('dialog').getByLabel('追加数').fill('2'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  await expect(page.locator('.world-dimensions')).toContainText('258 × 256'); await clickWorld(page, 4, 2); await expect(page.locator('.world-selection')).toHaveText('森林');
  await page.locator('.world-stage').evaluate(/** 描画と選択のスクロール追従を検証する。@param stage 表示枠 @returns なし */ stage => { stage.scrollLeft = 32; stage.scrollTop = 16; });
  await clickWorld(page, 4, 2); await expect(page.locator('.world-selection')).toHaveText('森林');
  await page.getByRole('button', { name: '消しゴム', exact: true }).click();
  const eraseTerrain = page.locator('.world-erase-targets').getByRole('switch', { name: '地形', exact: true });
  await expect(eraseTerrain).toBeChecked();
  await eraseTerrain.press('Space'); await clickWorld(page, 4, 2);
  await expect.poll(/** 消去対象外の地形を確認する。@param なし @returns RGBA */ () => worldPixel(page, 4, 2)).toEqual([145, 197, 143, 255]);
  await eraseTerrain.press('Space'); await clickWorld(page, 4, 2);
  await page.getByRole('button', { name: '選択', exact: true }).click(); await clickWorld(page, 4, 2); await expect(page.locator('.world-selection')).toHaveText('選択されていません');
  await selectChoice(page.locator('.world-view').getByLabel('北の向き', { exact: true }), 'right'); await expect(page.locator('.world-view').getByLabel('北の向き', { exact: true })).toHaveValue('right');
  await page.getByRole('button', { name: '全体表示', exact: true }).click(); await expect(page.locator('.world-zoom').locator('input')).not.toHaveValue('100');
});

test('ワールドの名称範囲を共通設定で編集し保存して戻す', /** 表示設定・文字移動・ブラシ編集と保存を検証する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page); await page.getByRole('button', { name: '名称範囲', exact: true }).click(); await clickWorld(page, 3, 3);
  let dialog = page.getByRole('dialog'); await dialog.getByLabel('名称', { exact: true }).fill('北方'); await dialog.getByLabel('補足', { exact: true }).fill('山地');
  await selectChoice(dialog.getByLabel('文字方向'), '縦書き'); await dialog.getByRole('switch', { name: '半透明', exact: true }).press('Space'); await dialog.getByLabel('フォントサイズ（8〜72）').fill('24'); await dialog.getByRole('button', { name: '確定' }).click();
  await dragWorld(page, [3.5, 3.5], [6, 6]);
  await expect(page.locator('.world-selection')).toContainText('名称範囲：北方（山地）');
  await page.locator('[data-world-command=settings]').click(); dialog = page.getByRole('dialog'); await expect(dialog.getByRole('switch', { name: '半透明', exact: true })).toBeChecked(); await expect(dialog.getByLabel('文字方向', { exact: true })).toHaveValue('縦書き'); await dialog.getByRole('button', { name: 'キャンセル' }).click();
  const from = await worldCell(page, 4, 4), to = await worldCell(page, 5.25, 4); await page.keyboard.down('Meta'); await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 4 }); await page.mouse.up(); await page.keyboard.up('Meta');
  let pending = page.waitForEvent('download'); await page.locator('.world-header').getByRole('button', { name: '保存', exact: true }).click(); let path = await (await pending).path();
  let work = await WorkPackage.open(new Blob([new Uint8Array(await readFile(path!))])), label = work.drawingBase().drawing.labels[0];
  expect(label).toMatchObject({ name: '北方', subtitle: '山地', writing: 'vertical', translucent: true, fontSize: 24, label: { X: 4, Y: 3, SX: .75, SY: .5 } }); expect(label.cells).toHaveLength(16);
  await page.getByRole('button', { name: '形状を変更' }).click(); await clickWorld(page, 7, 5); await page.getByRole('button', { name: '形状を確定' }).click();
  pending = page.waitForEvent('download'); await page.locator('.world-header').getByRole('button', { name: '保存', exact: true }).click(); path = await (await pending).path(); work = await WorkPackage.open(new Blob([new Uint8Array(await readFile(path!))])); label = work.drawingBase().drawing.labels[0]; expect(label.cells).toContain('7,5');
  await page.locator('.world-header').getByRole('button', { name: '戻す', exact: true }).click(); pending = page.waitForEvent('download'); await page.locator('.world-header').getByRole('button', { name: '保存', exact: true }).click(); path = await (await pending).path(); work = await WorkPackage.open(new Blob([new Uint8Array(await readFile(path!))])); expect(work.drawingBase().drawing.labels[0].cells).not.toContain('7,5');
  await clickWorld(page, 4, 4); const anchor = await worldCell(page, 7, 7), end = await worldCell(page, 8, 8); await page.mouse.move(anchor.x - 8, anchor.y - 8); await page.mouse.down(); await page.mouse.move(end.x, end.y, { steps: 4 }); await page.mouse.up();
  pending = page.waitForEvent('download'); await page.locator('.world-header').getByRole('button', { name: '保存', exact: true }).click(); path = await (await pending).path(); work = await WorkPackage.open(new Blob([new Uint8Array(await readFile(path!))])); expect(work.drawingBase().drawing.labels[0].cells).toHaveLength(36);
  await page.getByRole('button', { name: '形状を変更' }).click();
  await page.getByRole('group', { name: '形状変更パレット' }).getByRole('button', { name: '消しゴム', exact: true }).click(); await clickWorld(page, 8, 8); await page.getByRole('button', { name: '形状を確定' }).click();
  pending = page.waitForEvent('download'); await page.locator('.world-header').getByRole('button', { name: '保存', exact: true }).click(); path = await (await pending).path(); work = await WorkPackage.open(new Blob([new Uint8Array(await readFile(path!))])); expect(work.drawingBase().drawing.labels[0].cells).not.toContain('8,8'); expect(work.drawingBase().drawing.labels[0].cells).toHaveLength(35);
});

test('2049セルへの拡張は初回のみ明示承認を要求する', /** 承認取消・上限・Undo後の承認を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page, 2048);
  await page.locator('.world-header').getByRole('button', { name: '編集', exact: true }).click(); await page.getByRole('menuitem', { name: '右に列を追加', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  await expect(page.getByRole('dialog').getByRole('heading')).toHaveText('広域ワールドへの拡張'); await page.getByRole('dialog').getByRole('button', { name: '拡張', exact: true }).click();
  await expect(page.locator('.world-dimensions')).toContainText('2048 ×');
  await page.locator('.world-header').getByRole('button', { name: '編集', exact: true }).click(); await page.getByRole('menuitem', { name: '右に列を追加', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  await page.getByRole('dialog').getByRole('switch').press('Space'); await page.getByRole('dialog').getByRole('button', { name: '拡張', exact: true }).click();
  await expect(page.locator('.world-dimensions')).toContainText('2049 ×'); await page.getByRole('button', { name: '戻す', exact: true }).click();
  await page.locator('.world-header').getByRole('button', { name: '編集', exact: true }).click(); await page.getByRole('menuitem', { name: '右に列を追加', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0); await expect(page.locator('.world-dimensions')).toContainText('2049 ×');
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
  await worldBrushMode(page, '森林', '直線'); await clickWorld(page, 2, 2); await clickWorld(page, 8, 2);
  await expect.poll(/** 直線の途中セルの描画を待つ。@param なし @returns RGBA */ () => worldPixel(page, 5, 2)).toEqual([145, 197, 143, 255]);
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  await expect.poll(/** 一操作のUndoで線が消えるか確認する。@param なし @returns RGBA */ () => worldPixel(page, 5, 2)).toEqual([255, 254, 249, 255]);
  await clickWorld(page, 2, 4); await page.getByLabel('ワールド表示キャンバス').press('Escape');
  await expect.poll(/** 取消で塗りが残らないか確認する。@param なし @returns RGBA */ () => worldPixel(page, 2, 4)).toEqual([255, 254, 249, 255]);
  await worldBrushMode(page, '森林', 'ペン曲線');
  await clickWorld(page, 2, 8); await clickWorld(page, 6, 8); await clickWorld(page, 6, 12); await clickWorld(page, 2, 12); await clickWorld(page, 2, 8);
  await expect(page.locator('.world-pen-actions .pen-controls')).toContainText('閉じたパス');
  await selectChoice(page.getByLabel('閉じたパスの描画', { exact: true }), 'fill'); await page.locator('.world-pen-actions').getByRole('button', { name: '確定', exact: true }).click();
  await expect.poll(/** ペンの内部を含む確定を確認する。@param なし @returns RGBA */ () => worldPixel(page, 4, 10)).toEqual([145, 197, 143, 255]);
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  await expect.poll(/** ペン全体のUndoを確認する。@param なし @returns RGBA */ () => worldPixel(page, 4, 10)).toEqual([255, 254, 249, 255]);
  await worldBrushMode(page, '森林', 'フリー');
  await dragWorld(page, [12, 6], [18, 6]); await dragWorld(page, [18, 6], [18, 12]); await dragWorld(page, [18, 12], [12, 12]); await dragWorld(page, [12, 12], [12, 6]);
  await worldBrushMode(page, '草', '塗りつぶし'); await clickWorld(page, 15, 9);
  await expect.poll(/** 閉じた内側の塗りを確認する。@param なし @returns RGBA */ () => worldPixel(page, 15, 9)).toEqual([210, 230, 157, 255]);
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  await expect.poll(/** 境界を残して内部の塗りだけ戻す。@param なし @returns RGBA */ () => worldPixel(page, 15, 9)).toEqual([255, 254, 249, 255]);
  await clickWorld(page, 1, 20);
  await expect.poll(/** 端まで塗る。@param なし @returns RGBA */ () => worldPixel(page, 0, 0)).toEqual([210, 230, 157, 255]);
  await worldBrushMode(page, '森林', '塗りつぶし');
  await clickWorld(page, 1, 20);
  await expect.poll(/** 連続した草だけを塗り替える。@param なし @returns RGBA */ () => worldPixel(page, 0, 0)).toEqual([145, 197, 143, 255]);
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  await expect.poll(/** 草に戻る。@param なし @returns RGBA */ () => worldPixel(page, 0, 0)).toEqual([210, 230, 157, 255]);
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  await expect.poll(/** 外側の塗りだけ戻す。@param なし @returns RGBA */ () => worldPixel(page, 0, 0)).toEqual([255, 254, 249, 255]);
  await page.getByRole('button', { name: '名称範囲', exact: true }).click();
  const inside = await worldCell(page, 15, 9);
  await page.mouse.move(inside.x, inside.y);
  /** 通常の1セル候補の隣の色を読む。@param なし @returns 隣の画素 */
  const adjacent = () => worldPixel(page, 16, 9);
  const blank = await adjacent();
  await page.keyboard.down('Shift');
  await expect.poll(adjacent).not.toEqual(blank);
  await page.keyboard.up('Shift');
  await expect.poll(adjacent).toEqual(blank);
  await page.keyboard.down('Shift');
  await page.mouse.click(inside.x, inside.y);
  await page.keyboard.up('Shift');
  const rangeDialog = page.getByRole('dialog');
  await rangeDialog.getByLabel('名称', { exact: true }).fill('囲まれた範囲');
  await rangeDialog.getByRole('button', { name: '確定', exact: true }).click();
  const pending = page.waitForEvent('download');
  await page.locator('.world-header [data-world-command=save]').click();
  const bytes = await readFile((await (await pending).path())!);
  const { drawing } = (await WorkPackage.open(new Blob([new Uint8Array(bytes)]))).drawingBase();
  expect(drawing.labels[0].cells).toHaveLength(25);
  expect(drawing.labels[0].cells).toContain('16,9');
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  await page.locator('.world-header').getByRole('button', { name: '新規作成' }).click(); await page.getByRole('dialog').getByRole('button', { name: '保存せず作成' }).click();
  await page.getByRole('dialog').getByLabel('作品名').fill('次のワールド'); await page.getByRole('dialog').getByRole('button', { name: '作成' }).click();
  await worldBrushMode(page, '森林', '直線'); await clickWorld(page, 2, 2); await clickWorld(page, 4, 2);
  await expect.poll(/** 再作成後も以前のイベントに妨げられず塗れるか確認する。@param なし @returns RGBA */ () => worldPixel(page, 3, 2)).toEqual([145, 197, 143, 255]);
});

test('計測のEscapeはドラッグを取り消し、未計測から選択に戻る', /** ブラシからの計測とドラッグ途中の取消を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page); await page.getByRole('button', { name: '森林', exact: true }).click(); await page.getByRole('button', { name: '計測', exact: true }).click();
  const start = await worldCell(page, 2, 4), end = await worldCell(page, 5, 8);
  await page.mouse.move(start.x, start.y); await page.mouse.down(); await page.mouse.move(end.x, end.y, { steps: 5 }); await expect(page.locator('.world-selection-distance')).toHaveText('5 セル / 10 km');
  await page.keyboard.press('Escape'); await page.mouse.up();
  await expect(page.locator('[data-world-tool=measure]')).toHaveClass(/active/);
  await expect(page.locator('.world-selection-distance')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-world-tool=select]')).toHaveClass(/active/);
  await expect(page.locator('.world-brush-controls')).toBeHidden();
});

/** 地域名と目印名の上を通る水平なルートを下書きする。@param page ブラウザ画面 @returns 完了 */
async function draftAcrossNames(page: Page): Promise<void> {
  await beginWorld(page);
  const tools = page.locator('.world-tools'), dialog = page.getByRole('dialog');
  const confirm = dialog.getByRole('button', { name: '確定', exact: true });
  await tools.locator('[data-world-tool=region]').click(); await clickWorld(page, 4, 8);
  await dialog.getByLabel('地域名').fill('城下町の港'); await dialog.getByRole('button', { name: '作成', exact: true }).click();
  await tools.locator('[data-world-tool=landmark]').click(); await clickWorld(page, 18, 8);
  await dialog.getByLabel('名称', { exact: true }).fill('対岸の灯台');
  await selectChoice(dialog.getByLabel('表示位置'), '左'); await confirm.click();
  await tools.locator('[data-world-tool=set-route]').click();
  await clickWorld(page, 4, 8); await clickWorld(page, 18, 8);
}

test('ルート設定中だけ地域名と目印名を薄くし、ルートと制御点を手前に描く', /** ツール切替時の文字の濃さと描画順を照合する。@param page ブラウザ画面 @returns 完了 */ async ({ page }) => {
  await draftAcrossNames(page);
  await clickWorld(page, 6, 8); await clickWorld(page, 16, 8);
  await page.locator('.world-pen-actions').getByRole('button', { name: '確定', exact: true }).click();
  const canvas = page.getByLabel('ワールド表示キャンバス'), tools = page.locator('.world-tools');
  await canvas.evaluate(/** 名称と確定済みルートの描画を記録する。@param node ワールドのキャンバス @returns なし */ (node: HTMLCanvasElement) => {
    const ctx = node.getContext('2d')!, fillText = ctx.fillText.bind(ctx), stroke = ctx.stroke.bind(ctx);
    const draws: string[] = [];
    /** 最新の描画順だけを残す。@param part 名称またはルート @returns なし */
    function record(part: string): void {
      draws.push(part + ':' + ctx.globalAlpha.toFixed(2));
      node.dataset.draws = draws.slice(-7).join(',');
    }
    ctx.fillText = /** 地域名と目印名の不透明度を記録する。@param args 描画引数 @returns なし */ (...args) => {
      if (args[0] === '城下町の港' || args[0] === '対岸の灯台') record(args[0]);
      fillText(...args);
    };
    ctx.stroke = /** 非選択の設定線とその頂点を記録する。@param path 描画パス @returns なし */ (path?: Path2D) => {
      if (ctx.strokeStyle === '#b74518') record('ルート');
      if (path) stroke(path); else stroke();
    };
  });
  const names = '対岸の灯台:1.00,城下町の港:1.00', line = 'ルート:1.00', withPoints = Array(5).fill(line).join(',');
  await tools.locator('[data-world-tool=select]').click();
  await expect(canvas).toHaveAttribute('data-draws', new RegExp(line + ',' + names + '$'));
  await tools.locator('[data-world-tool=set-route]').click();
  await expect(canvas).toHaveAttribute('data-draws', '対岸の灯台:0.35,城下町の港:0.35,' + withPoints);
  await canvas.screenshot({ path: pngPath('world-route-foreground.png') });
  await tools.locator('[data-world-tool=route]').click();
  await expect(canvas).toHaveAttribute('data-draws', withPoints + ',' + names);
});

test('選択ツールでルートに重なる地域名と目印名を選べる', /** 名称の表示位置とルートの選択優先順を確認する。@param page ブラウザ画面 @returns 完了 */ async ({ page }) => {
  await draftAcrossNames(page);
  const tools = page.locator('.world-tools'), dialog = page.getByRole('dialog'), info = page.locator('.world-selection');
  const confirm = dialog.getByRole('button', { name: '確定', exact: true });
  await page.locator('.world-pen-actions').getByRole('button', { name: '確定', exact: true }).click();
  await tools.locator('[data-world-tool=select]').click();
  await clickWorld(page, 11, 8); await expect(info).toContainText('100%');
  await clickWorld(page, 6, 8); await expect(info).toContainText('地域：城下町の港');
  await clickWorld(page, 11, 8); await expect(info).toContainText('100%');
  await clickWorld(page, 16, 8); await expect(info).toContainText('目印：対岸の灯台');
  await page.locator('.world-info [data-world-command=settings]').click();
  await selectChoice(dialog.getByLabel('表示位置'), '下');
  await selectChoice(dialog.getByLabel('文字方向'), '縦書き');
  await dialog.getByLabel('オフセット量').fill('6'); await confirm.click();
  await clickWorld(page, 16, 8); await expect(info).toContainText('100%');
  await clickWorld(page, 18, 10); await expect(info).toContainText('目印：対岸の灯台');
  await page.locator('.world-info [data-world-command=settings]').click();
  await dialog.getByRole('switch', { name: '名称を常に表示' }).press('Space'); await confirm.click();
  await clickWorld(page, 18, 10); await expect(info).toHaveText('選択されていません');
  await dragWorld(page, [4, 8], [4, 11]);
  await dragWorld(page, [18, 8], [18, 12]);
  const pending = page.waitForEvent('download');
  await page.locator('.world-header [data-world-command=save]').click();
  const saved = await WorkPackage.open(new Blob([new Uint8Array(await readFile((await (await pending).path())!))]));
  const state = saved.drawingBase();
  expect(state.drawing.routes![0].points).toEqual([
    { x: 4.5, y: 11.5, regionId: state.regions[0].id },
    { x: 18.5, y: 12.5, landmarkId: state.landmarks[0].id }
  ]);
});

test('目印の配置・名称補足・ワールド色・移動・拡張・削除Undo', /** 地域を作らずに目印を操作する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await page.addInitScript(/** 描画した文字を記録する。@param なし @returns なし */ () => {
    const draw = CanvasRenderingContext2D.prototype.fillText, rendered: string[] = []; (window as unknown as { landmarkText: string[] }).landmarkText = rendered;
    CanvasRenderingContext2D.prototype.fillText = /** 描画文字を記録し元の描画を行う。@param text 文字列 @param x 横位置 @param y 縦位置 @param maxWidth 最大幅 @returns なし */ function (text: string, x: number, y: number, maxWidth?: number): void { rendered.push(text); if (maxWidth === undefined) draw.call(this, text, x, y); else draw.call(this, text, x, y, maxWidth); };
  });
  /** 色の選択画面で現在の色を確かめる。@param name 適用済みの色名 @returns 完了 */
  async function expectSelectedColor(name: string): Promise<void> {
    await page.getByRole('button', { name: '色を選択', exact: true }).click();
    const picker = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: '色を選択', exact: true }) });
    await expect(picker.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await picker.getByRole('button', { name: 'キャンセル', exact: true }).click();
  }
  await beginWorld(page); await page.getByRole('button', { name: 'カラーパレット', exact: true }).click();
  let palette = page.getByRole('dialog');
  await expect(palette.getByRole('heading')).toHaveText('カラーパレット');
  await expect(palette.getByRole('button', { name: '編集', exact: true })).toBeDisabled();
  await expect(palette.locator('wa-input, input[type=color]')).toHaveCount(0);
  await palette.getByRole('button', { name: '追加する', exact: true }).click(); await palette.getByRole('textbox', { name: '名称' }).fill('関所色'); await palette.locator('[name=color]').fill('#c74635'); await palette.getByRole('button', { name: '確定', exact: true }).click();
  await page.locator('.extension-panel-rail [data-panel=palette]').click();
  await page.getByRole('button', { name: '目印', exact: true }).click(); await expect(page.locator('.world-brush-controls')).toBeHidden(); await clickWorld(page, 5, 5);
  let settings = page.getByRole('dialog'); await settings.getByLabel('名称', { exact: true }).fill('関所'); await settings.getByLabel('補足', { exact: true }).fill('国境の検問'); await settings.getByRole('button', { name: '関所色', exact: true }).click(); await settings.getByRole('button', { name: '確定', exact: true }).click();
  await expect(page.locator('.world-selection')).toHaveText('目印：関所（国境の検問）'); await expectSelectedColor('関所色');
  await expect.poll(/** 目印名が描画されるか調べる。@param なし @returns 描画済みか */ async () => page.evaluate(/** 記録された文字を確認する。@param なし @returns 名称の有無 */ () => (window as unknown as { landmarkText: string[] }).landmarkText.includes('関所'))).toBe(true);
  expect(await page.evaluate(/** 補足が描画されたか確認する。@param なし @returns 補足の有無 */ () => (window as unknown as { landmarkText: string[] }).landmarkText.includes('国境の検問'))).toBe(false);
  await page.screenshot({ path: pngPath('world-landmark.png') });
  await page.getByRole('button', { name: '選択', exact: true }).click(); await dragWorld(page, [5, 5], [7, 6]);
  await clickWorld(page, 5, 5); await expect(page.locator('.world-selection')).toHaveText('選択されていません'); await clickWorld(page, 7, 6); await expect(page.locator('.world-selection')).toContainText('目印：関所');
  await expect(page.locator('.world-info .inspector-edit wa-button:visible')).toHaveText(['表示を設定', '色を選択', '目印を削除']);
  await page.getByRole('button', { name: '表示を設定', exact: true }).click(); settings = page.getByRole('dialog'); await expect(settings.getByLabel('補足', { exact: true })).toHaveValue('国境の検問'); await settings.getByLabel('補足', { exact: true }).fill('北門'); await settings.getByRole('button', { name: '確定', exact: true }).click(); await expect(page.locator('.world-selection')).toContainText('北門');
  await page.locator('.world-header').getByRole('button', { name: '編集', exact: true }).click(); await page.getByRole('menuitem', { name: '左に列を追加', exact: true }).click(); await page.getByRole('dialog').getByLabel('追加数').fill('2'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await clickWorld(page, 7, 6); await expect(page.locator('.world-selection')).toHaveText('選択されていません'); await clickWorld(page, 9, 6); await expect(page.locator('.world-selection')).toContainText('目印：関所');
  await page.getByRole('button', { name: '目印を削除', exact: true }).click(); await clickWorld(page, 9, 6); await expect(page.locator('.world-selection')).toHaveText('選択されていません'); await page.getByRole('button', { name: '戻す', exact: true }).click(); await clickWorld(page, 9, 6); await expect(page.locator('.world-selection')).toContainText('目印：関所');
  await page.getByRole('button', { name: 'カラーパレット', exact: true }).click(); palette = page.getByRole('dialog'); await palette.getByRole('button', { name: '関所色', exact: true }).click(); await palette.getByRole('button', { name: '編集', exact: true }).click(); await palette.getByRole('textbox', { name: '名称' }).fill('赤色'); await palette.getByRole('button', { name: '確定', exact: true }).click(); await expect(page.locator('.world-selection')).toHaveText('目印：関所（北門）'); await expectSelectedColor('赤色');
  await palette.getByRole('button', { name: '赤色を削除', exact: true }).click();
  const confirmation = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: '使用中の色を削除', exact: true }) });
  await expect(confirmation).toContainText('目印：関所'); await confirmation.getByRole('button', { name: '削除', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click(); await expectSelectedColor('標準色');
  await page.getByRole('button', { name: '戻す', exact: true }).click(); await clickWorld(page, 9, 6); await expectSelectedColor('赤色');
  await expect(palette.locator('.palette-row').last().locator('.fixture-preset-name')).toHaveText('赤色');
  await page.locator('.extension-panel-rail [data-panel=palette]').click();
  await page.locator('[data-world-command=settings]').click(); await page.getByRole('dialog').getByRole('switch', {name:'名称を常に表示'}).press('Space'); await selectChoice(page.getByRole('dialog').getByLabel('表示位置'), '左'); await page.getByRole('dialog').getByLabel('オフセット量').fill('4'); await selectChoice(page.getByRole('dialog').getByLabel('文字方向'), '縦書き'); await page.getByRole('dialog').getByLabel('フォントサイズ（8〜72）').fill('24'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  const pending = page.waitForEvent('download'); await page.locator('.world-header').getByRole('button', { name: '保存', exact: true }).click();
  const savedPath = await (await pending).path(), saved = await WorkPackage.open(new Blob([new Uint8Array(await readFile(savedPath!))]));
  expect(saved.landmarks[0]).toMatchObject({ labelGap: 4, showLabel:false, name: '関所', subtitle: '北門', fontSize: 24, labelSide: 'left', writing: 'vertical' });
});

test('ワールドの1セル配置・空形状の拒否・地形の矩形ブラシを確認する', /** 配置と図面の確定・取消を検証する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page);
  const canvas = page.getByLabel('ワールド表示キャンバス');
  const at = await worldCell(page, 14, 9);
  const blank = await worldPixel(page, 14, 9);
  await page.getByRole('button', { name: '名称範囲', exact: true }).click();
  await page.mouse.move(at.x, at.y);
  await expect.poll(/** 仮配置の描画を待つ。@param なし @returns 仮配置中央の画素 */ () => worldPixel(page, 14, 9)).not.toEqual(blank);
  expect(await worldPixel(page, 15, 9)).toEqual(blank);
  await page.mouse.click(at.x, at.y);
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('名称', { exact: true }).fill('単セル');
  await dialog.getByRole('button', { name: '確定', exact: true }).click();
  await expect(page.locator('.world-selection')).toContainText('名称範囲：単セル');
  await page.getByRole('button', { name: '形状を変更', exact: true }).click();
  const palette = page.getByRole('group', { name: '形状変更パレット' });
  await palette.getByRole('button', { name: '消しゴム', exact: true }).click();
  await clickWorld(page, 14, 9);
  await page.getByRole('button', { name: '形状を確定', exact: true }).click();
  await expect(page.locator('.world-status')).toContainText('形状を空にはできません');
  await expect(palette).toBeVisible();
  await page.getByRole('button', { name: '形状編集をキャンセル', exact: true }).click();

  const forest = page.getByRole('button', { name: '森林', exact: true });
  await forest.press('ArrowDown');
  await page.getByRole('menuitemradio', { name: '矩形', exact: true }).click();
  await expect(canvas).toHaveAttribute('data-brush-mode', 'rectangle');
  await dragWorld(page, [17, 10], [19, 12]);
  const pending = page.waitForEvent('download');
  await page.locator('.world-header [data-world-command=save]').click();
  const bytes = await readFile((await (await pending).path())!);
  const { drawing } = (await WorkPackage.open(new Blob([new Uint8Array(bytes)]))).drawingBase();
  expect(drawing.labels[0].cells).toEqual(['14,9']);
  expect(Object.keys(drawing.paint)).toHaveLength(9);
  expect(drawing.paint['18,11']).toBe('forest');
});

test('接続目印の移動による別ルートとの交差を許し、削除後も端点を残す', /** 接続先不一致での復元と交差後に目印を外した保存結果を確認する。@param page 画面 @returns 完了 */ async ({page})=>{
  await draftAcrossNames(page);
  const confirm=page.locator('.world-pen-actions').getByRole('button',{name:'確定',exact:true});
  await confirm.click();
  await clickWorld(page,10,10);await clickWorld(page,10,14);await confirm.click();
  await page.locator('.world-tools [data-world-tool=select]').click();
  await dragWorld(page,[18,8],[10,10]);
  await expect(page.locator('.world-status')).toContainText('共有頂点の接続先');
  await dragWorld(page,[18,8],[18,16]);
  await clickWorld(page,18,16);
  await page.getByRole('button',{name:'目印を削除',exact:true}).click();
  const pending=page.waitForEvent('download');
  await page.locator('.world-header [data-world-command=save]').click();
  const saved=await WorkPackage.open(new Blob([new Uint8Array(await readFile((await (await pending).path())!))]));
  const state=saved.drawingBase();
  expect(state.landmarks).toHaveLength(0);
  expect(state.drawing.routes).toHaveLength(2);
  expect(state.drawing.routes![0].points).toEqual([{x:4.5,y:8.5,regionId:state.regions[0].id},{x:18.5,y:16.5}]);
});

test('1kmの交点にルートを接続し地域と目印の移動後も交点を維持する', /** 交点の選択、移動、履歴と保存後の接続先を調べる。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { region, files } = await sampleWorkFiles();
  const world = JSON.parse(new TextDecoder().decode(files.get('world.json')));
  world.worldInfo.cellKilometers = 1;
  const { regionPoints, landmarks } = world.drawingData;
  regionPoints[0].position = { X: 4, Y: 4, SX: 0, SY: 0, anchor: 'corner' };
  landmarks[0].position = { X: 12, Y: 4, SX: 0, SY: 0, anchor: 'corner' };
  world.drawingData.routes = [];
  files.set('world.json', new TextEncoder().encode(JSON.stringify(world)));
  const buffer = Buffer.from(await (await createPackageZip(files)).arrayBuffer());
  await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'corners.smepkg', mimeType: 'application/x-smepkg', buffer });
  const tools = page.locator('.world-tools');
  await tools.locator('[data-world-tool=set-route]').click();
  await clickWorld(page, 3.5, 3.5); await clickWorld(page, 11.5, 3.5);
  await page.locator('.world-pen-actions').getByRole('button', { name: '確定', exact: true }).click();
  await tools.locator('[data-world-tool=route]').click();
  await clickWorld(page, 3.5, 3.5); await clickWorld(page, 11.5, 3.5);
  await page.keyboard.press('Enter');
  await expect(page.locator('.world-selection')).toContainText('行程 8km');
  await expect(page.locator('.world-selection')).toContainText('標準：約2時間');
  await page.getByRole('button', { name: '計測', exact: true }).click();
  await dragWorld(page, [2, 4], [5, 8]);
  await expect(page.locator('.world-selection-distance')).toHaveText('5 セル / 5 km');
  await tools.locator('[data-world-tool=select]').click();
  await dragWorld(page, [3.5, 3.5], [3.5, 7.5]);
  await dragWorld(page, [11.5, 3.5], [11.5, 7.5]);
  const header = page.locator('.world-header');
  await header.getByRole('button', { name: '戻す', exact: true }).click();
  await header.getByRole('button', { name: 'やり直す', exact: true }).click();
  const pending = page.waitForEvent('download');
  await header.locator('[data-world-command=save]').click();
  const saved = await WorkPackage.open(new Blob([new Uint8Array(await readFile(await (await pending).path()))]));
  const state = saved.drawingBase();
  expect(state.regions[0].position).toMatchObject({ X: 4, Y: 8, anchor: 'corner' });
  expect(state.landmarks[0].position).toMatchObject({ X: 12, Y: 8, anchor: 'corner' });
  expect(state.drawing.routes![0].points).toEqual([{ x: 4, y: 8, regionId: region }, { x: 12, y: 8, landmarkId: landmarks[0].id }]);
});

/** 交点の地域と中央の目印を含む作品を開く。@param page 画面 @param overlap 地域の移動先に同じルートの頂点を置くか @returns 接続先IDと元のコメント更新日時 */
async function openSnapWorld(page: Page, overlap: boolean) {
  const { region, files } = await sampleWorkFiles();
  const world = JSON.parse(new TextDecoder().decode(files.get('world.json')));
  const comments = JSON.parse(new TextDecoder().decode(files.get('comments.json')));
  world.worldInfo.cellKilometers = 1;
  const { regionPoints, landmarks } = world.drawingData;
  regionPoints[0].position = { X: 4, Y: 4, SX: 0, SY: 0, anchor: 'corner' };
  landmarks[0].position = { X: 12, Y: 4, SX: 0, SY: 0, anchor: 'center' };
  const line = { travelModeId: 'walk', speedPercent: 100 };
  const end = overlap ? { x: 4.5, y: 4.5 } : { x: 12.5, y: 4.5 };
  world.drawingData.routes = [{ ...line, id: crypto.randomUUID(), points: [{ x: 4, y: 4, regionId: region }, end] }];
  if (!overlap) world.drawingData.routes.push({ ...line, id: crypto.randomUUID(), points: [end, { x: 16, y: 8 }] });
  files.set('world.json', new TextEncoder().encode(JSON.stringify(world)));
  const buffer = Buffer.from(await (await createPackageZip(files)).arrayBuffer());
  await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'snap.smepkg', mimeType: 'application/x-smepkg', buffer });
  await page.locator('.world-tools [data-world-tool=select]').click();
  return { region, landmark: landmarks[0].id, updatedTimestamp: comments.comments[0].updatedTimestamp };
}

test('配置済みのスナップ位置を双方向に変更し所属セルとルート接続を保存する', /** 地域・目印・コメントの切り替えと履歴、未接続の共有点の追従も確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { region, landmark, updatedTimestamp } = await openSnapWorld(page, false);
  const header = page.locator('.world-header');
  await dragWorld(page, [3.5, 3.5], [4, 4]);
  await header.locator('[data-world-command=undo]').click();
  await clickWorld(page, 3.5, 3.5);
  await expect(page.locator('.world-selection')).toContainText('地域');
  await header.locator('[data-world-command=redo]').click();
  await dragWorld(page, [12, 4], [11.5, 3.5]);
  await dragWorld(page, [8, 12], [7.5, 11.5]);
  await expect(page.locator('.world-selection')).toContainText('地域を訪れる。');
  const pending = page.waitForEvent('download');
  await header.locator('[data-world-command=save]').click();
  const saved = await WorkPackage.open(new Blob([new Uint8Array(await readFile(await (await pending).path()))]));
  const state = saved.drawingBase();
  expect(state.regions[0].position).toEqual({ X: 4, Y: 4, SX: 0, SY: 0 });
  expect(state.landmarks[0].position).toMatchObject({ X: 12, Y: 4, anchor: 'corner' });
  expect(state.commentData.comments[0]).toMatchObject({ position: { X: 8, Y: 12, anchor: 'corner' }, updatedTimestamp });
  const shared = { x: 12, y: 4, landmarkId: landmark };
  expect(state.drawing.routes![0].points).toEqual([{ x: 4.5, y: 4.5, regionId: region }, shared]);
  expect(state.drawing.routes![1].points).toEqual([shared, { x: 16, y: 8 }]);
});

test('スナップ位置の変更でルートの点が重なる場合は変更も履歴も残さない', /** 無効な移動を拒否し表示と選択を復元する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await openSnapWorld(page, true);
  await dragWorld(page, [3.5, 3.5], [4, 4]);
  await expect(page.locator('.world-status')).toContainText('同じルートの点は重ねられません。');
  await clickWorld(page, 3.5, 3.5);
  await expect(page.locator('.world-selection')).toContainText('地域');
  await expect(page.locator('.world-header [data-world-command=undo]')).toHaveAttribute('disabled', '');
  await expect(page.locator('.world-modified')).toBeHidden();
});

test('他の地点から1セル以内へのドラッグは拒否し、横1・縦1の移動先は許可する', /** 異種間の距離制限と通過、拒否後の位置・接続を保存して確かめる。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { region } = await openSnapWorld(page, false);
  const header = page.locator('.world-header');
  const status = page.locator('.world-status');
  await dragWorld(page, [3.5, 3.5], [11, 4]);
  await expect(status).toContainText('1基準セル以内');
  await dragWorld(page, [12, 4], [8.5, 12.5]);
  await expect(status).toContainText('1基準セル以内');
  await dragWorld(page, [8, 12], [3.5, 4.5]);
  await expect(status).toContainText('1基準セル以内');
  await expect(header.locator('[data-world-command=undo]')).toHaveAttribute('disabled', '');
  await expect(page.locator('.world-modified')).toBeHidden();
  await dragWorld(page, [8, 12], [14, 0]);
  await expect(header.locator('[data-world-command=undo]')).not.toHaveAttribute('disabled', '');
  await dragWorld(page, [14, 0], [13, 5]);
  await expect(status).not.toContainText('1基準セル以内');
  const pending = page.waitForEvent('download');
  await header.locator('[data-world-command=save]').click();
  const saved = await WorkPackage.open(new Blob([new Uint8Array(await readFile(await (await pending).path()))]));
  const state = saved.drawingBase();
  expect(state.regions[0].position).toMatchObject({ X: 4, Y: 4, anchor: 'corner' });
  expect(state.landmarks[0].position).toEqual({ X: 12, Y: 4, SX: 0, SY: 0 });
  expect(state.commentData.comments[0].position).toEqual({ X: 13, Y: 5, SX: 0, SY: 0 });
  expect(state.drawing.routes![0].points).toEqual([{ x: 4, y: 4, regionId: region }, { x: 12.5, y: 4.5 }]);
});

test('地域・目印・コメントの新規配置は他の地点から1セル以内なら入力前に拒否する', /** 四隅の交点と隣接地点、履歴、拒否後の再配置を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await openSnapWorld(page, false);
  const tools = page.locator('.world-tools'), dialog = page.getByRole('dialog'), status = page.locator('.world-status');
  for (const tool of ['region', 'landmark', 'comment']) {
    await tools.locator(`[data-world-tool="${tool}"]`).click();
    for (const [x, y] of [[3, 3], [4, 3], [3, 4], [4, 4], [11, 4], [8, 11], [8, 12]]) {
      await clickWorld(page, x, y);
      await expect(status).toContainText('配置先から1基準セル以内');
      await expect(dialog).toBeHidden();
    }
    await expect(page.locator('.world-header [data-world-command=undo]')).toHaveAttribute('disabled', '');
    await expect(page.locator('.world-modified')).toBeHidden();
    await clickWorld(page, 13, 5);
    await expect(dialog).toBeVisible();
    await expect(status).not.toContainText('1基準セル以内');
    await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
  }
});

test('目印の新規配置はクリックしたセルの中央で距離を判定し、配置後も編集できる', /** 既存の目印に近い角をクリックし、横1・縦1の中央に保存する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await openSnapWorld(page, false);
  const tool = page.locator('.world-tools [data-world-tool=landmark]'), dialog = page.getByRole('dialog');
  await tool.click();
  await clickWorld(page, 12.625, 4.625);
  await dialog.getByLabel('名称', { exact: true }).fill('新しい目印');
  await dialog.getByRole('button', { name: '確定', exact: true }).click();
  await tool.click();
  await clickWorld(page, 13, 5);
  await expect(dialog.getByLabel('名称', { exact: true })).toHaveValue('新しい目印');
  await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
  const pending = page.waitForEvent('download');
  await page.locator('.world-header [data-world-command=save]').click();
  const saved = await WorkPackage.open(new Blob([new Uint8Array(await readFile(await (await pending).path()))]));
  const { landmarks } = saved.drawingBase();
  expect(landmarks).toHaveLength(2);
  expect(landmarks[1].position).toEqual({ X: 13, Y: 5, SX: 0, SY: 0 });
});

test('ワールドの草は若草色で塗り、選択・消去・再読込できる',
  /** 手描きと保存後のセルを確認する。@param fixture ブラウザ @returns 完了 */
  async ({ page }) => {
    await beginWorld(page);
    const brush = page.getByRole('button', {name:'草', exact:true});
    await expect(page.locator('.world-tools [data-palette-tool=grass] svg')).toBeVisible();
    await brush.click();
    await clickWorld(page, 4, 4);
    await expect.poll(/** 草の描画完了を待つ。@param なし @returns RGBA */ () => worldPixel(page, 4, 4)).toEqual([210,230,157,255]);
    const pending = page.waitForEvent('download');
    await page.locator('.world-header [data-world-command=save]').click();
    const buffer = await readFile(await (await pending).path());
    await page.getByRole('button', {name:'消しゴム', exact:true}).click();
    await clickWorld(page, 4, 4);
    await expect.poll(/** 消去完了を待つ。@param なし @returns RGBA */ () => worldPixel(page, 4, 4)).toEqual([255,254,249,255]);
    await page.goto('/');
    await page.locator('#file').setInputFiles({name:'grass.smepkg', mimeType:'application/x-smepkg', buffer});
    await expect(page.locator('.world-tools')).toBeVisible();
    await clickWorld(page, 4, 4);
    await expect(page.locator('.world-selection')).toHaveText('草');
  });
