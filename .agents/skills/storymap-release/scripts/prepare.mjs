import { execFileSync } from 'node:child_process';
import { lstatSync } from 'node:fs';
import { lstat, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { CONVERTER_FORMATS, openForConversion } from '../../../../src/features/format-converter/package-file.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { draftReleaseNotes, formatLabel } from '../../../../scripts/release-notes.ts';
import { isWorkFolder } from '../../../../scripts/work-folder.ts';
import { buildDmg } from '../../../../scripts/dmg.mjs';
import { officialSamplePath } from '../../../../scripts/official-sample.ts';
import { PackageZip } from '../../../../src/features/persistence/package-zip.ts';

/** ローカルの履歴を調べる。@param args Gitの引数 @returns 前後の空白を除いた出力 */
function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

/** 作業ツリーとリリース対象のマージを照合する。@param tag 本体タグ @returns マージコミットの完全なID */
function verifyTag(tag) {
  if (git('status', '--porcelain', '--untracked-files=normal')) throw new Error('正式版は変更のない作業ツリーで作成してください。');
  const head = git('rev-parse', 'HEAD');
  if (git('rev-parse', '--verify', 'refs/tags/' + tag + '^{commit}') !== head ||
      !git('rev-list', '--first-parent', '--merges', 'refs/heads/main').split('\n').includes(head)) {
    throw new Error('タグ、HEAD、mainの取り込みコミットが一致しません。');
  }
  const beforeMerge = JSON.parse(git('show', head + '^2:package.json'));
  if ('v' + beforeMerge.version !== tag) throw new Error('作業ブランチの最終版とタグが一致しません。');
  return head;
}

/** 公式サンプルの形式と配布元を照合する。@param format 対応する保存形式 @param tag 本体タグ @param previewDir 試作本文の場所（正式版では省略） @returns 本文用のリンク先 */
async function sampleLink(format, tag, previewDir) {
  const path = officialSamplePath(format);
  if (!(await lstat(path)).isFile()) throw new Error('固定サンプルは通常ファイルに限ります。');
  const bytes = await readFile(path);
  const input = new Blob([bytes]);
  const zip = await PackageZip.open(input);
  const { fileInfo } = JSON.parse(new TextDecoder().decode(await zip.read('manifest.json')));
  if (fileInfo.format.formatVersion !== format.formatVersion || fileInfo.format.subsetVersion !== format.subsetVersion) {
    throw new Error('サンプルの配置先と保存形式が一致しません。');
  }
  await openForConversion(input);
  if (previewDir) return relative(previewDir, path);
  if (git('rev-parse', '--verify', 'refs/tags/' + tag + ':' + path) !== git('hash-object', '--', path)) {
    throw new Error('公式サンプルがリリースタグの内容と一致しません。');
  }
  return `https://raw.githubusercontent.com/yubird/StoryMapEditor/refs/tags/${tag}/${path}`;
}

/** 版別の配布物とリリース本文の下書きを用意する。@param なし @returns 出力完了 */
async function prepare() {
  const { positionals } = parseArgs({ allowPositionals: true });
  const [target, work] = positionals;
  const preview = target === 'preview';
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  const lock = JSON.parse(await readFile('package-lock.json', 'utf8'));
  if (lock.version !== version || lock.packages[''].version !== version) throw new Error('package.jsonとロックファイルの版が一致しません。');
  const tag = 'v' + version;
  if (preview) {
    if (positionals.length !== 2 || !isWorkFolder(work)) throw new Error('preview の後に作業フォルダ名を指定してください。');
  } else if (positionals.length !== 1 || target !== tag || !/^v[1-9]\d*\.\d+\.\d+$/.test(target)) {
    throw new Error('正式版にはアプリ版と一致する v1.0.0 以降のタグが必要です。試行は preview を使ってください。');
  }
  const commit = preview ? undefined : verifyTag(tag);
  const parent = preview ? resolve('output', work) : resolve('release');
  if (preview && !(await lstat('output')).isDirectory()) throw new Error('output には実ディレクトリが必要です。');
  if (!preview) await mkdir(parent, { recursive: true });
  if (!(await lstat(parent)).isDirectory()) throw new Error('出力先には実ディレクトリが必要です。');
  const destination = join(parent, tag);
  if (!preview && lstatSync(destination, { throwIfNoEntry: false })) throw new Error('同じ版の出力が既にあります。既存の配布物と下書きを確認してください。');

  const stage = await mkdtemp(join(parent, preview ? 'release-preview-' + tag + '-' : '.preparing-' + tag + '-'));
  try {
    execFileSync('npm', ['run', 'build:apps'], { stdio: 'inherit' });
    const { dataFormat } = JSON.parse(await readFile('dist/about.json', 'utf8'));
    const samples = [];
    for (const format of CONVERTER_FORMATS) {
      samples.push({ format, url: await sampleLink(format, tag, preview ? stage : undefined) });
    }
    const current = samples.find(/** 本体の書出形式を選ぶ。@param sample 公式サンプル @returns 現行形式か */ sample => formatLabel(sample.format) === formatLabel(dataFormat));
    if (!current) throw new Error('変換アプリが本体の保存形式に対応していません。');
    await WorkPackage.open(new Blob([await readFile(officialSamplePath(dataFormat))]));
    const older = samples.filter(/** 変換対象だけを選ぶ。@param sample 公式サンプル @returns 旧形式か */ sample => sample !== current);
    const image = await buildDmg(stage);
    execFileSync('shasum', ['-a', '256', '-c', image + '.sha256'], { cwd: stage, stdio: 'inherit' });
    const sha256 = (await readFile(join(stage, image + '.sha256'), 'utf8')).split(' ')[0];
    const bytes = (await stat(join(stage, image))).size;
    await writeFile(join(stage, 'release-notes.md'), draftReleaseNotes(image, current, older, preview), { flag: 'wx' });
    if (!preview) {
      if (verifyTag(tag) !== commit) throw new Error('作成中に対象コミットが変わりました。');
      await rename(stage, destination);
    }
    console.log(JSON.stringify({ preview, title: 'StoryMapEditor ' + tag, commit, directory: preview ? stage : destination,
      attachments: [image, image + '.sha256'], sample: current.url, samples, bytes, sha256, dataFormat }, null, 2));
  } catch (error) {
    await rm(stage, { recursive: true, force: true });
    throw error;
  }
}

await prepare();
