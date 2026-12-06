import type { Cell } from '../../models/map.ts';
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
    const t = object(item), id = text(t.id);
    if (!id || ids.has(id)) throw new Error('隧道のIDが不正です。');
    ids.add(id);
    for (const key of ['kind', 'path', 'widths', 'cells', 'tracks', 'guideDistances', 'dotPhase']) if (key in t) throw new Error('旧形式の隧道です。');
    /** 坑口の座標と向きを検証する。@param value 坑口 @returns 検証済み坑口 */
    function endpoint(value: unknown) {
      const at = point(value), angleDeg = number(object(value).angleDeg);
      if (at.x < 0 || at.y < 0 || at.x > surface.cols * surface.division || at.y > surface.rows * surface.division || angleDeg < 0 || angleDeg >= 360) throw new Error('隧道の坑口が不正です。');
      return { ...at, angleDeg };
    }
    const fontSize = number(t.fontSize); if (!Number.isInteger(fontSize) || fontSize < (surface.cellMeters === 8 ? 8 : 4) || fontSize > 72 || (t.writing !== 'horizontal' && t.writing !== 'vertical')) throw new Error('隧道の文字設定が不正です。');
    result.push({ id, start: endpoint(t.start), end: endpoint(t.end), label: point(t.label), name: text(t.name), subtitle: text(t.subtitle), fontSize, writing: t.writing });
  }
  return result;
}
