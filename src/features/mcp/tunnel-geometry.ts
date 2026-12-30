/**
 * @file トンネルの坑口と地下経路を照会範囲に照らして判定する。
 * @see [地域のレイヤー照会](../../../docs/specs/L6/mcp/mcp.inspect-region-layers.md)
 */
import type { Bounds } from '../../models/map.ts';
import { pathIntersectsArea, unitPosition } from './path-geometry.ts';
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
  for (const part of ['start', 'end'] as const) {
    const p = unitPosition(geometry[part], area);
    if (p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1) {
      parts.push(part);
    }
  }
  if (geometry.path && pathIntersectsArea(geometry.path, area)) {
    parts.push('path');
  }
  return parts;
}
