import type { Cell } from '../../models/map.ts';
import { key } from '../../utils/grid.ts';
import type { Tunnel, TunnelSurface } from './model.ts';
import { distance, isRoad, pathLength } from './geometry.ts';

/** ガイド上に並べる点と道の上かどうか。 */
export interface RoadDot { point: Cell; onRoad: boolean; segment: number }
/** 坑口の間に等間隔の点を作り、その中心が道路上か判定する。@param tunnel 隧道 @param surface 編集面 @returns 両端に対して均等に配置された点 */
export function roadTunnelDots(tunnel: Tunnel, surface: TunnelSurface): RoadDot[] {
  const length = pathLength(tunnel.path); if (length < 1e-8) return [];
  const spacing = roadDotSpacing(surface), centeredCount = Math.max(1, Math.floor(length / spacing));
  let first = (length - (centeredCount - 1) * spacing) / 2, count = centeredCount;
  if (tunnel.dotPhase !== undefined) {
    first = ((tunnel.dotPhase % spacing) + spacing) % spacing;
    if (first < 1e-8) first = spacing;
    count = Math.max(0, Math.ceil((length - first - 1e-8) / spacing));
    if (!count) { first = length / 2; count = 1; }
  }
  const dots: RoadDot[] = [];
  let segment = 1, along = 0;
  for (let i = 0; i < count; i++) {
    const target = first + i * spacing;
    while (segment < tunnel.path.length - 1 && along + distance(tunnel.path[segment - 1], tunnel.path[segment]) < target) { along += distance(tunnel.path[segment - 1], tunnel.path[segment]); segment++; }
    const a = tunnel.path[segment - 1], b = tunnel.path[segment], length = distance(a, b), t = length ? Math.max(0, Math.min(1, (target - along) / length)) : 0, point = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    dots.push({ point, segment, onRoad: isRoad(surface, key(Math.floor(point.x), Math.floor(point.y))) });
  } return dots;
}
/** 道路の点の間隔を分割セル単位で返す。@param surface 編集面 @returns 点の間隔 */
export function roadDotSpacing(surface: Pick<TunnelSurface, 'cellMeters' | 'division'>): number { return surface.cellMeters >= 2000 ? surface.division : (surface.cellMeters === 8 ? 8 : 2) * surface.division / surface.cellMeters; }
/** ガイド上の位置を操作点として挿入し、変形前の距離を保つ。@param path 元の中央経路 @param dot 挿入する経路上の点 @param originalDistances 変形前の頂点別距離 @returns 操作点を含む経路・距離と添字 */
export function insertRoadGuideAnchor(path: readonly Cell[], dot: Pick<RoadDot, 'point' | 'segment'>, originalDistances?: readonly number[]): { path: Cell[]; index: number; distances: number[] } {
  const result = path.map(/** 点を複製する。@param point 元の点 @returns 複製した点 */ point => ({ ...point })), segment = dot.segment, distances: number[] = [];
  if (originalDistances?.length === path.length) distances.push(...originalDistances);
  else { distances.push(0); for (let i = 1; i < path.length; i++) distances.push(distances[i - 1] + distance(path[i - 1], path[i])); }
  if (distance(result[segment - 1], dot.point) < 1e-7) return { path: result, index: segment - 1, distances };
  if (distance(result[segment], dot.point) < 1e-7) return { path: result, index: segment, distances };
  const length = distance(result[segment - 1], result[segment]), t = length ? distance(result[segment - 1], dot.point) / length : 0;
  const parameter = distances[segment - 1] + (distances[segment] - distances[segment - 1]) * t;
  result.splice(segment, 0, { ...dot.point }); distances.splice(segment, 0, parameter); return { path: result, index: segment, distances };
}
/** ガイド上でポインタに最も近い位置と線分を求める。@param path 中央経路 @param at ポインタ @returns 最近位置と距離 */
export function nearestRoadGuidePoint(path: readonly Cell[], at: Cell): { point: Cell; segment: number; distance: number; along: number } | undefined {
  let result: { point: Cell; segment: number; distance: number; along: number } | undefined, along = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy); if (length < 1e-8) continue;
    const t = Math.max(0, Math.min(1, ((at.x - a.x) * dx + (at.y - a.y) * dy) / (length * length))), point = { x: a.x + t * dx, y: a.y + t * dy }, d = distance(point, at);
    if (!result || d < result.distance) result = { point, segment: i, distance: d, along: along + t * length }; along += length;
  }
  return result;
}
/** 操作点を移動し、経路上の実距離に応じて近傍だけを滑らかに追従させる。@param original 移動前の中央経路 @param index 操作点の添字 @param delta 移動量 @param radius 影響する経路長（分割セル単位） @param distances 変形前の頂点別距離 @returns 移動後の中央経路 */
export function moveRoadGuide(original: readonly Cell[], index: number, delta: Cell, radius: number, distances: readonly number[]): Cell[] {
  const result: Cell[] = [], center = distances[index];
  for (let i = 0; i < original.length; i++) { const relative = Math.abs(distances[i] - center) / radius, weight = i === 0 || i === original.length - 1 || relative >= 1 ? 0 : (1 + Math.cos(Math.PI * relative)) / 2; result.push({ x: original[i].x + delta.x * weight, y: original[i].y + delta.y * weight }); }
  return result;
}
