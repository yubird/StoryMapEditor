import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createPackageZip } from '../../../../src/features/persistence/package-zip.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';
import { CANVAS_METRICS } from '../../../../src/features/canvas/metrics.ts';
import { canvasPoint, enterFloorplan, selectCanvasAt, selectFacility } from '../../../helpers/canvas.ts';
import { clickWorld, sampleWorkFiles } from '../../../helpers/world-editor.ts';

/** v8.0サンプルを作品ZIPにする。@param なし @returns 圧縮データ */
async function sample(custom = false): Promise<Buffer> {
  const { files } = await sampleWorkFiles();
  if (custom) {
    const presets = JSON.parse(new TextDecoder().decode(files.get('fixture-presets.json')!)); presets.doors.push({ id: '12345678-1234-4123-8123-123456789abc', name: '開口の戸', configuration: { sillHeightCm: 0, openingHeightCm: 180, treatment: 'opening' } }); files.set('fixture-presets.json', new TextEncoder().encode(JSON.stringify(presets)));
    const path = 'regions/20000000-0000-4000-8000-000000000001/floorplans/10000000-0000-4000-8000-000000000001.json', plan = JSON.parse(new TextDecoder().decode(files.get(path)!)); plan.floorplan.fixtures[0].shutterState = 'closed'; files.set(path, new TextEncoder().encode(JSON.stringify(plan)));
  }
  return Buffer.from(await (await createPackageZip(files)).arrayBuffer());
}

/** 旧作品形式を画面から拒否し、元の開始画面を保つ。@param context テスト環境 @returns なし */
async function rejectOldWork({ page }: { page: Page }): Promise<void> {
  const work = await WorkPackage.open(new Blob([new Uint8Array(await sample())])), original = await work.copyFiles(); await page.goto('/');
  for (const subsetVersion of [0, 1]) {
    const files = new Map(original), manifest = JSON.parse(new TextDecoder().decode(files.get('manifest.json')!));
    manifest.fileInfo.format = { formatVersion: 7, subsetVersion }; files.set('manifest.json', new TextEncoder().encode(JSON.stringify(manifest)));
    const bytes = Buffer.from(await (await createPackageZip(files)).arrayBuffer()), message = `対応していない作品の保存形式 v7.${subsetVersion}`;
    await page.locator('#file').setInputFiles({ name: `old-${subsetVersion}.smepkg`, mimeType: 'application/x-smepkg', buffer: bytes });
    await expect(page.locator('#status')).toContainText(message); await expect(page.locator('#empty-map')).toBeVisible();
    const result = await page.evaluate(/** 作品検証Workerに旧形式を直接渡す。@param data パッケージのバイト列 @returns 最初の検証結果 */ data => {
      const worker = new Worker('/src/features/world/region-validation.worker.ts', { type: 'module' });
      return new Promise<{ status: string; error: string }>(/** 最初の結果を取得して終了する。@param resolve 検証結果 @returns なし */ resolve => {
        worker.addEventListener('message', /** 検証結果を渡す。@param event Workerからの応答 @returns なし */ event => { worker.terminate(); resolve(event.data); });
        worker.postMessage({ blob: new Blob([new Uint8Array(data)]), prepare: false });
      });
    }, [...bytes]);
    expect(result).toMatchObject({ status: 'error', error: expect.stringContaining(message) });
  }
}
test('旧作品形式は画面と地域検証Workerで拒否する', rejectOldWork);

test('地域検証Workerはv8.0の天井に届く窓を許可し、上限超過を拒否する', /** 保存形式に応じた窓の上端を実際の入場判定で確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const source = await WorkPackage.open(new Blob([new Uint8Array(await sample())]));
  const region = source.regions[0].id, plan = source.floorplans.get(region)![0], path = `regions/${region}/floorplans/${plan}.json`;
  for (const [sill, accepted] of [[190, true], [200, false]] as const) {
    const files = await source.copyFiles(), saved = JSON.parse(new TextDecoder().decode(files.get(path)!));
    saved.floorplan.fixtures[0].configuration = { sillHeightCm: sill, openingHeightCm: 30, treatment: 'opening' };
    files.set(path, new TextEncoder().encode(JSON.stringify(saved)));
    await page.goto('/');
    await page.locator('#file').setInputFiles({ name: 'ceiling-window.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await (await createPackageZip(files)).arrayBuffer()) });
    await clickWorld(page, 8, 12);
    const open = page.getByRole('button', { name: '地域を編集', exact: true });
    if (accepted) await expect(open).toBeEnabled();
    else { await expect(page.locator('.world-info [data-selection-details]')).toContainText('検証失敗'); await expect(open).toBeDisabled(); }
  }
});

/** 閲覧専用で戸・窓の設定を表示し、変更操作を出さないことを確認する。@param context テスト環境 @returns なし */
async function readOnlyFixture({ page }: { page: Page }): Promise<void> {
  const original = await WorkPackage.open(new Blob([new Uint8Array(await sample())]));
  for (const kind of ['window', 'door'] as const) {
    const files = await original.copyFiles(), path = 'regions/20000000-0000-4000-8000-000000000001/floorplans/10000000-0000-4000-8000-000000000001.json';
    const data = JSON.parse(new TextDecoder().decode(files.get(path)!));
    if (kind === 'door') { const fixture = data.floorplan.fixtures[0]; fixture.kind = 'door'; fixture.configuration = original.fixturePresets.doors[0].configuration; delete fixture.shutters; delete fixture.shutterState; }
    files.set(path, new TextEncoder().encode(JSON.stringify(data))); await page.goto('/');
    const chooser = page.waitForEvent('filechooser'); await page.locator('#empty-map').getByRole('button', { name: '作品を閲覧専用で開く', exact: true }).click();
    await (await chooser).setFiles({ name: 'readonly.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await (await createPackageZip(files)).arrayBuffer()) });
    const canvas = page.getByLabel('ワールド表示キャンバス'); await expect(canvas).toBeVisible();
    await page.locator('.world-stage').evaluate(/** 左上を表示する。@param node ステージ @param margin スクロール位置 @returns なし */ (node, margin) => node.scrollTo(margin, margin), VIEW_MARGIN);
    const box = (await canvas.boundingBox())!, zoom = Number((await page.locator('.world-zoom').locator('input').inputValue()).replace('%', '')) / 100;
    await page.mouse.click(box.x + CANVAS_METRICS.rulerPx + 8.5 * 16 * zoom, box.y + CANVAS_METRICS.rulerPx + 12.5 * 16 * zoom);
    const open = page.getByRole('button', { name: '地域を閲覧', exact: true }); await expect(open).toBeEnabled({ timeout: 30000 }); await open.click(); await expect(page.locator('#map-canvas')).toBeVisible();
    await page.locator('#stage').evaluate(/** 施設を表示中央に移す。@param node ステージ @param inset 描画余白 @returns なし */ (node, inset) => node.scrollTo(inset + 2.5 * 32 - node.clientWidth / 2, inset + 2.5 * 32 - node.clientHeight / 2), VIEW_MARGIN + CANVAS_METRICS.rulerPx);
    let map = (await page.locator('#map-canvas').boundingBox())!, point = await canvasPoint(page, { x: 2.5, y: 2.5 }); await page.mouse.click(map.x + point.x, map.y + point.y);
    await expect(page.locator('#selection-info')).toContainText('雛形の家');
    await page.getByRole('button', { name: '間取りを閲覧', exact: true }).click(); await expect(page.locator('#plan-tools')).toBeVisible();
    await page.locator('#stage').evaluate(/** 建具を表示中央に移す。@param node ステージ @param inset 描画余白 @returns なし */ (node, inset) => node.scrollTo(inset + 2 * 32 - node.clientWidth / 2, inset + 1 * 32 - node.clientHeight / 2), VIEW_MARGIN + CANVAS_METRICS.rulerPx);
    map = (await page.locator('#map-canvas').boundingBox())!; point = await canvasPoint(page, { x: 2, y: 1 }); await page.mouse.click(map.x + point.x, map.y + point.y); await page.getByRole('button', { name: '建具を設定', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '建具を設定' }); await expect(dialog.getByRole('img', { name: kind === 'window' ? '窓の正面図' : '戸の正面図' })).toBeVisible();
    await expect(dialog.locator('.fixture-confirmation-preview p')).toContainText(kind === 'window' ? '開口下端 80cm・高さ 60cm' : '開口下端 0cm・高さ 180cm');
    if (kind === 'window') await expect(dialog.getByText('雨戸機構あり', { exact: true })).toBeVisible();
    await expect(dialog.getByLabel('プリセット一覧')).toHaveCount(0); await expect(dialog.getByRole('switch')).toHaveCount(0); await expect(dialog.getByRole('button')).toHaveCount(1); await expect(dialog.getByRole('button', { name: '閉じる', exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: '閉じる' }).click(); await expect(dialog).toBeHidden(); await expect(page.locator('#undo')).toBeHidden();
  }
}
test('閲覧専用で戸と窓を変更せず確認する', readOnlyFixture);

/** ワールドからプリセットを追加して作品全体を保存し、保存結果を再確認する。@param context テスト環境 @returns なし */
async function worldEditor({ page }: { page: Page }): Promise<void> {
  await page.goto('/'); await expect(page.locator('.extension-panel-rail').getByRole('button', { name: '建具設定' })).toBeDisabled();
  await page.locator('#file').setInputFiles({ name: 'v7.smepkg', mimeType: 'application/x-smepkg', buffer: await sample() });
  await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
  await expect(page.locator('.extension-panel-rail').getByRole('button', { name: '建具設定' })).toBeEnabled();
  await page.locator('.extension-panel-rail').getByRole('button', { name: '建具設定' }).click();
  const dialog = page.getByRole('dialog', { name: '建具設定' }); await dialog.getByRole('button', { name: '追加する' }).click();
  await dialog.getByRole('textbox', { name: 'プリセット名' }).fill('試験用の戸');
  await dialog.getByRole('button', { name: '開口部を設ける' }).click();
  await dialog.getByRole('button', { name: '一覧に反映', exact: true }).click(); await expect(dialog.getByRole('button', { name: '試験用の戸', exact: true })).toBeVisible();
  const download = page.waitForEvent('download'); await dialog.getByRole('button', { name: '確定', exact: true }).click(); const file = await download; await expect(dialog).toBeVisible(); await expect(dialog.getByRole('button', { name: '確定' })).toBeDisabled();
  const work = await WorkPackage.open(new Blob([await readFile((await file.path())!)]));
  expect(work.fixturePresets?.doors[1].name).toBe('試験用の戸'); expect(work.floorplans.size).toBe(1);
}
test('ワールドから建具プリセットを作品に保存する', worldEditor);

/** 地域画面からプリセット変更と地域をまとめて保存する。@param context テスト環境 @returns なし */
async function regionEditor({ page }: { page: Page }): Promise<void> {
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'v7.smepkg', mimeType: 'application/x-smepkg', buffer: await sample() });
  const canvas = page.getByLabel('ワールド表示キャンバス'); await expect(canvas).toBeVisible();
  const stage = page.locator('.world-stage'); await stage.evaluate(/** 作品の左上を表示する。@param node ステージ @param margin スクロール値 @returns なし */ (node, margin) => node.scrollTo(margin, margin), VIEW_MARGIN);
  const box = (await canvas.boundingBox())!, zoom = Number((await page.locator('.world-zoom').locator('input').inputValue()).replace('%', '')) / 100, scale = 16 * zoom;
  await page.mouse.click(box.x + CANVAS_METRICS.rulerPx + 8.5 * scale, box.y + CANVAS_METRICS.rulerPx + 12.5 * scale);
  const open = page.getByRole('button', { name: '地域を編集', exact: true }); await expect(open).toBeEnabled({ timeout: 30000 }); await open.click(); await expect(page.locator('#map-canvas')).toBeVisible({ timeout: 30000 });
  await expect(page.locator('.extension-panel-rail').getByRole('button', { name: '建具設定' })).toBeEnabled();
  await page.locator('.extension-panel-rail').getByRole('button', { name: '建具設定' }).click();
  const dialog = page.getByRole('dialog', { name: '建具設定' }); await dialog.getByRole('button', { name: '追加する' }).click(); await dialog.getByRole('textbox', { name: 'プリセット名' }).fill('地域の戸');
  await dialog.getByRole('button', { name: '開口部を設ける' }).click();
  await dialog.getByRole('button', { name: '一覧に反映', exact: true }).click();
  await expect(dialog.getByRole('button', { name: '地域の戸', exact: true })).toBeVisible();
  const download = page.waitForEvent('download'); await dialog.getByRole('button', { name: '確定', exact: true }).click(); const file = await download; await expect(dialog).toBeVisible(); await expect(dialog.getByRole('button', { name: '確定' })).toBeDisabled();
  const work = await WorkPackage.open(new Blob([await readFile((await file.path())!)])); expect(work.fixturePresets?.doors[1].name).toBe('地域の戸'); expect(work.floorplans.size).toBe(1);
}
test('地域から建具プリセットと作品を一緒に保存する', regionEditor);

/** 確認画面でプリセットを選び、変更候補へ適用する。@param page 画面 @param name プリセット名 @returns なし */
async function choosePreset(page: Page, name: string): Promise<void> {
  const dialog = page.getByRole('dialog', { name: '建具を設定' });
  await dialog.getByRole('button', { name, exact: true }).click();
  await expect(dialog.getByRole('heading', { name: '選択したプリセット' })).toBeVisible();
  await dialog.getByRole('button', { name: 'プリセットを適用', exact: true }).click();
}

/** 雨戸のチェック欄がラベルの左隣にあり、同じ行に並ぶことを確認する。@param page 画面 @returns なし */
async function expectShutterLayout(page: Page): Promise<void> {
  const control = page.getByRole('dialog', { name: '建具を設定' }).locator('wa-switch');
  const track = (await control.locator('[part=control]').boundingBox())!;
  const label = (await control.locator('[part=label]').boundingBox())!;
  expect(label.x - track.x - track.width).toBeGreaterThanOrEqual(0);
  expect(label.x - track.x - track.width).toBeLessThanOrEqual(16);
  expect(Math.abs(track.y + track.height / 2 - label.y - label.height / 2)).toBeLessThanOrEqual(3);
}

/** v8.0間取りに戸を配置して保存し、初期設定を復元する。@param context テスト環境 @returns なし */
async function placeFixture({ page }: { page: Page }): Promise<void> {
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'v7.smepkg', mimeType: 'application/x-smepkg', buffer: await sample(true) });
  const canvas = page.getByLabel('ワールド表示キャンバス'); await expect(canvas).toBeVisible();
  await page.locator('.world-stage').evaluate(/** 作品の左上を表示する。@param node ステージ @param margin スクロール値 @returns なし */ (node, margin) => node.scrollTo(margin, margin), VIEW_MARGIN);
  const box = (await canvas.boundingBox())!, scale = 16 * Number((await page.locator('.world-zoom').locator('input').inputValue()).replace('%', '')) / 100;
  await page.mouse.click(box.x + CANVAS_METRICS.rulerPx + 8.5 * scale, box.y + CANVAS_METRICS.rulerPx + 12.5 * scale);
  const open = page.getByRole('button', { name: '地域を編集', exact: true }); await expect(open).toBeEnabled({ timeout: 30000 }); await open.click(); await expect(page.locator('#map-canvas')).toBeVisible({ timeout: 30000 });
  const region = JSON.parse(readFileSync(new URL('../../../../formats/smepkg/v8.0/sample_smepkg/regions/20000000-0000-4000-8000-000000000001/region.json', import.meta.url), 'utf8'));
  await selectFacility(page, region.drawingData.facilities[0]); await enterFloorplan(page);
  await page.locator('#stage').evaluate(/** 間取り左上を表示する。@param node ステージ @param margin スクロール値 @returns なし */ (node, margin) => node.scrollTo(margin, margin), VIEW_MARGIN);
  await page.getByRole('button', { name: '戸を置く', exact: true }).click();
  await expect(page.getByLabel('配置するプリセット')).toHaveCount(0);
  const map = (await page.locator('#map-canvas').boundingBox())!, from = await canvasPoint(page, { x: 3, y: 1 }), to = await canvasPoint(page, { x: 4, y: 1 });
  await page.mouse.move(map.x + from.x, map.y + from.y); await page.mouse.down(); await page.mouse.move(map.x + to.x, map.y + to.y, { steps: 8 }); await page.mouse.up();
  await expect(page.locator('#selection-actions')).not.toContainText('開口部のまま');
  await page.getByRole('button', { name: '建具を設定', exact: true }).click();
  let confirmation = page.getByRole('dialog', { name: '建具を設定' }); await expect(confirmation.getByRole('heading', { name: '現在の建具' })).toBeVisible();
  await expect(confirmation.locator('.fixture-confirmation-preview').first().locator('image')).toHaveCount(1); await choosePreset(page, '開口の戸'); await confirmation.getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: '建具を設定', exact: true }).click(); confirmation = page.getByRole('dialog', { name: '建具を設定' });
  await expect(confirmation.locator('.fixture-confirmation-preview').first().locator('image')).toHaveCount(0); await expect(confirmation.getByRole('button', { name: '編集', exact: true })).toHaveCount(0);
  await confirmation.getByRole('button', { name: '標準的な木戸', exact: true }).click();
  const currentDimensions = await confirmation.locator('.fixture-confirmation-preview').first().locator('p').innerText();
  await expect(confirmation.locator('.fixture-confirmation-preview').nth(1).locator('p')).toHaveText(currentDimensions);
  await expect(confirmation.locator('.fixture-confirmation-preview').nth(1).locator('p')).toContainText('開口下端 0cm・高さ 180cm');
  await confirmation.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await page.getByRole('button', { name: '建具を設定', exact: true }).click(); confirmation = page.getByRole('dialog', { name: '建具を設定' }); await expect(confirmation.locator('.fixture-confirmation-preview').first().locator('image')).toHaveCount(0);
  await choosePreset(page, '標準的な木戸'); await expect(confirmation.locator('.fixture-confirmation-preview').first().locator('image')).toHaveCount(1); await confirmation.getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: '戻す', exact: true }).click(); await page.locator('#plan-tools').getByRole('button', { name: '選択', exact: true }).click(); await selectCanvasAt(page, { x: 3.5, y: 1 });
  await page.getByRole('button', { name: '建具を設定', exact: true }).click(); confirmation = page.getByRole('dialog', { name: '建具を設定' }); await expect(confirmation.locator('.fixture-confirmation-preview').first().locator('image')).toHaveCount(0); await confirmation.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  await page.getByRole('button', { name: '戸を置く', exact: true }).click();
  const secondFrom = await canvasPoint(page, { x: 5, y: 1 }), secondTo = await canvasPoint(page, { x: 6, y: 1 });
  await page.mouse.move(map.x + secondFrom.x, map.y + secondFrom.y); await page.mouse.down(); await page.mouse.move(map.x + secondTo.x, map.y + secondTo.y, { steps: 8 }); await page.mouse.up();
  await page.getByRole('button', { name: '建具を設定', exact: true }).click(); confirmation = page.getByRole('dialog', { name: '建具を設定' }); await choosePreset(page, '開口の戸'); await confirmation.getByRole('button', { name: '確定', exact: true }).click();
  await page.locator('#plan-tools').getByRole('button', { name: '選択', exact: true }).click();
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 3.5, y: 1 }) });
  await expect(page.locator('#selection-info')).toContainText('戸');
  await page.evaluate(/** 選択色の描画を記録する。@param なし @returns なし */ () => {
    const original = CanvasRenderingContext2D.prototype.stroke;
    (window as unknown as { fixtureSelectionStrokes: number }).fixtureSelectionStrokes = 0;
    CanvasRenderingContext2D.prototype.stroke = /** 建具の選択色を描いた回数を記録する。@param path 描画パス、省略時は現在のパス @returns なし */ function (path?: Path2D): void {
      if (this.canvas.id === 'map-canvas' && this.strokeStyle === '#2c7653') (window as unknown as { fixtureSelectionStrokes: number }).fixtureSelectionStrokes++;
      Reflect.apply(original, this, path ? [path] : []);
    };
  });
  const second = await canvasPoint(page, { x: 5.5, y: 1 }); await page.locator('#map-canvas').click({ position: second, modifiers: ['Shift'] });
  await expect(page.locator('#selection-info')).toContainText('複数の戸');
  await expect.poll(/** 複数建具が選択色で描かれたかを調べる。@param なし @returns 描画回数 */ () => page.evaluate(/** 記録した回数を返す。@param なし @returns 回数 */ () => (window as unknown as { fixtureSelectionStrokes: number }).fixtureSelectionStrokes)).toBeGreaterThanOrEqual(2);
  await page.locator('#map-canvas').click({ position: second, modifiers: ['Shift'] }); await expect(page.locator('#selection-info')).not.toContainText('複数の戸');
  await page.locator('#map-canvas').click({ position: second, modifiers: ['Shift'] }); await expect(page.locator('#selection-info')).toContainText('複数の戸');
  await page.getByRole('button', { name: '建具を設定', exact: true }).click(); confirmation = page.getByRole('dialog', { name: '建具を設定' }); await expect(confirmation.getByRole('heading', { name: '複数の戸' })).toBeVisible(); await choosePreset(page, '標準的な木戸'); await confirmation.getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: '窓を置く', exact: true }).click(); await expect(page.getByRole('switch', { name: '雨戸機構あり', exact: true })).toHaveCount(0);
  const windowFrom = await canvasPoint(page, { x: 3, y: 8 }), windowTo = await canvasPoint(page, { x: 4, y: 8 });
  await page.mouse.move(map.x + windowFrom.x, map.y + windowFrom.y); await page.mouse.down(); await page.mouse.move(map.x + windowTo.x, map.y + windowTo.y, { steps: 8 }); await page.mouse.up();
  await page.getByRole('button', { name: '建具を設定', exact: true }).click(); confirmation = page.getByRole('dialog', { name: '建具を設定' }); await expectShutterLayout(page); await expect(confirmation.getByRole('switch', { name: '雨戸機構あり', exact: true })).toBeChecked(); await confirmation.getByRole('switch', { name: '雨戸機構あり', exact: true }).press('Space'); await confirmation.getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: '建具を設定', exact: true }).click(); confirmation = page.getByRole('dialog', { name: '建具を設定' }); await expect(confirmation.getByRole('switch', { name: '雨戸機構あり', exact: true })).not.toBeChecked(); await confirmation.getByRole('switch', { name: '雨戸機構あり', exact: true }).press('Space'); await confirmation.getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: '建具を設定', exact: true }).click(); confirmation = page.getByRole('dialog', { name: '建具を設定' }); await confirmation.getByRole('switch', { name: '雨戸機構あり', exact: true }).press('Space'); await confirmation.getByRole('button', { name: '確定', exact: true }).click();
  await page.locator('#plan-tools').getByRole('button', { name: '選択', exact: true }).click();
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 2, y: 1 }), modifiers: ['Shift'] });
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 3.5, y: 8 }), modifiers: ['Shift'] });
  await expect(page.locator('#selection-info')).toContainText('複数の窓');
  await page.getByRole('button', { name: '建具を設定', exact: true }).click(); confirmation = page.getByRole('dialog', { name: '建具を設定' });
  await expectShutterLayout(page); await expect(confirmation.getByText('混在', { exact: true })).toBeVisible(); await choosePreset(page, '標準的な格子窓'); await expectShutterLayout(page); await expect(confirmation.getByText('混在', { exact: true })).toBeVisible();
  await expect(confirmation.locator('.fixture-confirmation-preview').nth(1).locator('p')).toHaveText('開口下端 80cm・高さ 60cm');
  await confirmation.getByRole('button', { name: '確定', exact: true }).click();
  const intermediateDownload = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click(); const intermediate = await intermediateDownload;
  const intermediateWork = await WorkPackage.open(new Blob([await readFile((await intermediate.path())!)]));
  const intermediatePlan = JSON.parse(new TextDecoder().decode(await intermediateWork.floorplanBytes('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001'))).floorplan;
  expect(intermediatePlan.fixtures[0].shutterState).toBe('closed'); expect(intermediatePlan.fixtures[3].shutterState).toBeNull();
  await page.getByRole('button', { name: '建具を設定', exact: true }).click(); confirmation = page.getByRole('dialog', { name: '建具を設定' }); await expect(confirmation.getByText('混在', { exact: true })).toBeVisible();
  await confirmation.getByRole('switch', { name: '雨戸機構あり', exact: true }).press('Space'); await expect(confirmation.getByRole('switch', { name: '雨戸機構あり', exact: true })).not.toBeChecked(); await confirmation.getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: '戻す', exact: true }).click(); await page.locator('#plan-tools').getByRole('button', { name: '選択', exact: true }).click();
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 2, y: 1 }) }); await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 3.5, y: 8 }), modifiers: ['Shift'] });
  await page.getByRole('button', { name: '建具を設定', exact: true }).click(); confirmation = page.getByRole('dialog', { name: '建具を設定' }); await expect(confirmation.getByText('混在', { exact: true })).toBeVisible(); await confirmation.getByRole('button', { name: 'キャンセル', exact: true }).click(); await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  const download = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click(); const file = await download;
  const work = await WorkPackage.open(new Blob([await readFile((await file.path())!)]));
  const planId = '10000000-0000-4000-8000-000000000001', regionId = '20000000-0000-4000-8000-000000000001';
  const plan = JSON.parse(new TextDecoder().decode(await work.floorplanBytes(regionId, planId))).floorplan;
  expect(plan.fixtures).toHaveLength(4); expect(plan.fixtures[1].configuration).toEqual(work.fixturePresets!.doors[0].configuration); expect(plan.fixtures[2].configuration).toEqual(work.fixturePresets!.doors[0].configuration); expect(plan.fixtures[1].bodyState).toBe('closed'); expect(plan.fixtures[0].shutters).toBe(false); expect(plan.fixtures[0].shutterState).toBeNull(); expect(plan.fixtures[3].shutters).toBe(false); expect(plan.fixtures[3].shutterState).toBeNull();
}
test('v8.0間取りに配置した戸は初期設定を保存する', placeFixture);
