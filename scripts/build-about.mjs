import { mkdir, writeFile } from 'node:fs/promises';
import { createDocument } from '../src/features/map/document.ts';
import { encodePackage } from '../src/features/persistence/package-file.ts';
import { PackageStore } from '../src/features/persistence/package-store.ts';

/** 現在の読み書き処理で扱う保存形式番号をAbout用の同梱情報へ出力する。@param なし @returns 出力完了 */
async function buildAbout() {
  const store = await PackageStore.open(await encodePackage(createDocument(), new Map()));
  const { fileInfo: { format } } = store.manifest;
  await mkdir(new URL('../dist/', import.meta.url), { recursive: true });
  await writeFile(new URL('../dist/about.json', import.meta.url), `${JSON.stringify({ dataFormat: format }, null, 2)}\n`);
}

await buildAbout();
