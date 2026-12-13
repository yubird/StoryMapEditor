import { readFile } from 'node:fs/promises';
import type { PackageFormat } from '../src/features/persistence/package-format.ts';

const headings = ['StoryMapEditorの改修内容', 'StoryMapConverterの改修内容', 'サンプルファイル', 'ダウンロードとインストール', '動作確認済み環境'];
const warning = '> 試作版の確認用です。公開には使用しないでください。';
export type Sample = { format: PackageFormat; url: string };

/** アプリ版とは独立した保存形式の表示名を返す。@param format 形式番号の組 @returns 表示名 */
export function formatLabel(format: PackageFormat): string {
  return 'v' + format.formatVersion + '.' + format.subsetVersion;
}

/** 照合済みの配布情報と、差分確認後に埋める欄を出力する。@param image DMG名 @param current 本体の公式サンプル @param older 変換用の旧形式サンプル @param preview 試作か @returns 本文の下書き */
export function draftReleaseNotes(image: string, current: Sample, older: Sample[], preview: boolean): string {
  const version = formatLabel(current.format);
  const lines = [
    '【要記入】全体の概要。旧版からの移行が必要なら、対象版と手順を冒頭で案内する。',
    '', '## ' + headings[0], '', '【要記入】本体の変更点を確認する。',
    '', '## ' + headings[1], '', '【要記入】変換アプリの変更点を確認する。',
    '', '## ' + headings[2], '',
    'StoryMapEditorが読み書きする保存形式は ' + version + ' です。',
    '', '- [公式サンプル（' + version + '）](' + current.url + ') を本体の「作品を開く」で選んでください。',
  ];
  for (const sample of older) {
    lines.push('- [変換用サンプル（' + formatLabel(sample.format) + '）](' + sample.url + ') はStoryMapConverterで ' + version + ' に変換してから本体で開けます。');
  }
  lines.push(
    '', '## ' + headings[3], '',
    'Apple Silicon搭載のMac向けです。`' + image + '` と `' + image + '.sha256` を同じフォルダにダウンロードしてください。',
    'ターミナルでそのフォルダに移動し、次のコマンドで照合できます。',
    '', '```sh', 'shasum -a 256 -c ' + image + '.sha256', '```', '',
    '`OK` と表示されたらDMGを開き、必要なアプリを「アプリケーション」フォルダにドラッグしてください。',
    '',
    '- **StoryMapEditor**　地図・間取りの作成と編集に使います。',
    '- **StoryMapConverter**　作品の形式変換、ワールドの縮尺の詳細化、構造チェックと一部のエラーの修復に使います。',
    '',
    'Developer IDによる署名とAppleの公証は行っていません。初回起動時にmacOSが警告を表示する場合があります。',
    '', '## ' + headings[4], '', '【要記入】対象版で確認したmacOS・CPU・メモリを記載する。',
  );
  if (preview) lines.unshift(warning, '');
  return lines.join('\n') + '\n';
}

/** 引き渡し前に両アプリの記載漏れや試作版の混入を拒否する。@param body 本文 @param preview 試作か @returns なし */
export function checkReleaseNotes(body: string, preview: boolean): void {
  if (preview !== body.startsWith(warning) || (!preview && body.includes(warning))) throw new Error('試作版の注意書きを確認してください。');
  if (body.includes('【要記入】')) throw new Error('リリースノートに未記入の欄があります。');
  const [summary, ...sections] = body.replace(warning, '').split(/^## /m);
  if (!summary.trim()) throw new Error('リリースの概要が必要です。');
  let previous = -1;
  for (const heading of headings) {
    const matches = sections.filter(/** 見出しを一致させる。@param section 節 @returns 対象の節か */ section => section.split('\n', 1)[0].trim() === heading);
    if (matches.length !== 1 || !matches[0].slice(heading.length).trim() || sections.indexOf(matches[0]) <= previous) {
      throw new Error('見出しの順序・重複・本文を確認してください（' + heading + '）。');
    }
    previous = sections.indexOf(matches[0]);
  }
}

if (import.meta.main) {
  const [path, flag] = process.argv.slice(2);
  if (!path || (flag && flag !== '--preview')) throw new Error('release-notes.md のパスを指定してください。試作時は --preview を付けます。');
  checkReleaseNotes(await readFile(path, 'utf8'), flag === '--preview');
  console.log('リリースノートの必須項目を確認しました。');
}
