/**
 * @file 施設・敷地のセルから塗りと外周を作り、形状を置き換えるまで再利用する。
 * @see [描画キャッシュ](../../../docs/specs/L4/ui.render-cache.md)
 */
import { trimmedBounds } from '../placed-assets/shape-bounds.ts';
import { tileLayer } from '../../models/tile-layer.ts';
import { CANVAS_METRICS } from './metrics.ts';
import type { CellKey } from '../../models/map.ts';
import { cell, key } from '../../utils/grid.ts';

/**
 * 矩形の塗りと外周に共用する実寸パスを作る。補正のない形状は通常のキャッシュを使う。
 * @param item 描画する相対形状
 * @returns 端を補正した矩形のパス
 */
export function trimmedPath(item: {
  cells: CellKey[];
  rectTrim?: { right: number; bottom: number };
}): Path2D | undefined {
  if (!item.rectTrim) {
    return undefined;
  }
  const b = trimmedBounds(item.cells, { x: 0, y: 0 }, item.rectTrim);
  const path = new Path2D();
  path.rect(b.x, b.y, b.width, b.height);
  return path;
}

interface ShapePaths {
  length: number;
  fill: Path2D;
  edge: Path2D;
  joinedEdge: Path2D;
  runs: number[][];
  padded: Map<number, Path2D>;
}
/** 編集時に置き換わるセル配列をキーに保持し、文書解放時には回収する。 */
const shapes = new WeakMap<CellKey[], ShapePaths>();
/**
 * 塗りの横連続区間と外周を分割セル座標で保持する。
 * @param cells 形状配列
 * @returns 再利用する描画形状
 */
export function shapePaths(cells: CellKey[]): ShapePaths {
  const cached = shapes.get(cells);
  if (cached && cached.length === cells.length) {
    return cached;
  }
  const fill = new Path2D();
  const edge = new Path2D();
  const rows = new Map<number, number[]>();
  const runs: number[][] = [];
  const edges = new Map<CellKey, Map<number, CellKey>>();
  const layer = tileLayer(cells);
  const set = layer ? undefined : new Set(cells);
  if (layer) {
    // 復元直後の敷地は数値層を直接走査し、全セル分の座標文字列と集合を作らない。
    layer.visit(collect);
  } else {
    for (const value of set!) {
      const { x, y } = cell(value);
      collect(x, y);
    }
  }
  /**
   * 隣接セルを同じ表現で調べる。
   * @param x 列
   * @param y 行
   * @returns 所属するか
   */
  function occupied(x: number, y: number): boolean {
    return layer ? !!layer.get(x, y) : set!.has(key(x, y));
  }
  /**
   * 塗りの行と単線・二重枠の外周を同じ走査で集める。
   * @param x 列
   * @param y 行
   * @returns なし
   */
  function collect(x: number, y: number): void {
    let row = rows.get(y);
    if (!row) {
      row = [];
      rows.set(y, row);
    }
    row.push(x);
    if (!occupied(x, y - 1)) {
      edge.moveTo(x, y);
      edge.lineTo(x + 1, y);
      add(x, y, 0);
    }
    if (!occupied(x + 1, y)) {
      edge.moveTo(x + 1, y);
      edge.lineTo(x + 1, y + 1);
      add(x + 1, y, 1);
    }
    if (!occupied(x, y + 1)) {
      edge.moveTo(x, y + 1);
      edge.lineTo(x + 1, y + 1);
      add(x + 1, y + 1, 2);
    }
    if (!occupied(x - 1, y)) {
      edge.moveTo(x, y);
      edge.lineTo(x, y + 1);
      add(x, y + 1, 3);
    }
  }
  /**
   * 内部が右側になる向きで境界区間を登録する。
   * @param x 始点横
   * @param y 始点縦
   * @param direction 右・下・左・上の向き
   * @returns なし
   */
  function add(x: number, y: number, direction: number): void {
    const start = key(x, y);
    const end = key(x + [1, 0, -1, 0][direction], y + [0, 1, 0, -1][direction]);
    let outgoing = edges.get(start);
    if (!outgoing) {
      outgoing = new Map();
      edges.set(start, outgoing);
    }
    outgoing.set(direction, end);
  }
  for (const [y, row] of rows) {
    row.sort(compareCoordinates);
    let start = row[0];
    let end = start;
    for (let i = 1; i <= row.length; i++) {
      if (row[i] === end + 1) {
        end = row[i];
        continue;
      }
      runs.push([start, y, end - start + 1]);
      fill.rect(start, y, end - start + 1, 1);
      start = end = row[i];
    }
  }
  const result = {
    length: cells.length,
    fill,
    edge,
    joinedEdge: connectedEdge(edges),
    runs,
    padded: new Map<number, Path2D>(),
  };
  shapes.set(cells, result);
  return result;
}
/**
 * 横座標を昇順にする。
 * @param a 左値
 * @param b 右値
 * @returns 比較結果
 */
function compareCoordinates(a: number, b: number): number {
  return a - b;
}
/**
 * 施設の右・下への微小な重なりを倍率別に再利用する。
 * @param cells 形状
 * @param step 分割セル画素
 * @returns 隙間防止付き塗りパス
 */
export function facilityFillPath(cells: CellKey[], step: number): Path2D {
  const paths = shapePaths(cells);
  let path = paths.padded.get(step);
  if (!path) {
    path = new Path2D();
    const pad = CANVAS_METRICS.stroke.cellBleedPx / step;
    for (const [x, y, width] of paths.runs) {
      path.rect(x, y, width + pad, 1 + pad);
    }
    paths.padded.set(step, path);
    if (paths.padded.size > 8) {
      paths.padded.delete(paths.padded.keys().next().value!);
    }
  }
  return path;
}

/**
 * セル外周を向き付きの閉曲線として接続し、角にも線の結合を適用できるようにする。
 * @param edges 境界区間。接続した区間から取り除く
 * @returns 穴と離れた領域を含む閉じた外周
 */
function connectedEdge(edges: Map<CellKey, Map<number, CellKey>>): Path2D {
  const path = new Path2D();
  while (edges.size) {
    const start = edges.keys().next().value!;
    const point = cell(start);
    path.moveTo(point.x, point.y);
    let current = start;
    let direction = edges.get(start)!.keys().next().value!;
    do {
      const outgoing = edges.get(current)!;
      const end = outgoing.get(direction)!;
      outgoing.delete(direction);
      if (!outgoing.size) {
        edges.delete(current);
      }
      const point = cell(end);
      path.lineTo(point.x, point.y);
      current = end;
      if (current === start) {
        break;
      }
      const next = edges.get(current)!;
      for (const candidate of [(direction + 1) % 4, direction, (direction + 3) % 4, (direction + 2) % 4]) {
        if (next.has(candidate)) {
          direction = candidate;
          break;
        }
      }
    } while (true);
    path.closePath();
  }
  return path;
}
