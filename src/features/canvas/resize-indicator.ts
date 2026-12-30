/**
 * @file サイズ変更中の外接寸法を表示する。
 * @see [家具・景観・駅と光源](../../../docs/specs/L5/editor.placed-objects.md)
 */
import { CANVAS_METRICS, gridPixels } from './metrics.ts';
import type { Bounds, Division } from '../../models/map.ts';

/**
 * セル数を基準セル数と余りの分割セル数で表す。小数値ではない。
 * @param cells 分割セル数
 * @param division 分割数
 * @returns 「基準セル.分割セル」の表記
 */
export function formatCellCount(cells: number, division: Division): string {
  return `${Math.floor(cells / division)}.${cells % division}`;
}
/**
 * 右下アンカー付近へ操作中の実際の寸法を表示する。
 * @param label 表示要素
 * @param area 対象の外接範囲、操作外はundefined
 * @param division 分割数
 * @param scale 基準セル画素
 * @param ox 横原点
 * @param oy 縦原点
 * @param width 表示幅
 * @param height 表示高さ
 * @returns なし
 */
export function showResizeSize(
  label: HTMLElement,
  area: Bounds | undefined,
  division: Division,
  scale: number,
  ox: number,
  oy: number,
  width: number,
  height: number,
): void {
  label.hidden = !area;
  if (!area) {
    return;
  }
  if (!Number.isInteger(area.width) || !Number.isInteger(area.height)) {
    const w = Number(((area.width * 100) / division).toFixed(4));
    const h = Number(((area.height * 100) / division).toFixed(4));
    label.textContent = `${w} cm × ${h} cm`;
    label.setAttribute('aria-label', `幅${w}センチメートル、高さ${h}センチメートル`);
  } else {
    label.textContent = `${formatCellCount(area.width, division)} × ${formatCellCount(area.height, division)}`;
    label.setAttribute(
      'aria-label',
      `幅${Math.floor(area.width / division)}基準セルと${area.width % division}分割セル、高さ${Math.floor(area.height / division)}基準セルと${area.height % division}分割セル`,
    );
  }
  const step = gridPixels(scale, division);
  label.style.left = `${Math.max(CANVAS_METRICS.rulerPx + 2, Math.min(width - label.offsetWidth - 16, ox + (area.x + area.width) * step + 12))}px`;
  label.style.top = `${Math.max(CANVAS_METRICS.rulerPx + 2, Math.min(height - label.offsetHeight - 16, oy + (area.y + area.height) * step + 12))}px`;
}
