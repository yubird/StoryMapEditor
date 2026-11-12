import type { Cell, GridPoint } from '../../models/map.ts';
import { readDirectionAppearance, type DirectionAppearance } from '../directions/appearance.ts';
/** 地域への遷移や間取りを持たないワールド上の目印。 */
export interface WorldLandmark extends DirectionAppearance { id: string; name: string; subtitle: string; paletteId: string; position: GridPoint }
/** 指定セルに置かれた目印を探す。@param landmarks 目印 @param at 基準セル座標 @param ignored 除外するID @returns 目印、なければundefined */
export function landmarkAt(landmarks: readonly WorldLandmark[], at: Cell, ignored?: string): WorldLandmark | undefined {
  return landmarks.find(/** 同じ基準セルの目印を探す。@param item 目印 @returns 一致するか */ item => item.id !== ignored && item.position.X === Math.floor(at.x) && item.position.Y === Math.floor(at.y));
}

/** 保存された目印を検証して復元する。@param value 保存値 @param cols ワールド列数 @param rows ワールド行数 @param colors 使用可能な色ID @returns 復元した目印 */
export function parseLandmarks(value: unknown, cols: number, rows: number, colors: ReadonlySet<string>): WorldLandmark[] {
  if (!Array.isArray(value)) throw new Error('目印一覧が不正です。');
  const ids = new Set<string>(), cells = new Set<string>(), result: WorldLandmark[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('目印が不正です。');
    const item = raw as Record<string, unknown>;
    if (typeof item.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(item.id) || ids.has(item.id)) throw new Error('目印IDが不正または重複しています。');
    if (typeof item.name !== 'string' || !item.name.trim() || item.name.length > 300 || typeof item.subtitle !== 'string' || item.subtitle.length > 300 || /[\r\n]/.test(item.subtitle) || typeof item.paletteId !== 'string' || !colors.has(item.paletteId)) throw new Error('目印の名称・補足・色が不正です。');
    if (!item.position || typeof item.position !== 'object' || Array.isArray(item.position)) throw new Error('目印の座標が不正です。');
    const p = item.position as Record<string, unknown>;
    if (!Number.isInteger(p.X) || !Number.isInteger(p.Y) || (p.X as number) < 0 || (p.Y as number) < 0 || (p.X as number) >= cols || (p.Y as number) >= rows || p.SX !== 0 || p.SY !== 0) throw new Error('目印の座標が不正です。');
    const cell = `${p.X},${p.Y}`; if (cells.has(cell)) throw new Error('同じセルに複数の目印があります。');
    ids.add(item.id); cells.add(cell); result.push({ id: item.id, name: item.name, subtitle: item.subtitle, paletteId: item.paletteId, position: { X: p.X as number, Y: p.Y as number, SX: 0, SY: 0 }, ...readDirectionAppearance(item) });
  }
  return result;
}
