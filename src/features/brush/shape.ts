import type { Cell, CellKey, Division } from '../../models/map.ts';
import { key } from '../../utils/grid.ts';

/** 選択サイズの形状ブラシをカーソルの分割セルを中心に適用する。空形状は作らない。@param values 元の相対セル集合 @param origin 原点の分割セル座標 @param at 操作位置の分割セル座標 @param division キャンバス分割数 @param brushSize 一辺に塗る分割セル数 @param erase 消去するか @param cols 基準列数 @param rows 基準行数 @returns 編集後の相対セル集合、全消去の場合は元の集合 */
export function shapeStroke(values: CellKey[], origin: Cell, at: Cell, division: Division, brushSize: number, erase: boolean, cols: number, rows: number): CellKey[] {
  const size = brushSize, x = Math.floor(at.x - origin.x) + origin.x - Math.floor((size - 1) / 2), y = Math.floor(at.y - origin.y) + origin.y - Math.floor((size - 1) / 2), cells = new Set(values); let changed = false;
  for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) {
    if (x + dx < 0 || y + dy < 0 || x + dx + 1 > cols * division || y + dy + 1 > rows * division) continue;
    const value = key(Math.round(x + dx - origin.x), Math.round(y + dy - origin.y));
    if (erase) changed = cells.delete(value) || changed; else if (!cells.has(value)) { cells.add(value); changed = true; }
  }
  return changed && cells.size ? [...cells] : values;
}
