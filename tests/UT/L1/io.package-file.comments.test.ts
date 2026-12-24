/**
 * @file 章構成の整理とコメントの補足・位置指定が保存形式の条件に従うことを確認する。
 * @see [保存・読み込みと互換処理](../../../docs/specs/L1/io.package-file.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WorkPackage } from '../../../src/features/persistence/work-package.ts';
import { changedZip } from '../../helpers/package-sample.ts';

test('14.0で旧コメント項目と不正な補足を拒否する', /** 旧コメント項目と不正な配列を拒否する。@param なし @returns 完了 */ async () => {
  const old = await changedZip('comments.json', /** 廃止済みのファイル名を設定する。@param value コメントJSON @returns なし */ value => { value.comments[0].fileName = 'chapter1/002.txt'; });
  await assert.rejects(WorkPackage.open(old), /コメント/);
  for (const tags of [null, 'タグ', [null], ['　'], ['改\n行'], Array(6).fill('タグ')]) {
    const invalid = await changedZip('comments.json', /** タグに不正値を設定する。@param value コメントJSON @returns なし */ value => { value.comments[0].tags = tags; });
    await assert.rejects(WorkPackage.open(invalid), /補足|コメント/);
  }
});

test('既存作品に残った空の構成を読込時に除き、次回保存に反映する', /** 読み込みと保存の前後で使用中の階層と原本を確認する。@param なし @returns 完了 */ async () => {
  const emptyRoot = '30000000-0000-4000-8000-000000000003', emptyChild = '30000000-0000-4000-8000-000000000004', emptySibling = '30000000-0000-4000-8000-000000000005';
  const blob = await changedZip('comments.json', /** 空の枝と空の兄弟を追加する。@param data 保存値 @returns なし */ data => {
    data.scenarioItems.push({ id: emptyRoot, parentId: null, value: 2, order: 1 }, { id: emptyChild, parentId: emptyRoot, value: 1, order: 0 }, { id: emptySibling, parentId: data.scenarioItems[0].id, value: 3, order: 1 });
  });
  const work = await WorkPackage.open(blob), decoder = new TextDecoder();
  assert.deepEqual(work.commentData.scenarioItems.map(/** 残る構成を得る。@param item 項目 @returns 値 */ item => item.value), [1, 2]);
  assert.equal(JSON.parse(decoder.decode((await work.copyFiles()).get('comments.json'))).scenarioItems.length, 5);
  const saved = await WorkPackage.open(await work.encodeWorld(work.drawingBase(), '2026-11-22T00:00:00.000Z'));
  const expected = structuredClone(work.commentData);
  for (const comment of expected.comments) if (comment.commentTarget === 'world') comment.position.anchor = 'center';
  assert.deepEqual(JSON.parse(decoder.decode((await saved.copyFiles()).get('comments.json'))), expected);
});

test('v14.0のワールドコメントに限り中央または交点を必須とする', /** 編集した交点の保存と対象ごとの不正な位置指定を確認する。@param なし @returns 完了 */ async () => {
  const blob = await changedZip('comments.json', /** ワールドコメントを交点にする。@param data コメント一覧 @returns なし */ data => { data.comments[0].position.anchor = 'corner'; });
  const work = await WorkPackage.open(blob), state = work.drawingBase();
  state.commentData.comments[0].position.X++;
  const reopened = await WorkPackage.open(await work.encodeWorld(state, '2026-12-13T00:00:00.000Z'));
  assert.deepEqual(reopened.commentData.comments[0].position, { X: 9, Y: 12, SX: 0, SY: 0, anchor: 'corner' });
  for (const index of [0, 1, 2]) {
    const invalid = await changedZip('comments.json', /** ワールドの指定を消し、他の対象には交点を指定する。@param data コメント一覧 @returns なし */ data => {
      data.comments[index].position.anchor = index === 0 ? undefined : 'corner';
    });
    await assert.rejects(WorkPackage.open(invalid), /コメント/);
  }
});
