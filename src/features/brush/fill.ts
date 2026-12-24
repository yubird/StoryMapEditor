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
  if (start.x < 0 || start.y < 0 || start.x >= cols || start.y >= rows) {
    return null;
  }
  if (boundary(key(start.x, start.y))) {
    return [];
  }
  const visited = new Uint8Array(Math.ceil((cols * rows) / 8));
  const stack: number[] = [start.y * cols + start.x];
  const result: CellKey[] = [];
  /**
   * 訪問済みか境界か調べる。
   * @param x 列
   * @param y 行
   * @returns 走査を止めるか
   */
  function blocked(x: number, y: number): boolean {
    const index = y * cols + x;
    return !!(visited[index >> 3] & (1 << (index & 7))) || boundary(key(x, y));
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
    if (!left || right === cols - 1 || !y || y === rows - 1) {
      return null;
    }
    for (let x = left; x <= right; x++) {
      const at = y * cols + x;
      visited[at >> 3] |= 1 << (at & 7);
      result.push(key(x, y));
    }
    for (const nextY of [y - 1, y + 1]) {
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
