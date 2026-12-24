import { CANVAS_METRICS } from './metrics.ts';
import type { Cell } from '../../models/map.ts';
/** 描画範囲の外へスクロールするための表示上の余白（CSS画素）。 */
export const VIEW_MARGIN = CANVAS_METRICS.viewMarginPx;

/**
 * 図面上の点を指定の画面位置に置くためのスクロール位置を求める。
 * @param point 基準セル座標
 * @param anchor キャンバス内のCSS画素位置
 * @param scale 基準セルのCSS画素数
 * @returns CSS画素のスクロール位置
 */
export function canvasScrollAt(point: Cell, anchor: Cell, scale: number): Cell {
  const inset = CANVAS_METRICS.rulerPx + VIEW_MARGIN;
  return { x: point.x * scale + inset - anchor.x, y: point.y * scale + inset - anchor.y };
}
