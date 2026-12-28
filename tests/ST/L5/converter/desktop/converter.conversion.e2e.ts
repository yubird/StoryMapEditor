/**
 * @file 製品版で図面ごとの修復、未解決時の保存抑止、承認後の別名保存と変換結果を確認する。
 * @see [StoryMapConverterの変換・修復と出力](../../../../../docs/specs/L5/converter/converter.conversion.md)
 * @see [StoryMapConverterの構造エラーの選択修復](../../../../../docs/specs/L3/converter/converter.repair.md)
 */
import { expect, test } from '@playwright/test';
import { launchConverter, recordSaveDialogs } from '../../../../helpers/desktop-converter.ts';
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { approveOpen, approveSave } from '../../../../helpers/desktop-editor.ts';
import { pngPath } from '../../../../helpers/evidence.ts';
import { officialSamplePath } from '../../../../../scripts/official-sample.ts';
import { PackageZip, createPackageZip } from '../../../../../src/features/persistence/package-zip.ts';
import { savedFurnitureNames } from '../../../../../src/features/persistence/package-schema.ts';
import { inspect, openForConversion } from '../../../../../src/features/format-converter/package-file.ts';
import { WorkPackage } from '../../../../../src/features/persistence/work-package.ts';

/** 公開サンプルのコピーに3種類の違反を作る。@param version 入力形式 @returns 試験作品 */
async function broken(version: number): Promise<Blob> {
  const original = await readFile(officialSamplePath({ formatVersion: version, subsetVersion: 0 }));
  const zip = await PackageZip.open(new Blob([original]));
  const planId = '9893c8cd-98fa-480e-a5bb-b73434ed6ea0';
  const files = new Map<string, Uint8Array<ArrayBuffer>>(), encoder = new TextEncoder(), decoder = new TextDecoder();
  const world = JSON.parse(decoder.decode(await zip.read('world.json')));
  for (const path of zip.names()) {
    if (path.endsWith(planId + '.json') || path.endsWith('/region.json')) {
      const doc = JSON.parse(decoder.decode(await zip.read(path)));
      if (doc.floorplan) {
        const extra = structuredClone(doc.floorplan.objects[0]);
        extra.name = '診断用家具';
        extra.id = crypto.randomUUID();
        doc.floorplan.objects.push(extra);
        world.indexes.furnitureNames[planId] = savedFurnitureNames(doc.floorplan);
      } else if (doc.mapInfo.name === '西大寺') {
        doc.drawingData.facilities[0].entrances.push({ side: 'left', x: 0, y: 0, automatic: false });
        doc.drawingData.facilities[0].entrances.unshift({ side: 'top', x: -100, y: -100, automatic: false });
      } else if (doc.mapInfo.name === '福岡村') {
        doc.drawingData.routes.push({ id: crypto.randomUUID(), travelModeId: crypto.randomUUID(), speedPercent: 100,
          points: [{ x: 1.5, y: 1.5 }, { x: 2.5, y: 1.5 }] });
      }
      files.set(path, encoder.encode(JSON.stringify(doc)));
    } else files.set(path, await zip.readForSave(path));
  }
  files.set('world.json', encoder.encode(JSON.stringify(world)));
  return createPackageZip(files, true, true);
}

test('v14.0の下書き画像を図面ごとに選択修復し、未解決のまま保存しない', /** 外部画像を持たない作品で調整値の初期化と割り当て解除を検証する。@param fixtures 実行環境 @param info 出力先 @returns 完了 */ async ({}, info) => {
  test.setTimeout(90000);
  const src = info.outputPath('draft.smepkg'), dest = info.outputPath('repaired.smepkg');
  const original = await openForConversion(new Blob([await readFile(officialSamplePath({ formatVersion: 14, subsetVersion: 0 }))]));
  const files = await original.copyFiles(), world = JSON.parse(new TextDecoder().decode(files.get('world.json')));
  const [regionId, [planId]] = original.floorplans.entries().next().value!;
  const planPath = `regions/${regionId}/floorplans/${planId}.json`;
  const plan = JSON.parse(new TextDecoder().decode(files.get(planPath)));
  plan.floorplan.fixtures[0].sourcePresetName = '修復前の建具';
  files.set(planPath, new TextEncoder().encode(JSON.stringify(plan)));
  const imageId = crypto.randomUUID(), images = [{ id: imageId, name: '共通原図' }, { id: crypto.randomUUID(), name: '未使用' }];
  const base = { imageId, visible: true, x: -127.25, y: 10000.5, baseWidth: 942.5, scale: 3.25, opacity: 55, rotation: 28 };
  const worldDraft = { ...base, target: 'world', rotation: 1.2, opacity: 80 };
  const region = { ...base, target: 'region', targetId: original.regions[0].id, scale: 15, visible: 'on' };
  const floor = { ...base, target: 'floorplan', targetId: planId, imageId: crypto.randomUUID() };
  const intact = { ...base, target: 'region', targetId: original.regions[1].id };
  const badPosition = { ...base, target: 'region', targetId: original.regions[2].id, x: null };
  const badWidth = { ...base, target: 'region', targetId: original.regions[3].id, baseWidth: 0 };
  world.draftImages = { images, placements: [worldDraft, region, floor, intact, badPosition, badWidth] };
  files.set('world.json', new TextEncoder().encode(JSON.stringify(world)));
  const input = Buffer.from(await (await createPackageZip(files)).arrayBuffer());
  await writeFile(src, input);
  await expect(openForConversion(new Blob([input]))).rejects.toThrow(/下書き画像/);
  const app = await launchConverter();
  try {
    const page = await app.firstWindow(), run = page.locator('#run wa-button'), status = page.locator('#status');
    await app.evaluate(approveOpen, src);
    await app.evaluate(approveSave, dest);
    const prompts = await app.evaluateHandle(recordSaveDialogs);
    await page.locator('#open wa-button').click();
    await expect(page.locator('tbody tr').first().locator('td')).toHaveText(['v14.0', 'v15.0']);
    await run.click();
    const items = page.locator('#choices wa-switch');
    await expect(items).toHaveCount(5, { timeout: 30000 });
    const first = items.filter({ hasText: 'ワールド' });
    await expect(first).toContainText('回転角を0°');
    await expect(first).toContainText('不透明度を30%');
    await expect(items.filter({ hasText: '拡大率を1倍' })).toContainText('表示をオフ');
    await expect(items.filter({ hasText: '間取り' })).toContainText('画像ID');
    await expect(items.filter({ hasText: '割り当てを解除' })).toHaveCount(3);
    await first.click();
    await run.click();
    await expect(status).toContainText('未解決のエラー 4 件', { timeout: 30000 });
    await expect(items).toHaveCount(5);
    expect(await readdir(dirname(src))).not.toContain('repaired.smepkg');
    for (const reason of ['拡大率を1倍', '画像ID', '位置の座標', '初期幅']) await items.filter({ hasText: reason }).click();
    await run.click();
    await expect(run).toHaveText('修復を承認', { timeout: 30000 });
    await expect(status).toContainText('5 件を修復・v15.0');
    expect(await prompts.jsonValue()).toHaveLength(0);
    expect(await readdir(dirname(src))).not.toContain('repaired.smepkg');
    await run.click();
    await expect(status).toContainText('保存しました', { timeout: 30000 });
    expect((await readFile(src)).equals(input)).toBe(true);
    const output = await WorkPackage.open(new Blob([await readFile(dest)]));
    const repairedPlan = JSON.parse(new TextDecoder().decode(await output.floorplanBytes(regionId, planId)));
    expect(repairedPlan.floorplan.fixtures[0].sourcePresetName).toBe('修復前の建具');
    expect(output.drawingBase().draftImages).toEqual({ images, placements: [
      { ...worldDraft, opacity: 30, rotation: 0 }, { ...region, scale: 1, visible: false }, intact,
    ] });
    await app.evaluate(approveOpen, dest);
    await page.locator('#open wa-button').click();
    await run.click();
    await expect(status).toHaveText('構造エラーはありません。', { timeout: 30000 });
    expect(await prompts.jsonValue()).toEqual([src.replace(/\.smepkg$/, '-v15.0-2km-修復.smepkg')]);
  } finally { await app.close(); }
});

for (const [from, to, subset] of [[12, 12, 0], [12, 15, 0], [13, 13, 0], [13, 15, 0], [14, 14, 0]]) {
  test('選択修復・承認後の別名保存 v' + from + '.0 → v' + to + '.' + subset, /** 選択した追加分のみ除く。@param fixtures 実行環境 @param info 試験専用の出力先 @returns 完了 */ async ({}, info) => {
    test.setTimeout(120000);
    const src = info.outputPath('broken.smepkg'), dest = info.outputPath('repaired.smepkg');
    const input = Buffer.from(await (await broken(from)).arrayBuffer());
    await writeFile(src, input);
    const app = await launchConverter();
    try {
      const page = await app.firstWindow(), run = page.locator('#run wa-button');
      await app.evaluate(approveOpen, src);
      await app.evaluate(approveSave, dest);
      await page.locator('#open wa-button').click();
      await expect(page.locator('td').first()).toHaveText('v' + from + '.0');
      if (from === to) await page.locator('#switches wa-switch').first().click();
      await run.click();
      const items = page.locator('#choices wa-switch');
      await expect(run).toHaveText('再検証', { timeout: 30000 });
      await expect(run).toHaveJSProperty('disabled', true);
      await items.filter({ hasText: 'ルート' }).click();
      await items.filter({ hasText: '出入り口 1' }).click();
      if (from === 12 && to === 12) {
        await run.click();
        await expect(page.locator('#status')).toContainText('未解決', { timeout: 30000 });
        expect(await readdir(dirname(src))).not.toContain('repaired.smepkg');
      }
      await expect(items.filter({ hasText: '出入り口' })).toHaveCount(2);
      await items.filter({ hasText: '出入り口 4' }).click();
      await items.filter({ hasText: '家具「診断用家具」' }).click();
      await run.click();
      await expect(run).toHaveText('修復を承認', { timeout: 30000 });
      await expect(run).toHaveJSProperty('disabled', false);
      await run.dispatchEvent('click', { detail: 2 });
      await expect(page.locator('dialog')).toBeHidden();
      await expect(page.locator('#status')).toContainText('再検証に成功');
      expect(await readdir(dirname(src))).not.toContain('repaired.smepkg');
      if (to === 12) await page.screenshot({ path: pngPath('converter-repair.png'), fullPage: true });
      await run.click();
      await expect(page.locator('#status')).toContainText('保存しました', { timeout: 40000 });
      expect((await readFile(src)).equals(input)).toBeTruthy();
      const output = new Blob([await readFile(dest)]);
      expect(await inspect(output)).toMatchObject({ version: to, subsetVersion: subset });
      if (to !== 15) await expect(WorkPackage.open(output)).rejects.toThrow(/StoryMapConverter/);
      const result = to !== 15 ? await openForConversion(output) : await WorkPackage.open(output);
      expect(result.drawingBase().info.cellKilometers).toBe(2);
      const original = await PackageZip.open(new Blob([await readFile(officialSamplePath({ formatVersion: from, subsetVersion: 0 }))]));
      const after = await PackageZip.open(output);
      for (const path of original.names()) if (path.startsWith('regions/') && path.endsWith('.json')) {
        const expected = JSON.parse(new TextDecoder().decode(await original.read(path)));
        if (from < 14 && to === 15 && expected.floorplan) {
          const root = expected.floorplan;
          for (const floor of [root, root.basement, ...(root.upperFloors ?? [])]) for (const fixture of floor?.fixtures ?? []) {
            delete fixture.bodyState;
            delete fixture.shutterState;
          }
        }
        const actual=JSON.parse(new TextDecoder().decode(await after.read(path)));
        if(to===15 && path.endsWith('/region.json')){
          const {restoreRegionGraph}=await import('../../../../../src/features/track/graph-file.ts');
          restoreRegionGraph(actual);
        }
        expect(actual).toEqual(expected);
      }
    } finally { await app.close(); }
  });
}
