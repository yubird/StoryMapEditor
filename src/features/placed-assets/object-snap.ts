/**
 * @file 家具・景観の実際の外周を壁・塀・柱・同種設置物の面に合わせる。
 * @see [家具・景観・駅と光源](../../../docs/specs/L5/editor.placed-objects.md)
 * @see [間取りの柱](../../../docs/specs/L5/editor.pillars.md)
 */
import type { Bounds, CellKey } from '../../models/map.ts';
import type { Floorplan } from '../floorplan/model.ts';
import { cell, key, point, position } from '../../utils/grid.ts';
import { shapeMembership } from '../canvas/shape-index.ts';
import { pillarBounds } from '../floorplan/pillars.ts';
import { planWallGeometry } from '../floorplan/render-cache.ts';
import { objectSnapDistance, wallMetrics } from '../canvas/metrics.ts';
import { objectBounds, objectPlacementError, type PlanObject } from './objects.ts';
import { objectOverlapsWall, wallBounds } from './object-wall-snap.ts';

interface Edge {
  axis: 'x' | 'y';
  side: -1 | 1;
  at: number;
  start: number;
  end: number;
}
const EPSILON = 1e-8;
const outlines = new WeakMap<CellKey[], { length: number; edges: Edge[] }>();
/**
 * 柱と端を補正した矩形の外周を実寸で返す。壁・塀は壁芯に平行な二面だけを使う。
 * @param area 分割座標の矩形
 * @param axis 壁面の法線方向
 * @returns 面の向きと接触区間
 */
function rectangleEdges(area: Bounds, axis?: Edge['axis']): Edge[] {
  const { x, y, width, height } = area;
  const edges: Edge[] = [];
  if (axis !== 'y') {
    edges.push(
      { axis: 'x', side: -1, at: x, start: y, end: y + height },
      { axis: 'x', side: 1, at: x + width, start: y, end: y + height },
    );
  }
  if (axis !== 'x') {
    edges.push(
      { axis: 'y', side: -1, at: y, start: x, end: x + width },
      { axis: 'y', side: 1, at: y + height, start: x, end: x + width },
    );
  }
  return edges;
}

/**
 * セル形状の外周を方向付きの連続辺へまとめる。凹部や穴の辺も保持する。
 * @param item 設置物
 * @param division 分割数
 * @returns 図面上の外周辺
 */
function objectEdges(item: PlanObject, division: number): Edge[] {
  if (item.rectTrim) {
    return rectangleEdges(objectBounds(item, division));
  }
  let cached = outlines.get(item.cells);
  if (!cached || cached.length !== item.cells.length) {
    const occupied = shapeMembership(item.cells);
    const groups = new Map<string, { edge: Edge; starts: number[] }>();
    for (const value of item.cells) {
      const p = cell(value);
      for (const axis of ['x', 'y'] as const) {
        for (const side of [-1, 1] as const) {
          if (occupied.has(key(p.x + (axis === 'x' ? side : 0), p.y + (axis === 'y' ? side : 0)))) {
            continue;
          }
          const at = p[axis] + (side > 0 ? 1 : 0);
          const start = axis === 'x' ? p.y : p.x;
          const id = `${axis}:${side}:${at}`;
          let group = groups.get(id);
          if (!group) {
            group = { edge: { axis, side, at, start, end: start + 1 }, starts: [] };
            groups.set(id, group);
          }
          group.starts.push(start);
        }
      }
    }
    const edges: Edge[] = [];
    for (const { edge, starts } of groups.values()) {
      starts.sort(compareCoordinates);
      let start = starts[0];
      let end = start + 1;
      for (let i = 1; i <= starts.length; i++) {
        if (starts[i] === end) {
          end++;
          continue;
        }
        edges.push({ ...edge, start, end });
        start = starts[i];
        end = start + 1;
      }
    }
    cached = { length: item.cells.length, edges };
    outlines.set(item.cells, cached);
  }
  const origin = position(item.origin, division);
  const result: Edge[] = [];
  for (const edge of cached.edges) {
    const along = edge.axis === 'x' ? origin.y : origin.x;
    result.push({ ...edge, at: edge.at + origin[edge.axis], start: edge.start + along, end: edge.end + along });
  }
  return result;
}
/**
 * 辺の開始位置を昇順にする。
 * @param a 左値
 * @param b 右値
 * @returns 比較結果
 */
function compareCoordinates(a: number, b: number): number {
  return a - b;
}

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
   * 別の面への吸着で接触区間が生じ得る範囲までを残す。
   * @param area 吸着先の外接矩形
   * @returns いずれかの辺に届く可能性があるか
   */
  function nearby(area: Bounds): boolean {
    return (
      area.x <= b.x + b.width + reach &&
      area.x + area.width >= b.x - reach &&
      area.y <= b.y + b.height + reach &&
      area.y + area.height >= b.y - reach
    );
  }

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

  const geometry = planWallGeometry(plan.walls, n);
  for (const segment of plan.walls) {
    const g = geometry.get(segment)!;
    const area = wallBounds(g, wall.halfCells);
    if (nearby(area)) {
      collect(rectangleEdges(area, g.start.x === g.end.x ? 'x' : 'y'), wallThreshold, false);
    }
  }
  for (const pillar of plan.pillars ?? []) {
    const area = pillarBounds(pillar, n);
    if (nearby(area)) {
      collect(rectangleEdges(area), threshold, false);
    }
  }
  for (const other of plan.objects) {
    if (other.id !== item.id && other.kind === item.kind && nearby(objectBounds(other, n))) {
      collect(objectEdges(other, n), threshold, true);
    }
  }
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
