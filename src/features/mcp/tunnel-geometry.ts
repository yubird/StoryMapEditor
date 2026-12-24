import type { Bounds, Cell } from '../../models/map.ts';
import { trackInCell } from '../track/geometry.ts';
import { tunnelPath, type EndpointTunnel } from '../tunnel/endpoints.ts';

/**
 * 図面照会用に坑口と経路を基準セルへ換算する。
 * @param tunnel 地域のトンネル
 * @param division 分割数
 * @returns 両坑口と順序付き経路
 */
export function tunnelGeometry(tunnel: EndpointTunnel, division: number) {
  const points = tunnelPath(tunnel).map(
    /**
     * 分割座標を換算する。
     * @param point 分割座標
     * @returns 基準セル座標
     */
    point => ({ x: point.x / division, y: point.y / division }),
  );
  return { start: points[0], end: points[points.length - 1], path: tunnel.controls ? points : undefined };
}
export type TunnelGeometry = ReturnType<typeof tunnelGeometry>;

/**
 * 矩形に接する坑口中心と地下線分を調べる。
 * @param geometry 基準セル単位のトンネル
 * @param area 照会範囲
 * @returns 該当部位
 */
export function tunnelPartsIn(geometry: TunnelGeometry, area: Bounds): string[] {
  const parts: string[] = [];
  /**
   * 矩形を単位セルに正規化する。
   * @param p 基準セル座標
   * @returns 単位矩形での位置
   */
  function unit(p: Cell): Cell {
    return { x: (p.x - area.x) / area.width, y: (p.y - area.y) / area.height };
  }
  for (const part of ['start', 'end'] as const) {
    const p = unit(geometry[part]);
    if (p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1) {
      parts.push(part);
    }
  }
  const path = geometry.path;
  if (path) {
    for (let i = 1; i < path.length; i++) {
      if (trackInCell(unit(path[i - 1]), unit(path[i]), { x: 0, y: 0 })) {
        parts.push('path');
        break;
      }
    }
  }
  return parts;
}
