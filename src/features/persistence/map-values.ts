import type { CellKey, GridPoint, MapDocument } from '../../models/map.ts';
import { cell } from '../../utils/grid.ts';

export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/**
 * 値を整数範囲で検証する。
 * @param value 値
 * @param min 下限
 * @param max 上限
 * @returns 整数
 */
export function integer(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new Error('保存データの数値が不正です。');
  }
  return value;
}
/**
 * データがオブジェクトか検証する。
 * @param value 値
 * @returns オブジェクト
 */
export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('保存データの形式が不正です。');
  }
  return value as Record<string, unknown>;
}
/**
 * 安全な文字列を読む。
 * @param value 値
 * @returns 文字列
 */
export function text(value: unknown): string {
  if (typeof value !== 'string' || value.length > 300) {
    throw new Error('保存データの名前が不正です。');
  }
  return value;
}
/**
 * 表示位置のセル内オフセットを検証する。
 * @param value 値
 * @param n 分割数
 * @returns オフセット
 */
function displayOffset(value: unknown, n: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value >= n) {
    throw new Error('ラベル位置が不正です。');
  }
  return value;
}
/**
 * 座標型を検証する。
 * @param value 値
 * @param doc 文書
 * @param display 表示点の小数を許すか
 * @returns 正規化点
 */
export function readPoint(
  value: unknown,
  doc: Pick<MapDocument, 'cols' | 'rows' | 'division'>,
  display = false,
): GridPoint {
  const p = object(value);
  return {
    X: integer(p.X, 0, doc.cols - 1),
    Y: integer(p.Y, 0, doc.rows - 1),
    SX: display ? displayOffset(p.SX, doc.division) : integer(p.SX, 0, doc.division - 1),
    SY: display ? displayOffset(p.SY, doc.division) : integer(p.SY, 0, doc.division - 1),
  };
}
/**
 * 範囲セルを検証する。
 * @param value 集合
 * @param doc 文書
 * @param relative 相対を許すか
 * @returns 検証済み集合
 */
export function readCells(
  value: unknown,
  doc: Pick<MapDocument, 'cols' | 'rows' | 'division'>,
  relative = false,
): CellKey[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > doc.cols * doc.rows * doc.division ** 2) {
    throw new Error('保存データの範囲が不正です。');
  }
  const result = new Set<CellKey>();
  for (const item of value) {
    if (typeof item !== 'string' || !/^-?\d+,-?\d+$/.test(item)) {
      throw new Error('保存データのセルが不正です。');
    }
    const p = cell(item as CellKey);
    integer(p.x, relative ? -doc.cols * doc.division : 0, doc.cols * doc.division - 1);
    integer(p.y, relative ? -doc.rows * doc.division : 0, doc.rows * doc.division - 1);
    result.add(item as CellKey);
  }
  return [...result];
}
