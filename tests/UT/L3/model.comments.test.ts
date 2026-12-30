/**
 * @file コメント本文と章の所属を編集したときの整合性を確認する。
 * @see [コメントと一覧の操作](../../../docs/specs/L5/editor.comments.md)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { editComment, moveComment, normalizeCommentText, reorderEntries, type WorkComment } from '../../../src/features/comments/model.ts';

test('コメントの文字数はUnicode文字で数え、改行を正規化する', /** メモと補足の上限を確認する。@param なし @returns なし */ () => {
  assert.deepEqual(normalizeCommentText('a\r\nb\rc', []), { memo: 'a\nb\nc', tags: [] });
  assert.equal([...normalizeCommentText('😀'.repeat(1024), ['😀'.repeat(64)]).memo].length, 1024);
  assert.throws(() => normalizeCommentText('😀'.repeat(1025), []));
  assert.throws(() => normalizeCommentText('', ['x\ny']));
  assert.throws(() => normalizeCommentText('', ['😀'.repeat(65)]));
  assert.equal(normalizeCommentText('', ['一', '二', '三', '四', '五']).tags.length, 5);
  for (const tags of [[''], ['　 '], ['一', '二', '三', '四', '五', '六']]) {
    assert.throws(/** 不正なタグや件数を拒否する。@param なし @returns なし */ () => normalizeCommentText('', tags), /補足/);
  }
});

test('コメント内容の変更だけが更新日時を変える', () => {
  const comment: WorkComment = { commentId: 'id', commentTarget: 'world', position: { X: 1, Y: 2, SX: 0, SY: 0 }, scenarioItemId: 'item', order: 0, memo: 'a\nb', createdTimestamp: 'old', updatedTimestamp: 'old' };
  assert.equal(editComment(comment, 'item', 'a\r\nb', [], 'new').updatedTimestamp, 'old');
  assert.equal(editComment(comment, 'item', 'changed', [], 'new').updatedTimestamp, 'new');
  assert.equal(editComment(comment, 'item', comment.memo, ['補足'], 'new').updatedTimestamp, 'new');
  assert.equal(editComment({ ...comment, tags: ['補足'] }, 'item', comment.memo, ['補足'], 'new').updatedTimestamp, 'old');
  assert.equal(moveComment(comment, { X: 3, Y: 4, SX: 0, SY: 0 }).updatedTimestamp, 'old');
  assert.equal(comment.position.X, 1);
});

test('並べ替えは元の配列を変更せず順序を振り直す', () => {
  const entries = [{ id: 'a', order: 0 }, { id: 'b', order: 1 }, { id: 'c', order: 2 }];
  assert.deepEqual(reorderEntries(entries, 0, 2), [{ id: 'b', order: 0 }, { id: 'c', order: 1 }, { id: 'a', order: 2 }]);
  assert.equal(entries[0].id, 'a');
  assert.throws(() => reorderEntries(entries, -1, 1));
});

import { parseCommentData } from '../../../src/features/comments/model.ts';
test('任意層の飛ばし入力と任意層の後の必須設定を拒否する', /** 構成と所属の入力境界を検証する。@param なし @returns なし */ () => {
  const layers = [{ name: '章', type: 'integer' as const }, { name: '話', type: 'integer' as const, optional: true }, { name: '場面', type: 'string' as const, optional: true }];
  assert.throws(/** 空欄の層より下に値を入れる。@param なし @returns 検証済みの入力 */ () => parseCommentInput(layers, ['1', '', '場面'], '', []), /上位の層/);
  const values = { name0: '章', enabled1: 'true', name1: '話', enabled2: 'true', name2: '場面', optional1: 'true', optional2: 'false' };
  assert.throws(/** 下位層を必須にする。@param なし @returns 確定値 */ () => parseScenarioLayers(layers, values), /第3層も任意/);
});
test('シナリオの末端層だけを外し、確定時にコメントの所属を再確認する', /** 下書きと確定値を分け、使用層を保護する。@param なし @returns なし */ () => {
  const layers = [{ name: '章', type: 'integer' as const }, { name: '話', type: 'string' as const, optional: false }, { name: '場面', type: 'integer' as const, optional: false }];
  const values = { name0: '章', enabled1: 'true', name1: '話', enabled2: 'false' };
  const data: import('../../../src/features/comments/model.ts').CommentData = { comments: [], scenarioItems: [] };
  const target = { commentTarget: 'world' as const, position: { X: 0, Y: 0, SX: 0, SY: 0 } };
  applyComment(data, { path: [1, '出会い'], memo: '', tags: [] }, target);
  assert.deepEqual(parseScenarioLayers(layers, values, data), layers.slice(0, 2));
  assert.throws(/** 使用中の第2層まで外す。@param なし @returns 確定値 */ () => parseScenarioLayers(layers, { ...values, enabled1: 'false' }, data), /コメント/);
  assert.throws(/** 途中の層を飛ばす。@param なし @returns 確定値 */ () => parseScenarioLayers(layers, { ...values, enabled1: 'false', enabled2: 'true' }, data), /第2層から/);
  applyComment(data, { path: [1, '出会い', 1], memo: '', tags: [] }, target);
  assert.throws(/** 下書き後に使用中になった層を外す。@param なし @returns 確定値 */ () => parseScenarioLayers(layers, values, data), /コメント/);
  assert.equal(layers.length, 3);
});
test('Scenarioの任意入力は第2層以降に明示し、必須層の前には置けない', /** 保存構成の正常値と不正値を確認する。@param なし @returns なし */ () => {
  const data = { scenarioItems: [], comments: [] }, first = { name: '章', type: 'integer' }, second = { name: '話', type: 'integer', optional: false }, third = { name: '場面', type: 'string', optional: true };
  assert.deepEqual(parseCommentData([first, second, third], data, new Map(), 64, 64).layers, [first, second, third]);
  assert.throws(/** 必須設定の欠落を拒否する。@param なし @returns なし */ () => parseCommentData([first, { name: '話', type: 'integer' }], data, new Map(), 64, 64));
  assert.throws(/** 不正な値を拒否する。@param なし @returns なし */ () => parseCommentData([first, { ...second, optional: 'true' }], data, new Map(), 64, 64));
  assert.throws(/** 上位任意・下位必須を拒否する。@param なし @returns なし */ () => parseCommentData([first, { ...second, optional: true }, { ...third, optional: false }], data, new Map(), 64, 64));
});
test('Scenarioとコメントの参照・座標が不正なら拒否する', /** 読み込み時の構造を検証する。@param なし @returns なし */ () => {
  const layers = [{ name: '章', type: 'integer' }], id = '30000000-0000-4000-8000-000000000001';
  const data = { scenarioItems: [{ id, parentId: null, value: 1, order: 0 }], comments: [{ commentId: '40000000-0000-4000-8000-000000000001', commentTarget: 'world', position: { anchor: 'center', X: 0, Y: 1, SX: 0, SY: 0 }, scenarioItemId: id, order: 0, memo: '', createdTimestamp: '2026-11-12T00:00:00.000Z', updatedTimestamp: '2026-11-12T00:00:00.000Z' }] };
  assert.equal(parseCommentData(layers, data, new Map(), 64, 64).data.comments.length, 1);
  const brokenParent = structuredClone(data); brokenParent.scenarioItems[0].parentId = id as never;
  assert.throws(/** 循環を拒否する。@param なし @returns なし */ () => parseCommentData(layers, brokenParent, new Map(), 64, 64));
  const brokenPosition = structuredClone(data); brokenPosition.comments[0].position.X = 64;
  assert.throws(/** 範囲外を拒否する。@param なし @returns なし */ () => parseCommentData(layers, brokenPosition, new Map(), 64, 64));
  const brokenReference = structuredClone(data); brokenReference.comments[0].scenarioItemId = 'missing';
  assert.throws(/** 未登録の所属を拒否する。@param なし @returns なし */ () => parseCommentData(layers, brokenReference, new Map(), 64, 64));
});

import { parseCommentInput, parseScenarioLayers, reorderCommentList } from '../../../src/features/comments/editing.ts';
import { shiftComments } from '../../../src/features/comments/grid.ts';
import { createDocument, addEdge } from '../../../src/features/map/document.ts';
import { applyComment, compareCommentOrder, retainCommentOrder, scenarioPath } from '../../../src/features/comments/editing.ts';
import { History } from '../../../src/features/history/history.ts';
test('地域・間取りコメントの所属、行列追従、削除拒否と履歴', /** 各図面の独立した座標を検証する。@param なし @returns なし */ () => {
  const doc = createDocument(), data = { scenarioItems: [], comments: [] } as import('../../../src/features/comments/model.ts').CommentData;
  doc.workComments = { regionId: 'region', layers: [{ name: '話', type: 'integer' }], data };
  const region = applyComment(data, { path: [1], memo: '地域', tags: [] }, { commentTarget: 'region', regionId: 'region', position: { X: 2, Y: 3, SX: 1, SY: 2 } });
  const floor = applyComment(data, { path: [1], memo: '階', tags: [] }, { commentTarget: 'floorplan', regionId: 'region', floorplanId: 'plan', floorId: 2, position: { X: 2, Y: 3, SX: 1, SY: 2 } });
  assert.deepEqual(scenarioPath(data, floor.scenarioItemId), [1]); const before = structuredClone(doc), history = new History(); addEdge(doc, 'left', 2); history.record(before, doc);
  assert.equal(region.position.X, 4); assert.equal(floor.position.X, 2); assert.equal(history.undo(doc).workComments!.data.comments[0].position.X, 2);
  shiftComments(doc, 'plan', 'y', 0, 3); assert.equal(floor.position.Y, 6); assert.equal(region.position.Y, 3);
  assert.throws(/** コメントのある列を削除する。@param なし @returns なし */ () => shiftComments(doc, 'plan', 'x', 2, -1), /コメント/);
});
test('一覧の並べ替えは同じ親の中だけで順序を更新する', /** 異なる所属への移動を拒否する。@param なし @returns なし */ () => {
  const data = { scenarioItems: [], comments: [] } as import('../../../src/features/comments/model.ts').CommentData;
  const a = applyComment(data, { path: [1], memo: 'a', tags: [] }, { commentTarget: 'world', position: { X: 0, Y: 0, SX: 0, SY: 0 } });
  const b = applyComment(data, { path: [1], memo: 'b', tags: [] }, { commentTarget: 'world', position: { X: 0, Y: 0, SX: 0, SY: 0 } });
  const c = applyComment(data, { path: [2], memo: 'c', tags: [] }, { commentTarget: 'world', position: { X: 0, Y: 0, SX: 0, SY: 0 } });
  assert.equal(reorderCommentList(data, { kind: 'reorder', id: b.commentId, target: a.commentId, placement: 'before' }), true); assert.equal(b.order, 0); assert.equal(a.order, 1);
  assert.equal(reorderCommentList(data, { kind: 'reorder', id: b.commentId, target: a.commentId, placement: 'after' }), true); assert.equal(b.order, 1); assert.equal(a.order, 0);
  assert.equal(reorderCommentList(data, { kind: 'reorder', id: b.commentId, target: c.commentId, placement: 'after' }), false);
});

test('構成初回登録は整数を現在の順序に挿入し、文字列と追加コメントは末尾に置く', /** 手動順とUndo・Redoを確認する。@param なし @returns なし */ () => {
  const data: import('../../../src/features/comments/model.ts').CommentData = { scenarioItems: [], comments: [] };
  /** 所属を指定してコメントを追加する。@param path 構成値 @returns 追加したコメント */
  function add(path: (string | number)[]): WorkComment {
    return applyComment(data, { path, memo: 'メモ', tags: [] }, { commentTarget: 'world', position: { X: 0, Y: 0, SX: 0, SY: 0 } });
  }
  /** 指定した親の下の構成を表示順に取得する。@param parentId 親ID @returns 構成値 */
  function ordered(parentId: string | null): (string | number)[] {
    return data.scenarioItems.filter(/** 兄弟だけを取得する。@param entry 項目 @returns 同じ親か */ entry => entry.parentId === parentId).sort(compareCommentOrder).map(/** 構成値を取り出す。@param entry 項目 @returns 構成値 */ entry => entry.value);
  }
  const first = add([1, 'シーン3']);
  add([3, 'シーン1']); const four = add([4]); const five = add([5]);
  assert.equal(reorderCommentList(data, { kind: 'reorder', id: four.scenarioItemId, target: five.scenarioItemId, placement: 'after' }), true);
  assert.deepEqual(ordered(null), [1, 3, 5, 4]);
  const before = structuredClone(data);
  add([2, 'シーン2']);
  assert.deepEqual(ordered(null), [1, 2, 3, 5, 4]);
  const after = structuredClone(data);
  retainCommentOrder(data, before); retainCommentOrder(before, after);
  assert.deepEqual(after, data);
  const one = data.scenarioItems[0].id;
  add([1, 'シーン1']); assert.deepEqual(ordered(one), ['シーン3', 'シーン1']);
  const second = add([1, 'シーン3']);
  reorderCommentList(data, { kind: 'reorder', id: second.commentId, target: first.commentId, placement: 'before' });
  const third = add([1, 'シーン3']);
  assert.deepEqual([second.order, first.order, third.order], [0, 1, 2]);
  assert.deepEqual(ordered(null), [1, 2, 3, 5, 4]);
});

import { deleteMapLines, mapLinesOccupied } from '../../../src/features/map/row-column-edit.ts';
test('コメントの所属変更で空になった子項目と親項目を整理する', /** 他の枝を保持し最後の移動で親も消す。@param なし @returns なし */ () => {
  const data: import('../../../src/features/comments/model.ts').CommentData = { scenarioItems: [], comments: [] };
  const target = { commentTarget: 'world', position: { X: 0, Y: 0, SX: 0, SY: 0 } } as const;
  const first = applyComment(data, { path: [1, 2], memo: '', tags: [] }, target);
  const second = applyComment(data, { path: [1, 4], memo: '', tags: [] }, target);
  const oldFirst = first.scenarioItemId;
  applyComment(data, { path: [3, 2], memo: '', tags: [] }, target, first);
  assert.equal(data.scenarioItems.some(/** 移動元を探す。@param item 構成項目 @returns 一致するか */ item => item.id === oldFirst), false);
  assert.deepEqual(scenarioPath(data, second.scenarioItemId), [1, 4]);
  applyComment(data, { path: [3, 2], memo: '', tags: [] }, target, second);
  assert.deepEqual(data.scenarioItems.map(/** 残る値を得る。@param item 構成項目 @returns 構成値 */ item => item.value), [3, 2]);
  assert.deepEqual([first.order, second.order], [0, 1]);
});

test('地域の外周コメントは内容削除の確認後だけ削除しUndoで復元する', /** コメントも外周削除の内容として扱う。@param なし @returns なし */ () => {
  const doc = createDocument(32,32); doc.workComments = { regionId: 'region', layers: [{ name: '話', type: 'integer' }], data: { scenarioItems: [], comments: [] } };
  applyComment(doc.workComments.data, { path: [1], memo: '端', tags: [] }, { commentTarget: 'region', regionId: 'region', position: { X: 0, Y: 0, SX: 0, SY: 0 } });
  assert.equal(mapLinesOccupied(doc, 'x', 0, 0), true); assert.throws(/** 未確認の削除を試す。@param なし @returns なし */ () => deleteMapLines(doc, 'x', 0, 0)); const before = structuredClone(doc); deleteMapLines(doc, 'x', 0, 0, true); assert.deepEqual(doc.workComments.data, { scenarioItems: [], comments: [] }); const history = new History(); history.record(before,doc); assert.deepEqual(history.undo(doc).workComments!.data, before.workComments!.data);
});
