import type { CellKey } from '../../models/map.ts';
import { cell, key } from '../../utils/grid.ts';

interface ShapePaths { length: number; fill: Path2D; edge: Path2D; runs: number[][]; padded: Map<number, Path2D> }
/** 編集時に置き換わるセル配列をキーに保持し、文書解放時には回収する。 */
const shapes = new WeakMap<CellKey[], ShapePaths>();
/** 塗りの横連続区間と外周を分割セル座標で保持する。@param cells 形状配列 @returns 再利用する描画形状 */
export function shapePaths(cells: CellKey[]): ShapePaths {
  const cached = shapes.get(cells); if (cached && cached.length === cells.length) return cached;
  const fill = new Path2D(), edge = new Path2D(), set = new Set(cells), rows = new Map<number, number[]>(), runs: number[][] = [];
  for (const value of set) {
    const { x, y } = cell(value); let row = rows.get(y); if (!row) { row = []; rows.set(y, row); } row.push(x);
    if (!set.has(key(x - 1, y))) { edge.moveTo(x, y); edge.lineTo(x, y + 1); }
    if (!set.has(key(x + 1, y))) { edge.moveTo(x + 1, y); edge.lineTo(x + 1, y + 1); }
    if (!set.has(key(x, y - 1))) { edge.moveTo(x, y); edge.lineTo(x + 1, y); }
    if (!set.has(key(x, y + 1))) { edge.moveTo(x, y + 1); edge.lineTo(x + 1, y + 1); }
  }
  for (const [y, row] of rows) {
    row.sort(compareCoordinates); let start = row[0], end = start;
    for (let i = 1; i <= row.length; i++) {
      if (row[i] === end + 1) { end = row[i]; continue; }
      runs.push([start, y, end - start + 1]); fill.rect(start, y, end - start + 1, 1); start = end = row[i];
    }
  }
  const result = { length: cells.length, fill, edge, runs, padded: new Map<number, Path2D>() }; shapes.set(cells, result); return result;
}
/** 横座標を昇順にする。@param a 左値 @param b 右値 @returns 比較結果 */
function compareCoordinates(a: number, b: number): number { return a - b; }
/** 施設の右・下への微小な重なりを倍率別に再利用する。@param cells 形状 @param step 分割セル画素 @returns 隙間防止付き塗りパス */
export function facilityFillPath(cells: CellKey[], step: number): Path2D {
  const paths = shapePaths(cells); let path = paths.padded.get(step);
  if (!path) {
    path = new Path2D(); const pad = .25 / step;
    for (const [x, y, width] of paths.runs) path.rect(x, y, width + pad, 1 + pad);
    paths.padded.set(step, path); if (paths.padded.size > 8) paths.padded.delete(paths.padded.keys().next().value!);
  }
  return path;
}
