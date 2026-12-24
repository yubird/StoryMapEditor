import type { Floorplan } from './model.ts';
import type { PlanBuilding } from './buildings.ts';
import { buildingCells } from './buildings.ts';
import { bounds, cell, position } from '../../utils/grid.ts';
import { floorNumber } from './floors.ts';
import { outline } from '../canvas/render.ts';
import { fitLabelLine, labelLength } from '../labels/fit.ts';
import { drawOutlinedText } from '../labels/writing.ts';
import { scaledPixels } from '../canvas/metrics.ts';

/**
 * 表示階の幅で名称と補足を整形し、それぞれの文字矩形を求める。
 * @param ctx 計測先
 * @param building 登録建物
 * @param available 使用可能幅（画素）
 * @param size 名称の文字高
 * @returns 名称中心からの縦位置と各行の表示寸法
 */
export function buildingLabelLines(
  ctx: CanvasRenderingContext2D,
  building: Pick<PlanBuilding, 'name' | 'subtitle' | 'needsReview'>,
  available: number,
  size: number,
) {
  const font = `600 ${size}px sans-serif`;
  const suffix = building.needsReview ? '（要確認）' : '';
  ctx.font = font;
  const suffixWidth = suffix ? ctx.measureText(suffix).width : 0;
  const title = fitLabelLine(ctx, building.name, available - suffixWidth, size);
  const lines = [{ text: title.text + suffix, width: title.width + suffixWidth, height: size, dy: 0, font }];
  if (building.subtitle) {
    const small = size * 0.7;
    ctx.font = `${small}px sans-serif`;
    lines.push({ ...fitLabelLine(ctx, building.subtitle, available, small), dy: size, font: ctx.font });
  }
  return lines;
}
/**
 * 登録位置に建物名・補足・要確認状態を描く。
 * @param ctx 描画先
 * @param building 登録表示
 * @param area 分割セルの外接矩形
 * @param step 分割セル画素数
 * @param scale 基準セル画素数
 * @param ox 横原点
 * @param oy 縦原点
 * @param color 表示色
 * @returns なし
 */
export function drawBuildingLabel(
  ctx: CanvasRenderingContext2D,
  building: Pick<PlanBuilding, 'label' | 'fontSize' | 'name' | 'subtitle' | 'needsReview'>,
  area: ReturnType<typeof bounds>,
  step: number,
  scale: number,
  ox: number,
  oy: number,
  color: string,
): void {
  const size = scaledPixels(building.fontSize, scale);
  const x = ox + building.label.x * step;
  const y = oy + building.label.y * step;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#fffef9';
  ctx.fillStyle = color;
  for (const line of buildingLabelLines(ctx, building, labelLength(area, step), size)) {
    if (!line.text) {
      continue;
    }
    ctx.font = line.font;
    drawOutlinedText(ctx, line.text, x, y + line.dy);
  }
}
/**
 * 掲載用に表示階の建物名と補足だけを描く。
 * @param ctx 描画先
 * @param root 1階
 * @param plan 対象階
 * @param scale 基準セル幅
 * @param ox 横原点
 * @param oy 縦原点
 * @returns なし
 */
export function drawBuildingNames(
  ctx: CanvasRenderingContext2D,
  root: Floorplan,
  plan: Floorplan,
  scale: number,
  ox: number,
  oy: number,
): void {
  ctx.save();
  for (const building of root.buildings ?? []) {
    const cells = buildingCells(root, building.selection, floorNumber(plan));
    if (cells.size) {
      drawBuildingLabel(
        ctx,
        { ...building, needsReview: false },
        bounds(cells),
        scale / plan.division,
        scale,
        ox,
        oy,
        '#343e31',
      );
    }
  }
  ctx.restore();
}
/**
 * 登録済み範囲と名称を現在階に重ねる。
 * @param ctx 描画先
 * @param root 1階
 * @param plan 表示階
 * @param scale 1m画素
 * @param ox 横原点
 * @param oy 縦原点
 * @param selectedId 選択中の棟
 * @returns なし
 */
export function drawBuildings(
  ctx: CanvasRenderingContext2D,
  root: Floorplan,
  plan: Floorplan,
  scale: number,
  ox: number,
  oy: number,
  selectedId?: string,
): void {
  const step = scale / plan.division;
  ctx.save();
  ctx.fillStyle = '#fffef9bd';
  ctx.fillRect(ox, oy, plan.cols * scale, plan.rows * scale);
  const alpha = ctx.globalAlpha;
  let index = 0;
  for (const building of root.buildings ?? []) {
    const color = ['#1d8fbd', '#a65dba', '#b77624', '#308b55'][index++ % 4];
    const part = building.selection.levels[floorNumber(plan)];
    if (!part || (!part.floors.length && !part.walls.length && !part.site.length && !part.pillars.length)) {
      continue;
    }
    ctx.globalAlpha = selectedId && selectedId !== building.id ? alpha * 0.28 : alpha;
    const cells = [...buildingCells(root, building.selection, floorNumber(plan))];
    ctx.fillStyle = color + '30';
    for (const value of cells) {
      const at = cell(value);
      ctx.fillRect(ox + at.x * step, oy + at.y * step, step, step);
    }
    ctx.setLineDash(building.needsReview ? [5, 4] : []);
    outline(ctx, cells, step, ox, oy, color);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const wall of plan.walls) {
      if (part.walls.includes(wall.id)) {
        const a = position(wall.start, plan.division);
        const b = position(wall.end, plan.division);
        ctx.moveTo(ox + a.x * step, oy + a.y * step);
        ctx.lineTo(ox + b.x * step, oy + b.y * step);
      }
    }
    ctx.stroke();
    ctx.setLineDash([]);
    drawBuildingLabel(ctx, building, bounds(cells), step, scale, ox, oy, color);
  }
  ctx.restore();
}
/**
 * 表示階で実際に描かれる各行をクリックしたか調べる。
 * @param ctx 計測先
 * @param building 建物
 * @param at 分割座標
 * @param root 1階
 * @param level 表示階番号
 * @param scale 基準セル画素数
 * @returns 表示文字に重なるか
 */
export function buildingNameHit(
  ctx: CanvasRenderingContext2D,
  building: PlanBuilding,
  at: { x: number; y: number },
  root: Floorplan,
  level: number,
  scale: number,
): boolean {
  const step = scale / root.division;
  const size = scaledPixels(building.fontSize, scale);
  const x = (at.x - building.label.x) * step;
  const y = (at.y - building.label.y) * step;
  if (y < -size / 2 || y > size * (building.subtitle ? 1.35 : 0.5)) {
    return false;
  }
  const area = bounds(buildingCells(root, building.selection, level));
  ctx.save();
  const lines = buildingLabelLines(ctx, building, labelLength(area, step), size);
  ctx.restore();
  return lines.some(
    /**
     * 行ごとの表示矩形を調べる。
     * @param line 名称または補足
     * @returns 行内か
     */
    line => !!line.text && Math.abs(x) <= line.width / 2 && Math.abs(y - line.dy) <= line.height / 2,
  );
}
