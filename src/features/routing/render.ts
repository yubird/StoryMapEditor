import { tunnelPortal } from '../tunnel/portal.ts';
import type { Tunnel } from '../tunnel/model.ts';
import type { WalkEdge } from '../map/route-path.ts';
import { CANVAS_METRICS } from '../canvas/metrics.ts';
import type { Cell, CellKey, MapDrawing } from '../../models/map.ts';
import { cell } from '../../utils/grid.ts';
export const ROUTE_COLOR = '#b74518';

/**
 * ルートの縁と線を描く。
 * @param ctx 描画先
 * @param points 分割セル座標の頂点
 * @param step 分割セルの幅
 * @param color 線の色
 * @param active 選択中か
 * @param draft 下書きか
 * @returns なし
 */
export function drawRouteStroke(
  ctx: CanvasRenderingContext2D,
  points: Cell[],
  step: number,
  color = ROUTE_COLOR,
  active = false,
  draft = false,
): void {
  ctx.beginPath();
  for (const p of points) {
    ctx.lineTo(p.x * step, p.y * step);
  }
  ctx.strokeStyle = '#fff8e6';
  ctx.lineWidth = active ? 6 : 4;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = active ? 3.5 : 2.5;
  ctx.setLineDash(draft ? [5, 4] : []);
  ctx.stroke();
  ctx.setLineDash([]);
}

/**
 * 確定したルートのみを画像に描く。
 * @param ctx 描画先
 * @param doc 図面
 * @param scale 基準セルの幅
 * @param ox 原点横
 * @param oy 原点縦
 * @returns なし
 */
export function drawSavedRoutes(
  ctx: CanvasRenderingContext2D,
  doc: MapDrawing,
  scale: number,
  ox: number,
  oy: number,
): void {
  if (!doc.routes?.length) {
    return;
  }
  ctx.save();
  ctx.translate(ox, oy);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const line of doc.routes) {
    drawRouteStroke(ctx, line.points, scale / doc.division);
  }
  ctx.restore();
}

/**
 * 一時経路と出発・経由・到着の目印を描く。
 * @param ctx 描画先
 * @param path 経路
 * @param stops 通過点
 * @param step 分割セル画素
 * @param ox 原点横
 * @param oy 原点縦
 * @param edges 探索した区間
 * @param tunnels 坑口を描くトンネル
 * @returns なし
 */
export function drawRoute(
  ctx: CanvasRenderingContext2D,
  path: CellKey[],
  stops: CellKey[],
  step: number,
  ox: number,
  oy: number,
  edges: readonly WalkEdge[],
  tunnels: readonly Tunnel[],
): void {
  ctx.save();
  ctx.fillStyle = '#128de780';
  for (const value of path) {
    const p = cell(value);
    ctx.fillRect(ox + p.x * step, oy + p.y * step, step, step);
  }
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(step, step);
  const usedPortals = new Set<CellKey>();
  ctx.strokeStyle = '#5645b5';
  ctx.lineWidth = 3 / step;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const edge of edges) {
    if (!edge.tunnelId) {
      continue;
    }
    const a = cell(edge.from);
    const b = cell(edge.to);
    ctx.moveTo(a.x + 0.5, a.y + 0.5);
    ctx.lineTo(b.x + 0.5, b.y + 0.5);
    usedPortals.add(edge.from);
    usedPortals.add(edge.to);
  }
  ctx.stroke();
  for (const tunnel of tunnels) {
    for (const end of [0, 1] as const) {
      const portal = tunnelPortal(tunnel, end, step);
      if (!tunnel.controls || !usedPortals.has(`${portal.center.x - 0.5},${portal.center.y - 0.5}`)) {
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(portal.start.x, portal.start.y);
      ctx.quadraticCurveTo(portal.control.x, portal.control.y, portal.end.x, portal.end.y);
      ctx.lineWidth = portal.lineWidth;
      ctx.stroke();
    }
  }
  ctx.strokeStyle = '#128de7';
  ctx.lineWidth = 4 / step;
  ctx.beginPath();
  for (const edge of edges) {
    if (edge.routeId || edge.access) {
      const a = cell(edge.from);
      const b = cell(edge.to);
      ctx.moveTo(a.x + 0.5, a.y + 0.5);
      ctx.lineTo(b.x + 0.5, b.y + 0.5);
    }
  }
  ctx.stroke();
  ctx.restore();
  for (let i = 0; i < stops.length; i++) {
    const p = cell(stops[i]);
    const x = ox + (p.x + 0.5) * step;
    const y = oy + (p.y + 0.5) * step;
    ctx.fillStyle = i === 0 ? '#216b41' : i === stops.length - 1 ? '#b74829' : '#225ea4';
    ctx.beginPath();
    ctx.arc(x, y, CANVAS_METRICS.route.radiusPx, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = CANVAS_METRICS.route.strokePx;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${CANVAS_METRICS.route.fontPx}px system-ui`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(i === 0 ? '発' : i === stops.length - 1 ? '着' : String(i), x, y);
  }
  ctx.restore();
}
