/**
 * @file 横方向の走査で連続した範囲を求め、図面ごとの境界条件を適用する。
 * @see [塗りつぶし](../../../docs/specs/L5/editor.brush-fill-and-palettes.md)
 */
import { hasTrackCell } from '../track/geometry.ts';
import type { TrackSurface } from '../track/model.ts';
import type { Cell, CellKey, Paint, Track } from '../../models/map.ts';
import { key } from '../../utils/grid.ts';

/**
 * 同一ブラシの境界で閉じた内側を走査線で列挙する。端へ抜ける場合は変更しない。
 * @param start 内側のセル
 * @param cols 分割列数
 * @param rows 分割行数
 * @param boundary 境界判定
 * @returns 塗るセル、未閉塞ならnull
 */
export function enclosedFill(
  start: Cell,
  cols: number,
  rows: number,
  boundary: (at: CellKey) => boolean,
): CellKey[] | null {
  return (
    scanFill(
      start,
      cols,
      rows,
      /**
       * セルキーで境界を調べる。
       * @param x 列
       * @param y 行
       * @returns 境界か
       */
      (x, y) => boundary(key(x, y)),
      false,
    )?.cells() ?? null
  );
}

/** 予告中は横区間と訪問ビットだけを保持する。 */
export class FillArea {
  private readonly cols: number;
  private readonly runs: number[] = [];
  private readonly visited: Uint8Array;
  /**
   * 訪問領域を用意する。
   * @param cols 分割列数
   * @param rows 分割行数
   * @returns 空の範囲
   */
  constructor(cols: number, rows: number) {
    this.cols = cols;
    this.visited = new Uint8Array(Math.ceil((cols * rows) / 8));
  }
  /**
   * 走査済みの横区間に含まれるか調べる。
   * @param x 範囲内の列
   * @param y 範囲内の行
   * @returns 訪問済みか
   */
  has(x: number, y: number): boolean {
    const index = y * this.cols + x;
    return !!(this.visited[index >> 3] & (1 << (index & 7)));
  }
  /**
   * 連続区間を範囲に加える。
   * @param left 左端
   * @param right 右端
   * @param y 行
   * @returns なし
   */
  add(left: number, right: number, y: number): void {
    this.runs.push(left, right, y);
    for (let index = y * this.cols + left; index <= y * this.cols + right; index++) {
      this.visited[index >> 3] |= 1 << (index & 7);
    }
  }
  /**
   * 横区間を左端・右端（両端を含む）・行の順で渡す。
   * @param visit 区間ごとの処理
   * @returns なし
   */
  eachRun(visit: (left: number, right: number, y: number) => void): void {
    for (let i = 0; i < this.runs.length; i += 3) {
      visit(this.runs[i], this.runs[i + 1], this.runs[i + 2]);
    }
  }
  /**
   * 走査順に形状用のセルへ変換する。
   * @param なし
   * @returns セル一覧
   */
  cells(): CellKey[] {
    const cells: CellKey[] = [];
    this.eachRun(
      /**
       * 配置用のキーに戻す。
       * @param left 左端
       * @param right 右端
       * @param y 行
       * @returns なし
       */
      (left, right, y) => {
        for (let x = left; x <= right; x++) {
          cells.push(key(x, y));
        }
      },
    );
    return cells;
  }
}

/**
 * 上下左右に連続する範囲を走査する。
 * @param start 起点
 * @param cols 分割列数
 * @param rows 分割行数
 * @param boundary 境界判定
 * @param allowEdge 描画域の端を境界とするか
 * @returns 連続範囲、範囲外や閉塞が必要なときの端への到達ならnull
 */
export function scanFill(
  start: Cell,
  cols: number,
  rows: number,
  boundary: (x: number, y: number) => boolean,
  allowEdge: boolean,
): FillArea | null {
  if (start.x < 0 || start.y < 0 || start.x >= cols || start.y >= rows) {
    return null;
  }
  const result = new FillArea(cols, rows);
  const stack: number[] = [start.y * cols + start.x];

  /**
   * 訪問済みか境界か調べる。
   * @param x 列
   * @param y 行
   * @returns 走査を止めるか
   */
  function blocked(x: number, y: number): boolean {
    return result.has(x, y) || boundary(x, y);
  }
  while (stack.length) {
    const index = stack.pop()!;
    const y = Math.floor(index / cols);
    const seed = index % cols;
    if (blocked(seed, y)) {
      continue;
    }
    let left = seed;
    let right = seed;
    while (left > 0 && !blocked(left - 1, y)) {
      left--;
    }
    while (right < cols - 1 && !blocked(right + 1, y)) {
      right++;
    }
    if (!allowEdge && (!left || right === cols - 1 || !y || y === rows - 1)) {
      return null;
    }
    result.add(left, right, y);
    for (const nextY of [y - 1, y + 1]) {
      if (nextY < 0 || nextY >= rows) {
        continue;
      }
      let run = false;
      for (let x = left; x <= right; x++) {
        if (blocked(x, nextY)) {
          run = false;
        } else if (!run) {
          stack.push(nextY * cols + x);
          run = true;
        }
      }
    }
  }
  return result;
}
/**
 * 選択ブラシと同じ素材かを判定する関数を作る。
 * @param tool ブラシ名
 * @param view 塗り先
 * @param cells 敷地・形状・名称などの境界
 * @returns 同一素材の判定関数
 */
export function fillBoundary(
  tool: string,
  view: {
    paint: Partial<Record<CellKey, Paint>>;
    tracks: Partial<Record<CellKey, Track>>;
    floors?: Partial<Record<CellKey, string>>;
  },
  cells?: Set<CellKey>,
): (at: CellKey) => boolean {
  /**
   * セルが同じブラシの境界か調べる。
   * @param at セル
   * @returns 境界か
   */
  function matches(at: CellKey): boolean {
    if (cells) {
      return cells.has(at);
    }
    if (tool.startsWith('floor-')) {
      return view.floors?.[at] === tool.slice(6);
    }
    if (tool === 'track' || tool === 'track-double') {
      return view.tracks[at]?.kind === (tool === 'track' ? 'single' : 'double');
    }
    return view.paint[at] === tool;
  }
  return matches;
}
/**
 * 空白の塗りつぶしで既存の地形・線路・施設・名称範囲を境界として扱う。
 * @param view 地形と線路
 * @param occupied 施設や名称範囲などの占有セル
 * @returns 境界判定
 */
export function blankFillBoundary(
  view: Partial<TrackSurface> & { paint: Partial<Record<CellKey, Paint>>; tracks: Partial<Record<CellKey, Track>> },
  occupied: ReadonlySet<CellKey>,
): (at: CellKey) => boolean {
  /**
   * 既存の内容があるか調べる。
   * @param at セル
   * @returns 塗り広げないセルか
   */
  function blocked(at: CellKey): boolean {
    return (
      view.paint[at] !== undefined ||
      view.tracks[at] !== undefined ||
      (!!view.trackLines?.length &&
        hasTrackCell({ ...view, cols: view.cols ?? 0, rows: view.rows ?? 0, division: view.division ?? 4 }, at)) ||
      occupied.has(at)
    );
  }
  return blocked;
}
export { floorplanFill } from './floorplan-fill.ts';
