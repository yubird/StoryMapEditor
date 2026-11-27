import { packager } from '@electron/packager';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

let runtimeNotices;

/** 使用するElectron配布物から、その版のライセンス全文を取り出す。@param options 展開先と対象版 @returns 読み取り完了 */
async function readRuntimeNotices({ buildPath, electronVersion }) {
  runtimeNotices = {
    version: electronVersion,
    electron: await readFile(join(buildPath, 'LICENSE')),
    chromium: await readFile(join(buildPath, 'LICENSES.chromium.html')),
  };
}

/** Electronの言語データを日本語と英語に限定する。@param options Electronの展開先 @returns 整理完了 */
async function trimRuntimeLocales({ buildPath }) {
  const contents = join(buildPath, 'Electron.app', 'Contents');
  const directories = [join(contents, 'Resources'), join(contents, 'Frameworks', 'Electron Framework.framework', 'Versions', 'A', 'Resources')];
  for (const directory of directories) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name.endsWith('.lproj') && !/^(ja|en)(_|\.)/.test(entry.name)) {
        await rm(join(directory, entry.name), { recursive: true });
      }
    }
  }
}

/** アプリ単体で読めるようElectronと同梱依存物の通知をASAR内へ配置する。@param options アプリ内容のコピー先と対象版 @returns 配置完了 */
async function includeRuntimeNotices({ buildPath, electronVersion }) {
  if (!runtimeNotices || runtimeNotices.version !== electronVersion) throw new Error('対象Electronのライセンスを取得できませんでした。');
  const destination = join(buildPath, 'dist', 'help', 'third-party');
  await mkdir(destination, { recursive: true });
  await writeFile(join(destination, 'electron.txt'), runtimeNotices.electron);
  await writeFile(join(destination, 'LICENSES.chromium.html'), runtimeNotices.chromium);
  await writeFile(join(destination, 'electron-version.txt'), `${electronVersion}\n`);
}

const paths = await packager({
  dir: '.', name: 'StoryMapEditor', platform: 'darwin', arch: 'arm64', out: 'release', overwrite: true,
  ignore: /^\/(src|tests|docs|formats|dist-format-conv|release|scripts|benchmarks|migration|output|node_modules\/\.vite(?:-temp)?)(\/|$)/,
  appBundleId: 'jp.yubird.storymapeditor', icon: 'src/assets/app-icon.icns', extraResource: ['src/assets/app-icon.png'],
  extendInfo: {
    CFBundleDocumentTypes: [{ CFBundleTypeName: 'StoryMapEditorデータ', CFBundleTypeRole: 'Editor', LSHandlerRank: 'Alternate', LSItemContentTypes: ['jp.yubird.storymapeditor.package'] }],
    UTExportedTypeDeclarations: [{ UTTypeIdentifier: 'jp.yubird.storymapeditor.package', UTTypeDescription: 'StoryMapEditorデータ', UTTypeConformsTo: ['public.data'], UTTypeTagSpecification: { 'public.filename-extension': ['smepkg'] } }],
  },
  afterExtract: [readRuntimeNotices, trimRuntimeLocales], afterCopy: [includeRuntimeNotices],
});
for (const path of paths) console.log(`アプリ出力: ${path}`);
