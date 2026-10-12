import type { Cell, CellKey, Division } from '../../models/map.ts';
import { key } from '../../utils/grid.ts';

/** 選択サイズの形状ブラシをキャンバスのグリッドに揃えて適用する。空形状は作らない。@param values 元の相対セル集合 @param origin 原点の分割セル座標 @param at 操作位置の分割セル座標 @param division キャンバス分割数 @param brushDivision ブラシの分割サイズ @param erase 消去するか @param cols 基準列数 @param rows 基準行数 @returns 編集後の相対セル集合、全消去の場合は元の集合 */
export function shapeStroke(values: CellKey[], origin: Cell, at: Cell, division: Division, brushDivision: Division, erase: boolean, cols: number, rows: number): CellKey[] {
  const size = division / Math.min(brushDivision, division), x = Math.floor(at.x / size) * size, y = Math.floor(at.y / size) * size, cells = new Set(values);
  for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) {
    if (x + dx < 0 || y + dy < 0 || x + dx >= cols * division || y + dy >= rows * division) continue;
    const value = key(x + dx - origin.x, y + dy - origin.y);
    if (erase) cells.delete(value); else cells.add(value);
  }
  return cells.size ? [...cells] : [...values];
}
