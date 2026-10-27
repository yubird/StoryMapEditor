import { CANVAS_METRICS } from '../canvas/metrics.ts';
import type { CellKey } from '../../models/map.ts';
import { cell } from '../../utils/grid.ts';
/** 一時経路と出発・経由・到着の目印を描く。@param ctx 描画先 @param path 経路 @param stops 通過点 @param step 分割セル画素 @param ox 原点横 @param oy 原点縦 @returns なし */
export function drawRoute(ctx: CanvasRenderingContext2D, path: CellKey[], stops: CellKey[], step: number, ox: number, oy: number): void {
  ctx.save(); ctx.fillStyle = '#128de780';
  for (const value of path) { const p = cell(value); ctx.fillRect(ox + p.x * step, oy + p.y * step, step, step); }
  for (let i = 0; i < stops.length; i++) { const p = cell(stops[i]), x = ox + (p.x + .5) * step, y = oy + (p.y + .5) * step; ctx.fillStyle = i === 0 ? '#216b41' : i === stops.length - 1 ? '#b74829' : '#225ea4'; ctx.beginPath(); ctx.arc(x,y,CANVAS_METRICS.route.radiusPx,0,Math.PI*2); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = CANVAS_METRICS.route.strokePx; ctx.stroke(); ctx.fillStyle = '#fff'; ctx.font = `bold ${CANVAS_METRICS.route.fontPx}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(i === 0 ? '発' : i === stops.length - 1 ? '着' : String(i),x,y); }
  ctx.restore();
}
