import type { Cell, CellKey } from '../../models/map.ts';
import { key } from '../../utils/grid.ts';

/**
 * 始点から終点まで斜め対応の分割セル列を返す。
 * @param start 始点
 * @param end 終点
 * @returns 両端を含むセル列
 */
export function brushLine(start: Cell, end: Cell): Cell[] {
  const count = Math.max(Math.abs(end.x - start.x), Math.abs(end.y - start.y));
  const result: Cell[] = [];
  for (let i = 0; i <= count; i++) {
    result.push({
      x: Math.round(start.x + (end.x - start.x) * (count ? i / count : 0)),
      y: Math.round(start.y + (end.y - start.y) * (count ? i / count : 0)),
    });
  }
  return result;
}

/**
 * 直線ブラシの実際の塗り範囲を列挙する。
 * @param start 始点
 * @param end 終点
 * @param size 一辺のセル数
 * @param cols 分割列数
 * @param rows 分割行数
 * @param aligned 基準格子へ揃えるか
 * @returns 重複を除いた塗り範囲
 */
export function lineFootprint(
  start: Cell,
  end: Cell,
  size: number,
  cols: number,
  rows: number,
  aligned = false,
): Set<CellKey> {
  const result = new Set<CellKey>();
  for (const at of brushLine(start, end)) {
    const x = aligned ? Math.floor(at.x / size) * size : at.x - Math.floor((size - 1) / 2);
    const y = aligned ? Math.floor(at.y / size) * size : at.y - Math.floor((size - 1) / 2);
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        if (x + dx >= 0 && y + dy >= 0 && x + dx < cols && y + dy < rows) {
          result.add(key(x + dx, y + dy));
        }
      }
    }
  }
  return result;
}
