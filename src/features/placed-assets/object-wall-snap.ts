/**
 * @file 家具・景観と壁・塀・柱の重なりを判定し、壁際の矩形の伸縮位置を求める。
 * @see [家具・景観・駅と光源](../../../docs/specs/L5/editor.placed-objects.md)
 */
import { shapeOverlapsBounds } from './shape-bounds.ts';
import { pillarOverlapsShape } from '../floorplan/pillars.ts';
import { CANVAS_METRICS } from '../canvas/metrics.ts';
import { snapTargets, wallBounds, type Edge } from './object-edges.ts';
import { planWallGeometry } from '../floorplan/render-cache.ts';
import type { Bounds, Cell } from '../../models/map.ts';
import type { Floorplan } from '../floorplan/model.ts';
import { point, position } from '../../utils/grid.ts';
import { objectBounds, setObjectSize, type PlanObject } from './objects.ts';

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

interface Span {
  start: number;
  size: number;
  face?: Edge;
}

/**
 * 直交方向にも長さのある接触だけを認める。
 * @param face 吸着面。分割刻みのときは未指定
 * @param span 直交方向の候補範囲
 * @returns 接触条件を満たすか
 */
function touches(face: Edge | undefined, span: Span): boolean {
  return !face || Math.min(face.end, span.start + span.size) - Math.max(face.start, span.start) > EPSILON;
}

/**
 * 片側が接していれば固定し、反対側の辺を合わせられる実寸と分割刻みの候補を返す。
 * @param axis 伸縮軸
 * @param box 元の実寸
 * @param requested ドラッグで指定した長さ
 * @param faces 周辺の外周
 * @param limit 吸着距離
 * @returns 固定辺を基準とした伸縮候補
 */
function spans(axis: Edge['axis'], box: Bounds, requested: number, faces: Edge[], limit: number): Span[] {
  const start = box[axis];
  const size = axis === 'x' ? box.width : box.height;
  if (Math.abs(requested - size) < EPSILON) {
    return [{ start, size }];
  }
  const other = axis === 'x' ? { start: box.y, size: box.height } : { start: box.x, size: box.width };
  const end = start + size;
  let atStart = false;
  let atEnd = false;
  for (const face of faces) {
    if (face.axis !== axis || !touches(face, other)) {
      continue;
    }
    if (face.side === 1 && Math.abs(start - face.at) < EPSILON) {
      atStart = true;
    }
    if (face.side === -1 && Math.abs(end - face.at) < EPSILON) {
      atEnd = true;
    }
  }
  const reverse = atEnd && !atStart;
  const options: Span[] = [];
  for (const face of faces) {
    if (face.axis !== axis || face.side !== (reverse ? 1 : -1)) {
      continue;
    }
    const length = reverse ? end - face.at : face.at - start;
    if (length > EPSILON && Math.abs(length - requested) <= limit + EPSILON) {
      options.push({ start: reverse ? face.at : start, size: length, face });
    }
  }
  const grid = Math.max(1, Math.round(requested));
  options.push({ start: reverse ? end - grid : start, size: grid });
  return options;
}

/**
 * 右下ハンドルで指定した実寸を、壁面・柱面・同種の辺または分割刻みに合わせる。
 * @param plan 編集階
 * @param item 操作開始時の矩形
 * @param width 指定幅（分割セル）
 * @param height 指定高さ（分割セル）
 * @returns 位置・寸法を反映した候補。配置条件は編集側で確定前に検証する
 */
export function resizeObjectAtWalls(plan: Floorplan, item: PlanObject, width: number, height: number): PlanObject {
  const n = plan.division;
  const b = objectBounds(item, n);
  const limit = CANVAS_METRICS.objectSnap.gridRoundingCells;
  const dx = Math.abs(width - b.width) + limit;
  const dy = Math.abs(height - b.height) + limit;
  const targets = snapTargets(
    plan,
    item,
    { x: b.x - dx, y: b.y - dy, width: b.width + 2 * dx, height: b.height + 2 * dy },
    (WALL_THICKNESS_METERS * n) / 2,
  );
  const faces = [...targets.walls, ...targets.pillars, ...targets.objects];
  const xs = spans('x', b, width, faces, limit);
  const ys = spans('y', b, height, faces, limit);
  let best = b;
  let count = -1;
  let distance = Infinity;
  for (const x of xs) {
    for (const y of ys) {
      if (!touches(x.face, y) || !touches(y.face, x)) {
        continue;
      }
      const hits = Number(!!x.face) + Number(!!y.face);
      const delta = Math.hypot(x.size - width, y.size - height);
      if (hits > count || (hits === count && delta < distance)) {
        count = hits;
        distance = delta;
        best = { x: x.start, y: y.start, width: x.size, height: y.size };
      }
    }
  }
  if (best.width === b.width && best.height === b.height) {
    return { ...item };
  }
  const candidate = { ...item, origin: point(best.x, best.y, n) };
  setObjectSize(candidate, best.width, best.height);
  return candidate;
}
