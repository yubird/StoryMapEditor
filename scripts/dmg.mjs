import { dmgWorkFolder } from './work-folder.ts';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, mkdtemp, readFile, readdir, readlink, rename, rm, rmdir, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { extractFile, listPackage } from '@electron/asar';
import { TILED_WORK_FORMAT } from '../src/features/persistence/work-tiles.ts';
import { packageApp, packageConverter } from './package.mjs';

const product = 'StoryMapEditor';
const applications = [
  { name: product, id: 'jp.yubird.storymapeditor', build: packageApp },
  { name: 'StoryMapConverter', id: 'jp.yubird.storymapconverter', build: packageConverter },
];

/** 共通のアドホック署名設定で配布用の2本を順に作成する。@param work 一時ディレクトリ @param contents DMG収録先 @returns 収録完了 */
async function signedApps(work, contents) {
  const entitlements = join(work, 'entitlements.plist');
  execFileSync('plutil', ['-create', 'xml1', entitlements]);
  for (const { name, build } of applications) {
    const directory = await build(work, {
      identity: '-', identityValidation: false, continueOnError: false,
      preAutoEntitlements: false, preEmbedProvisioningProfile: false,
      /** アプリと入れ子のコードに共通の署名条件を返す。@param なし @returns ファイルごとの署名設定 */
      optionsForFile() {
        return { entitlements, hardenedRuntime: false, timestamp: 'none' };
      },
    });
    await rename(join(directory, name + '.app'), join(contents, name + '.app'));
  }
}

/** 収録したアプリの識別情報、関連付け、実行コード、通知を照合する。@param app バンドルパス @param target 配布対象 @param version 共通版 @returns 検証完了 */
async function verifyApp(app, { name, id }, version) {
  assert.ok((await lstat(app)).isDirectory(), name + 'がアプリ本体ではありません。');
  const plist = join(app, 'Contents', 'Info.plist');
  const info = JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', plist], { encoding: 'utf8' }));
  assert.equal(info.CFBundleShortVersionString, version, name + 'の版が一致しません。');
  assert.equal(info.CFBundleVersion, version);
  assert.equal(info.CFBundleIdentifier, id);
  assert.equal(info.CFBundleExecutable, name);
  const editor = name === product;
  if (editor) {
    const type = id + '.package';
    assert.deepEqual(info.CFBundleDocumentTypes[0].LSItemContentTypes, [type]);
    assert.equal(info.CFBundleDocumentTypes[0].CFBundleTypeRole, 'Editor');
    const declaration = info.UTExportedTypeDeclarations[0];
    assert.equal(declaration.UTTypeIdentifier, type);
    assert.deepEqual(declaration.UTTypeTagSpecification['public.filename-extension'], ['smepkg']);
  } else {
    assert.equal(info.CFBundleDocumentTypes?.length ?? 0, 0);
    assert.equal(info.UTExportedTypeDeclarations?.length ?? 0, 0);
  }
  execFileSync('lipo', ['-verify_arch', 'arm64', join(app, 'Contents', 'MacOS', name)]);
  execFileSync('codesign', ['--verify', '--deep', '--strict', app]);
  const archive = join(app, 'Contents', 'Resources', 'app.asar');
  const files = new Set(listPackage(archive, { isPack: false }));
  const manifest = JSON.parse(extractFile(archive, 'package.json').toString());
  assert.equal(manifest.version, version);
  assert.equal(manifest.main, editor ? 'dist-desktop/main.js' : 'dist-desktop/converter/main.js');
  assert.ok(files.has('/' + manifest.main));
  assert.equal(files.has('/dist/help/index.html'), editor);
  if (editor) assert.deepEqual(JSON.parse(extractFile(archive, 'dist/about.json').toString()).dataFormat, TILED_WORK_FORMAT);
  const licenses = extractFile(archive, 'dist/help/licenses.html');
  assert.ok(licenses.equals(await readFile('src/assets/help/licenses.html')));
  assert.ok(extractFile(archive, 'THIRD_PARTY_NOTICES.md').equals(await readFile('THIRD_PARTY_NOTICES.md')));
  assert.ok(files.has('/dist/help/style.css'));
  const notices = [...licenses.toString().matchAll(/<iframe\b[^>]*\bsrc="\.\/(third-party\/[^"]+)"/g)];
  assert.ok(notices.length > 0);
  for (const [, path] of notices) assert.ok(extractFile(archive, 'dist/help/' + path).length > 0, name + 'の通知が空です（' + path + '）。');
  console.log(name + ' ' + version + '  署名・関連付け・同梱通知' + notices.length + '件を確認');
}

/** 圧縮DMGの作成に使えるコマンドを判定する。@param なし @returns diskutilのイメージ操作が可能か */
function supportsDiskutil() {
  return spawnSync('diskutil', ['image', 'create', 'from', '--help'], { stdio: 'ignore' }).status === 0;
}

/** 完成したDMGを読み取り専用で検査し、起動試験時だけ両アプリをコピーする。@param image DMG @param version 配布版 @param copyTo コピー先（省略可） @returns 取り出し完了 */
export async function verifyImage(image, version, copyTo) {
  execFileSync('hdiutil', ['verify', '-quiet', image]);
  const useDiskutil = supportsDiskutil();
  // 取り出しに失敗しても、作業ディレクトリの再帰削除がマウント先へ及ばないようにする。
  const mount = await mkdtemp(join(process.env.TMPDIR || '/tmp', 'storymap-mount-'));
  let attached = false;
  try {
    if (useDiskutil) execFileSync('diskutil', ['image', 'attach', '--readOnly', '--nobrowse', '--mountPoint', mount, image]);
    else execFileSync('hdiutil', ['attach', image, '-readonly', '-nobrowse', '-mountpoint', mount]);
    attached = true;
    const allowed = new Set(['Applications', '.fseventsd', '.Spotlight-V100', '.Trashes', '.DS_Store']);
    for (const { name } of applications) allowed.add(name + '.app');
    for (const name of await readdir(mount)) {
      if (!allowed.has(name)) throw new Error('想定外の収録物です（' + name + '）。');
    }
    assert.equal(await readlink(join(mount, 'Applications')), '/Applications');
    for (const target of applications) {
      const file = target.name + '.app', app = join(mount, file);
      await verifyApp(app, target, version);
      if (copyTo) execFileSync('ditto', [app, join(copyTo, file)]);
    }
  } finally {
    if (attached) {
      if (useDiskutil) execFileSync('diskutil', ['eject', mount]);
      else execFileSync('hdiutil', ['detach', mount]);
    }
    await rmdir(mount).catch(/** 自動的に取り除かれたマウント先だけを許容する。@param error 削除エラー @returns なし */ error => {
      if (error.code !== 'ENOENT') throw error;
    });
  }
}

/** 開発用.appを保持したまま検証済みDMGと照合用ファイルを出力する。@param output 出力先の絶対パス @returns DMGのファイル名 */
export async function buildDmg(output) {
  if (process.platform !== 'darwin') throw new Error('DMGの作成にはmacOSが必要です。');
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('package.jsonの版番号を確認してください。');
  const filename = product + '-' + version + '-arm64.dmg';
  await mkdir(output, { recursive: true });
  const work = await mkdtemp(join(output, '.dmg-'));
  try {
    const contents = join(work, 'contents');
    await mkdir(contents);
    await signedApps(work, contents);
    await symlink('/Applications', join(contents, 'Applications'));
    const image = join(work, filename);
    if (supportsDiskutil()) {
      execFileSync('diskutil', ['image', 'create', 'from', '--volumeName', product, '--format', 'UDZO', contents, image], { stdio: 'inherit' });
    } else {
      execFileSync('hdiutil', ['create', '-volname', product, '-srcfolder', contents, '-fs', 'HFS+', '-format', 'UDZO', image], { stdio: 'inherit' });
    }
    await verifyImage(image, version);

    const hash = createHash('sha256');
    for await (const chunk of createReadStream(image)) hash.update(chunk);
    const checksum = hash.digest('hex');
    await writeFile(image + '.sha256', checksum + '  ' + filename + '\n');
    const destination = join(output, filename);
    await rename(image, destination);
    await rename(image + '.sha256', destination + '.sha256');
    console.log('検証済みDMG: ' + destination + '\nSHA-256: ' + checksum + '\n照合用ファイル: ' + destination + '.sha256');
    return filename;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

/** 単独ビルドの作業記録を初回だけ作成し、既存の記録を保持する。
 * @param なし
 * @returns DMGの出力ディレクトリ
 */
async function standaloneDirectory() {
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  const branch = spawnSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).stdout?.trim() || '';
  const day = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10).replaceAll('-', '');
  const work = dmgWorkFolder(branch, version, day);
  let directory = resolve('output');
  for (const part of ['', ...work.split('/'), 'dmg']) {
    directory = join(directory, part);
    await mkdir(directory, { recursive: true });
    if (!(await lstat(directory)).isDirectory()) throw new Error('出力先には実ディレクトリが必要です。');
    if (directory !== resolve('output', work)) continue;
    const file = join(directory, 'version.json');
    const record = { branch: branch || null, status: 'in_progress', commit: null, committedAt: null, mergeCommit: null, mergedAt: null };
    try {
      await writeFile(file, JSON.stringify(record, null, 2) + '\n', { flag: 'wx' });
    } catch (error) {
      if (error.code !== 'EEXIST' || !(await lstat(file)).isFile()) throw error;
      const previous = JSON.parse(await readFile(file, 'utf8'));
      if (previous.branch !== record.branch || previous.status !== 'in_progress') throw new Error('別の作業または完了済みの出力先です。');
    }
  }
  return directory;
}

if (import.meta.main) await buildDmg(await standaloneDirectory());
