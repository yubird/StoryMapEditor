import { drawSelectionCorner } from '../canvas/render.ts';
import type { Cell, CellKey, NameRange } from '../../models/map.ts';
import { bounds, rectangle } from '../../utils/grid.ts';

/**
 * セル集合が穴のない四角形か調べる。
 * @param cells 範囲
 * @returns 四角形か
 */
export function rectangularName(cells: CellKey[]): boolean {
  if (!cells.length) {
    return false;
  }
  const b = bounds(cells);
  return new Set(cells).size === b.width * b.height;
}
/**
 * 左上を固定して名称範囲の右下を変更する。
 * @param initial 元範囲
 * @param at 右下セル
 * @returns 拡縮後の範囲
 */
export function resizeNameRange(initial: NameRange, at: Cell): NameRange {
  const b = bounds(initial.cells);
  const cells = rectangle(
    { x: b.x, y: b.y },
    { x: Math.max(b.x, Math.floor(at.x)), y: Math.max(b.y, Math.floor(at.y)) },
  );
  return { ...initial, cells };
}
/**
 * 矩形の名称範囲に選択表示を描く。
 * @param ctx 描画先
 * @param cells 範囲
 * @param step 分割セル画素
 * @param ox 横原点
 * @param oy 縦原点
 * @returns なし
 */
export function drawNameAnchor(
  ctx: CanvasRenderingContext2D,
  cells: CellKey[],
  step: number,
  ox: number,
  oy: number,
): void {
  if (!rectangularName(cells)) {
    return;
  }
  drawSelectionCorner(ctx, bounds(cells), step, ox, oy);
}
