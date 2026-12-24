import { pillarBounds, pillarOverlapsShape } from '../floorplan/pillars.ts';
import { CANVAS_METRICS, wallMetrics } from '../canvas/metrics.ts';
import { planWallGeometry } from '../floorplan/render-cache.ts';
import type { Cell } from '../../models/map.ts';
import type { Floorplan } from '../floorplan/model.ts';
import { cell, key, point, position, rectangle } from '../../utils/grid.ts';
import { shapeMembership } from '../canvas/shape-index.ts';
import { objectBounds, type PlanObject } from './objects.ts';

/** 壁・塀の図面上の厚さ（m）。描画倍率と独立して配置計算に使う。 */
export const WALL_THICKNESS_METERS = CANVAS_METRICS.wall.thicknessMeters;
const EPSILON = 1e-8;
/**
 * 家具と壁の実面積の重なりを調べる。開口部も家具の設置先にはしない。
 * @param plan 間取り
 * @param item 候補
 * @returns 重なるか
 */
export function objectOverlapsWall(plan: Floorplan, item: PlanObject): boolean {
  for (const pillar of plan.pillars ?? []) {
    if (pillarOverlapsShape(pillar, item, plan.division)) {
      return true;
    }
  }
  const n = plan.division;
  const origin = position(item.origin, n);
  const half = (WALL_THICKNESS_METERS * n) / 2;
  const geometry = planWallGeometry(plan.walls, n);
  for (const wall of plan.walls) {
    const g = geometry.get(wall)!;
    const dx = Math.sign(g.end.x - g.start.x);
    const dy = Math.sign(g.end.y - g.start.y);
    const a = { x: g.start.x - dx * (g.junctionStart ? half : 0), y: g.start.y - dy * (g.junctionStart ? half : 0) };
    const b = { x: g.end.x + dx * (g.junctionEnd ? half : 0), y: g.end.y + dy * (g.junctionEnd ? half : 0) };
    const horizontal = a.y === b.y;
    const left = horizontal ? Math.min(a.x, b.x) : a.x - half;
    const right = horizontal ? Math.max(a.x, b.x) : a.x + half;
    const top = horizontal ? a.y - half : Math.min(a.y, b.y);
    const bottom = horizontal ? a.y + half : Math.max(a.y, b.y);
    for (const value of item.cells) {
      const at = cell(value);
      const x = origin.x + at.x;
      const y = origin.y + at.y;
      if (x < right - EPSILON && x + 1 > left + EPSILON && y < bottom - EPSILON && y + 1 > top + EPSILON) {
        return true;
      }
    }
  }
  return false;
}
/**
 * 外周の辺を壁表面へ合わせる補正候補を求める。
 * @param plan 間取り
 * @param item 候補
 * @param scale 1mの画素数
 * @returns 軸別の補正候補
 */
export function wallSnapOffsets(
  plan: Floorplan,
  item: PlanObject,
  scale: number,
): { xs: Set<number>; ys: Set<number> } {
  const n = plan.division;
  const origin = position(item.origin, n);
  const half = wallMetrics(scale, n).halfCells;
  const threshold = wallMetrics(scale, n).snapCells;
  // セル境界へ丸めた家具を壁中心線から表面へ逃がす距離は、拡大時も必ず確保する。
  const xs = new Set<number>();
  const ys = new Set<number>();
  const occupied = shapeMembership(item.cells);
  for (const wall of plan.walls) {
    const a = position(wall.start, n);
    const b = position(wall.end, n);
    const horizontal = a.y === b.y;
    for (const value of item.cells) {
      const at = cell(value);
      const x = origin.x + at.x;
      const y = origin.y + at.y;
      for (const side of [-1, 1]) {
        const neighbor = horizontal ? key(at.x, at.y + side) : key(at.x + side, at.y);
        if (occupied.has(neighbor)) {
          continue;
        }
        const first = horizontal ? x : y;
        const low = horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
        const high = horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
        if (first + 1 <= low + EPSILON || first >= high - EPSILON) {
          continue;
        }
        const edge = (horizontal ? y : x) + (side > 0 ? 1 : 0);
        const surface = (horizontal ? a.y : a.x) - side * half;
        const delta = surface - edge;
        if (Math.abs(delta) <= threshold + EPSILON) {
          (horizontal ? ys : xs).add(delta);
        }
      }
    }
  }
  const pillarThreshold = wallMetrics(scale, n).snapCells;
  for (const pillar of plan.pillars ?? []) {
    const b = pillarBounds(pillar, n);
    for (const value of item.cells) {
      const at = cell(value);
      const x = origin.x + at.x;
      const y = origin.y + at.y;
      for (const side of [-1, 1]) {
        for (const axis of ['x', 'y'] as const) {
          if (occupied.has(key(at.x + (axis === 'x' ? side : 0), at.y + (axis === 'y' ? side : 0)))) {
            continue;
          }
          const start = axis === 'x' ? y : x;
          const low = axis === 'x' ? b.y : b.x;
          const high = low + (axis === 'x' ? b.height : b.width);
          if (start >= high || start + 1 <= low) {
            continue;
          }
          const target = axis === 'x' ? (side > 0 ? b.x : b.x + b.width) : side > 0 ? b.y : b.y + b.height;
          const current = (axis === 'x' ? x : y) + (side > 0 ? 1 : 0);
          const delta = target - current;
          if (Math.abs(delta) <= pillarThreshold + EPSILON) {
            (axis === 'x' ? xs : ys).add(delta);
          }
        }
      }
    }
  }
  return { xs, ys };
}
/**
 * 名前の絶対座標が図面内にあるか調べる。
 * @param plan 間取り
 * @param at 名前の分割座標
 * @returns 範囲内か
 */
export function objectLabelInside(plan: Floorplan, at: Cell): boolean {
  return at.x >= 0 && at.y >= 0 && at.x < plan.cols * plan.division && at.y < plan.rows * plan.division;
}

/**
 * 矩形を分割刻みで伸縮する。右・下の壁に接していればその辺を固定し、名前も本体に追従する。
 * @param plan 間取り
 * @param item 元の矩形
 * @param width 新しい幅（分割セル数）
 * @param height 新しい高さ（分割セル数）
 * @returns サイズ変更候補
 */
export function resizeObjectAtWalls(plan: Floorplan, item: PlanObject, width: number, height: number): PlanObject {
  const n = plan.division;
  const b = objectBounds(item, n);
  const origin = position(item.origin, n);
  const half = (WALL_THICKNESS_METERS * n) / 2;
  let right = false;
  let bottom = false;
  for (const wall of plan.walls) {
    const a = position(wall.start, n);
    const end = position(wall.end, n);
    if (
      a.x === end.x &&
      Math.abs(b.x + b.width - (a.x - half)) < EPSILON &&
      b.y < Math.max(a.y, end.y) &&
      b.y + b.height > Math.min(a.y, end.y)
    ) {
      right = true;
    }
    if (
      a.y === end.y &&
      Math.abs(b.y + b.height - (a.y - half)) < EPSILON &&
      b.x < Math.max(a.x, end.x) &&
      b.x + b.width > Math.min(a.x, end.x)
    ) {
      bottom = true;
    }
  }
  return {
    ...item,
    origin: point(origin.x + (right ? b.width - width : 0), origin.y + (bottom ? b.height - height : 0), n),
    cells: rectangle({ x: 0, y: 0 }, { x: width - 1, y: height - 1 }),
  };
}
