import { CANVAS_METRICS, gridPixels, wallMetrics } from '../canvas/metrics.ts';
import { drawSelectionCorner } from '../canvas/render.ts';
import type { Floorplan } from './model.ts';
import { pillarBounds, pillarPlacementError, type PlanPillar } from './pillars.ts';

/**
 * 柱を実外形の内側へ縁取りして塗り、選択中は角のガイドを描く。
 * @param ctx 描画先
 * @param plan 間取り
 * @param scale 1mの画素数
 * @param ox 原点X
 * @param oy 原点Y
 * @param selected 選択ID
 * @param preview 操作中の候補
 * @returns なし
 */
export function drawPillars(
  ctx: CanvasRenderingContext2D,
  plan: Floorplan,
  scale: number,
  ox: number,
  oy: number,
  selected?: string,
  preview?: PlanPillar,
): void {
  const items: PlanPillar[] = [];
  for (const pillar of plan.pillars ?? []) {
    if (pillar.id !== preview?.id) {
      items.push(pillar);
    }
  }
  if (preview) {
    items.push(preview);
  }
  const step = gridPixels(scale, plan.division);
  const border = wallMetrics(scale).borderPx;
  const alpha = ctx.globalAlpha;
  ctx.save();
  for (const pillar of items) {
    const b = pillarBounds(pillar, plan.division);
    const x = ox + b.x * step;
    const y = oy + b.y * step;
    const w = b.width * step;
    const height = b.height * step;
    const inset = Math.min(border, w / 2, height / 2);
    ctx.globalAlpha = alpha * (pillar === preview ? 0.6 : 1);
    ctx.fillStyle = pillar.id === selected ? '#226e48' : CANVAS_METRICS.wall.borderColor;
    ctx.fillRect(x, y, w, height);
    ctx.fillStyle =
      pillar === preview && pillarPlacementError(plan, pillar) ? '#b63939' : CANVAS_METRICS.wall.fillColor;
    ctx.fillRect(x + inset, y + inset, Math.max(0, w - inset * 2), Math.max(0, height - inset * 2));
    if (pillar.id === selected) {
      drawSelectionCorner(ctx, b, step, ox, oy, '#226e48');
    }
  }
  ctx.restore();
}
