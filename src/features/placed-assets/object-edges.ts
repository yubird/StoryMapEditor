/**
 * @file 家具・景観の移動と伸縮に使う実外周と周辺の吸着面を求める。
 * @see [家具・景観・駅と光源](../../../docs/specs/L5/editor.placed-objects.md)
 */
import type { Bounds, CellKey } from '../../models/map.ts';
import type { Floorplan } from '../floorplan/model.ts';
import { cell, key, position, boundsIntersect } from '../../utils/grid.ts';
import { shapeMembership } from '../canvas/shape-index.ts';
import { pillarBounds } from '../floorplan/pillars.ts';
import { planWallGeometry, type WallGeometry } from '../floorplan/render-cache.ts';
import { objectBounds, type PlanObject } from './objects.ts';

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

export interface Edge {
  axis: 'x' | 'y';
  side: -1 | 1;
  at: number;
  start: number;
  end: number;
}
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
export function objectEdges(item: PlanObject, division: number): Edge[] {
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

/**
 * 自分と異種の設置物を除き、操作範囲に届く壁・塀・柱・同種の実外周を返す。
 * @param plan 間取り
 * @param item 操作中の設置物
 * @param area 候補の範囲
 * @param half 壁厚の半分
 * @returns 種別ごとの吸着面
 */
export function snapTargets(plan: Floorplan, item: PlanObject, area: Bounds, half: number) {
  const n = plan.division;
  const walls: Edge[] = [];
  const pillars: Edge[] = [];
  const objects: Edge[] = [];
  const geometry = planWallGeometry(plan.walls, n);
  for (const segment of plan.walls) {
    const g = geometry.get(segment)!;
    const box = wallBounds(g, half);
    if (boundsIntersect(area, box)) {
      walls.push(...rectangleEdges(box, g.start.x === g.end.x ? 'x' : 'y'));
    }
  }
  for (const pillar of plan.pillars ?? []) {
    const box = pillarBounds(pillar, n);
    if (boundsIntersect(area, box)) {
      pillars.push(...rectangleEdges(box));
    }
  }
  for (const other of plan.objects) {
    if (other.id !== item.id && other.kind === item.kind && boundsIntersect(area, objectBounds(other, n))) {
      objects.push(...objectEdges(other, n));
    }
  }
  return { walls, pillars, objects };
}
