/**
 * @file 分割セル座標の換算、範囲と中心の計算を行う。
 * @see [編集モデル](../../docs/specs/L3/model.document.md)
 */
import type { Bounds, Cell, CellKey, GridPoint } from '../models/map.ts';

/**
 * セル位置を保存用キーにする。
 * @param x 横位置
 * @param y 縦位置
 * @returns セルキー
 */
export function key(x: number, y: number): CellKey {
  return `${x},${y}`;
}
/**
 * 保存用キーをセル位置に戻す。
 * @param value セルキー
 * @returns セル位置
 */
export function cell(value: CellKey): Cell {
  const [x, y] = value.split(',').map(Number);
  return { x, y };
}
/**
 * セル座標を正規化された点にする。
 * @param x 横セル位置
 * @param y 縦セル位置
 * @param n 分割数
 * @returns 点
 */
export function point(x: number, y: number, n: number): GridPoint {
  const X = Math.floor(x / n);
  const Y = Math.floor(y / n);
  return { X, Y, SX: x - X * n, SY: y - Y * n };
}
/**
 * 点をセル単位に換算する。
 * @param p 点
 * @param n 分割数
 * @returns セル位置
 */
export function position(p: GridPoint, n: number): Cell {
  return { x: p.X * n + p.SX, y: p.Y * n + p.SY };
}
/**
 * 列番号をExcel形式の見出しにする。
 * @param index 0始まりの列
 * @returns 見出し
 */
export function columnName(index: number): string {
  let result = '';
  let number = index + 1;
  while (number > 0) {
    number--;
    result = String.fromCharCode(65 + (number % 26)) + result;
    number = Math.floor(number / 26);
  }
  return result;
}
/**
 * セル集合の外接範囲を求める。
 * @param cells セル集合
 * @returns 空ならゼロ範囲
 */
export function bounds(cells: Iterable<CellKey>): Bounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const value of cells) {
    const p = cell(value);
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return minX === Infinity
    ? { x: 0, y: 0, width: 0, height: 0 }
    : { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}
/**
 * 二点間の四角形をセル集合にする。
 * @param a 始点
 * @param b 終点
 * @returns セル集合
 */
export function rectangle(a: Cell, b: Cell): CellKey[] {
  const result: CellKey[] = [];
  for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y); y++) {
    for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++) {
      result.push(key(x, y));
    }
  }
  return result;
}
/**
 * セルの中心に近い、実在するセルをラベル基準にする。
 * @param cells セル集合
 * @param n 分割数
 * @returns 表示基準点
 */
export function center(cells: CellKey[], n: number): GridPoint {
  const b = bounds(cells);
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  if (cells.includes(key(Math.floor(cx), Math.floor(cy)))) {
    return point(cx, cy, n);
  }
  let nearest = cells[0] ?? key(0, 0);
  let distance = Infinity;
  for (const value of cells) {
    const p = cell(value);
    const d = (p.x + 0.5 - cx) ** 2 + (p.y + 0.5 - cy) ** 2;
    if (d < distance) {
      nearest = value;
      distance = d;
    }
  }
  const p = cell(nearest);
  return point(p.x + 0.5, p.y + 0.5, n);
}

/**
 * 分割セルの半刻みで、中心・辺中央・交差点へ吸着する。
 * @param at 分割セル単位のポインタ位置
 * @returns 最も近い設置位置
 */
export function snapHalfCell(at: Cell): Cell {
  return { x: Math.round(at.x * 2) / 2, y: Math.round(at.y * 2) / 2 };
}

/**
 * 同一単位の外接矩形が重なるか、辺や角で接するかを判定する。
 * @param a 一方の矩形
 * @param b もう一方の矩形
 * @returns 境界を含めて共通部分があるか
 */
export function boundsIntersect(a: Bounds, b: Bounds): boolean {
  return a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y;
}
