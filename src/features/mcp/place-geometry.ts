/**
 * @file 場所の寸法・面積と照会範囲の重なりを求める。
 * @see [get_place](../../../docs/specs/L6/mcp/mcp.get-place.md)
 */
import { trimmedBounds } from '../placed-assets/shape-bounds.ts';
import { pathIntersectsArea } from './path-geometry.ts';
import { tunnelPartsIn } from './tunnel-geometry.ts';
import type { Bounds } from '../../models/map.ts';
import { bounds, cell, position } from '../../utils/grid.ts';
import type { Place } from './places.ts';

/**
 * 図形を基準セル座標に戻す。
 * @param place 登録対象
 * @param n 分割数
 * @returns 外接矩形と中心
 */
export function geometry(place: Place, n: number) {
  const path = place.path ?? place.tunnel?.path ?? (place.tunnel && [place.tunnel.start, place.tunnel.end]);
  if (path) {
    let left = path[0].x;
    let right = left;
    let top = path[0].y;
    let bottom = top;
    for (const p of path) {
      left = Math.min(left, p.x);
      right = Math.max(right, p.x);
      top = Math.min(top, p.y);
      bottom = Math.max(bottom, p.y);
    }
    return {
      center: { x: (left + right) / 2, y: (top + bottom) / 2 },
      bounds: { x: left, y: top, width: right - left, height: bottom - top },
    };
  }
  if (place.point) {
    return { center: place.point, bounds: null };
  }
  if (place.extent) {
    const b = place.extent;
    return { bounds: b, center: { x: b.x + b.width / 2, y: b.y + b.height / 2 } };
  }
  const b =
    place.rectTrim && place.cells
      ? trimmedBounds(place.cells, { x: 0, y: 0 }, place.rectTrim)
      : bounds(place.cells ?? []);
  const origin = place.origin ? position(place.origin, n) : { x: 0, y: 0 };
  const area = { x: (origin.x + b.x) / n, y: (origin.y + b.y) / n, width: b.width / n, height: b.height / n };
  return { bounds: area, center: { x: area.x + area.width / 2, y: area.y + area.height / 2 } };
}
/**
 * 形状の実セルが指定範囲に掛かるか調べる。
 * @param place 対象
 * @param n 分割数
 * @param area 基準セル矩形
 * @returns 重なるか
 */
export function intersects(place: Place, n: number, area: Bounds): boolean {
  if (place.path) {
    return pathIntersectsArea(place.path, area);
  }
  if (place.tunnel) {
    return tunnelPartsIn(place.tunnel, area).length > 0;
  }
  const right = area.x + area.width;
  const bottom = area.y + area.height;
  if (place.extent || place.rectTrim) {
    const b = place.extent ?? geometry(place, n).bounds!;
    return b.x < right && b.y < bottom && b.x + b.width > area.x && b.y + b.height > area.y;
  }
  if (place.point) {
    return place.point.x >= area.x && place.point.x < right && place.point.y >= area.y && place.point.y < bottom;
  }
  const origin = place.origin ? position(place.origin, n) : { x: 0, y: 0 };
  for (const key of place.cells ?? []) {
    const at = cell(key);
    const x = at.x + origin.x;
    const y = at.y + origin.y;
    if (x < right * n && x + 1 > area.x * n && y < bottom * n && y + 1 > area.y * n) {
      return true;
    }
  }
  return false;
}
