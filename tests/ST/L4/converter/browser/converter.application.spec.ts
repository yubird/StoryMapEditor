/**
 * @file 変換画面での入力切替、検査結果の表示、不正入力からの復帰と縮尺変更時の承認解除を確認する。
 * @see [StoryMapConverterの画面と操作制御](../../../../../docs/specs/L4/converter/converter.application.md)
 */
import { readFile } from 'node:fs/promises';
import { openForConversion } from '../../../../../src/features/format-converter/package-file.ts';
import { createPackageZip } from '../../../../../src/features/persistence/package-zip.ts';
import { test, expect } from '@playwright/test';
import { officialSamplePath } from '../../../../../scripts/official-sample.ts';
import { selectChoice } from '../../../../helpers/dropdown.ts';
import { sampleFiles } from '../../../../helpers/package-sample.ts';
import { encodeV130 } from '../../../../helpers/converter-work.ts';
import { worldState } from '../../../../../src/features/world/editing.ts';

test('形式の表示、検査のみ、入力の切替と不正入力後の復帰', /** 各入力に応じて設定と結果を切り替える。@param fixtures ブラウザ @returns 完了 */ async ({ page }) => {
  await page.goto('/src/app/converter/');
  const file = page.locator('#file'), run = page.locator('#run wa-button'), status = page.locator('#status');
  const switches = page.locator('#switches wa-switch');
  await file.setInputFiles(officialSamplePath({ formatVersion: 12, subsetVersion: 0 }));
  await expect(page.locator('tbody')).toContainText('v12.0');
  await expect(switches.first()).toHaveJSProperty('checked', true);
  await expect(switches.last()).toHaveJSProperty('checked', true);
  await switches.first().click();
  await expect(page.locator('td').nth(1)).toHaveText('v12.0');
  await switches.last().click();
  await expect(run).toHaveJSProperty('disabled', true);
  await switches.last().click();
  await run.click();
  await expect(page.locator('dialog')).toBeVisible();
  await expect(run).toHaveJSProperty('disabled', true);
  await expect(status).toHaveText('構造エラーはありません。', { timeout: 30000 });
  await file.setInputFiles({ name: 'broken.smepkg', mimeType: 'application/zip', buffer: Buffer.from('broken') });
  await expect(status).toContainText('失敗');
  await expect(run).toHaveJSProperty('disabled', true);
  await file.setInputFiles(officialSamplePath({ formatVersion: 13, subsetVersion: 0 }));
  await expect(page.locator('td').first()).toHaveText('v13.0');
  await expect(page.locator('td').nth(1)).toHaveText('v15.1');
  await expect(switches.first()).toHaveJSProperty('disabled', false);
  await switches.first().click();
  await expect(page.locator('td').nth(1)).toHaveText('v13.0');
  await file.setInputFiles(officialSamplePath({ formatVersion: 14, subsetVersion: 0 }));
  await expect(page.locator('td').first()).toHaveText('v14.0');
  await expect(page.locator('td').nth(1)).toHaveText('v15.1');
  await expect(switches.first()).toHaveJSProperty('disabled', false);
  await file.setInputFiles(officialSamplePath({ formatVersion: 14, subsetVersion: 1 }));
  await expect(page.locator('tbody tr').first().locator('td')).toHaveText(['v14.1','v15.1']);
  await expect(switches.first()).toHaveJSProperty('disabled', false);
  await expect(run).toHaveJSProperty('disabled', false);
});

test('検査で旧セル式線路と間取りの通行指定を検出し、自動修復の候補に含めない',
  /** 地域と間取りの旧項目を一つずつ混入する。@param fixtures ブラウザ @returns 完了 */
  async ({ page }) => {
    await page.goto('/src/app/converter/');
    const source = await openForConversion(await createPackageZip(sampleFiles()));
    const id = source.regions[0].id;
    for (const field of ['mapInfo', 'drawingData', 'floorplan', 'walkable']) {
      const files = await source.copyFiles();
      const file = field === 'floorplan' || field === 'walkable' ? 'floorplans/' + source.floorplans.get(id)![0] + '.json' : 'region.json';
      const path = 'regions/' + id + '/' + file;
      const data = JSON.parse(new TextDecoder().decode(files.get(path)));
      if (field === 'walkable') data.floorplan.walkable = ['2,2'];
      else data[field].tracks = { '2,2': { kind: 'double', point: true } };
      files.set(path, new TextEncoder().encode(JSON.stringify(data)));
      const bytes = new Uint8Array(await (await createPackageZip(files)).arrayBuffer());
      const result = await page.evaluate(/** 画像の検証を含めて作品を診断する。@param input 作品バイト列 @returns 診断結果 */
        async input => {
          const modulePath = '/src/features/format-converter/package-file.ts';
          const { checkForRepairs } = await import(modulePath);
          return checkForRepairs(new Blob([new Uint8Array(input)]));
        }, [...bytes]);
      expect(result.errors, field).toHaveLength(1);
      expect(result.errors[0], field).toContain(field === 'walkable' ? '通行可能域' : '旧方式の線路');
      expect(result.repairs, field).toEqual([]);
    }
  });

test('広域の承認は縮尺切替と再読込で解除される', /** 生成した作品で上限を確認する。@param fixtures ブラウザ @returns 完了 */ async ({ page }) => {
  await page.goto('/src/app/converter/');
  const state = worldState({ name: '広域試験', cellKilometers: 8, cols: 1500, rows: 600, north: 'top', wideWorldApproved: false });
  const input = await encodeV130(state, new Date().toISOString());
  const file = { name: 'wide.smepkg', mimeType: 'application/zip', buffer: Buffer.from(await input.arrayBuffer()) };
  const scale = page.locator('#scale'), run = page.locator('#run wa-button'), approve = page.locator('#wide wa-switch');
  await page.locator('#file').setInputFiles(file);
  await expect(scale.locator('option[value="2"]')).toBeDisabled();
  await selectChoice(scale, '4');
  await expect(run).toHaveJSProperty('disabled', true);
  await approve.click();
  await expect(run).toHaveJSProperty('disabled', false);
  await selectChoice(scale, '8');
  await expect(approve).toHaveJSProperty('checked', false);
  await selectChoice(scale, '4');
  await approve.click();
  await page.locator('#file').setInputFiles(file);
  await expect(scale).toHaveValue('8');
  await expect(approve).toHaveJSProperty('checked', false);
});

test('無双板とステンドグラスの取っ手を間取りごとの構造エラーとして検出する', /** 公式サンプルのコピーで単独・分割の禁止素材を検査する。@param context ブラウザ @returns 完了 */ async ({ page }) => {
  const source = await readFile(officialSamplePath({ formatVersion: 14, subsetVersion: 0 }));
  const work = await openForConversion(new Blob([source])), files = await work.copyFiles();
  const [regionId, plans] = work.floorplans.entries().next().value!;
  for (const [index, materialId] of ['muso', 'stained-glass'].entries()) {
    const path = `regions/${regionId}/floorplans/${plans[index]}.json`;
    const data = JSON.parse(new TextDecoder().decode(files.get(path)));
    const config = data.floorplan.fixtures[0].configuration;
    config.segments.at(-1).materialId = materialId;
    config.handle = { id: 'round', side: 'right' };
    files.set(path, new TextEncoder().encode(JSON.stringify(data)));
  }
  await page.goto('/src/app/converter/');
  const buffer = Buffer.from(await (await createPackageZip(files)).arrayBuffer());
  await page.locator('#file').setInputFiles({ name: 'handles.smepkg', mimeType: 'application/zip', buffer });
  await expect(page.locator('td').first()).toHaveText('v14.0');
  await page.locator('#run wa-button').click();
  await expect(page.getByText(/取っ手は設置できません/)).toHaveCount(2, { timeout: 30000 });
});
