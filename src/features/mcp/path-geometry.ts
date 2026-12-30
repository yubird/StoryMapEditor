/**
 * @file 図面照会で線路・ルート・トンネルと検索矩形の交差を判定する。
 * @see [地域のレイヤー照会](../../../docs/specs/L6/mcp/mcp.inspect-region-layers.md)
 * @see [周辺の場所](../../../docs/specs/L6/mcp/mcp.list-nearby.md)
 */
import type { Bounds, Cell } from '../../models/map.ts';
import { trackInCell } from '../track/geometry.ts';

/**
 * 検索矩形を原点から始まる単位セルに換算する。
 * @param p 矩形と同じ単位の位置
 * @param area 幅と高さが正の検索矩形
 * @returns 矩形左上を原点とする相対座標
 */
export function unitPosition(p: Cell, area: Bounds): Cell {
  return { x: (p.x - area.x) / area.width, y: (p.y - area.y) / area.height };
}

/**
 * 折れ線のいずれかの線分が検索矩形に接するか調べる。
 * @param path 折れ線の頂点列
 * @param area 頂点と同じ単位の検索矩形
 * @returns 辺や角への接触を含めて交わるか
 */
export function pathIntersectsArea(path: readonly Cell[], area: Bounds): boolean {
  if (path.length < 2) {
    return false;
  }
  let previous = unitPosition(path[0], area);
  for (let i = 1; i < path.length; i++) {
    const next = unitPosition(path[i], area);
    if (trackInCell(previous, next, { x: 0, y: 0 })) {
      return true;
    }
    previous = next;
  }
  return false;
}
