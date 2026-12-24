import { CANVAS_METRICS } from '../canvas/metrics.ts';
import type { Edge } from '../../models/map.ts';
import type { ExportFrame } from './frame.ts';

export interface ExportSummary {
  north: Edge;
  cell?: { size: number; unit: 'km' | 'm' };
}

/**
 * 出力範囲の列・行と実寸を整形する。
 * @param area 出力範囲
 * @param cell 基準セルの寸法
 * @returns 概要に表示する文字列
 */
function rangeText(area: ExportFrame['area'], cell: NonNullable<ExportSummary['cell']>): string {
  const columns = `列${Math.floor(area.x) + 1}–${Math.ceil(area.x + area.width)}`;
  const rows = `行${Math.floor(area.y) + 1}–${Math.ceil(area.y + area.height)}`;
  const width = +(area.width * cell.size).toFixed(2);
  const height = +(area.height * cell.size).toFixed(2);
  return `${columns} / ${rows}  ${width}${cell.unit} × ${height}${cell.unit}`;
}

/**
 * PNGの下端に図面の概要と右寄せのアプリ表記を描く。
 * @param ctx 描画先
 * @param frame 出力寸法
 * @param summary 方位と任意の基準セル寸法
 * @returns 描画完了
 */
export async function drawExportFooter(
  ctx: CanvasRenderingContext2D,
  frame: ExportFrame,
  summary: ExportSummary,
): Promise<void> {
  const unit = frame.footer / CANVAS_METRICS.export.footerPx;
  const title = 'StoryMapEditor';
  const iconSize = 20 * unit;
  const padding = Math.min(16 * unit, frame.width / 12);
  const font = `${12 * unit}px system-ui, sans-serif`;
  const available = frame.width - 2 * padding;
  const detail = frame.coordinates && summary.cell ? rangeText(frame.area, summary.cell) : '';
  ctx.fillStyle = '#fffef9';
  // 図面のクリップと同じ画素境界から塗り、端数のある画素比でも継ぎ目を残さない。
  const { width, height, ratio } = frame.pixels;
  const top = Math.round(frame.height * ratio);
  ctx.fillRect(0, top / ratio, width / ratio, (height - top) / ratio);
  ctx.textBaseline = 'middle';
  ctx.font = font;
  const summaryWidth = ctx.measureText(detail).width;
  const titleFont = '600 ' + font;
  ctx.font = titleFont;
  const brandWidth = iconSize + 6 * unit + ctx.measureText(title).width;
  const stacked = frame.brand && Boolean(detail) && summaryWidth + padding + brandWidth > available;

  if (detail) {
    ctx.save();
    ctx.translate(padding, frame.height + frame.footer * (stacked ? 0.25 : 0.5));
    ctx.font = font;
    ctx.fillStyle = '#242722';
    ctx.fillText(detail, 0, 0, available);
    ctx.restore();
  }

  if (!frame.brand) {
    return;
  }
  const icon = new Image();
  icon.src = new URL('../../assets/app-icon.png', import.meta.url).href;
  await icon.decode();
  ctx.save();
  ctx.translate(frame.width - padding, frame.height + frame.footer * (stacked ? 0.75 : 0.5));
  const brandScale = Math.min(1, available / brandWidth);
  ctx.scale(brandScale, brandScale);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(icon, -brandWidth, -iconSize / 2, iconSize, iconSize);
  ctx.fillStyle = '#374132';
  ctx.textAlign = 'right';
  ctx.fillText(title, 0, 0);
  ctx.restore();
}
