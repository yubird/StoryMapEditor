/**
 * @file 同じ種類で端点が接する壁・塀を直線にまとめる。
 * @see [間取りの編集](../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import { cloneDrawing } from '../../models/tile-layer.ts';
import { point, position } from '../../utils/grid.ts';
import type { Floorplan, PlanWall } from './model.ts';

interface Interval {
  wall: PlanWall;
  index: number;
  low: number;
  high: number;
  horizontal: boolean;
  fixed: number;
}
/**
 * 同種で端点が接する直線をまとめる候補を作る。実行時だけ呼び出す。
 * @param source 元間取り
 * @returns 接続候補、対象の面数、接続後の面数
 */
export function connectWalls(source: Floorplan): { plan: Floorplan; count: number; groups: number } {
  const n = source.division;
  const lines = new Map<string, Interval[]>();
  for (let index = 0; index < source.walls.length; index++) {
    const wall = source.walls[index];
    const a = position(wall.start, n);
    const b = position(wall.end, n);
    const horizontal = a.y === b.y;
    const fixed = horizontal ? a.y : a.x;
    const low = horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
    const high = horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
    const key = `${wall.kind}:${horizontal}:${fixed}`;
    const items = lines.get(key) ?? [];
    items.push({ wall, index, low, high, horizontal, fixed });
    lines.set(key, items);
  }
  const chains: Interval[][] = [];
  for (const items of lines.values()) {
    items.sort(compare);
    let chain: Interval[] = [];
    for (const item of items) {
      if (chain.length && chain[chain.length - 1].high !== item.low) {
        if (chain.length > 1) {
          chains.push(chain);
        }
        chain = [];
      }
      chain.push(item);
    }
    if (chain.length > 1) {
      chains.push(chain);
    }
  }
  /**
   * 同一直線上の区間を並べる。
   * @param a 前要素
   * @param b 後要素
   * @returns 始点・終点・元順の差
   */
  function compare(a: Interval, b: Interval): number {
    return a.low - b.low || a.high - b.high || a.index - b.index;
  }
  const plan = cloneDrawing(source);
  const replacements = new Map<string, PlanWall>();
  const consumed = new Set<string>();
  const parents = new Map<string, { original: PlanWall; merged: PlanWall }>();
  let count = 0;
  for (const chain of chains) {
    let base = chain[0];
    for (const item of chain) {
      if (item.index < base.index) {
        base = item;
      }
    }
    const a = position(base.wall.start, n);
    const b = position(base.wall.end, n);
    const dx = Math.sign(b.x - a.x);
    const dy = Math.sign(b.y - a.y);
    const lo = chain[0].low;
    const hi = chain[chain.length - 1].high;
    const start = dx + dy > 0 ? lo : hi;
    const end = dx + dy > 0 ? hi : lo;
    const merged: PlanWall = {
      ...structuredClone(base.wall),
      start: point(base.horizontal ? start : base.fixed, base.horizontal ? base.fixed : start, n),
      end: point(base.horizontal ? end : base.fixed, base.horizontal ? base.fixed : end, n),
    };
    for (const item of chain) {
      parents.set(item.wall.id, { original: item.wall, merged });
      if (item !== base) {
        consumed.add(item.wall.id);
      }
    }
    replacements.set(base.wall.id, merged);
    count += chain.length;
  }
  for (const fixture of plan.fixtures) {
    const parent = parents.get(fixture.parentId);
    if (!parent) {
      continue;
    }
    const origin = position(parent.merged.start, n);
    const end = position(parent.merged.end, n);
    const dx = Math.sign(end.x - origin.x);
    const dy = Math.sign(end.y - origin.y);
    const old = position(parent.original.start, n);
    const s = position(fixture.start, n);
    const e = position(fixture.end, n);
    const first = (old.x + s.x - origin.x) * dx + (old.y + s.y - origin.y) * dy;
    const last = (old.x + e.x - origin.x) * dx + (old.y + e.y - origin.y) * dy;
    fixture.parentId = parent.merged.id;
    fixture.start = point(dx * Math.min(first, last), dy * Math.min(first, last), n);
    fixture.end = point(dx * Math.max(first, last), dy * Math.max(first, last), n);
  }
  plan.walls = [];
  for (const wall of source.walls) {
    if (!consumed.has(wall.id)) {
      plan.walls.push(replacements.get(wall.id) ?? structuredClone(wall));
    }
  }
  return { plan, count, groups: chains.length };
}
