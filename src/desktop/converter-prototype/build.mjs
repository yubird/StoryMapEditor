/**
 * @file macOS向け変換試作を独立した署名付きアプリに組み立てる。
 * @see [変換画面](../../../docs/specs/L4/converter/converter.application.md)
 */
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';
import { buildNotices } from '../../../scripts/build-help.mjs';
import { TILED_WORK_FORMAT } from '../../features/persistence/package-format.ts';

const output = resolve('output/work_20261231_converter-prototype');
await mkdir(output, { recursive: true });
const directory = await mkdtemp(join(output, 'build-'));
const app = join(directory, 'StoryMapConverterPrototype.app');
const contents = join(app, 'Contents');
const resources = join(contents, 'Resources');
const bin = join(contents, 'MacOS');
const help = join(resources, 'help');
const notices = join(help, 'third-party');
const { version } = JSON.parse(await readFile('package.json', 'utf8'));
const executable = 'StoryMapConverterPrototype';
await mkdir(bin, { recursive: true });
await mkdir(notices, { recursive: true });
await build({
  configFile: false,
  root: resolve('src/app/converter'),
  base: './',
  build: { outDir: join(resources, 'web'), emptyOutDir: false },
});
await copyFile(join(import.meta.dirname, 'bridge.js'), join(resources, 'bridge.js'));
await copyFile('src/assets/app-icon.icns', join(resources, 'app-icon.icns'));
execFileSync('node_modules/.bin/tailwindcss', [
  '-i', 'src/assets/help/style.css', '-o', join(help, 'style.css'), '--minify',
], { stdio: 'inherit' });
const page = await readFile('src/assets/help/licenses.html', 'utf8');
/** Electron固有の項目だけを除く。@param article 個別の告知 @returns 同梱する告知 */
function keepNotice(article) {
  return /<h3>(Electron|Mantle|ReactiveObjC)/.test(article) ? '' : article;
}
await writeFile(join(help, 'licenses.html'), page.replace(/<article>[\s\S]*?<\/article>/g, keepNotice));
for (const file of await readdir('src/assets/help/third-party')) {
  if (!['mantle.txt', 'reactiveobjc.txt'].includes(file)) {
    await copyFile(join('src/assets/help/third-party', file), join(notices, file));
  }
}
await buildNotices(pathToFileURL(notices + '/'));
await writeFile(join(contents, 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>local.storymap.converter.prototype</string>
<key>CFBundleName</key><string>StoryMapConverter 試作</string>
<key>CFBundleExecutable</key><string>${executable}</string>
<key>CFBundleIconFile</key><string>app-icon.icns</string>
<key>CFBundleVersion</key><string>${version}</string>
<key>CFBundleShortVersionString</key><string>${version}</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>ConversionFormat</key><string>${TILED_WORK_FORMAT.formatVersion}.${TILED_WORK_FORMAT.subsetVersion}</string>
<key>CFBundleDevelopmentRegion</key><string>ja</string>
<key>LSMinimumSystemVersion</key><string>14.0</string>
</dict></plist>`);
const swift = [
  '-parse-as-library', '-swift-version', '6', '-O', '-target', 'arm64-apple-macos14.0',
  '-module-cache-path', join(output, 'cache'), join(import.meta.dirname, 'Files.swift'), join(import.meta.dirname, 'Web.swift'),
];
execFileSync('swiftc', [...swift, join(import.meta.dirname, 'App.swift'), '-o', join(bin, executable)], { stdio: 'inherit' });
execFileSync('plutil', ['-lint', join(contents, 'Info.plist')], { stdio: 'inherit' });

execFileSync('codesign', ['--sign', '-', app], { stdio: 'inherit' });
execFileSync('codesign', ['--verify', '--strict', app], { stdio: 'inherit' });
if (process.argv.includes('--test')) {
  const check = join(directory, 'check');
  execFileSync('swiftc', [...swift, 'tests/ST/L4/converter/desktop/converter.prototype.swift', '-o', check], { stdio: 'inherit' });
  const samples = ['15.0'];
  if (process.argv.includes('--all')) samples.push('12.0', '13.0', '13.1', '14.0', '14.1');
  /** 公式サンプルの入力先を組み立てる。@param format 保存形式 @returns 検証用のパス */
  function sample(format) {
    return `formats/smepkg/v${format}/StoryMapEditor-Sample-${format}.smepkg`;
  }
  execFileSync(check, [resources, join(directory, 'tests'), ...samples.map(sample)], { stdio: 'inherit' });
}
console.log(app);
