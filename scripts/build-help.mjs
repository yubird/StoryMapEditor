import { existsSync } from 'node:fs';
import { cp, mkdir } from 'node:fs/promises';

/** 両アプリにライセンスを、本体だけに操作ガイドを配置する。@param converter 変換アプリ向けか @returns 配置完了 */
export async function buildHelp(converter = false) {
  const source = new URL('../src/assets/help/', import.meta.url);
  const destination = new URL(converter ? '../dist-format-conv/dist/help/' : '../dist/help/', import.meta.url);
  await mkdir(destination, { recursive: true });
  const notices = new URL('third-party/', destination);
  if (converter) {
    await cp(new URL('licenses.html', source), new URL('licenses.html', destination));
    await cp(new URL('third-party/', source), notices, { recursive: true });
  } else {
    await cp(source, destination, { recursive: true });
  }
  await buildNotices(notices);
  // 開発起動ではローカルのElectronを使う。配布時は対象のElectronから取り直す。
  const runtime = new URL('../node_modules/electron/dist/', import.meta.url);
  if (existsSync(runtime)) {
    await cp(new URL('LICENSE', runtime), new URL('electron.txt', notices));
    await cp(new URL('LICENSES.chromium.html', runtime), new URL('LICENSES.chromium.html', notices));
  }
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
  await cp(new URL('../node_modules/@hpcc-js/wasm-zstd/THIRD-PARTY-NOTICES.txt', import.meta.url), new URL('wasm-zstd-notices.txt', notices));
}

if (import.meta.main) await buildHelp(process.argv[2] === 'converter');
