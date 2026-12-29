/**
 * @file 海岸の変形後に面積と接続を調べ、選択した地形の条件を満たす輪郭を確定する。
 * @see [ワールド地形生成](../../../../docs/specs/L5/editor.world-terrain.md)
 */
import type { Landform } from './presets.ts';
import { sampleShape, type Shape } from './shape.ts';

const MIN_AREA = 0.0018;
const ATTEMPTS = 12;
interface Area {
  area: number;
  edges: number;
}

/**
 * 上下左右で連結した陸と水域をそれぞれ数える。初回は微小な領域を反転する。
 * @param cells 陸が1のセル列
 * @param cols 列数
 * @param seen 探索済みセル
 * @param queue 連結したセルの作業領域
 * @param clean 微小領域を整形するか
 * @returns 面積と接する外周のビット列（左1、右2、上4、下8）
 */
function regions(cells: Uint8Array, cols: number, seen: Uint8Array, queue: Int32Array, clean: boolean) {
  const land: Area[] = [];
  const water: Area[] = [];
  let changed = false;
  seen.fill(0);
  for (let start = 0; start < cells.length; start++) {
    if (seen[start]) {
      continue;
    }
    const kind = cells[start];
    let end = 1;
    let edges = 0;
    queue[0] = start;
    seen[start] = 1;
    /**
     * 同じ地形の隣接セルを探索に加える。
     * @param q セル位置
     * @returns なし
     */
    function push(q: number): void {
      if (!seen[q] && cells[q] === kind) {
        queue[end++] = q;
        seen[q] = 1;
      }
    }
    for (let j = 0; j < end; j++) {
      const q = queue[j];
      if (q % cols) {
        push(q - 1);
      } else {
        edges |= 1;
      }
      if (q % cols !== cols - 1) {
        push(q + 1);
      } else {
        edges |= 2;
      }
      if (q >= cols) {
        push(q - cols);
      } else {
        edges |= 4;
      }
      if (q < cells.length - cols) {
        push(q + cols);
      } else {
        edges |= 8;
      }
    }
    if (clean && end < cells.length * MIN_AREA) {
      for (let j = 0; j < end; j++) {
        cells[queue[j]] = 1 - kind;
      }
      changed = true;
    } else {
      (kind ? land : water).push({ area: end, edges });
    }
  }
  return { land, water, changed };
}

/**
 * 回転前の断面座標を図面のセル番号に変換する。
 * @param cols 図面の列数
 * @param rows 図面の行数
 * @param turn 90度単位の回転数
 * @param x 横位置
 * @param y 縦位置
 * @returns セル番号
 */
function indexAt(cols: number, rows: number, turn: number, x: number, y: number): number {
  switch (turn) {
    case 1:
      return x * cols + cols - 1 - y;
    case 2:
      return (rows - 1 - y) * cols + cols - 1 - x;
    case 3:
      return (rows - 1 - x) * cols + y;
    default:
      return y * cols + x;
  }
}

/**
 * 大陸から突き出た岬が折れた先で海を挟んでいるか検査する。
 * @param shape 変形後の形
 * @param cols 列数
 * @param rows 行数
 * @returns 先端と大陸が分離しているか
 */
function hasCape({ cape, turn, cells }: Shape, cols: number, rows: number): boolean {
  if (!cape) {
    return false;
  }
  const width = turn % 2 ? rows : cols;
  const height = turn % 2 ? cols : rows;
  const y = Math.floor((cape.center + cape.dir * (cape.lean + 0.7 * cape.length)) * height);
  if (y < 0 || y >= height) {
    return false;
  }
  let sea = 0;
  let span = 0;
  for (let x = 0; x < width; x++) {
    const cell = cells[indexAt(cols, rows, turn, x, y)];
    if (!cell && !span) {
      sea++;
    }
    if (cell && sea) {
      span++;
    }
  }
  return sea >= 0.055 * width && span >= 0.015 * width && span < 0.145 * width;
}

/**
 * 地形の種類ごとに領域の数、面積、接続先と断面の幅を検査する。
 * @param shape 変形後の形
 * @param cols 図面の列数
 * @param recipe 地形定義
 * @param areas 整形後の連結領域
 * @returns 指定した地形として採用できるか
 */
function valid(shape: Shape, cols: number, recipe: Landform, { land, water }: ReturnType<typeof regions>): boolean {
  const { cells, turn } = shape;
  const total = cells.length;
  const rows = total / cols;
  /**
   * 回転前の断面で水域の比率を測る。
   * @param ratio 図面の幅に対する断面位置
   * @returns 水域の比率
   */
  function cut(ratio: number): number {
    const x = Math.floor(ratio * (turn % 2 ? rows : cols));
    const height = turn % 2 ? cols : rows;
    let count = 0;
    for (let y = 0; y < height; y++) {
      count += 1 - cells[indexAt(cols, rows, turn, x, y)];
    }
    return count / height;
  }
  if (recipe.kind === 'peninsula') {
    if (land.length !== 1 || land[0].edges !== [1, 4, 2, 8][turn] || water.length !== 1 || water[0].edges !== 15) {
      return false;
    }
    const root = 1 - cut(0);
    return root >= 0.3 && root <= 0.82 && land[0].area / total >= 0.23 && cut(0.69) < 1;
  }
  if (recipe.kind === 'mainland') {
    if (water.length !== 1 || water[0].edges !== [14, 11, 13, 7][turn] || cut(0.12) !== 0) {
      return false;
    }
    // 海が接しない一辺が大陸の奥。ほかの辺には沖の島も届くことがある。
    const inland = [1, 4, 2, 8][turn];
    let coast = 0;
    for (const g of land) {
      if (!(g.edges & inland)) {
        continue;
      }
      if (g.edges !== [13, 7, 14, 11][turn] || g.area < 0.22 * total) {
        return false;
      }
      coast++;
    }
    if (coast !== 1) {
      return false;
    }
    if (recipe.feature === 'coast') {
      return land.length === 1 && cut(0.5) === 0;
    }
    if (recipe.feature === 'offshore') {
      return land.length >= 3 && land.length <= 6;
    }
    const width = 1 - cut(0.63);
    return land.length === 1 && width >= 0.05 && width <= 0.48 && cut(0.72) < 1 && hasCape(shape, cols, rows);
  }
  if (recipe.kind === 'single' || recipe.kind === 'islands') {
    if (water.length !== 1 || !land.length) {
      return false;
    }
    let main = 0;
    let sum = 0;
    for (const g of land) {
      if (g.edges || (recipe.kind === 'islands' && g.area < MIN_AREA * total)) {
        return false;
      }
      main = Math.max(main, g.area);
      sum += g.area;
    }
    if (recipe.kind === 'single') {
      return (
        land.length <= 1 + recipe.maxIslets && main >= total * recipe.minArea && sum - main <= total * recipe.maxExtra
      );
    }
    const count = land.length - Number(recipe.dominant);
    return (
      count >= recipe.count[0] &&
      count <= recipe.count[1] &&
      (recipe.dominant ? main / sum >= 0.62 : main / sum <= 0.47)
    );
  }
  if (recipe.kind === 'basin') {
    if (land.length !== 1 || water.length !== 1 || shape.basinCenter === undefined) {
      return false;
    }
    const lake = water[0];
    const area = lake.area / total;
    if (!recipe.open) {
      return lake.edges === 0 && area > 0.15 && area < 0.49;
    }
    const width = cut(0.745);
    return (
      lake.edges === [14, 11, 13, 7][turn] &&
      width >= 0.02 &&
      width <= 0.15 &&
      cut(shape.basinCenter) >= 0.3 &&
      area >= 0.26 &&
      area <= 0.68
    );
  }
  if (recipe.kind === 'passage') {
    const [strip, others] = recipe.invert ? [land, water] : [water, land];
    return (
      strip.length === 1 &&
      others.length === 2 &&
      [3, 12].includes(strip[0].edges) &&
      Math.min(others[0].area, others[1].area) >= total * 0.14
    );
  }
  return false;
}

/**
 * 決まった順で輪郭を抽選し、成立する候補がなければ生成を中止する。
 * @param cols 列数
 * @param rows 行数
 * @param recipe 地形定義
 * @param seed 全体シード
 * @returns 陸が1のセル配列
 */
export function generateOutline(cols: number, rows: number, recipe: Landform, seed: number): Uint8Array {
  if (recipe.kind === 'inland') {
    return sampleShape(cols, rows, recipe, seed, 0).cells;
  }
  const queue = new Int32Array(cols * rows);
  const seen = new Uint8Array(cols * rows);
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const shape = sampleShape(cols, rows, recipe, seed, attempt);
    const first = regions(shape.cells, cols, seen, queue, true);
    const areas = first.changed ? regions(shape.cells, cols, seen, queue, false) : first;
    if (valid(shape, cols, recipe, areas)) {
      return shape.cells;
    }
  }
  throw new Error('指定した条件で地形の輪郭を生成できませんでした。');
}
