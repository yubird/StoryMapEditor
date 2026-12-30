/**
 * @file 建具設定を含む作品の読込判定と編集後の保存内容を確認する。
 * @see [戸・窓の配置と設定](../../../../docs/specs/L5/editor.fixtures.md)
 * @see [保存・読み込みと互換処理](../../../../docs/specs/L1/io.package-file.md)
 */
import { expectShutterLayout } from '../../../helpers/floorplan-editor.ts';
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createPackageZip } from '../../../../src/features/persistence/package-zip.ts';
import { defaultPresets } from '../../../../src/features/fixture-presets/model.ts';
import { loadPackageFloorplan } from '../../../../src/features/persistence/package-file.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';
import { CANVAS_METRICS } from '../../../../src/features/canvas/metrics.ts';
import { canvasPoint, enterFloorplan, selectCanvasAt, selectFacility } from '../../../helpers/canvas.ts';
import { clickWorld, sampleWorkFiles } from '../../../helpers/world-editor.ts';

/** 建具のあるサンプルを作品ZIPにする。@param custom 試験用の戸を追加するか @returns 圧縮データ */
async function sample(custom = false): Promise<Buffer> {
  const { files } = await sampleWorkFiles();
  if (custom) {
    const presets = JSON.parse(new TextDecoder().decode(files.get('fixture-presets.json')!)); presets.doors.push({ id: '12345678-1234-4123-8123-123456789abc', name: '開口の戸', configuration: { sillHeightCm: 0, openingHeightCm: 180, treatment: 'opening' } });
    presets.doors.push({id:crypto.randomUUID(),name:'同じ木戸',configuration:defaultPresets().doors[0].configuration});
    files.set('fixture-presets.json', new TextEncoder().encode(JSON.stringify(presets)));
  }
  return Buffer.from(await (await createPackageZip(files)).arrayBuffer());
}

/** 最初の地域検証結果を受け取る。@param page 画面 @param bytes 作品 @returns 検証結果 */
function validateRegion(page: Page, bytes: Uint8Array) {
  return page.evaluate(/** 作品検証Workerに入力を直接渡す。@param data パッケージのバイト列 @returns 最初の検証結果 */ data => {
      const worker = new Worker('/src/features/world/region-validation.worker.ts', { type: 'module' });
      return new Promise<{ status: string; error: string }>(/** 最初の結果を取得して終了する。@param resolve 検証結果 @returns なし */ resolve => {
        worker.addEventListener('message', /** 検証結果を渡す。@param event Workerからの応答 @returns なし */ event => { worker.terminate(); resolve(event.data); });
        worker.postMessage({ blob: new Blob([new Uint8Array(data)]), prepare: false });
      });
    }, [...bytes]);
}

test('地域検証Workerはv15.1の戸の基準高と矩形の寸法補正を検証する', /** 未対応版・範囲外・誤った保存先を区別する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await page.goto('/');
  const work = await WorkPackage.open(new Blob([new Uint8Array(await sample())]));
  const id = work.regions[0].id, path = `regions/${id}/floorplans/${work.floorplans.get(id)![0]}.json`;
  const encoder = new TextEncoder(), decoder = new TextDecoder();
  for (const kind of ['valid', 'old', 'trim', 'placed', 'height']) {
    const files = await work.copyFiles(), saved = JSON.parse(decoder.decode(files.get(path)));
    const manifest = JSON.parse(decoder.decode(files.get('manifest.json')));
    if(kind==='old') manifest.fileInfo.format={formatVersion:14,subsetVersion:0};
    files.set('manifest.json', encoder.encode(JSON.stringify(manifest)));
    saved.floorplan.objects[0].rectTrim = { right: kind === 'trim' ? 1 : .75, bottom: 0 };
    if (kind === 'placed') saved.floorplan.fixtures[0].referenceCeilingHeightCm = 240;
    files.set(path, encoder.encode(JSON.stringify(saved)));
    if (kind !== 'old') {
      const door = { id: crypto.randomUUID(), name: '門', referenceCeilingHeightCm: kind === 'height' ? 245 : 240, configuration: { treatment: 'opening', sillHeightCm: 0, openingHeightCm: 250 } };
      files.set('fixture-presets.json', encoder.encode(JSON.stringify({ doors: [door], windows: [] })));
    }
    const result = await validateRegion(page, new Uint8Array(await (await createPackageZip(files)).arrayBuffer()));
    expect(result.status, kind).toBe(kind === 'valid' ? 'ready' : 'error');
    if (kind !== 'valid') expect(result.error).toContain(kind==='old'?'保存形式':kind==='trim'?'寸法補正':'天井高');
  }
});

/** 旧作品形式を画面から拒否し、開いている作品を保つ。@param context テスト環境 @returns なし */
async function rejectOldWork({ page }: { page: Page }): Promise<void> {
  const work = await WorkPackage.open(new Blob([new Uint8Array(await sample())])), original = await work.copyFiles(); await page.goto('/');
  await page.locator('#file').setInputFiles({name:'current.smepkg',mimeType:'application/x-smepkg',buffer:await sample()});
  await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
  for (const [formatVersion, subsetVersion] of [[7,0], [7,1], [9,0], [9,1], [9,2], [9,3], [10,1], [11,0], [11,1], [12,0], [12,1], [13,0], [13,1], [13,2], [13,3], [14,0], [14,1], [14,2], [14,3], [15,2], [16,0]]) {
    const files = new Map(original), manifest = JSON.parse(new TextDecoder().decode(files.get('manifest.json')!));
    manifest.fileInfo.format = { formatVersion, subsetVersion }; files.set('manifest.json', new TextEncoder().encode(JSON.stringify(manifest)));
    const bytes = Buffer.from(await (await createPackageZip(files)).arrayBuffer()), message = `対応していない作品の保存形式 v${formatVersion}.${subsetVersion}`;
    await page.locator('#file').setInputFiles({ name: `old-${subsetVersion}.smepkg`, mimeType: 'application/x-smepkg', buffer: bytes });
    await expect(page.locator('#status')).toContainText(message);
    await expect(page.locator('.world-name')).toHaveText('形式参照用の作品');
    const result = await validateRegion(page, bytes);
    expect(result).toMatchObject({ status: 'error', error: expect.stringContaining(message) });
  }
}
test('旧作品形式は画面と地域検証Workerで拒否する', rejectOldWork);

test('地域検証Workerは窓上端・反映元名の上限と素材IDを判定する', /** 旧作品と名称付きの現行作品を実際の入場判定で確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const source = await WorkPackage.open(new Blob([new Uint8Array(await sample())]));
  const region = source.regions[0].id, plan = source.floorplans.get(region)![0], path = `regions/${region}/floorplans/${plan}.json`;
  for (const [sill, accepted, name, materialId] of [[190, true, undefined, 'iron-banded'], [190, true, undefined, 'wood-banded-peep-black'], [190, false, undefined, 'wood-aged'], [190, false, undefined, 'wood-unknown'], [190, true], [200, false], [190, true, '窓'.repeat(256)], [190, false, '窓'.repeat(257)]] as const) {
    const files = await source.copyFiles(), saved = JSON.parse(new TextDecoder().decode(files.get(path)!));
    if (name !== undefined) {
      saved.floorplan.fixtures[0].sourcePresetName = name;
    }
    saved.floorplan.fixtures[0].configuration = { sillHeightCm: sill, openingHeightCm: 30,
      ...(materialId ? { treatment: 'materials', segments: [{ materialId, heightCm: 30 }] } : { treatment: 'opening' }) };
    files.set(path, new TextEncoder().encode(JSON.stringify(saved)));
    await page.goto('/');
    await page.locator('#file').setInputFiles({ name: 'ceiling-window.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await (await createPackageZip(files)).arrayBuffer()) });
    await clickWorld(page, 8, 12);
    const open = page.getByRole('button', { name: '地域を編集', exact: true });
    if (accepted) await expect(open).toBeEnabled();
    else { await expect(page.locator('.world-info [data-selection-details]')).toContainText('検証失敗'); await expect(open).toBeDisabled(); }
  }
});


/** ワールドからプリセットを追加して作品全体を保存し、保存結果を再確認する。@param context テスト環境 @returns なし */
async function worldEditor({ page }: { page: Page }): Promise<void> {
  await page.goto('/'); await expect(page.locator('.extension-panel-rail').getByRole('button', { name: '建具設定' })).toBeDisabled();
  await page.locator('#file').setInputFiles({ name: 'fixture-presets.smepkg', mimeType: 'application/x-smepkg', buffer: await sample() });
  await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
  await expect(page.locator('.extension-panel-rail').getByRole('button', { name: '建具設定' })).toBeEnabled();
  await page.locator('.extension-panel-rail').getByRole('button', { name: '建具設定' }).click();
  const dialog = page.getByRole('dialog', { name: '建具設定' }); await dialog.getByRole('button', { name: '追加する' }).click();
  await dialog.getByRole('textbox', { name: 'プリセット名' }).fill('試験用の戸');
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: '確定', exact: true }).click();
  const file = await download;
  await expect(dialog.getByRole('button', { name: '試験用の戸', exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: '確定', exact: true })).toBeDisabled();
  const work = await WorkPackage.open(new Blob([await readFile((await file.path())!)]));
  expect(work.fixturePresets?.doors[1].name).toBe('試験用の戸'); expect(work.floorplans.size).toBe(1);
}
test('ワールドから建具プリセットを作品に保存する', worldEditor);

/** 地域画面からプリセット変更と地域をまとめて保存する。@param context テスト環境 @returns なし */
async function regionEditor({ page }: { page: Page }): Promise<void> {
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'fixture-presets.smepkg', mimeType: 'application/x-smepkg', buffer: await sample() });
  const canvas = page.getByLabel('ワールド表示キャンバス'); await expect(canvas).toBeVisible();
  const stage = page.locator('.world-stage'); await stage.evaluate(/** 作品の左上を表示する。@param node ステージ @param margin スクロール値 @returns なし */ (node, margin) => node.scrollTo(margin, margin), VIEW_MARGIN);
  const box = (await canvas.boundingBox())!, zoom = Number((await page.locator('.world-zoom').locator('input').inputValue()).replace('%', '')) / 100, scale = 16 * zoom;
  await page.mouse.click(box.x + CANVAS_METRICS.rulerPx + 8.5 * scale, box.y + CANVAS_METRICS.rulerPx + 12.5 * scale);
  const open = page.getByRole('button', { name: '地域を編集', exact: true }); await expect(open).toBeEnabled({ timeout: 30000 }); await open.click(); await expect(page.locator('#map-canvas')).toBeVisible({ timeout: 30000 });
  await expect(page.locator('.extension-panel-rail').getByRole('button', { name: '建具設定' })).toBeEnabled();
  await page.locator('.extension-panel-rail').getByRole('button', { name: '建具設定' }).click();
  const dialog = page.getByRole('dialog', { name: '建具設定' }); await dialog.getByRole('button', { name: '追加する' }).click(); await dialog.getByRole('textbox', { name: 'プリセット名' }).fill('地域の戸');
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: '確定', exact: true }).click();
  const file = await download;
  await expect(dialog.getByRole('button', { name: '地域の戸', exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: '確定', exact: true })).toBeDisabled();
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

/** 間取りに戸を配置して保存し、初期設定を復元する。@param context テスト環境 @returns なし */
async function placeFixture({ page }: { page: Page }): Promise<void> {
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'fixture-presets.smepkg', mimeType: 'application/x-smepkg', buffer: await sample(true) });
  const canvas = page.getByLabel('ワールド表示キャンバス'); await expect(canvas).toBeVisible();
  await page.locator('.world-stage').evaluate(/** 作品の左上を表示する。@param node ステージ @param margin スクロール値 @returns なし */ (node, margin) => node.scrollTo(margin, margin), VIEW_MARGIN);
  const box = (await canvas.boundingBox())!, scale = 16 * Number((await page.locator('.world-zoom').locator('input').inputValue()).replace('%', '')) / 100;
  await page.mouse.click(box.x + CANVAS_METRICS.rulerPx + 8.5 * scale, box.y + CANVAS_METRICS.rulerPx + 12.5 * scale);
  const open = page.getByRole('button', { name: '地域を編集', exact: true }); await expect(open).toBeEnabled({ timeout: 30000 }); await open.click(); await expect(page.locator('#map-canvas')).toBeVisible({ timeout: 30000 });
  const region = JSON.parse(readFileSync(new URL('../../../../formats/smepkg/v9.0/sample_smepkg/regions/20000000-0000-4000-8000-000000000001/region.json', import.meta.url), 'utf8'));
  await selectFacility(page, region.drawingData.facilities[0]); await enterFloorplan(page);
  await page.locator('#stage').evaluate(/** 間取り左上を表示する。@param node ステージ @param margin スクロール値 @returns なし */ (node, margin) => node.scrollTo(margin, margin), VIEW_MARGIN);
  await page.getByRole('button', { name: '戸', exact: true }).click();
  await expect(page.getByLabel('配置するプリセット')).toHaveCount(0);
  const map = (await page.locator('#map-canvas').boundingBox())!, from = await canvasPoint(page, { x: 3, y: 1 }), to = await canvasPoint(page, { x: 4, y: 1 });
  await page.mouse.move(map.x + from.x, map.y + from.y); await page.mouse.down(); await page.mouse.move(map.x + to.x, map.y + to.y, { steps: 8 }); await page.mouse.up();
  await expect(page.locator('#selection-actions')).not.toContainText('開口部のまま');
  await page.getByRole('button', { name: '建具を設定', exact: true }).click();
  let confirmation = page.getByRole('dialog', { name: '建具を設定' }); await expect(confirmation.getByRole('heading', { name: '現在の建具' })).toBeVisible();
  await expect(confirmation.locator('.fixture-confirmation-preview').first().locator('[data-fitting=wood-pull]')).toHaveCount(1); await choosePreset(page, '開口の戸'); await confirmation.getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: '建具を設定', exact: true }).click(); confirmation = page.getByRole('dialog', { name: '建具を設定' });
  await expect(confirmation.locator('.fixture-confirmation-preview').first().locator('image')).toHaveCount(0); await expect(confirmation.getByRole('button', { name: '編集', exact: true })).toHaveCount(0);
  await confirmation.getByRole('button', { name: '標準的な木戸', exact: true }).click();
  const currentDimensions = await confirmation.locator('.fixture-confirmation-preview').first().locator('p').innerText();
  await expect(confirmation.locator('.fixture-confirmation-preview').nth(1).locator('p')).toHaveText(currentDimensions);
  await expect(confirmation.locator('.fixture-confirmation-preview').nth(1).locator('p')).toContainText('開口下端 0cm・高さ 180cm');
  await confirmation.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await page.getByRole('button', { name: '建具を設定', exact: true }).click(); confirmation = page.getByRole('dialog', { name: '建具を設定' }); await expect(confirmation.locator('.fixture-confirmation-preview').first().locator('image')).toHaveCount(0);
  await choosePreset(page, '標準的な木戸'); await expect(confirmation.locator('.fixture-confirmation-preview').first().locator('[data-fitting=wood-pull]')).toHaveCount(1); await confirmation.getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: '戻す', exact: true }).click(); await page.locator('#plan-tools').getByRole('button', { name: '選択', exact: true }).click(); await selectCanvasAt(page, { x: 3.5, y: 1 });
  await page.getByRole('button', { name: '建具を設定', exact: true }).click(); confirmation = page.getByRole('dialog', { name: '建具を設定' }); await expect(confirmation.locator('.fixture-confirmation-preview').first().locator('image')).toHaveCount(0); await confirmation.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  await page.getByRole('button', { name: '戸', exact: true }).click();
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
  // 名称だけが違うプリセットを適用し、確定前に別の候補を閲覧する。
  await page.getByRole('button', { name: '建具を設定', exact: true }).click();
  await choosePreset(page, '同じ木戸');
  await confirmation.getByRole('button',{name:'開口の戸',exact:true}).click();
  await confirmation.getByRole('button',{name:'確定',exact:true}).click();
  await page.getByRole('button', { name: '窓', exact: true }).click(); await expect(page.getByRole('switch', { name: '雨戸機構あり', exact: true })).toHaveCount(0);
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
  const keep = confirmation.getByRole('radio', { name: '混在（変更なし）' });
  const on = confirmation.getByRole('radio', { name: 'あり', exact: true });
  const off = confirmation.getByRole('radio', { name: 'なし', exact: true });
  await expect(confirmation.getByRole('switch')).toHaveCount(0);
  await expect(keep).toBeChecked();
  const row = (await keep.boundingBox())!;
  const middle = (await on.boundingBox())!, last = (await off.boundingBox())!;
  expect(row.x + row.width).toBeLessThanOrEqual(middle.x);
  expect(middle.x + middle.width).toBeLessThanOrEqual(last.x);
  expect(middle.y).toBeCloseTo(row.y, 0);
  expect(last.y).toBeCloseTo(row.y, 0);
  await choosePreset(page, '標準的な格子窓');
  await expect(keep).toBeChecked();
  await keep.press('ArrowRight');
  await expect(on).toBeChecked();
  await choosePreset(page, '標準的な格子窓');
  await expect(on).toBeChecked();
  await keep.click();
  await expect(keep).toBeChecked();
  await expect(confirmation.locator('.fixture-confirmation-preview').nth(1).locator('p')).toHaveText('開口下端 80cm・高さ 60cm');
  await confirmation.getByRole('button', { name: '確定', exact: true }).click();
  const intermediateDownload = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click(); const intermediate = await intermediateDownload;
  const intermediateWork = await WorkPackage.open(new Blob([await readFile((await intermediate.path())!)]));
  const intermediatePlan = JSON.parse(new TextDecoder().decode(await intermediateWork.floorplanBytes('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001'))).floorplan;
  expect(intermediatePlan.fixtures[0]).not.toHaveProperty('shutterState'); expect(intermediatePlan.fixtures[3]).not.toHaveProperty('shutterState');
  expect(intermediatePlan.fixtures[0].shutters).toBe(true);
  expect(intermediatePlan.fixtures[3].shutters).toBe(false);

  /** 新しく配置した窓を先に選び、設定を開く。@param なし @returns なし */
  async function openReverse(): Promise<void> {
    await page.locator('#plan-tools').getByRole('button', { name: '選択', exact: true }).click();
    await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 3.5, y: 8 }) });
    await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 2, y: 1 }), modifiers: ['Shift'] });
    await page.getByRole('button', { name: '建具を設定', exact: true }).click();
  }
  const confirm = confirmation.getByRole('button', { name: '確定', exact: true });
  const cancel = confirmation.getByRole('button', { name: 'キャンセル', exact: true });
  const edit = page.getByRole('button', { name: '建具を設定', exact: true });
  const undo = page.getByRole('button', { name: '戻す', exact: true });
  await openReverse();
  await expect(keep).toBeChecked();
  await off.click();
  await cancel.click();
  await edit.click();
  await expect(keep).toBeChecked();
  await on.click();
  await confirm.click();
  await edit.click();
  await expectShutterLayout(page);
  await expect(confirmation.getByRole('switch', { name: '雨戸機構あり' })).toBeChecked();
  await cancel.click();
  await undo.click();
  await openReverse();
  await expect(keep).toBeChecked();
  await off.click();
  await expect(off).toBeChecked();
  await confirm.click();
  await undo.click();
  await openReverse();
  await expect(keep).toBeChecked();
  await cancel.click();
  await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  const download = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click(); const file = await download;
  const work = await WorkPackage.open(new Blob([await readFile((await file.path())!)]));
  const planId = '10000000-0000-4000-8000-000000000001', regionId = '20000000-0000-4000-8000-000000000001';
  const plan = JSON.parse(new TextDecoder().decode(await work.floorplanBytes(regionId, planId))).floorplan;
  expect(plan.fixtures[1].sourcePresetName).toBe('同じ木戸');
  expect(plan.fixtures[2].sourcePresetName).toBe('同じ木戸');
  expect(plan.fixtures[0].sourcePresetName).toBe('標準的な格子窓');
  expect(plan.fixtures[3].sourcePresetName).toBe('標準的な格子窓');
  expect(plan.fixtures).toHaveLength(4); expect(plan.fixtures[1].configuration).toEqual(work.fixturePresets!.doors[0].configuration); expect(plan.fixtures[2].configuration).toEqual(work.fixturePresets!.doors[0].configuration); expect(plan.fixtures[1]).not.toHaveProperty('bodyState'); expect(plan.fixtures[0].shutters).toBe(false); expect(plan.fixtures[0]).not.toHaveProperty('shutterState'); expect(plan.fixtures[3].shutters).toBe(false); expect(plan.fixtures[3]).not.toHaveProperty('shutterState');
}
test('間取りに配置した戸は初期設定を保存する', placeFixture);

test('地域検証Workerは軌道ルートの未対応版と必須項目の欠落を拒否する', /** 旧版の空配列も検出する。@param fixture ブラウザ @returns 完了 */ async({page})=>{
  await page.goto('/');
  const work=await WorkPackage.open(new Blob([new Uint8Array(await sample())]));
  const path='regions/'+work.regions[0].id+'/region.json';
  const encoder=new TextEncoder(),decoder=new TextDecoder();
  for(const subset of [0,1,2,null]){
    const files=await work.copyFiles();
    const manifest=JSON.parse(decoder.decode(files.get('manifest.json')));
    if(subset!==null)manifest.fileInfo.format={formatVersion:14,subsetVersion:subset};
    files.set('manifest.json',encoder.encode(JSON.stringify(manifest)));
    const region=JSON.parse(decoder.decode(files.get(path)));
    region.drawingData.railRoutes=subset===null?[{}]:[];
    files.set(path,encoder.encode(JSON.stringify(region)));
    const result=await validateRegion(page,new Uint8Array(await (await createPackageZip(files)).arrayBuffer()));
    expect(result.status).toBe('error');
    expect(result.error).toContain(subset===null?'軌道ルート':'保存形式');
  }
});
test('地域検証Workerはv15.1の線路の共有点の欠落と旧線分の混入を拒否する',
  /** 正常な地域に対して線路保存値だけを変える。@param fixture ブラウザ @returns 完了 */
  async ({page})=>{
    await page.goto('/');
    const {files,region}=await sampleWorkFiles();
    const path='regions/'+region+'/region.json';
    const original=JSON.parse(new TextDecoder().decode(files.get(path)));
    for(const trackGraph of [undefined,{nodes:[]},{nodes:[],lines:[{id:'x',nodes:['a','b']}]},original.drawingData.trackGraph]){
      const copy=structuredClone(original);
      copy.drawingData.trackGraph=trackGraph;
      if(trackGraph===original.drawingData.trackGraph)copy.drawingData.trackLines=[];
      files.set(path,new TextEncoder().encode(JSON.stringify(copy)));
      const result=await validateRegion(page,new Uint8Array(await (await createPackageZip(files)).arrayBuffer()));
      expect(result.status).toBe('error');
      expect(result.error).toContain('線路');
    }
  });

test('地域検証Workerは地域の基本情報・描画データと間取りに混入した旧セル式線路を拒否する',
  /** 読み込み経路により旧セルを取り込んだり捨てたりしないことを確認する。@param fixture ブラウザ @returns 完了 */
  async ({ page }) => {
    await page.goto('/');
    const work = await WorkPackage.open(new Blob([new Uint8Array(await sample())]));
    const id = work.regions[0].id;
    for (const field of ['mapInfo', 'drawingData', 'floorplan']) {
      const files = await work.copyFiles();
      const file = field === 'floorplan' ? 'floorplans/' + work.floorplans.get(id)![0] + '.json' : 'region.json';
      const path = 'regions/' + id + '/' + file;
      const data = JSON.parse(new TextDecoder().decode(files.get(path)));
      data[field].tracks = { '2,2': { kind: 'double', point: true } };
      files.set(path, new TextEncoder().encode(JSON.stringify(data)));
      const result = await validateRegion(page, new Uint8Array(await (await createPackageZip(files)).arrayBuffer()));
      expect(result.status, field).toBe('error');
      expect(result.error, field).toContain('旧方式の線路');
    }
  });

test('地域検証Workerは地域と間取りの草をv15.1で受理し、v15.0では拒否する',
  /** 地域と間取りの目録を一つずつ差し替える。@param fixture ブラウザ @returns 完了 */
  async ({ page }) => {
    await page.goto('/');
    const work = await WorkPackage.open(new Blob([new Uint8Array(await sample())]));
    const id = work.regions[0].id;
    const encoder = new TextEncoder(), decoder = new TextDecoder();
    for (const kind of ['region', 'floorplan']) {
      const { document, store } = await work.loadRegion(id);
      const place = document.facilities.find(/** 間取りを持つ施設を選ぶ。@param item 施設 @returns 対象か */ item => item.floorplanId)!;
      place.floorplan = await loadPackageFloorplan(document, place, store, false, 40);
      const target = kind === 'region' ? document : place.floorplan;
      target.paint['2,2'] = 'grass';
      const saved = await work.encodeRegion(id, document, new Map(), new Map(), await work.thumbnailBytes(id), new Date().toISOString());
      const files = await (await WorkPackage.open(saved)).copyFiles();
      const manifest = JSON.parse(decoder.decode(files.get('manifest.json')));
      const path = 'tiles/regions/' + id + (kind === 'region' ? '' : '/floorplans/' + place.floorplanId + '/1') + '/index.json';
      const index = JSON.parse(decoder.decode(files.get(path)));
      const slot = index.layers.terrain.palette.indexOf('grass');
      expect(slot).toBeGreaterThan(0);
      for (const [subsetVersion, material, status] of [[1, 'grass', 'ready'], [0, 'grass', 'error'], [1, 'unknown', 'error']] as const) {
        manifest.fileInfo.format = { formatVersion: 15, subsetVersion };
        files.set('manifest.json', encoder.encode(JSON.stringify(manifest)));
        index.layers.terrain.palette[slot] = material;
        files.set(path, encoder.encode(JSON.stringify(index)));
        const result = await validateRegion(page, new Uint8Array(await (await createPackageZip(files)).arrayBuffer()));
        expect(result.status, path + ' ' + result.error).toBe(status);
        if (status === 'error') expect(result.error).toContain('素材パレット');
      }
    }
  });
