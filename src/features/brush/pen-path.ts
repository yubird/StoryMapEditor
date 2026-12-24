import type { Cell, CellKey } from '../../models/map.ts';
import { key } from '../../utils/grid.ts';
export interface PenNode {
  at: Cell;
  handle: Cell;
}
/**
 * ハンドル長を保ち、必要なときだけ45度刻みに向きを揃える。
 * @param vector 元のハンドル
 * @param snap 角度制限するか
 * @returns 調整したハンドル
 */
export function penHandle(vector: Cell, snap: boolean): Cell {
  if (!snap) {
    return { ...vector };
  }
  const length = Math.hypot(vector.x, vector.y);
  const angle = (Math.round(Math.atan2(vector.y, vector.x) / (Math.PI / 4)) * Math.PI) / 4;
  return { x: length * Math.cos(angle), y: length * Math.sin(angle) };
}
/**
 * 三次ベジェをセルより十分細かい折線へ適応分割する。
 * @param nodes アンカーと対称ハンドル
 * @param closed 閉じるか
 * @returns 折線の点列
 */
export function flattenPen(nodes: PenNode[], closed: boolean): Cell[] {
  if (!nodes.length) {
    return [];
  }
  const result: Cell[] = [nodes[0].at];
  /**
   * 中点を返す。
   * @param a 点
   * @param b 点
   * @returns 中点
   */
  function mid(a: Cell, b: Cell): Cell {
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }
  /**
   * 曲線を再帰分割する。
   * @param a 始点
   * @param b 制御点
   * @param c 制御点
   * @param d 終点
   * @param depth 深さ
   * @returns なし
   */
  function split(a: Cell, b: Cell, c: Cell, d: Cell, depth: number): void {
    const length =
      Math.hypot(b.x - a.x, b.y - a.y) + Math.hypot(c.x - b.x, c.y - b.y) + Math.hypot(d.x - c.x, d.y - c.y);
    if (length <= 0.4 || depth >= 16) {
      result.push(d);
      return;
    }
    const ab = mid(a, b);
    const bc = mid(b, c);
    const cd = mid(c, d);
    const abc = mid(ab, bc);
    const bcd = mid(bc, cd);
    const center = mid(abc, bcd);
    split(a, ab, abc, center, depth + 1);
    split(center, bcd, cd, d, depth + 1);
  }
  for (let i = 1; i < nodes.length + (closed ? 1 : 0); i++) {
    const a = nodes[i - 1];
    const b = nodes[i % nodes.length];
    split(
      a.at,
      { x: a.at.x + a.handle.x, y: a.at.y + a.handle.y },
      { x: b.at.x - b.handle.x, y: b.at.y - b.handle.y },
      b.at,
      0,
    );
  }
  return result;
}
/**
 * 隙間のない輪郭と偶奇規則の内部塗りをセル化する。
 * @param nodes アンカー
 * @param closed 閉じたパスか
 * @param fill 内部を塗るか
 * @param size ブラシ幅
 * @param cols 列数
 * @param rows 行数
 * @returns 塗るセル
 */
export function penFootprint(
  nodes: PenNode[],
  closed: boolean,
  fill: boolean,
  size: number,
  cols: number,
  rows: number,
): Set<CellKey> {
  const points = flattenPen(nodes, closed);
  const result = new Set<CellKey>();
  const offset = Math.floor((size - 1) / 2);
  /**
   * 範囲内セルを登録する。
   * @param x 横
   * @param y 縦
   * @returns なし
   */
  function add(x: number, y: number): void {
    if (x >= 0 && y >= 0 && x < cols && y < rows) {
      result.add(key(x, y));
    }
  }
  /**
   * ブラシ幅の輪郭を塗る。
   * @param x 中央横
   * @param y 中央縦
   * @returns なし
   */
  function stamp(x: number, y: number): void {
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        add(x - offset + dx, y - offset + dy);
      }
    }
  }
  let previous: Cell | undefined;
  for (const p of points) {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    stamp(x, y);
    if (previous && x !== previous.x && y !== previous.y) {
      stamp(x, previous.y);
      stamp(previous.x, y);
    }
    previous = { x, y };
  }
  if (closed && fill && points.length > 2) {
    let minY = rows;
    let maxY = 0;
    for (const p of points) {
      minY = Math.min(minY, Math.floor(p.y));
      maxY = Math.max(maxY, Math.floor(p.y));
    }
    for (let y = Math.max(0, minY); y <= Math.min(rows - 1, maxY); y++) {
      const intersections: number[] = [];
      const cy = y + 0.5;
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        if (a.y > cy !== b.y > cy) {
          intersections.push(a.x + ((cy - a.y) * (b.x - a.x)) / (b.y - a.y));
        }
      }
      intersections.sort(compare);
      for (let i = 0; i + 1 < intersections.length; i += 2) {
        for (
          let x = Math.max(0, Math.ceil(intersections[i] - 0.5));
          x < Math.min(cols, Math.ceil(intersections[i + 1] - 0.5));
          x++
        ) {
          add(x, y);
        }
      }
    }
  }
  return result;
  /**
   * 交差点を横順に並べる。
   * @param a 横
   * @param b 横
   * @returns 差
   */
  function compare(a: number, b: number): number {
    return a - b;
  }
}
