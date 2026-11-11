import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { PackageStore } from '../src/features/persistence/package-store.ts';
import { createPackageZip } from '../src/features/persistence/package-zip.ts';
import { packageMapDocument } from '../src/features/persistence/package-file.ts';
import { encodePackage } from '../src/features/persistence/package-file.ts';
import { createDocument } from '../src/features/map/document.ts';

/** 新規保存と旧形式拒否で現行文書を維持することを確認する。@param fixture ブラウザ画面 @returns 検証完了 */
async function packageOnly({ page }: { page: import('@playwright/test').Page }): Promise<void> {
  await page.goto('/'); await expect(page.locator('#file')).toHaveAttribute('accept', '.smepkg');
  const fixture = createDocument(); fixture.name = '新しい地域マップ';
  const initial = Buffer.from(await (await encodePackage(fixture, new Map())).arrayBuffer());
  await page.locator('#file').setInputFiles({ name: 'region.smepkg', mimeType: 'application/x-smepkg', buffer: initial });
  await expect(page.locator('#status')).toHaveText('パッケージを読み込みました。');
  const pending = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click();
  const download = await pending; expect(download.suggestedFilename()).toMatch(/\.smepkg$/);
  const bytes = await readFile((await download.path())!), store = await PackageStore.open(new Blob([bytes]));
  expect(packageMapDocument(store).name).toBe('新しい地域マップ');
  expect((store.manifest as any).fileInfo.format).toEqual({ formatVersion: 5, subsetVersion: 1 });
  expect((store.region as any).version).toBeUndefined();
  const documents=await store.allDocuments();
  for(const [format,message] of [
    [{formatVersion:4,subsetVersion:0},'StoryMapConvでv5.0へ変換'],
    [{formatVersion:6,subsetVersion:0},'新しいStoryMapEditorへ更新'],
    [{formatVersion:5,subsetVersion:2},'この版では安全な保存を保証できないため開けません'],
    [{formatVersion:5,subsetVersion:-1},'番号が不正'],
  ] as const){
    (documents['manifest.json'] as {fileInfo:{format:unknown}}).fileInfo.format=format;
    const values=new Map<string,Uint8Array<ArrayBuffer>>();
    for(const [name,value] of Object.entries(documents))values.set(name,new TextEncoder().encode(JSON.stringify(value)));
    const buffer=Buffer.from(await (await createPackageZip(values)).arrayBuffer());
    await page.locator('#file').setInputFiles({name:'unsupported.smepkg',mimeType:'application/x-smepkg',buffer});
    await expect(page.locator('#toast')).toContainText(message);
    await expect(page.locator('#loading-dialog')).toBeHidden();
    await expect(page.locator('#map-name')).toContainText('新しい地域マップ');
  }
  const legacy = gzipSync(JSON.stringify({ version: 4, name: '旧データ' }));
  await page.locator('#file').setInputFiles({ name: 'legacy.storymap', mimeType: 'application/x-storymap', buffer: legacy });
  await expect(page.locator('#toast')).toContainText('開ける保存形式は .smepkg のみ');
  await expect(page.locator('#map-name')).toContainText('新しい地域マップ');
  await page.locator('#file').setInputFiles({ name: 'legacy.smepkg', mimeType: 'application/x-smepkg', buffer: legacy });
  await expect(page.locator('#toast')).toHaveClass('toast error');
  await expect(page.locator('#loading-dialog')).toBeHidden();
  await expect(page.locator('#map-name')).toContainText('新しい地域マップ');
  await page.locator('#file').setInputFiles({ name: download.suggestedFilename(), mimeType: 'application/x-smepkg', buffer: bytes });
  await expect(page.locator('#status')).toHaveText('パッケージを読み込みました。');
}
test('v5.1で保存し、未対応形式の案内と旧形式拒否で編集中のデータを保持する', packageOnly);
