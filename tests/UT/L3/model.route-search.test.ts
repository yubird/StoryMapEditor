import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findRegionRoute } from '../../../src/features/map/route-path.ts';
import type { CellKey } from '../../../src/models/map.ts';
/** 最短・経由順・断線・斜め抜け拒否を確認する。@param なし @returns なし */
function routes(): void {
  const roads=new Set<CellKey>();for(let x=0;x<=6;x++)for(let y=0;y<=4;y++)roads.add(`${x},${y}`);
  assert.equal(findRegionRoute(roads,['0,0','6,4'])!.length,11);const via=findRegionRoute(roads,['0,0','0,4','6,0'])!;assert.equal(via.length,15);assert.ok(via.includes('0,4'));assert.equal(findRegionRoute(new Set<CellKey>(['0,0','1,1']),['0,0','1,1']),null);assert.equal(findRegionRoute(roads,['0,0','99,99']),null);
}
test('道路の最短経路・順序付き経由・到達不可',routes);
