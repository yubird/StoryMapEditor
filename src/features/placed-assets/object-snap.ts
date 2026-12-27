/**
 * @file 家具・景観の実際の外周を壁・塀・柱・同種設置物の面に合わせる。
 * @see [家具・景観・駅と光源](../../../docs/specs/L5/editor.placed-objects.md)
 * @see [間取りの柱](../../../docs/specs/L5/editor.pillars.md)
 */
import type { Floorplan } from '../floorplan/model.ts';
import { point, position } from '../../utils/grid.ts';
import { objectEdges, snapTargets, type Edge } from './object-edges.ts';
import { objectSnapDistance, wallMetrics } from '../canvas/metrics.ts';
import { objectBounds, objectPlacementError, type PlanObject } from './objects.ts';
import { objectOverlapsWall } from './object-wall-snap.ts';

const EPSILON = 1e-8;
interface Contact {
  edge: Edge;
  target: Edge;
  alignEnds: boolean;
}

/**
 * 縦横を同時に補正した位置で、実際に接する辺と端揃えを評価する。
 * @param contacts 向かい合う辺の候補
 * @param dx 横補正
 * @param dy 縦補正
 * @returns 二面接触、同種の端揃え、一面接触の順の優先度。根拠のない移動は0
 */
function contactPriority(contacts: Contact[], dx: number, dy: number): number {
  let x = false;
  let y = false;
  let aligned = false;
  for (const { edge, target, alignEnds } of contacts) {
    const normal = edge.axis === 'x' ? dx : dy;
    const along = edge.axis === 'x' ? dy : dx;
    if (
      Math.abs(edge.at + normal - target.at) > EPSILON ||
      Math.min(edge.end + along, target.end) - Math.max(edge.start + along, target.start) <= EPSILON
    ) {
      continue;
    }
    if (edge.axis === 'x') {
      x = true;
    } else {
      y = true;
    }
    if (x && y) {
      return 3;
    }
    if (
      alignEnds &&
      (Math.abs(edge.start + along - target.start) <= EPSILON || Math.abs(edge.end + along - target.end) <= EPSILON)
    ) {
      aligned = true;
    }
  }
  if (aligned) {
    return 2;
  }
  return (x && dy === 0) || (y && dx === 0) ? 1 : 0;
}

/**
 * 壁・塀・柱・同種の設置物に吸着する。形状と寸法を保ち、下地違反と重なりを拒否する。
 * @param plan 間取り
 * @param item 配置候補
 * @param scale 1mのCSS画素数
 * @returns 吸着した候補、有効な吸着先がなければ入力
 */
export function snapObject(plan: Floorplan, item: PlanObject, scale: number): PlanObject {
  const n = plan.division;
  const origin = position(item.origin, n);
  const b = objectBounds(item, n);
  const edges = objectEdges(item, n);
  const wall = wallMetrics(scale, n);
  // 柱は半分割セル刻みで置けるため、拡大時も整数位置からの丸め誤差を補正する。
  const threshold = objectSnapDistance(scale, n);
  // 端の補正があると、壁面に接する原点も整数位置から最大半セル離れる。
  const wallThreshold = item.rectTrim ? Math.max(wall.snapCells, threshold) : wall.snapCells;
  const reach = Math.max(wallThreshold, threshold) + EPSILON;
  const contacts: Contact[] = [];
  const xs = new Set([0]);
  const ys = new Set([0]);

  /**
   * 向かい合う辺の距離と、同種の設置物だけに使う端揃えの距離を集める。
   * @param targets 吸着先の実外周
   * @param limit 面へ寄せる距離の上限
   * @param alignEnds 接触辺の端も揃えるか
   * @returns なし
   */
  function collect(targets: Edge[], limit: number, alignEnds: boolean): void {
    for (const edge of edges) {
      for (const target of targets) {
        if (edge.axis !== target.axis || edge.side === target.side) {
          continue;
        }
        const delta = target.at - edge.at;
        if (
          Math.abs(delta) > limit + EPSILON ||
          Math.min(edge.end, target.end) - Math.max(edge.start, target.start) < -reach
        ) {
          continue;
        }
        contacts.push({ edge, target, alignEnds });
        const normal = edge.axis === 'x' ? xs : ys;
        normal.add(delta);
        if (alignEnds) {
          const along = edge.axis === 'x' ? ys : xs;
          for (const align of [target.start - edge.start, target.end - edge.end]) {
            if (Math.abs(align) <= limit + EPSILON) {
              along.add(align);
            }
          }
        }
      }
    }
  }

  const targets = snapTargets(
    plan,
    item,
    { x: b.x - reach, y: b.y - reach, width: b.width + 2 * reach, height: b.height + 2 * reach },
    wall.halfCells,
  );
  collect(targets.walls, wallThreshold, false);
  collect(targets.pillars, threshold, false);
  collect(targets.objects, threshold, true);
  let best = item;
  let bestPriority = 0;
  let bestDistance = Infinity;
  for (const dx of xs) {
    for (const dy of ys) {
      const priority = contactPriority(contacts, dx, dy);
      const distance = Math.hypot(dx, dy);
      if (!priority || priority < bestPriority || (priority === bestPriority && distance >= bestDistance)) {
        continue;
      }
      const candidate = { ...item, origin: point(origin.x + dx, origin.y + dy, n) };
      if (objectOverlapsWall(plan, candidate) || objectPlacementError(plan, candidate)) {
        continue;
      }
      best = candidate;
      bestPriority = priority;
      bestDistance = distance;
    }
  }
  return best;
}
