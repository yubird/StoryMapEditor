import { CANVAS_METRICS, scaledPixels } from '../canvas/metrics.ts';
import type { Bounds, Cell, Facility } from '../../models/map.ts';
import { cell, position } from '../../utils/grid.ts';
import { SUBTITLE_SCALE } from '../labels/defaults.ts';
import { fitLabelLine } from '../labels/fit.ts';
import { subtitlePosition } from '../labels/writing.ts';
let context: CanvasRenderingContext2D | null = null;
/**
 * 駅の全文名称と補足の表示矩形を分割セル座標で返す。
 * @param station 駅
 * @param division 分割数
 * @param at 名称中心
 * @param scale 基準セルの画素数
 * @returns 各行の矩形
 */
export function stationLabelBounds(
  station: Facility,
  division: number,
  at = position(station.label, division),
  scale: number = CANVAS_METRICS.baseCellPx,
): Bounds[] {
  if (typeof document !== 'undefined') {
    context ??= document.createElement('canvas').getContext('2d');
  }
  const step = scale / division;
  const titleSize = scaledPixels(station.fontSize, scale);
  if (!station.name || titleSize < CANVAS_METRICS.text.minVisiblePx) {
    return [];
  }
  const result: Bounds[] = [];
  for (const [text, ratio] of [
    [station.name, 1],
    [station.subtitle ?? '', SUBTITLE_SCALE],
  ] as const) {
    if (!text) {
      continue;
    }
    const size = titleSize * ratio;
    if (context) {
      context.font = `500 ${size}px system-ui, sans-serif`;
    }
    const line = fitLabelLine(context, text, Infinity, size, station.writing);
    if (!line.text) {
      continue;
    }
    const center = ratio === 1 ? at : subtitlePosition(at, titleSize / step, station.writing);
    const width = line.width / step;
    const height = line.height / step;
    result.push({ x: center.x - width / 2, y: center.y - height / 2, width, height });
  }
  return result;
}
/**
 * 駅の名称文字にポインターが重なるか判定する。
 * @param station 駅
 * @param division 分割数
 * @param at ポインター
 * @param scale 基準セルの画素数
 * @returns 重なるか
 */
export function stationLabelAt(
  station: Facility,
  division: number,
  at: Cell,
  scale: number = CANVAS_METRICS.baseCellPx,
): boolean {
  for (const b of stationLabelBounds(station, division, undefined, scale)) {
    if (at.x >= b.x && at.x <= b.x + b.width && at.y >= b.y && at.y <= b.y + b.height) {
      return true;
    }
  }
  return false;
}
/**
 * 名称の少なくとも一行が駅の実形状に一部重なるか判定する。
 * @param station 駅
 * @param division 分割数
 * @param at 候補中心
 * @param scale 基準セルの画素数
 * @returns 配置可能か
 */
export function stationLabelOverlaps(
  station: Facility,
  division: number,
  at: Cell,
  scale: number = CANVAS_METRICS.baseCellPx,
): boolean {
  const origin = position(station.origin, division);
  const boxes = stationLabelBounds(station, division, at, scale);
  for (const value of station.cells) {
    const local = cell(value);
    const x = origin.x + local.x;
    const y = origin.y + local.y;
    for (const b of boxes) {
      if (b.x < x + 1 && b.x + b.width > x && b.y < y + 1 && b.y + b.height > y) {
        return true;
      }
    }
  }
  return false;
}
