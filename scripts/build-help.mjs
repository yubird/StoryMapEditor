import { cp, mkdir } from 'node:fs/promises';

/** 操作ガイドとライセンスの元HTML・必要な通知をビルド先へ配置する。@param なし @returns 配置完了 */
export async function buildHelp() {
  const destination = new URL('../dist/help/', import.meta.url);
  await mkdir(destination, { recursive: true });
  await cp(new URL('../src/assets/help/', import.meta.url), destination, { recursive: true });
  await buildNotices(new URL('third-party/', destination));
}

/** 共通の依存ライブラリのライセンスを配置する。@param notices 出力先URL @returns コピー完了 */
export async function buildNotices(notices) {
  await mkdir(notices, { recursive: true });
  await cp(new URL('../node_modules/tailwindcss/LICENSE', import.meta.url), new URL('tailwindcss.txt', notices));
  await cp(new URL('../src/assets/tabler/LICENSE', import.meta.url), new URL('tabler.txt', notices));
  await cp(new URL('../node_modules/@awesome.me/webawesome/LICENSE.md', import.meta.url), new URL('webawesome.txt', notices));
  await cp(new URL('../node_modules/@lit/context/LICENSE', import.meta.url), new URL('lit-context.txt', notices));
  await cp(new URL('../node_modules/@floating-ui/core/LICENSE', import.meta.url), new URL('floating-ui.txt', notices));
  await cp(new URL('../node_modules/composed-offset-position/LICENSE.md', import.meta.url), new URL('composed-offset-position.txt', notices));
  await cp(new URL('../node_modules/@awesome.me/webawesome/node_modules/nanoid/LICENSE', import.meta.url), new URL('nanoid.txt', notices));
  await cp(new URL('../node_modules/lit/LICENSE', import.meta.url), new URL('lit.txt', notices));
  await cp(new URL('../node_modules/lit-html/LICENSE', import.meta.url), new URL('lit-html.txt', notices));
  await cp(new URL('../node_modules/@shoelace-style/localize/LICENSE.md', import.meta.url), new URL('shoelace-localize.txt', notices));
  await cp(new URL('../node_modules/vite/LICENSE.md', import.meta.url), new URL('vite.txt', notices));
  await cp(new URL('../node_modules/@hpcc-js/wasm-zstd/LICENSE', import.meta.url), new URL('wasm-zstd.txt', notices));
}

if (import.meta.main) await buildHelp();
