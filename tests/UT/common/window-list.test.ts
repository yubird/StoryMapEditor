import { test } from 'node:test';
import assert from 'node:assert/strict';
import { documentWindowTitles } from '../../../src/desktop/window-list.ts';

/** 未読込と固有名は連番なしで表示する。@param なし @returns なし */
function uniqueNames(): void {
  assert.deepEqual(documentWindowTitles([]), []);
  assert.deepEqual(documentWindowTitles([{ id: 1, name: null, readOnly: false }, { id: 2, name: '岡山城下', readOnly: true }]), [{ id: 1, title: 'マップ未作成' }, { id: 2, title: '岡山城下（閲覧）' }]);
}
/** 編集と閲覧をまたぐ同名へ作成順に番号を付ける。@param なし @returns なし */
function duplicateNames(): void {
  assert.deepEqual(documentWindowTitles([{ id: 7, name: '岡山城下', readOnly: false }, { id: 3, name: '長船村', readOnly: true }, { id: 2, name: '岡山城下', readOnly: true }]), [{ id: 7, title: '岡山城下（1）' }, { id: 3, title: '長船村（閲覧）' }, { id: 2, title: '岡山城下（2）（閲覧）' }]);
  assert.deepEqual(documentWindowTitles([{ id: 1, name: null, readOnly: true }, { id: 2, name: null, readOnly: true }]), [{ id: 1, title: 'マップ未作成（1）（閲覧）' }, { id: 2, title: 'マップ未作成（2）（閲覧）' }]);
}
/** 閉じる・改名した後は現在の同名集合から番号を計算し直す。@param なし @returns なし */
function changedNames(): void {
  assert.deepEqual(documentWindowTitles([{ id: 2, name: '地域', readOnly: true }]), [{ id: 2, title: '地域（閲覧）' }]);
  assert.deepEqual(documentWindowTitles([{ id: 1, name: '改名後', readOnly: false }, { id: 2, name: '地域', readOnly: true }]), [{ id: 1, title: '改名後' }, { id: 2, title: '地域（閲覧）' }]);
}
test('ウィンドウ一覧の空集合・未読込・固有名', uniqueNames);
test('ウィンドウ一覧の同名連番と閲覧接尾辞', duplicateNames);
test('ウィンドウ一覧の削除・改名後の連番解除', changedNames);
