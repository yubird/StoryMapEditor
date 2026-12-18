import { test } from 'node:test';
import assert from 'node:assert/strict';
import { documentWindowTitles } from '../../../src/desktop/window-list.ts';
import { centeredHelpBounds, filterBounds, titleReachable } from '../../../src/desktop/auxiliary-position.ts';

/** 左上の別画面の負座標と、画面切断や移動で操作不能になった状態を区別する。@param なし @returns なし */
function filterPosition(): void {
  const main = { x: 0, y: 31, width: 2560, height: 1343 };
  const left = { x: -1440, y: -491, width: 1440, height: 2529 };
  const panel = { x: -1250, y: -360, width: 400, height: 650 };
  assert.ok(titleReachable(panel, [main, left]));
  assert.ok(!titleReachable(panel, [main]));
  assert.ok(!titleReachable({ ...panel, x: -2075, y: 220 }, [main, left]));
  assert.ok(!titleReachable({ ...panel, x: 100, y: -60 }, [main, left]));
  assert.ok(titleReachable({ ...panel, x: -200, y: 100 }, [main]));
  const owner = { x: 25, y: 125, width: 1370, height: 920 };
  assert.deepEqual(filterBounds(owner, main, panel), { x: 979, y: 165, width: 400, height: 650 });
  assert.deepEqual(filterBounds({ ...owner, x: -1000, y: 1500 }, left), { x: -338, y: 1228, width: 338, height: 810 });
}
test('選択フィルターは別画面の配置を保ち、操作できない位置から作品側へ戻せる', filterPosition);

/** 閲覧画面の復帰位置は負座標と狭い作業領域を考慮する。@param なし @returns なし */
function helpPosition(): void {
  const left = { x: -1440, y: -491, width: 1440, height: 2529 };
  const help = { x: -2500, y: 220, width: 1100, height: 820 };
  assert.ok(!titleReachable(help, [left]));
  const restored = centeredHelpBounds(help, left);
  assert.deepEqual(restored, { x: -1270, y: 363, width: 1100, height: 820 });
  assert.ok(titleReachable(restored, [left]));
  const small = { x: 0, y: 31, width: 980, height: 740 };
  assert.deepEqual(centeredHelpBounds(help, small), small);
}
test('操作ガイドとライセンスは画面外から作業領域内へ戻せる', helpPosition);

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
