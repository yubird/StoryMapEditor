import type { Bounds, CellKey } from '../../models/map.ts';
import { bounds, cell } from '../../utils/grid.ts';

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

/**
 * 矩形の右端・下端から余白を除いた範囲を分割セル単位で返す。
 * @param cells 原点相対の矩形
 * @param origin 図面上の原点
 * @param trim 端の補正
 * @returns 実際に占有する矩形
 */
export function trimmedBounds(
  cells: CellKey[],
  origin: { x: number; y: number },
  trim: { right: number; bottom: number },
): Bounds {
  const box = shapeBounds(cells);
  return { x: origin.x + box.x, y: origin.y + box.y, width: box.width - trim.right, height: box.height - trim.bottom };
}

/**
 * 設置物と矩形の実面積が重なるかを調べる。辺の接触は許す。
 * @param shape 設置物のセルと端の補正
 * @param origin 分割座標の原点
 * @param b 判定する矩形
 * @returns 重なるか
 */
export function shapeOverlapsBounds(
  shape: { cells: CellKey[]; rectTrim?: { right: number; bottom: number } },
  origin: { x: number; y: number },
  b: Bounds,
): boolean {
  const eps = 1e-8;
  if (shape.rectTrim) {
    const rect = trimmedBounds(shape.cells, origin, shape.rectTrim);
    return (
      rect.x < b.x + b.width - eps &&
      rect.x + rect.width > b.x + eps &&
      rect.y < b.y + b.height - eps &&
      rect.y + rect.height > b.y + eps
    );
  }
  for (const value of shape.cells) {
    const at = cell(value);
    const x = origin.x + at.x;
    const y = origin.y + at.y;
    if (x < b.x + b.width - eps && x + 1 > b.x + eps && y < b.y + b.height - eps && y + 1 > b.y + eps) {
      return true;
    }
  }
  return false;
}
