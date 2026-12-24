import { key } from '../../utils/grid.ts';
import type { Cell, CellKey } from '../../models/map.ts';

/**
 * 点が有向直線の左右どちらにあるかを判定する。
 * @param a 始点
 * @param b 終点
 * @param p 判定点
 * @returns 外積の符号、同一直線なら0
 */
function side(a: Cell, b: Cell, p: Cell): number {
  const left = (b.x - a.x) * (p.y - a.y);
  const right = (b.y - a.y) * (p.x - a.x);
  const cross = left - right;
  return Math.abs(cross) <= 4 * Number.EPSILON * (Math.abs(left) + Math.abs(right)) ? 0 : Math.sign(cross);
}

/**
 * 両端を含む線分同士の接触を調べる。
 * @param a 第一区間の始点
 * @param b 第一区間の終点
 * @param c 第二区間の始点
 * @param d 第二区間の終点
 * @returns 交差、一点接触、重なりがあるか
 */
function segmentsMeet(a: Cell, b: Cell, c: Cell, d: Cell): boolean {
  for (const axis of ['x', 'y'] as const) {
    if (
      Math.max(a[axis], b[axis]) < Math.min(c[axis], d[axis]) ||
      Math.max(c[axis], d[axis]) < Math.min(a[axis], b[axis])
    ) {
      return false;
    }
  }
  return side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0;
}

/**
 * 隣接区間の共通端点だけを許可し、経路が自身に触れるか調べる。
 * @param points 始点から順に並んだ折れ線の頂点
 * @returns 自己交差・接触・折り返し・点の重複があるか
 */
export function tunnelPathTouchesItself(points: readonly Cell[]): boolean {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (a.x === b.x && a.y === b.y) {
      return true;
    }
    if (i >= 2) {
      const prev = points[i - 2];
      if (side(prev, a, b) === 0 && (prev.x - a.x) * (b.x - a.x) + (prev.y - a.y) * (b.y - a.y) > 0) {
        return true;
      }
    }
    for (let j = 1; j < i - 1; j++) {
      if (segmentsMeet(points[j - 1], points[j], a, b)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * 二つの折れ線が坑口を含めて交差・接触するか調べる。
 * @param path 編集中の経路
 * @param other 既設経路
 * @returns いずれかの区間が接するか
 */
export function tunnelPathsMeet(path: readonly Cell[], other: readonly Cell[]): boolean {
  for (let i = 1; i < path.length; i++) {
    for (let j = 1; j < other.length; j++) {
      if (segmentsMeet(path[i - 1], path[i], other[j - 1], other[j])) {
        return true;
      }
    }
  }
  return false;
}

/**
 * 線分を格子境界で区切り、山を通る区間と開始位置を順に返す。
 * @param a 始点
 * @param b 終点
 * @param paint 地域地形
 * @returns 開区間ごとの山内判定
 */
export function* mountainIntervals(a: Cell, b: Cell, paint: import('../../models/map.ts').MapDocument['paint']) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const cuts = [0, 1];
  for (const axis of ['x', 'y'] as const) {
    for (let k = Math.floor(Math.min(a[axis], b[axis])) + 1; k < Math.max(a[axis], b[axis]); k++) {
      cuts.push((k - a[axis]) / (b[axis] - a[axis]));
    }
  }
  cuts.sort(
    /**
     * 通過する順に並べる。
     * @param x 位置
     * @param y 比較位置
     * @returns 並び順
     */
    (x, y) => x - y,
  );
  for (let i = 1; i < cuts.length; i++) {
    if (cuts[i] === cuts[i - 1]) {
      continue;
    }
    const t = (cuts[i] + cuts[i - 1]) / 2;
    const x = Math.floor(a.x + dx * t);
    const y = Math.floor(a.y + dy * t);
    // 格子辺に沿う区間は、その両側が山のときだけ内部となる。
    const inside =
      paint[key(x, y)] === 'mountain' &&
      (dx !== 0 || !Number.isInteger(a.x) || paint[key(x - 1, y)] === 'mountain') &&
      (dy !== 0 || !Number.isInteger(a.y) || paint[key(x, y - 1)] === 'mountain');
    yield { inside, start: cuts[i - 1] };
  }
}

/**
 * 線分の全区間が連続した山を通るか調べる。
 * @param a 始点
 * @param b 終点
 * @param paint 地域地形
 * @returns 山内にあるか
 */
export function segmentInMountain(
  a: Cell,
  b: Cell,
  paint: import('../../models/map.ts').MapDocument['paint'],
): boolean {
  for (const part of mountainIntervals(a, b, paint)) {
    if (!part.inside) {
      return false;
    }
  }
  return true;
}

/**
 * 座標が内部または境界にある全分割セルを返す。
 * @param p 図面座標
 * @returns 接するセル
 */
export function touchingCells(p: Cell): CellKey[] {
  const cells: CellKey[] = [];
  for (let x = Math.ceil(p.x) - 1; x <= Math.floor(p.x); x++) {
    for (let y = Math.ceil(p.y) - 1; y <= Math.floor(p.y); y++) {
      cells.push(key(x, y));
    }
  }
  return cells;
}
