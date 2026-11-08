import type { Cell, CellKey } from '../../models/map.ts';
import { key } from '../../utils/grid.ts';
import { isRoad, pathLength, trackSignature } from './geometry.ts';
import type { Tunnel, TunnelSurface } from './model.ts';

/** 保存された隧道と参照先を検証し復元する。@param value 保存値 @param surface 道と軌道を復元済みの編集面 @returns 検証済み隧道 */
export function parseTunnels(value: unknown, surface: TunnelSurface): Tunnel[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > 100000) throw new Error('隧道一覧が不正です。');
  const ids = new Set<string>(), result: Tunnel[] = [];
  /** オブジェクトを検証する。@param input 入力値 @returns オブジェクト */
  function object(input: unknown): Record<string, unknown> { if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('隧道の形式が不正です。'); return input as Record<string, unknown>; }
  /** 有限数を検証する。@param input 入力値 @returns 数値 */
  function number(input: unknown): number { if (typeof input !== 'number' || !Number.isFinite(input)) throw new Error('隧道の数値が不正です。'); return input; }
  /** 文字列を検証する。@param input 入力値 @returns 文字列 */
  function text(input: unknown): string { if (typeof input !== 'string' || input.length > 300) throw new Error('隧道の文字列が不正です。'); return input; }
  /** 座標を検証する。@param input 入力値 @returns 座標 */
  function point(input: unknown): Cell { const p = object(input); return { x: number(p.x), y: number(p.y) }; }
  for (const item of value) {
    const t = object(item), id = text(t.id); if (!id || ids.has(id) || (t.kind !== 'road' && t.kind !== 'track')) throw new Error('隧道のID・種類が不正です。'); ids.add(id);
    if (!Array.isArray(t.path) || t.path.length < 2 || t.path.length > 100000 || !Array.isArray(t.widths) || t.widths.length !== 2 || !Array.isArray(t.cells) || !Array.isArray(t.tracks)) throw new Error('隧道の経路・参照が不正です。');
    const path = t.path.map(point); if (path.some(/** 座標の範囲を確認する。@param p 経路点 @returns 範囲外か */ p => p.x < 0 || p.y < 0 || p.x > surface.cols * surface.division || p.y > surface.rows * surface.division) || pathLength(path) <= 0) throw new Error('隧道の経路が不正です。');
    const widths: [number, number] = [number(t.widths[0]), number(t.widths[1])]; if (widths.some(/** 幅を確認する。@param width 幅 @returns 不正か */ width => width <= 0 || width > Math.max(surface.cols, surface.rows) * surface.division)) throw new Error('隧道の幅が不正です。');
    const cells: CellKey[] = [], cellSet = new Set<CellKey>(); for (const entry of t.cells) { if (typeof entry !== 'string' || !/^(0|[1-9]\d*),(0|[1-9]\d*)$/.test(entry)) throw new Error('隧道の道セルが不正です。'); const [x,y] = entry.split(',').map(Number), at = key(x,y); if (x >= surface.cols * surface.division || y >= surface.rows * surface.division || !isRoad(surface,at) || cellSet.has(at)) throw new Error('隧道の道セルが不正です。'); cells.push(at); cellSet.add(at); }
    const tracks: Tunnel['tracks'] = []; for (const entry of t.tracks) { const e = object(entry), trackId = text(e.id), signature = e.signature, line = surface.trackLines?.find(/** 参照先を探す。@param track 軌道 @returns 一致するか */ track => track.id === trackId); if (typeof signature !== 'string' || signature.length > 10000 || !line || trackSignature(line) !== signature || tracks.some(/** 重複を探す。@param track 参照 @returns 重複か */ track => track.id === trackId)) throw new Error('隧道の軌道参照が不正です。'); tracks.push({id:trackId,signature}); }
    if (t.kind === 'road' ? !cells.length || tracks.length > 0 : !tracks.length || cells.length > 0) throw new Error('隧道の参照が不正です。');
    const fontSize = number(t.fontSize); if (!Number.isInteger(fontSize) || fontSize < (surface.cellMeters === 8 ? 8 : 4) || fontSize > 72 || (t.writing !== 'horizontal' && t.writing !== 'vertical')) throw new Error('隧道の文字設定が不正です。');
    const tunnel: Tunnel = { id, kind:t.kind, path, widths, cells, tracks, name:text(t.name), subtitle:text(t.subtitle), fontSize, writing:t.writing };
    if (t.label !== undefined) tunnel.label = point(t.label);
    if (t.dotPhase !== undefined) { const phase = number(t.dotPhase); if (phase < 0) throw new Error('隧道の点の位相が不正です。'); tunnel.dotPhase = phase; }
    if (t.guideDistances !== undefined) { if (!Array.isArray(t.guideDistances) || t.guideDistances.length !== path.length) throw new Error('隧道のガイド距離が不正です。'); const distances = t.guideDistances.map(number); if (distances.some(/** ガイド距離の順序を確認する。@param d 距離 @param i 番号 @returns 不正か */ (d,i) => d < 0 || i > 0 && d < distances[i-1])) throw new Error('隧道のガイド距離が不正です。'); tunnel.guideDistances = distances; }
    result.push(tunnel);
  }
  return result;
}
