import type { Cell } from '../../models/map.ts';
import type { Writing } from '../labels/writing.ts';

/** 図面上の分割セル座標と、右を0度とした凸面の向き。 */
export interface TunnelEndpoint extends Cell {
  angleDeg: number;
}

/** 始点・終点を独立して配置するトンネル。名称中心は始点からの差。 */
export interface EndpointTunnel {
  id: string;
  controls?: Cell[];
  portalSize?: '小' | '中' | '大';
  start: TunnelEndpoint;
  end: TunnelEndpoint;
  label: Cell;
  name: string;
  subtitle: string;
  fontSize: number;
  writing: Writing;
}

/**
 * 2地点に向かい合う坑口を置き、名称の初期位置を中点にする。
 * @param start 始点
 * @param end 終点
 * @param fontSize 初期文字サイズ
 * @returns 設置するトンネル
 */
export function createEndpointTunnel(start: Cell, end: Cell, fontSize: number): EndpointTunnel {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const angle = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
  return {
    id: crypto.randomUUID(),
    start: { x: start.x, y: start.y, angleDeg: angle },
    end: { x: end.x, y: end.y, angleDeg: (angle + 180) % 360 },
    label: { x: dx / 2, y: dy / 2 },
    name: '',
    subtitle: '',
    fontSize,
    writing: 'horizontal',
  };
}

/**
 * 名称を描画・選択する図面上の中心を返す。
 * @param tunnel トンネル
 * @returns 図面の分割セル座標
 */
export function endpointLabelPosition(tunnel: EndpointTunnel): Cell {
  return { x: tunnel.start.x + tunnel.label.x, y: tunnel.start.y + tunnel.label.y };
}

/**
 * 移動した名称中心を始点相対で記録する。
 * @param tunnel トンネル
 * @param position 名称の図面座標
 * @returns なし
 */
export function moveEndpointLabel(tunnel: EndpointTunnel, position: Cell): void {
  tunnel.label = { x: position.x - tunnel.start.x, y: position.y - tunnel.start.y };
}

/**
 * 坑口から坑口まで順序付きの経路を返す。
 * @param tunnel トンネル
 * @returns 経路
 */
export function tunnelPath(tunnel: EndpointTunnel): Cell[] {
  return [tunnel.start, ...(tunnel.controls ?? []), tunnel.end];
}

/**
 * 経路を複製し、端の区間から坑口の向きを復元する。
 * @param tunnel トンネル
 * @param points 始点・制御点・終点
 * @returns なし
 */
export function setTunnelPath(tunnel: EndpointTunnel, points: readonly Cell[]): void {
  const last = points.length - 1;
  /**
   * 隣の経路点へ凸面を向ける。
   * @param index 坑口番号
   * @param next 隣の点番号
   * @returns 坑口
   */
  function facing(index: number, next: number): TunnelEndpoint {
    const { x, y } = points[index];
    const other = points[next];
    return { x, y, angleDeg: ((Math.atan2(other.y - y, other.x - x) * 180) / Math.PI + 360) % 360 };
  }
  tunnel.start = facing(0, 1);
  tunnel.end = facing(last, last - 1);
  tunnel.controls = points.slice(1, last).map(
    /**
     * 中間点を複製する。
     * @param p 座標
     * @returns 独立した座標
     */
    p => ({ x: p.x, y: p.y }),
  );
}
