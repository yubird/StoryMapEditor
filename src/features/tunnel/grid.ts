import type { Tunnel, TunnelSurface } from './model.ts';

/** どちらかの坑口が指定範囲に入るか調べる。@param tunnel 隧道 @param axis 対象軸 @param low 範囲の開始 @param high 範囲の終了 @returns 横切るか */
export function tunnelIntersectsRange(tunnel: Tunnel, axis: 'x' | 'y', low: number, high: number): boolean {
  return [tunnel.start, tunnel.end].some(/** 端点の位置を照合する。@param p 端点 @returns 範囲内か */ p => p[axis] >= low && p[axis] < high);
}
/** 指定位置以降の坑口を行列編集に合わせて移す。@param surface 編集面 @param axis 対象軸 @param threshold 移動開始分割座標 @param delta 分割セル移動量 @returns なし */
export function shiftTunnels(surface: TunnelSurface, axis: 'x' | 'y', threshold: number, delta: number): void {
  for (const tunnel of surface.tunnels ?? []) {
    for (const p of [tunnel.start, tunnel.end]) if (p[axis] >= threshold) p[axis] += delta;
  }
}
/** 削除範囲に坑口がある隧道を取り除く。@param surface 編集面 @param axis 対象軸 @param low 範囲の開始 @param high 範囲の終了 @returns なし */
export function removeTunnelsInRange(surface: TunnelSurface, axis: 'x' | 'y', low: number, high: number): void {
  if (!surface.tunnels) return;
  surface.tunnels = surface.tunnels.filter(/** 対象範囲にかかる隧道を除く。@param tunnel 隧道 @returns 残すか */ tunnel => !tunnelIntersectsRange(tunnel, axis, low, high));
  if (!surface.tunnels.length) delete surface.tunnels;
}
