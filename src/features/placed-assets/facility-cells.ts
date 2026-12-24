import type { CellKey, Facility } from '../../models/map.ts';
import { cell, key, position } from '../../utils/grid.ts';

/**
 * 施設の占有セルをキャンバス座標へ変換する。
 * @param facility 施設
 * @param n 分割数
 * @returns 占有セル
 */
export function facilityCells(facility: Facility, n: number): CellKey[] {
  const origin = position(facility.origin, n);
  const result: CellKey[] = [];
  for (const value of facility.cells) {
    const p = cell(value);
    result.push(key(origin.x + p.x, origin.y + p.y));
  }
  return result;
}
