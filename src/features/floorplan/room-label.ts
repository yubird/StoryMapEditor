import { gridPixels, scaledPixels } from '../canvas/metrics.ts';
import { DEFAULT_FONT_SIZE, SUBTITLE_SCALE } from '../labels/defaults.ts';
import { fitLabelLine, labelLength } from '../labels/fit.ts';
import { subtitlePosition } from '../labels/writing.ts';
import { shapeBounds } from '../placed-assets/shape-bounds.ts';
import type { Cell } from '../../models/map.ts';
import type { Floorplan, PlanRoom } from './model.ts';
import { center, point, position } from '../../utils/grid.ts';
/**
 * 名称範囲と同じ中央算出を使い、手動位置の小数も維持する。
 * @param room 部屋
 * @param division 分割数
 * @returns 小数を含む分割座標
 */
export function roomLabelPosition(room: PlanRoom, division: number): Cell {
  const at = position(room.label ?? center(room.cells, division), division);
  return at;
}
/**
 * 部屋名と補足の表示文字・中心・寸法を図面原点からの画素で求める。
 * @param ctx 計測先
 * @param room 部屋
 * @param division 分割数
 * @param scale 基準セル画素数
 * @returns 描画・クリック対象の行
 */
export function roomLabelLines(ctx: CanvasRenderingContext2D, room: PlanRoom, division: number, scale: number) {
  const lines: Array<{
    text: string;
    width: number;
    height: number;
    x: number;
    y: number;
    size: number;
    font: string;
    subtitle: boolean;
  }> = [];
  if (!room.cells.length) {
    return lines;
  }
  const step = gridPixels(scale, division);
  const at = roomLabelPosition(room, division);
  const center = { x: at.x * step, y: at.y * step };
  const available = labelLength(shapeBounds(room.cells), step, room.writing);
  const titleSize = scaledPixels(room.fontSize ?? DEFAULT_FONT_SIZE.floorplan, scale);
  ctx.save();
  for (const subtitle of [false, true]) {
    const text = subtitle ? room.subtitle : room.name;
    if (!text) {
      continue;
    }
    const size = subtitle ? titleSize * SUBTITLE_SCALE : titleSize;
    const font = `${size}px sans-serif`;
    ctx.font = font;
    const line = fitLabelLine(ctx, text, available, size, room.writing);
    if (line.text) {
      lines.push({
        ...line,
        ...(subtitle ? subtitlePosition(center, titleSize, room.writing) : center),
        size,
        font,
        subtitle,
      });
    }
  }
  ctx.restore();
  return lines;
}

/**
 * 保存用の全階の部屋文字位置を小数のまま確定する。編集中のデータは変更しない。
 * @param plan 元の間取り
 * @returns 文字位置を正規化した間取り
 */
export function normalizeRoomLabels(plan: Floorplan): Floorplan {
  const rooms: PlanRoom[] = [];
  for (const room of plan.rooms) {
    const at = roomLabelPosition(room, plan.division);
    rooms.push({ ...room, label: point(at.x, at.y, plan.division) });
  }
  const result: Floorplan = { ...plan, rooms };
  if (plan.basement) {
    result.basement = normalizeRoomLabels(plan.basement);
  }
  if (plan.upperFloors) {
    result.upperFloors = [];
    for (const floor of plan.upperFloors) {
      result.upperFloors.push(normalizeRoomLabels(floor));
    }
  }
  return result;
}
