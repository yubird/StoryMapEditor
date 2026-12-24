/**
 * @file 補助画面の位置を復元し、操作できない位置から作品画面側に戻す条件を確認する。
 * @see [アプリの画面とメニュー](../../../docs/specs/L4/ui.application-menu.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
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

/** 操作ガイドとライセンスの復帰位置は負座標と狭い作業領域を考慮する。@param なし @returns なし */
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
