import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findRegionRoute } from '../src/features/map/route-path.ts';
import type { CellKey } from '../src/models/map.ts';
/** 最短・経由順・断線・斜め抜け拒否を確認する。@param なし @returns なし */
function routes(): void {
  const roads=new Set<CellKey>();for(let x=0;x<=6;x++)for(let y=0;y<=4;y++)roads.add(`${x},${y}`);
  assert.equal(findRegionRoute(roads,['0,0','6,4'])!.length,11);const via=findRegionRoute(roads,['0,0','0,4','6,0'])!;assert.equal(via.length,15);assert.ok(via.includes('0,4'));assert.equal(findRegionRoute(new Set<CellKey>(['0,0','1,1']),['0,0','1,1']),null);assert.equal(findRegionRoute(roads,['0,0','99,99']),null);
}
test('道路の最短経路・順序付き経由・到達不可',routes);

import { findWorldRoute, worldRouteDistance } from '../src/features/world/route-path.ts';
import { WorldRoute } from '../src/features/world/route.ts';
import { RegionRoute } from '../src/features/map/route.ts';

test('角だけで接する道路はWorldRouteで接続しRegionRouteでは接続しない', /** モード別の接続条件と距離表示を確認する。@param なし @returns なし */ () => {
  const roads = new Set<CellKey>(['0,0', '1,1', '2,2']), stops: CellKey[] = ['0,0', '2,2'];
  const path = findWorldRoute(roads, stops)!; assert.deepEqual(path, ['0,0', '1,1', '2,2']); assert.equal(findRegionRoute(roads, stops), null);
  assert.ok(Math.abs(worldRouteDistance(path) - 2 * Math.SQRT2) < 1e-10);
  const world = new WorldRoute(); world.path = path; world.stops = stops;
  const meters = 4000 * Math.SQRT2; assert.ok(world.description({ cellMeters: 2000, division: 1 }).includes(`行程 ${meters.toLocaleString('ja-JP')}m`));
  assert.ok(world.description({ cellMeters: 2000, division: 1 }).includes(`普通：約${Math.ceil(meters / (4000 / 60))}分`));
  const region = new RegionRoute(); region.path = ['0,0', '1,0', '2,0']; region.stops = ['0,0', '2,0']; assert.ok(region.description({ cellMeters: 8, division: 4 }).includes('行程 4m'));
});

test('WorldRouteは斜めの距離重みを使い、指定順の経由点を通る', /** 最短距離・経由・不通・同一点を確認する。@param なし @returns なし */ () => {
  const roads = new Set<CellKey>(); for (let x = 0; x <= 6; x++) for (let y = 0; y <= 4; y++) roads.add(`${x},${y}`);
  const direct = findWorldRoute(roads, ['0,0', '6,4'])!; assert.ok(Math.abs(worldRouteDistance(direct) - (2 + 4 * Math.SQRT2)) < 1e-10);
  const via = findWorldRoute(roads, ['0,0', '0,4', '6,0'])!; assert.ok(via.includes('0,4')); assert.ok(Math.abs(worldRouteDistance(via) - (6 + 4 * Math.SQRT2)) < 1e-10);
  assert.equal(findWorldRoute(roads, ['0,0', '99,99']), null); assert.deepEqual(findWorldRoute(roads, ['0,0', '0,0']), ['0,0']); assert.equal(worldRouteDistance([]), 0);
  const alternatives = new Set<CellKey>(['0,0', '1,1', '2,2', '3,1', '4,0', '1,0', '2,0', '3,0']);
  assert.equal(worldRouteDistance(findWorldRoute(alternatives, ['0,0', '4,0'])!), 4);
});
