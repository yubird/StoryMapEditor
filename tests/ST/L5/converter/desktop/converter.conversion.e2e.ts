import { expect, test } from '@playwright/test';
import { launchConverter } from '../../../../helpers/desktop-converter.ts';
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

for (const [from, to] of [[12, 12], [12, 13], [13, 13]]) {
  test('選択修復・承認後の別名保存 v' + from + ' → v' + to, /** 選択した追加分のみ除く。@param fixtures 実行環境 @param info 試験専用の出力先 @returns 完了 */ async ({}, info) => {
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
      if (to === 12) await page.locator('#switches wa-switch').first().click();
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
      expect((await inspect(output)).version).toBe(to);
      if (to === 12) await expect(WorkPackage.open(output)).rejects.toThrow(/StoryMapConverter/);
      const result = to === 12 ? await openForConversion(output) : await WorkPackage.open(output);
      expect(result.drawingBase().info.cellKilometers).toBe(2);
      const original = await PackageZip.open(new Blob([await readFile(officialSamplePath({ formatVersion: from, subsetVersion: 0 }))]));
      const after = await PackageZip.open(output);
      for (const path of original.names()) if (path.startsWith('regions/') && path.endsWith('.json')) {
        expect(JSON.parse(new TextDecoder().decode(await after.read(path)))).toEqual(JSON.parse(new TextDecoder().decode(await original.read(path))));
      }
    } finally { await app.close(); }
  });
}
