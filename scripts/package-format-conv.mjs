import { packager } from '@electron/packager';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

let notices;
/** 実際に同梱するElectronのライセンスを読む。@param options 展開先 @returns 読み取り完了 */
async function readNotices({ buildPath }) { notices = { electron: await readFile(join(buildPath, 'LICENSE')), chromium: await readFile(join(buildPath, 'LICENSES.chromium.html')) }; }
/** 同梱ライセンスをアプリ内へ配置する。@param options コピー先 @returns 配置完了 */
async function includeNotices({ buildPath }) {
  if (!notices) throw new Error('Electronのライセンスがありません。');
  const path = join(buildPath, 'licenses'); await mkdir(path, { recursive: true });
  await writeFile(join(path, 'electron.txt'), notices.electron); await writeFile(join(path, 'chromium.html'), notices.chromium);
}
const paths = await packager({ dir: 'dist-format-conv', name: 'StoryMapFormatConv', platform: 'darwin', arch: 'arm64', out: 'release', overwrite: true, appBundleId: 'jp.yubird.storymapformatconv', icon: 'src/assets/app-icon.icns', afterExtract: [readNotices], afterCopy: [includeNotices] });
for (const path of paths) console.log(`アプリ出力: ${path}`);
