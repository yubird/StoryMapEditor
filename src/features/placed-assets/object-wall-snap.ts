/**
 * @file 家具・景観と壁・塀・柱の重なりを判定し、壁際の矩形の伸縮位置を求める。
 * @see [家具・景観・駅と光源](../../../docs/specs/L5/editor.placed-objects.md)
 */
import { shapeOverlapsBounds } from './shape-bounds.ts';
import { pillarOverlapsShape } from '../floorplan/pillars.ts';
import { CANVAS_METRICS } from '../canvas/metrics.ts';
import { planWallGeometry, type WallGeometry } from '../floorplan/render-cache.ts';
import type { Bounds, Cell } from '../../models/map.ts';
import type { Floorplan } from '../floorplan/model.ts';
import { point, position, rectangle } from '../../utils/grid.ts';
import { objectBounds, type PlanObject } from './objects.ts';

/** 壁・塀の図面上の厚さ（m）。描画倍率と独立して配置計算に使う。 */
export const WALL_THICKNESS_METERS = CANVAS_METRICS.wall.thicknessMeters;
const EPSILON = 1e-8;
/**
 * 壁の接合部まで含め、衝突と吸着で同じ面を使う。
 * @param g 分割座標の壁芯と接合状態
 * @param half 壁厚の半分
 * @returns 壁が占める矩形
 */
export function wallBounds(g: WallGeometry, half: number): Bounds {
  const dx = Math.sign(g.end.x - g.start.x);
  const dy = Math.sign(g.end.y - g.start.y);
  const a = { x: g.start.x - dx * (g.junctionStart ? half : 0), y: g.start.y - dy * (g.junctionStart ? half : 0) };
  const b = { x: g.end.x + dx * (g.junctionEnd ? half : 0), y: g.end.y + dy * (g.junctionEnd ? half : 0) };
  const horizontal = a.y === b.y;
  const left = horizontal ? Math.min(a.x, b.x) : a.x - half;
  const right = horizontal ? Math.max(a.x, b.x) : a.x + half;
  const top = horizontal ? a.y - half : Math.min(a.y, b.y);
  const bottom = horizontal ? a.y + half : Math.max(a.y, b.y);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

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
    if (shapeOverlapsBounds(item, origin, wallBounds(g, half))) {
      return true;
    }
  }
  return false;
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
