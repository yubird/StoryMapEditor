import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import type { CellKey } from '../../../src/models/map.ts';
import { roadTunnelPath } from '../../../src/features/tunnel/road-path.ts';

test('道路上の連続経路を中央寄りに求める', /** 幅のある直線道路の経路を調べる。@param なし @returns なし */ () => {
  const roads = new Set<CellKey>(); for (let x = 0; x < 10; x++) for (let y = 0; y < 5; y++) roads.add(`${x},${y}`);
  const path = roadTunnelPath(roads, '0,2', '9,2'); ok(path); deepStrictEqual(path[0], { x: .5, y: 2.5 }); deepStrictEqual(path.at(-1), { x: 9.5, y: 2.5 });
  equal(path.every(/** 中央の行に収まるか調べる。@param p 経路座標 @returns 中央ならtrue */ p => p.y === 2.5), true);
});
test('道が接続しない場合と同じ坑口は経路を作らない', /** 不正な始終点を調べる。@param なし @returns なし */ () => {
  const roads = new Set<CellKey>(['0,0', '1,1']); equal(roadTunnelPath(roads, '0,0', '1,1'), null); equal(roadTunnelPath(roads, '0,0', '0,0'), null); equal(roadTunnelPath(roads, '0,0', '2,0'), null);
});
