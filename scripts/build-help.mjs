import { cp, mkdir } from 'node:fs/promises';

/** 操作ガイドとライセンスの元HTML・必要な通知をビルド先へ配置する。@param なし @returns 配置完了 */
export async function buildHelp() {
  const destination = new URL('../dist/help/', import.meta.url);
  await mkdir(destination, { recursive: true });
  await cp(new URL('../src/assets/help/', import.meta.url), destination, { recursive: true });
  const notices = new URL('third-party/', destination);
  await mkdir(notices, { recursive: true });
  await cp(new URL('../src/assets/tabler/LICENSE', import.meta.url), new URL('tabler.txt', notices));
  await cp(new URL('../node_modules/vite/LICENSE.md', import.meta.url), new URL('vite.txt', notices));
  await cp(new URL('../node_modules/@hpcc-js/wasm-zstd/LICENSE', import.meta.url), new URL('wasm-zstd.txt', notices));
}

await buildHelp();
