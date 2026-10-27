import { CANVAS_METRICS, fontGridSize } from '../canvas/metrics.ts';
import type { Bounds, Cell, Facility } from '../../models/map.ts';
import { cell, position } from '../../utils/grid.ts';
import { SUBTITLE_SCALE } from '../labels/defaults.ts';
let context: CanvasRenderingContext2D | null = null;
/** 駅の全文名称と補足の表示矩形を分割セル座標で返す。@param station 駅 @param division 分割数 @param at 名称中心 @returns 各行の矩形 */
export function stationLabelBounds(station: Facility, division: number, at = position(station.label, division)): Bounds[] {
  if (typeof document !== 'undefined') context ??= document.createElement('canvas').getContext('2d');
  const result: Bounds[] = [], vertical = station.writing === 'vertical';
  for (const [text, ratio] of [[station.name, 1], [station.subtitle ?? '', SUBTITLE_SCALE]] as const) {
    if (!text) continue;
    const font = station.fontSize * ratio, size = fontGridSize(font, division);
    if (context) context.font = `500 ${font}px system-ui, sans-serif`;
    const width = vertical ? size : (context ? context.measureText(text).width : Array.from(text).length * font) * division / CANVAS_METRICS.baseCellPx, height = vertical ? Array.from(text).length * size : size;
    const offset = ratio === 1 ? 0 : fontGridSize(station.fontSize, division);
    result.push({x: at.x - width / 2 - (vertical ? offset : 0), y: at.y - height / 2 + (vertical ? 0 : offset), width, height});
  }
  return result;
}
/** 駅の名称文字にポインターが重なるか判定する。@param station 駅 @param division 分割数 @param at ポインター @returns 重なるか */
export function stationLabelAt(station: Facility, division: number, at: Cell): boolean {
  for (const b of stationLabelBounds(station, division)) if (at.x >= b.x && at.x <= b.x + b.width && at.y >= b.y && at.y <= b.y + b.height) return true;
  return false;
}
/** 名称の少なくとも一行が駅の実形状に一部重なるか判定する。@param station 駅 @param division 分割数 @param at 候補中心 @returns 配置可能か */
export function stationLabelOverlaps(station: Facility, division: number, at: Cell): boolean {
  const origin = position(station.origin, division), boxes = stationLabelBounds(station, division, at);
  for (const value of station.cells) {
    const local = cell(value), x = origin.x + local.x, y = origin.y + local.y;
    for (const b of boxes) if (b.x < x + 1 && b.x + b.width > x && b.y < y + 1 && b.y + b.height > y) return true;
  }
  return false;
}
