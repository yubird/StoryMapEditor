/**
 * @file 圧縮保存した作品で間取りを復元でき、破損した作品の読込で編集内容を失わないことを確認する。
 * @see [保存・読み込みと互換処理](../../../../docs/specs/L1/io.package-file.md)
 */
import { enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { parseMapModel } from '../../../../src/features/persistence/map-reader.ts';
import { sortFixtureMasks, decodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { saved as saveDocument, load } from '../../../helpers/editor-workspace.ts';

/** 保存結果のマスクを比較順にそろえる。@param page 画面 @returns 保存済みモデル */
async function saved(page: Page): ReturnType<typeof saveDocument> {
  const doc = await saveDocument(page);
  sortFixtureMasks(doc.facilities[0].floorplan!);
  return doc;
}

/** ZIPの独自拡張子で保存・再読込し、破損読込で現在の文書を失わない。@param fixture 画面 @returns 完了 */
async function compressedWorkflow({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(); doc.name = '旭川'; const facility = addFacility(doc, 2, 2); facility.floorplan = createFloorplan(doc, facility, true); facility.floorplan.floors['4,4'] = 'stone'; sortFixtureMasks(facility.floorplan);
  await load(page, doc); const wait = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click(); const file = await wait; expect(file.suggestedFilename()).toBe('試験ワールド.smepkg'); const bytes = await readFile((await file.path())!); expect([...bytes.subarray(0, 2)]).toEqual([80, 75]); const restored = parseMapModel((await decodeFixture(bytes)).toString('utf8')); expect(restored.viewport).toBeDefined(); delete restored.viewport; sortFixtureMasks(restored.facilities[0].floorplan!); expect(restored).toEqual(doc);
  await page.locator('#file').setInputFiles({ name: '旭川.smepkg', mimeType: 'application/x-smepkg', buffer: bytes }); await enterRegionFromWorld(page); expect(await saved(page)).toEqual(doc);
  await page.locator('#file').setInputFiles({ name: 'plain.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(JSON.stringify(doc)) }); await expect(page.locator('#toast')).toContainText('ZIP の終端が不正'); expect(await saved(page)).toEqual(doc);
  await page.locator('#file').setInputFiles({ name: 'broken.smepkg', mimeType: 'application/x-smepkg', buffer: bytes.subarray(0, 10) }); await expect(page.locator('#toast')).toContainText('パッケージのサイズが不正'); expect(await saved(page)).toEqual(doc);
}

test('smepkg拡張子・圧縮保存再読込・間取り保持・破損時の編集保持', compressedWorkflow);
