/**
 * @file ワールド・地域の地形と地域の初期配置で、次の編集まで境界と直前の連続範囲を再利用する。
 * @see [塗りつぶし](../../../docs/specs/L5/editor.brush-fill-and-palettes.md)
 */
import type { Cell, CellKey, MapDrawing, Paint } from '../../models/map.ts';
import { paintTerrainAt } from './terrain-brush.ts';
import { tileLayer } from '../../models/tile-layer.ts';
import { cell, key, position } from '../../utils/grid.ts';
import { trackInCell, trackParts } from '../track/geometry.ts';
import { type FillArea, scanFill } from './fill.ts';

/**
 * 空白で止まる線路・施設・名称範囲をビットで記録する。
 * @param view 編集面
 * @param cols 分割列数
 * @param rows 分割行数
 * @returns 占有セルのビット列
 */
function occupiedCells(view: MapDrawing, cols: number, rows: number): Uint8Array {
  const bits = new Uint8Array(Math.ceil((cols * rows) / 8));
  /**
   * 分割セルを占有済みにする。
   * @param x 列
   * @param y 行
   * @returns なし
   */
  function mark(x: number, y: number): void {
    if (x < 0 || x >= cols || y < 0 || y >= rows) {
      return;
    }
    const index = y * cols + x;
    bits[index >> 3] |= 1 << (index & 7);
  }
  for (const label of view.labels) {
    const layer = tileLayer(label.cells);
    if (layer) {
      layer.visit(mark);
    } else {
      for (const value of label.cells) {
        const p = cell(value);
        mark(p.x, p.y);
      }
    }
  }
  for (const facility of view.facilities) {
    const origin = position(facility.origin, view.division);
    for (const value of facility.cells) {
      const p = cell(value);
      mark(origin.x + p.x, origin.y + p.y);
    }
  }
  for (const value of Object.keys(view.tracks)) {
    const p = cell(value as CellKey);
    mark(p.x, p.y);
  }
  for (const line of view.trackLines ?? []) {
    for (const { start, end } of trackParts(view, line)) {
      // 長軸方向に1セル以下の間隔で標本を取り、格子の角や辺への接触も従来の判定で確かめる。
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
      for (let i = 0; i <= steps; i++) {
        const cx = Math.floor(start.x + (dx * i) / steps);
        const cy = Math.floor(start.y + (dy * i) / steps);
        for (let y = cy - 1; y <= cy + 1; y++) {
          for (let x = cx - 1; x <= cx + 1; x++) {
            if (trackInCell(start, end, { x, y })) {
              mark(x, y);
            }
          }
        }
      }
    }
  }
  return bits;
}

/** 編集面が更新されるまでの範囲判定。 */
export class MapFill {
  private readonly view: MapDrawing;
  private occupied?: Uint8Array;
  private area?: FillArea;
  /**
   * 現在の編集面に限定して判定を用意する。
   * @param view 編集面
   * @returns 判定用の状態
   */
  constructor(view: MapDrawing) {
    this.view = view;
  }
  /**
   * 空白をたどるか、起点と同じ素材に限って置換する。
   * @param at 分割セル
   * @param paint 置換先。初期配置は省略
   * @returns 対象範囲、境界上や変更なしならnull
   */
  at(at: Cell, paint?: Paint): FillArea | null {
    const view = this.view;
    const cols = view.cols * view.division;
    const rows = view.rows * view.division;
    const x = Math.floor(at.x);
    const y = Math.floor(at.y);
    if (x < 0 || y < 0 || x >= cols || y >= rows) {
      return null;
    }
    const terrain = tileLayer(view.paint);
    /**
     * 画素の素材を読む。
     * @param col 列
     * @param row 行
     * @returns 素材または空白
     */
    function material(col: number, row: number): string | undefined {
      return terrain ? terrain.get(col, row) : view.paint[key(col, row)];
    }
    const original = material(x, y);
    if (original && (!paint || original === paint)) {
      return null;
    }
    if (this.area?.has(x, y)) {
      return this.area;
    }
    const bits = original ? undefined : (this.occupied ??= occupiedCells(view, cols, rows));
    /**
     * 起点と異なる素材で止め、空白の場合は配置物も境界にする。
     * @param col 列
     * @param row 行
     * @returns 境界か
     */
    function blocked(col: number, row: number): boolean {
      const index = row * cols + col;
      return !!(bits && bits[index >> 3] & (1 << (index & 7))) || material(col, row) !== original;
    }
    if (blocked(x, y)) {
      return null;
    }
    const area = scanFill({ x, y }, cols, rows, blocked, true);
    this.area = area ?? undefined;
    return area;
  }
}

/**
 * 予告した横区間を通常の地形ブラシと同じ規則で確定する。
 * @param view 編集面
 * @param area 予告範囲
 * @param paint 置換先
 * @returns なし
 */
export function paintFill(view: MapDrawing, area: FillArea, paint: Paint): void {
  area.eachRun(
    /**
     * セルごとに下地と階段を更新する。
     * @param left 左端
     * @param right 右端
     * @param y 行
     * @returns なし
     */
    (left, right, y) => {
      for (let x = left; x <= right; x++) {
        paintTerrainAt(view, x, y, paint);
      }
    },
  );
}
