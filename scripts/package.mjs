import { packager } from '@electron/packager';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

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

const options = {
  dir: '.', name: 'StoryMapEditor', platform: 'darwin', arch: 'arm64', overwrite: true,
  // 実行コードと同梱通知はビルド先に集約済み。開発用のルート項目はコピーしない。
  ignore: [/^\/(?!dist(?:-desktop)?(?:\/|$)|package\.json$|THIRD_PARTY_NOTICES\.md$).+/, /^\/dist\/\.vite(?:\/|$)/],
  appBundleId: 'jp.yubird.storymapeditor', icon: 'src/assets/app-icon.icns', extraResource: ['src/assets/app-icon.png'],
  extendInfo: {
    CFBundleDocumentTypes: [{ CFBundleTypeName: 'StoryMapEditorデータ', CFBundleTypeRole: 'Editor', LSHandlerRank: 'Alternate', LSItemContentTypes: ['jp.yubird.storymapeditor.package'] }],
    UTExportedTypeDeclarations: [{ UTTypeIdentifier: 'jp.yubird.storymapeditor.package', UTTypeDescription: 'StoryMapEditorデータ', UTTypeConformsTo: ['public.data'], UTTypeTagSpecification: { 'public.filename-extension': ['smepkg'] } }],
  },
  afterExtract: [readRuntimeNotices, trimRuntimeLocales], afterCopy: [includeRuntimeNotices],
};

/** Apple Silicon向けのアプリを作る。@param out 出力先 @param osxSign 配布用の署名設定（開発時は省略） @returns アプリを収めたフォルダ */
export async function packageApp(out, osxSign) {
  const [directory] = await packager({ ...options, out, osxSign });
  return directory;
}

/** 変換アプリ専用のビルド結果を本体と同じ構成で配置する。@param options コピー先と対象版 @returns 完了 */
async function configureConverter(options) {
  const { buildPath } = options;
  const path = join(buildPath, 'package.json');
  const manifest = JSON.parse(await readFile(path, 'utf8'));
  manifest.name = 'story-map-converter';
  manifest.productName = 'StoryMapConverter';
  manifest.main = 'dist-desktop/converter/main.js';
  manifest.description = 'StoryMapEditorの作品の検証と変換';
  await writeFile(path, JSON.stringify(manifest));
  /** Vite の検証用マニフェストは配布物から除く。@param source コピー元 @returns 同梱するか */
  function includeFile(source) { return basename(source) !== '.vite'; }
  for (const directory of ['dist', 'dist-desktop']) {
    await cp(new URL(`../dist-format-conv/${directory}/`, import.meta.url), join(buildPath, directory), { recursive: true, filter: includeFile });
  }
  await includeRuntimeNotices(options);
}

/** 作品の関連付けを持たない変換アプリを作る。@param out 出力先 @param osxSign 配布用署名設定 @returns アプリを収めたフォルダ */
export async function packageConverter(out, osxSign) {
  const [directory] = await packager({
    ...options, out, osxSign, name: 'StoryMapConverter', appBundleId: 'jp.yubird.storymapconverter',
    ignore: /^\/(?!package\.json$|THIRD_PARTY_NOTICES\.md$).+/,
    extendInfo: {}, afterCopy: [configureConverter],
  });
  return directory;
}

if (import.meta.main) {
  const build = process.argv[2] === 'converter' ? packageConverter : packageApp;
  console.log(`アプリ出力: ${await build('release')}`);
}
