import type { CellKey } from '../../models/map.ts';
import { cell, key } from '../../utils/grid.ts';
import { trackSignature } from './geometry.ts';
import type { Tunnel, TunnelSurface } from './model.ts';

/** 隧道の経路と保護セルが指定範囲を横切るか調べる。@param tunnel 隧道 @param axis 対象軸 @param low 範囲の開始 @param high 範囲の終了 @returns 横切るか */
export function tunnelIntersectsRange(tunnel: Tunnel, axis: 'x' | 'y', low: number, high: number): boolean {
  let min = Infinity, max = -Infinity;
  for (const p of tunnel.path) { min = Math.min(min, p[axis]); max = Math.max(max, p[axis]); }
  for (const value of tunnel.cells) { const p = cell(value); min = Math.min(min, p[axis]); max = Math.max(max, p[axis] + 1 - 1e-9); }
  return max >= low && min < high;
}
/** 形を変えずに隧道を移し、移動済み軌道の署名へ更新する。@param surface 編集面 @param axis 対象軸 @param threshold 移動開始分割座標 @param delta 分割セル移動量 @returns なし */
export function shiftTunnels(surface: TunnelSurface, axis: 'x' | 'y', threshold: number, delta: number): void {
  for (const tunnel of surface.tunnels ?? []) {
    const moved = tunnel.path[0][axis] >= threshold;
    if (tunnel.path.some(/** 経路が移動境界をまたぐかを調べる。@param p 経路点 @returns またぐか */ p => (p[axis] >= threshold) !== moved) || tunnel.cells.some(/** 保護セルが移動境界をまたぐかを調べる。@param value セル @returns またぐか */ value => (cell(value)[axis] >= threshold) !== moved)) throw new Error('隧道が行・列をまたぐため変更できません。');
    if (moved) { for (const p of tunnel.path) p[axis] += delta; if (tunnel.label) tunnel.label[axis] += delta; tunnel.cells = tunnel.cells.map(/** 道セルを移動する。@param value 元セル @returns 移動後 */ (value: CellKey) => { const p = cell(value); p[axis] += delta; return key(p.x,p.y); }); }
    for (const track of tunnel.tracks) { const line = surface.trackLines?.find(/** 軌道を探す。@param item 軌道 @returns 同一IDか */ item => item.id === track.id); if (!line) throw new Error('隧道の軌道がありません。'); track.signature = trackSignature(line); }
  }
}
/** 指定範囲を横切る隧道と削除される軌道の隧道を取り除く。@param surface 編集面 @param axis 対象軸 @param low 範囲の開始 @param high 範囲の終了 @returns なし */
export function removeTunnelsInRange(surface: TunnelSurface, axis: 'x' | 'y', low: number, high: number): void {
  if (!surface.tunnels) return;
  surface.tunnels = surface.tunnels.filter(/** 対象範囲にかかる隧道を除く。@param tunnel 隧道 @returns 残すか */ tunnel => !tunnelIntersectsRange(tunnel, axis, low, high) && tunnel.tracks.every(/** 軌道が残っているか調べる。@param track 軌道参照 @returns 残っているか */ track => surface.trackLines?.some(/** 同じIDの軌道を探す。@param line 軌道 @returns 一致するか */ line => line.id === track.id)));
  if (!surface.tunnels.length) delete surface.tunnels;
}
