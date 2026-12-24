import type { CellKey } from '../../models/map.ts';
import type { Floorplan } from '../floorplan/model.ts';
import { cell, key, point, position } from '../../utils/grid.ts';
import { shapeMembership } from '../canvas/shape-index.ts';
import { objectSnapDistance } from '../canvas/metrics.ts';
import { objectBounds, objectPlacementError, type PlanObject } from './objects.ts';
import { objectOverlapsWall, wallSnapOffsets } from './object-wall-snap.ts';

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
 * セル形状の外周を方向付きの連続辺へまとめる。凹部や穴の辺も保持する。
 * @param item 設置物
 * @param division 分割数
 * @returns 図面上の外周辺
 */
function objectEdges(item: PlanObject, division: number): Edge[] {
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
/**
 * 他の設置物との実際の接触と、その接触辺の端揃えを調べる。
 * @param edges 移動元の辺
 * @param targets 吸着先の辺
 * @param dx 横補正
 * @param dy 縦補正
 * @returns 軸別に接触または端揃えが成立するか
 */
function contactAxes(edges: Edge[], targets: Edge[], dx: number, dy: number): { x: boolean; y: boolean } {
  let x = false;
  let y = false;
  for (const edge of edges) {
    for (const target of targets) {
      if (edge.axis !== target.axis || edge.side === target.side) {
        continue;
      }
      const normal = edge.axis === 'x' ? dx : dy;
      const along = edge.axis === 'x' ? dy : dx;
      if (
        Math.abs(edge.at + normal - target.at) > EPSILON ||
        Math.min(edge.end + along, target.end) - Math.max(edge.start + along, target.start) <= EPSILON
      ) {
        continue;
      }
      const aligned =
        Math.abs(edge.start + along - target.start) <= EPSILON || Math.abs(edge.end + along - target.end) <= EPSILON;
      if (edge.axis === 'x') {
        x = true;
        y ||= aligned;
      } else {
        y = true;
        x ||= aligned;
      }
    }
  }
  return { x, y };
}
/**
 * 同種の設置物と壁へ同時に吸着する。辺の接触を許し、下地・壁・他物体との重なりは拒否する。
 * @param plan 間取り
 * @param item 配置候補
 * @param scale 1mのCSS画素数
 * @returns 吸着した候補、有効な吸着先がなければ入力
 */
export function snapObject(plan: Floorplan, item: PlanObject, scale: number): PlanObject {
  const n = plan.division;
  const origin = position(item.origin, n);
  const walls = wallSnapOffsets(plan, item, scale);
  const xs = new Set(walls.xs);
  const ys = new Set(walls.ys);
  const objectXs = new Set<number>();
  const objectYs = new Set<number>();
  const threshold = objectSnapDistance(scale, n);
  const b = objectBounds(item, n);
  const edges = objectEdges(item, n);
  const targets: Edge[] = [];
  for (const other of plan.objects) {
    if (other.id === item.id || other.kind !== item.kind) {
      continue;
    }
    const area = objectBounds(other, n);
    if (
      area.x > b.x + b.width + threshold ||
      area.x + area.width < b.x - threshold ||
      area.y > b.y + b.height + threshold ||
      area.y + area.height < b.y - threshold
    ) {
      continue;
    }
    targets.push(...objectEdges(other, n));
  }
  for (const edge of edges) {
    for (const target of targets) {
      if (edge.axis !== target.axis || edge.side === target.side) {
        continue;
      }
      const delta = target.at - edge.at;
      if (Math.abs(delta) > threshold + EPSILON) {
        continue;
      }
      if (Math.min(edge.end, target.end) - Math.max(edge.start, target.start) < -threshold) {
        continue;
      }
      const normal = edge.axis === 'x' ? objectXs : objectYs;
      const along = edge.axis === 'x' ? objectYs : objectXs;
      normal.add(delta);
      for (const align of [target.start - edge.start, target.end - edge.end]) {
        if (Math.abs(align) <= threshold + EPSILON) {
          along.add(align);
        }
      }
    }
  }
  for (const value of objectXs) {
    xs.add(value);
  }
  for (const value of objectYs) {
    ys.add(value);
  }
  let best = item;
  let bestAxes = 0;
  let bestDistance = Infinity;
  for (const dx of new Set([0, ...xs])) {
    for (const dy of new Set([0, ...ys])) {
      if (!xs.has(dx) && !ys.has(dy)) {
        continue;
      }
      const contact = contactAxes(edges, targets, dx, dy);
      const axes =
        Number(walls.xs.has(dx) || (objectXs.has(dx) && contact.x)) +
        Number(walls.ys.has(dy) || (objectYs.has(dy) && contact.y));
      if (!axes) {
        continue;
      }
      const distance = Math.hypot(dx, dy);
      if (axes < bestAxes || (axes === bestAxes && distance >= bestDistance)) {
        continue;
      }
      const candidate = { ...item, origin: point(origin.x + dx, origin.y + dy, n) };
      if (objectOverlapsWall(plan, candidate) || objectPlacementError(plan, candidate)) {
        continue;
      }
      best = candidate;
      bestAxes = axes;
      bestDistance = distance;
    }
  }
  return best;
}
