import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, readlink, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { packageApp } from './package.mjs';

const product = 'StoryMapEditor';
const appName = product + '.app';

/** 配布用アプリだけにアドホック署名を施す。@param work 一時ディレクトリ @returns 署名済みアプリのパス */
async function signedApp(work) {
  // 既定のカメラ・マイクなどの権限を付けず、証明書やプロビジョニングプロファイルを自動選択しない。
  const entitlements = join(work, 'entitlements.plist');
  execFileSync('plutil', ['-create', 'xml1', entitlements]);
  const directory = await packageApp(work, {
    identity: '-', identityValidation: false, continueOnError: false,
    preAutoEntitlements: false, preEmbedProvisioningProfile: false,
    /** 本体と入れ子のコードに共通の署名条件を返す。@param なし @returns ファイルごとの署名設定 */
    optionsForFile() {
      return { entitlements, hardenedRuntime: false, timestamp: 'none' };
    },
  });
  return join(directory, appName);
}

/** 圧縮DMGを作成し、読み取り専用で開いて配布内容を検証する。
 * @param contents 収録するフォルダ
 * @param image 作成先
 * @param version 配布版
 * @returns 検証と取り出しの完了
 */
async function createImage(contents, image, version) {
  const useDiskutil = spawnSync('diskutil', ['image', 'create', 'from', '--help'], { stdio: 'ignore' }).status === 0;
  const mount = contents + '-mounted';
  if (useDiskutil) {
    execFileSync('diskutil', ['image', 'create', 'from', '--volumeName', product, '--format', 'UDZO', contents, image], { stdio: 'inherit' });
  } else {
    execFileSync('hdiutil', ['create', '-volname', product, '-srcfolder', contents, '-fs', 'HFS+', '-format', 'UDZO', image], { stdio: 'inherit' });
  }
  execFileSync('hdiutil', ['verify', '-quiet', image]);
  if (useDiskutil) execFileSync('diskutil', ['image', 'attach', '--readOnly', '--nobrowse', '--mountPoint', mount, image]);
  else execFileSync('hdiutil', ['attach', image, '-readonly', '-nobrowse', '-mountpoint', mount]);
  try {
    for (const name of await readdir(mount)) {
      if (!name.startsWith('.') && name !== appName && name !== 'Applications') throw new Error(`想定外の収録物です（${name}）。`);
    }
    const app = join(mount, appName);
    const plist = join(app, 'Contents', 'Info.plist');
    const actual = execFileSync('plutil', ['-extract', 'CFBundleShortVersionString', 'raw', plist], { encoding: 'utf8' }).trim();
    if (actual !== version) throw new Error(`アプリ版が一致しません（${actual} / ${version}）。`);
    if (await readlink(join(mount, 'Applications')) !== '/Applications') throw new Error('Applicationsのリンク先が不正です。');
    execFileSync('lipo', ['-verify_arch', 'arm64', join(app, 'Contents', 'MacOS', product)]);
    execFileSync('codesign', ['--verify', '--deep', '--strict', app]);
  } finally {
    if (useDiskutil) execFileSync('diskutil', ['eject', mount]);
    else execFileSync('hdiutil', ['detach', mount]);
  }
}

/** 開発用.appを保持したまま検証済みDMGと照合用ファイルを出力する。@param output 出力先の絶対パス @returns DMGのファイル名 */
export async function buildDmg(output) {
  if (process.platform !== 'darwin') throw new Error('DMGの作成にはmacOSが必要です。');
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('package.jsonの版番号を確認してください。');
  const filename = `${product}-${version}-arm64.dmg`;
  await mkdir(output, { recursive: true });
  const work = await mkdtemp(join(output, '.dmg-'));
  try {
    const app = await signedApp(work);
    const contents = join(work, 'contents');
    await mkdir(contents);
    await rename(app, join(contents, appName));
    await symlink('/Applications', join(contents, 'Applications'));
    const image = join(work, filename);
    await createImage(contents, image, version);

    const hash = createHash('sha256');
    for await (const chunk of createReadStream(image)) hash.update(chunk);
    const checksum = hash.digest('hex');
    await writeFile(image + '.sha256', `${checksum}  ${filename}\n`);
    const destination = join(output, filename);
    await rename(image, destination);
    await rename(image + '.sha256', destination + '.sha256');
    console.log(`検証済みDMG: ${destination}\nSHA-256: ${checksum}\n照合用ファイル: ${destination}.sha256`);
    return filename;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

if (import.meta.main) await buildDmg(resolve('release'));
