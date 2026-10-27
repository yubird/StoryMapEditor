import { handleMetrics } from '../canvas/metrics.ts';
import type { Cell, CellKey, NameRange } from '../../models/map.ts';
import { bounds, center, rectangle } from '../../utils/grid.ts';

/** セル集合が穴のない四角形か調べる。@param cells 範囲 @returns 四角形か */
export function rectangularName(cells: CellKey[]): boolean {
  if (!cells.length) return false;
  const b = bounds(cells); return new Set(cells).size === b.width * b.height;
}
/** 左上を固定して名称範囲の右下を変更する。@param initial 元範囲 @param at 右下セル @param division 分割数 @returns 拡縮後の範囲 */
export function resizeNameRange(initial: NameRange, at: Cell, division: number): NameRange {
  const b = bounds(initial.cells), cells = rectangle({ x: b.x, y: b.y }, { x: Math.max(b.x, Math.floor(at.x)), y: Math.max(b.y, Math.floor(at.y)) });
  return { ...initial, cells, label: center(cells, division) };
}
/** 四角形の右下アンカーを描く。@param ctx 描画先 @param cells 範囲 @param step 分割セル画素 @param ox 横原点 @param oy 縦原点 @returns なし */
export function drawNameAnchor(ctx: CanvasRenderingContext2D, cells: CellKey[], step: number, ox: number, oy: number): void {
  if (!rectangularName(cells)) return;
  const b = bounds(cells); ctx.fillStyle = '#2d7252'; ctx.fillRect(ox + (b.x + b.width) * step - handleMetrics().halfPx, oy + (b.y + b.height) * step - handleMetrics().halfPx, handleMetrics().sizePx, handleMetrics().sizePx);
}
