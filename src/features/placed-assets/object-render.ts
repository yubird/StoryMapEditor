/**
 * @file 家具・景観の実寸と名称を図面と出力画像に描く。
 * @see [家具・景観・駅と光源](../../../docs/specs/L5/editor.placed-objects.md)
 */
import { filteredOpacity } from '../selection-filter/model.ts';
import { objectDisplayName } from './object-name.ts';
import { scaledPixels, objectTextStroke } from '../canvas/metrics.ts';
import { rectangularName } from '../labels/resize.ts';
import { facilityFillPath, trimmedPath } from '../canvas/shape-paths.ts';
import { shapeBounds, trimmedBounds } from './shape-bounds.ts';
import { drawNameText } from '../labels/writing.ts';
import type { Floorplan } from '../floorplan/model.ts';
import type { PlanObject } from './objects.ts';
import { position } from '../../utils/grid.ts';
import { drawSelectionCorner, outline } from '../canvas/render.ts';

/**
 * 汎用設置物と形状内に収めた名称を描く。編集・PNGで共用する。
 * @param ctx 描画先
 * @param plan 間取り
 * @param scale 基準セル画素
 * @param ox 原点横
 * @param oy 原点縦
 * @param grid 編集表示
 * @param selected 選択ID
 * @param names 名称表示
 * @param filter 選択対象外の種類
 * @returns なし
 */
export function drawObjects(
  ctx: CanvasRenderingContext2D,
  plan: Floorplan,
  scale: number,
  ox: number,
  oy: number,
  grid: boolean,
  selected?: string,
  names = true,
  filter?: ReadonlySet<string>,
): void {
  const step = scale / plan.division;
  for (const item of plan.objects) {
    const cells = item.cells;
    const origin = position(item.origin, plan.division);
    const x = ox + origin.x * step;
    const y = oy + origin.y * step;
    ctx.save();
    if (filter?.has(item.kind)) {
      ctx.globalAlpha *= filteredOpacity;
    }
    ctx.fillStyle = item.color;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(step, step);
    const path = trimmedPath(item);
    ctx.fill(path ?? facilityFillPath(cells, step));
    ctx.restore();
    outline(ctx, cells, step, x, y, item.id === selected ? '#226e48' : '#4b4945', path);
    if (grid && selected === item.id && rectangularName(item.cells)) {
      drawSelectionCorner(
        ctx,
        item.rectTrim ? trimmedBounds(cells, { x: 0, y: 0 }, item.rectTrim) : shapeBounds(cells),
        step,
        x,
        y,
        '#226e48',
      );
    }
    if (!names) {
      ctx.restore();
      continue;
    }
    const label = position(item.label, plan.division);
    const size = scaledPixels(item.fontSize, scale);
    ctx.font = `${size}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const name = objectDisplayName(ctx, item, label, step, size);
    ctx.fillStyle = '#202020';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = objectTextStroke(size);
    drawNameText(ctx, name, x + label.x * step, y + label.y * step, size, item.writing);
    ctx.restore();
  }
}
