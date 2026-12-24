import type { Cell } from '../../models/map.ts';
import { point, position } from '../../utils/grid.ts';
import type { PlanWall } from './model.ts';

/**
 * 壁の始点と終点を同じ量だけ平行移動する。
 * @param wall 元の壁
 * @param delta サブガイド移動量
 * @param n 分割数
 * @returns 移動候補
 */
export function translateWall(wall: PlanWall, delta: Cell, n: number): PlanWall {
  const a = position(wall.start, n);
  const b = position(wall.end, n);
  return { ...wall, start: point(a.x + delta.x, a.y + delta.y, n), end: point(b.x + delta.x, b.y + delta.y, n) };
}
/**
 * 平行する中心線の間隔が1セル未満、または同一直線で重なるか調べる。
 * @param wall 候補
 * @param walls 他の壁・塀
 * @param n 分割数
 * @returns 間隔不足か
 */
export function parallelTooClose(wall: PlanWall, walls: PlanWall[], n: number): boolean {
  const a = position(wall.start, n);
  const b = position(wall.end, n);
  const horizontal = a.y === b.y;
  for (const other of walls) {
    if (other.id === wall.id) {
      continue;
    }
    const c = position(other.start, n);
    const d = position(other.end, n);
    if (horizontal !== (c.y === d.y)) {
      continue;
    }
    const gap = horizontal ? Math.abs(a.y - c.y) : Math.abs(a.x - c.x);
    const lo = horizontal
      ? Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x))
      : Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y));
    const hi = horizontal
      ? Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x))
      : Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y));
    if (gap < 1 && lo < hi) {
      return true;
    }
  }
  return false;
}
/**
 * 直交する中心線の内部同士が交差するか調べる。端点接続は許可する。
 * @param wall 移動候補
 * @param walls 他の壁・塀
 * @param n 分割数
 * @returns 横切るか
 */
export function crossesWall(wall: PlanWall, walls: PlanWall[], n: number): boolean {
  const a = position(wall.start, n);
  const b = position(wall.end, n);
  const horizontal = a.y === b.y;
  for (const other of walls) {
    if (other.id === wall.id) {
      continue;
    }
    const c = position(other.start, n);
    const d = position(other.end, n);
    if (horizontal === (c.y === d.y)) {
      continue;
    }
    const x = horizontal ? c.x : a.x;
    const y = horizontal ? a.y : c.y;
    const h1 = horizontal ? a : c;
    const h2 = horizontal ? b : d;
    const v1 = horizontal ? c : a;
    const v2 = horizontal ? d : b;
    if (x > Math.min(h1.x, h2.x) && x < Math.max(h1.x, h2.x) && y > Math.min(v1.y, v2.y) && y < Math.max(v1.y, v2.y)) {
      return true;
    }
  }
  return false;
}
