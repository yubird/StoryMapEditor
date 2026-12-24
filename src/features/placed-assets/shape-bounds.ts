import type { Bounds, CellKey } from '../../models/map.ts';
import { bounds } from '../../utils/grid.ts';

const shapes = new WeakMap<CellKey[], { length: number; area: Bounds }>();
/**
 * 編集操作が置き換える形状配列の外接範囲を再利用する。
 * @param cells 相対セル集合
 * @returns 外接範囲
 */
export function shapeBounds(cells: CellKey[]): Bounds {
  let cached = shapes.get(cells);
  if (!cached || cached.length !== cells.length) {
    cached = { length: cells.length, area: bounds(cells) };
    shapes.set(cells, cached);
  }
  return cached.area;
}
