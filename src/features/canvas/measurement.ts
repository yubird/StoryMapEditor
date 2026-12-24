import type { Cell } from '../../models/map.ts';
import { drawOutlinedText } from '../labels/writing.ts';

type Measurement = { start: Cell; end: Cell };
type MeasurementStyle = { color: string; outline: string; viewport?: { width: number; height: number } };

/**
 * 直線距離を図面上のセル数と実寸で表示する。
 * @param measurement 計測した両端
 * @param cellUnit 基準セルまたは分割セルの表示名
 * @param unitsPerCell 計測座標1セルの実寸
 * @param unit 実寸の単位
 * @returns 距離ラベル
 */
export function formatMeasurement(
  measurement: Measurement,
  cellUnit: string,
  unitsPerCell: number,
  unit: string,
): string {
  const { start, end } = measurement;
  const cells = Math.hypot(end.x - start.x, end.y - start.y);
  return `${Number(cells.toFixed(2))} ${cellUnit} / ${Number((cells * unitsPerCell).toFixed(2))} ${unit}`;
}

/**
 * 計測線・両端・距離ラベルを画面へ描く。
 * @param ctx 描画先
 * @param measurement 計測した両端
 * @param origin 表示原点
 * @param step 計測座標1セルのCSS画素数
 * @param label 距離ラベル
 * @param style 色とラベルを収める表示範囲
 * @returns なし
 */
export function drawMeasurementOverlay(
  ctx: CanvasRenderingContext2D,
  measurement: Measurement,
  origin: Cell,
  step: number,
  label: string,
  style: MeasurementStyle,
): void {
  const { start, end } = measurement;
  const x = origin.x + start.x * step;
  const y = origin.y + start.y * step;
  const endX = origin.x + end.x * step;
  const endY = origin.y + end.y * step;
  ctx.save();
  ctx.strokeStyle = style.color;
  ctx.fillStyle = style.color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(endX, endY);
  ctx.stroke();
  for (const [px, py] of [
    [x, y],
    [endX, endY],
  ]) {
    ctx.beginPath();
    ctx.arc(px, py, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.font = 'bold 13px sans-serif';
  let labelX = (x + endX) / 2;
  let labelY = (y + endY) / 2 - 10;
  if (style.viewport) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const halfWidth = ctx.measureText(label).width / 2;
    labelX = Math.max(36 + halfWidth, Math.min(style.viewport.width - halfWidth - 4, labelX));
    labelY = Math.max(50, Math.min(style.viewport.height - 4, labelY));
  }
  ctx.lineWidth = 4;
  ctx.strokeStyle = style.outline;
  drawOutlinedText(ctx, label, labelX, labelY);
  ctx.restore();
}
