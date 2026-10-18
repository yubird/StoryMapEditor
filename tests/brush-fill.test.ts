import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enclosedFill, fillBoundary } from '../src/features/brush/fill.ts';
import { key } from '../src/utils/grid.ts';
import type { CellKey } from '../src/models/map.ts';

/** 閉じた範囲・穴・開放・斜めの境界と素材の区別を確認する。@param なし @returns なし */
function filling(): void {
  const paint: Partial<Record<CellKey, 'forest' | 'water'>> = {};
  for (let i = 2; i <= 8; i++) { paint[key(i, 2)] = 'forest'; paint[key(i, 8)] = 'forest'; paint[key(2, i)] = 'forest'; paint[key(8, i)] = 'forest'; }
  paint['5,5'] = 'water';
  const view = { paint, tracks: {} }, boundary = fillBoundary('forest', view);
  assert.equal(enclosedFill({ x: 4, y: 4 }, 16, 16, boundary)!.length, 25);
  assert.equal(enclosedFill({ x: 4, y: 4 }, 16, 16, fillBoundary('water', view)), null);
  assert.deepEqual(enclosedFill({ x: 2, y: 2 }, 16, 16, boundary), []);
  assert.equal(enclosedFill({ x: 0, y: 0 }, 16, 16, boundary), null);
  delete paint['5,2']; assert.equal(enclosedFill({ x: 4, y: 4 }, 16, 16, boundary), null);
  const diamond = new Set<CellKey>(); for (let y = 2; y <= 8; y++) for (let x = 2; x <= 8; x++) if (Math.abs(x - 5) + Math.abs(y - 5) === 3) diamond.add(key(x, y));
  assert.equal(enclosedFill({ x: 5, y: 5 }, 16, 16, fillBoundary('site', view, diamond))!.length, 13);
}
test('同一ブラシ閉塞の塗りつぶし・開放拒否・異素材・斜め境界', filling);
