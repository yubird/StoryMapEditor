import type { Cell } from '../../models/map.ts';
import type { Tunnel } from './model.ts';
import { distance } from './geometry.ts';

/** 描画と選択判定で共有する、分割セル単位の坑口の形状。 */
export interface TunnelPortal {
  center: Cell;
  start: Cell;
  control: Cell;
  end: Cell;
  lineWidth: number;
}
/** 坑口の弧を求める。軌道の細い描画線でも記号を識別できる最小サイズを確保する。@param tunnel 隧道 @param end 入口0または出口1 @param step 分割セル当たりのCSS画素 @returns 弧の制御点と線幅 */
export function tunnelPortal(tunnel: Tunnel, end: 0 | 1, step: number): TunnelPortal {
  const center = end ? tunnel.path.at(-1)! : tunnel.path[0], next = end ? tunnel.path.at(-2)! : tunnel.path[1], length = distance(center, next) || 1;
  const dx = (next.x - center.x) / length, dy = (next.y - center.y) / length, half = Math.max(tunnel.widths[end] * .6, tunnel.kind === 'track' ? 8 / step : 0);
  return { center, start: { x: center.x - dy * half, y: center.y + dx * half }, control: { x: center.x + dx * half * .9, y: center.y + dy * half * .9 }, end: { x: center.x + dy * half, y: center.y - dx * half }, lineWidth: Math.max(.09, 4 / step) };
}
/** 坑口の中心または描画された弧付近をクリックしたか調べる。@param portal 坑口形状 @param at ポインタ @param tolerance 選択余白（分割セル単位） @returns 坑口を選べる位置ならtrue */
export function hitTunnelPortal(portal: TunnelPortal, at: Cell, tolerance: number): boolean {
  if (distance(at, portal.center) <= tolerance) return true;
  let previous = portal.start;
  for (let i = 1; i <= 24; i++) {
    const t = i / 24, u = 1 - t, next = { x: u * u * portal.start.x + 2 * u * t * portal.control.x + t * t * portal.end.x, y: u * u * portal.start.y + 2 * u * t * portal.control.y + t * t * portal.end.y };
    const dx = next.x - previous.x, dy = next.y - previous.y, squared = dx * dx + dy * dy;
    const along = squared ? Math.max(0, Math.min(1, ((at.x - previous.x) * dx + (at.y - previous.y) * dy) / squared)) : 0;
    if (distance(at, { x: previous.x + dx * along, y: previous.y + dy * along }) <= tolerance + portal.lineWidth / 2) return true;
    previous = next;
  }
  return false;
}
