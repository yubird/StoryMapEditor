import type { Cell } from '../../models/map.ts';
import type { Writing } from '../labels/writing.ts';

/** 図面上の分割セル座標と、右を0度とした凸面の向き。 */
export interface TunnelEndpoint extends Cell { angleDeg: number }

/** 始点・終点を独立して配置するトンネル。名称中心は始点からの差。 */
export interface EndpointTunnel {
  id: string;
  start: TunnelEndpoint;
  end: TunnelEndpoint;
  label: Cell;
  name: string;
  subtitle: string;
  fontSize: number;
  writing: Writing;
}

/** 2地点に向かい合う坑口を置き、名称の初期位置を中点にする。@param start 始点 @param end 終点 @param fontSize 初期文字サイズ @returns 設置するトンネル */
export function createEndpointTunnel(start: Cell, end: Cell, fontSize: number): EndpointTunnel {
  const dx = end.x - start.x, dy = end.y - start.y;
  const angle = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
  return {
    id: crypto.randomUUID(),
    start: { x: start.x, y: start.y, angleDeg: angle },
    end: { x: end.x, y: end.y, angleDeg: (angle + 180) % 360 },
    label: { x: dx / 2, y: dy / 2 },
    name: '', subtitle: '', fontSize, writing: 'horizontal'
  };
}

/** 名称を描画・選択する図面上の中心を返す。@param tunnel トンネル @returns 図面の分割セル座標 */
export function endpointLabelPosition(tunnel: EndpointTunnel): Cell {
  return { x: tunnel.start.x + tunnel.label.x, y: tunnel.start.y + tunnel.label.y };
}

/** 移動した名称中心を始点相対で記録する。@param tunnel トンネル @param position 名称の図面座標 @returns なし */
export function moveEndpointLabel(tunnel: EndpointTunnel, position: Cell): void {
  tunnel.label = { x: position.x - tunnel.start.x, y: position.y - tunnel.start.y };
}
