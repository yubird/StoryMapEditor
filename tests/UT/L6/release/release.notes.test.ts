/**
 * @file リリースノートに両アプリの変更内容と配布物の確認に必要な情報が揃うことを検証する。
 * @see [リリースノートの記載事項](../../../../docs/specs/application-version.md)
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkReleaseNotes, draftReleaseNotes } from '../../../../scripts/release-notes.ts';

const image = 'StoryMapEditor-1.1.0-arm64.dmg';
const current = { format: { formatVersion: 13, subsetVersion: 0 }, url: 'samples/current' };
const older = { format: { formatVersion: 12, subsetVersion: 0 }, url: 'samples/previous' };
const draft = draftReleaseNotes(image, current, [older], false);

/** 記入欄を例文で埋める。@param body 下書き @returns 完成例 */
function complete(body: string): string {
  return body.replace(/【要記入】全体.*/, '概要')
    .replace(/【要記入】本体.*/, '編集機能を追加。')
    .replace(/【要記入】変換.*/, '変換機能を追加。')
    .replace(/【要記入】対象版.*/, '確認したMac');
}

test('本体用と変換用のサンプルと同梱DMGの照合方法を案内する', /** 下書きを検査する。@param なし @returns なし */ () => {
  assert.ok(draft.includes('[公式サンプル（v13.0）](samples/current)'));
  assert.ok(draft.includes('[変換用サンプル（v12.0）](samples/previous)'));
  assert.ok(draft.includes('shasum -a 256 -c ' + image + '.sha256'));
  assert.ok(!draft.includes('改修なし'));
  assert.throws(/** 未記入欄を検査する。@param なし @returns なし */ () => checkReleaseNotes(draft, false), /未記入/);
});

test('改修なしを明記できるが、概要や各節の空欄・欠落・重複・順序違いを拒否する', /** 完成例の各欄を検査する。@param なし @returns なし */ () => {
  const body = complete(draft);
  checkReleaseNotes(body, false);
  for (const text of ['編集機能を追加。', '変換機能を追加。']) {
    checkReleaseNotes(body.replace(text, '改修なし。'), false);
  }
  for (const invalid of [
    body.replace('概要', ''), body.replace('変換機能を追加。', ''), body.replace('編集機能を追加。', ''),
    body.replace('## サンプルファイル', ''), body + '\n## 動作確認済み環境\n重複',
    body.replace('Editorの', 'TEMPの').replace('Converterの', 'Editorの').replace('TEMPの', 'Converterの'),
  ]) {
    assert.throws(/** 不備のある原稿を検査する。@param なし @returns なし */ () => checkReleaseNotes(invalid, false));
  }
});

test('試作と正式の原稿を混用しない', /** 試作注意書きを検査する。@param なし @returns なし */ () => {
  const preview = complete(draftReleaseNotes(image, current, [older], true));
  checkReleaseNotes(preview, true);
  assert.throws(/** 試作を正式として検査する。@param なし @returns なし */ () => checkReleaseNotes(preview, false), /試作版/);
  assert.throws(/** 正式を試作として検査する。@param なし @returns なし */ () => checkReleaseNotes(complete(draft), true), /試作版/);
});
