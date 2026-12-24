import { worldPoint } from '../world/position.ts';
import { CANVAS_METRICS, scaledPixels, directionMetrics } from '../canvas/metrics.ts';
import type { Cell, DirectionMarker, Edge, GridPoint } from '../../models/map.ts';
import { drawNameText, readWriting } from '../labels/writing.ts';
import { DEFAULT_FONT_SIZE } from '../labels/defaults.ts';

export type DirectionAppearance = Pick<
  DirectionMarker,
  'labelGap' | 'showLabel' | 'fontSize' | 'labelSide' | 'writing'
>;
/**
 * 保存された行き先ラベルの任意設定を検証する。旧データは従来のホバー表示を維持する。
 * @param raw 保存属性
 * @returns 表示設定
 */
export function readDirectionAppearance(raw: Record<string, unknown>): DirectionAppearance {
  const result: DirectionAppearance = readWriting(raw.writing);
  if (raw.labelGap !== undefined) {
    if (typeof raw.labelGap !== 'number' || !Number.isFinite(raw.labelGap) || raw.labelGap < 0) {
      throw new Error('名称の間隔が不正です。');
    }
    result.labelGap = raw.labelGap;
  }
  if (raw.showLabel !== undefined) {
    if (typeof raw.showLabel !== 'boolean') {
      throw new Error('行き先の表示設定が不正です。');
    }
    result.showLabel = raw.showLabel;
  }
  if (raw.fontSize !== undefined) {
    if (typeof raw.fontSize !== 'number' || !Number.isInteger(raw.fontSize) || raw.fontSize < 8 || raw.fontSize > 72) {
      throw new Error('行き先の文字サイズが不正です。');
    }
    result.fontSize = raw.fontSize;
  }
  if (raw.labelSide !== undefined) {
    if (!['top', 'bottom', 'left', 'right'].includes(raw.labelSide as string)) {
      throw new Error('行き先の文字位置が不正です。');
    }
    result.labelSide = raw.labelSide as Edge;
  }
  return result;
}
/**
 * 名称のフォントを設定して記号中心からの配置を求める。
 * @param ctx 描画先
 * @param marker 表示設定
 * @param name 名称
 * @param scale 基準セル画素
 * @returns 文字の中心と寸法（CSS画素）
 */
export function directionNameLayout(
  ctx: CanvasRenderingContext2D,
  marker: DirectionAppearance,
  name: string,
  scale: number,
) {
  const size = scaledPixels(marker.fontSize ?? DEFAULT_FONT_SIZE.map, scale);
  const gap = directionMetrics(scale).gapPx + ((marker.labelGap ?? 0) * scale) / 32;
  const side = marker.labelSide ?? 'right';
  ctx.font = `500 ${size}px system-ui, sans-serif`;
  const vertical = marker.writing === 'vertical';
  const width = vertical ? size : ctx.measureText(name).width;
  const height = vertical ? Array.from(name).length * size : size;
  const dx = side === 'left' ? -gap - width / 2 : side === 'right' ? gap + width / 2 : 0;
  const dy = side === 'top' ? -gap - height / 2 : side === 'bottom' ? gap + height / 2 : 0;
  return { size, width, height, dx, dy };
}
/**
 * ワールドに表示した地域名・目印名に当たるか判定する。
 * @param ctx 描画先
 * @param marker 地域または目印
 * @param name 表示名
 * @param scale 基準セル画素
 * @param at ポインタの基準セル座標
 * @returns 名称の範囲内か
 */
export function hitWorldMarkerName(
  ctx: CanvasRenderingContext2D,
  marker: DirectionAppearance & { position: GridPoint },
  name: string | undefined,
  scale: number,
  at: Cell,
): boolean {
  if (!name || marker.showLabel === false) {
    return false;
  }
  ctx.save();
  const { width, height, dx, dy } = directionNameLayout(ctx, marker, name, scale);
  ctx.restore();
  const p = worldPoint(marker.position);
  return Math.abs((at.x - p.x) * scale - dx) <= width / 2 && Math.abs((at.y - p.y) * scale - dy) <= height / 2;
}
/**
 * 行き先の全文を、丸の指定側へ省略せず描く。
 * @param ctx 描画先
 * @param marker 行き先
 * @param scale 基準セル画素
 * @param x 丸の中心横
 * @param y 丸の中心縦
 * @param opacity 名称と縁取りの不透明度
 * @returns なし
 */
export function drawDirectionName(
  ctx: CanvasRenderingContext2D,
  marker: DirectionMarker,
  scale: number,
  x: number,
  y: number,
  opacity = 1,
): void {
  if (!marker.showLabel) {
    return;
  }
  ctx.save();
  ctx.globalAlpha *= opacity;
  const { size, dx, dy } = directionNameLayout(ctx, marker, marker.name, scale);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = '#ffffffcc';
  ctx.lineWidth = CANVAS_METRICS.stroke.textPx;
  ctx.fillStyle = '#242722';
  drawNameText(ctx, marker.name, x + dx, y + dy, size, marker.writing);
  ctx.restore();
}
