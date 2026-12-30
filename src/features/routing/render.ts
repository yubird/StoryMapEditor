/**
 * @file 保存したルートと探索結果を描画する。
 * @see [ワールド・地域のルート設定と探索](../../../docs/specs/L5/editor.route-search.md)
 */
import { tunnelPortal } from '../tunnel/portal.ts';
import type { Tunnel } from '../tunnel/model.ts';
import { CANVAS_METRICS } from '../canvas/metrics.ts';
import type { Cell, CellKey, MapDrawing } from '../../models/map.ts';
import { routeMarkers, type LineRoute } from './network.ts';
import type { RouteSession } from './session.ts';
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
 * 地域の通常ルートの端点と分岐を示し、候補に接続するルートを強調する。
 * @param ctx 描画先
 * @param lines 設定ルート
 * @param hovered カーソル下の経由点
 * @param step 分割セルの幅
 * @param ox 原点横
 * @param oy 原点縦
 * @returns なし
 */
function drawRouteMarkers(
  ctx: CanvasRenderingContext2D,
  lines: LineRoute[],
  hovered: Cell | undefined,
  step: number,
  ox: number,
  oy: number,
): void {
  const markers = routeMarkers(lines);
  ctx.save();
  ctx.translate(ox, oy);
  if (hovered) {
    for (const marker of markers) {
      if (marker.at === hovered) {
        for (const line of marker.lines) {
          drawRouteStroke(ctx, line.points, step, ROUTE_COLOR, true);
        }
      }
    }
  }
  for (const { at } of markers) {
    const active = at === hovered;
    ctx.beginPath();
    ctx.arc(at.x * step, at.y * step, active ? 6 : 4, 0, 2 * Math.PI);
    ctx.fillStyle = active ? '#128de7' : '#fff';
    ctx.fill();
    ctx.strokeStyle = active ? '#fff' : '#374759';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * 一時経路と出発・経由・到着の目印を描く。
 * @param ctx 描画先
 * @param route 入力中の地点と探索結果
 * @param step 分割セル画素
 * @param ox 原点横
 * @param oy 原点縦
 * @param tunnels 坑口を描くトンネル
 * @param lines 地域で経由点を示す通常ルート
 * @returns なし
 */
export function drawRoute(
  ctx: CanvasRenderingContext2D,
  route: RouteSession,
  step: number,
  ox: number,
  oy: number,
  tunnels: readonly Tunnel[],
  lines?: LineRoute[],
): void {
  const { stops, hovered, walk, editing } = route;
  const path = walk?.roads ?? [];
  const edges = walk?.edges ?? [];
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
    if (edge.path) {
      for (const [index, at] of edge.path.entries()) {
        const point = cell(at);
        if (index === 0) {
          ctx.moveTo(point.x + 0.5, point.y + 0.5);
        } else {
          ctx.lineTo(point.x + 0.5, point.y + 0.5);
        }
      }
    } else if (edge.routeId || edge.access) {
      const a = cell(edge.from);
      const b = cell(edge.to);
      ctx.moveTo(a.x + 0.5, a.y + 0.5);
      ctx.lineTo(b.x + 0.5, b.y + 0.5);
    }
  }
  ctx.stroke();
  ctx.restore();
  if (hovered?.line && !hovered.marker) {
    ctx.save();
    ctx.translate(ox, oy);
    drawRouteStroke(ctx, hovered.line.points, step, '#128de7', true);
    ctx.restore();
  }
  if (lines?.length) {
    drawRouteMarkers(ctx, lines, hovered?.marker, step, ox, oy);
  }
  if (hovered && !hovered.marker && !hovered.station) {
    const p = cell(hovered.at);
    ctx.beginPath();
    ctx.arc(ox + (p.x + 0.5) * step, oy + (p.y + 0.5) * step, 5, 0, 2 * Math.PI);
    ctx.fillStyle = '#128de7';
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  if (editing && stops.length > 1) {
    ctx.save();
    ctx.translate(ox, oy);
    const points = stops.map(
      /**
       * 入力順にマーカーの中心を結ぶ。
       * @param at 地点の探索座標
       * @returns 図面座標
       */
      at => {
        const p = cell(at);
        return { x: p.x + 0.5, y: p.y + 0.5 };
      },
    );
    drawRouteStroke(ctx, points, step, '#216b41', false, true);
    ctx.restore();
  }
  for (let i = 0; i < stops.length; i++) {
    const p = cell(stops[i]);
    const x = ox + (p.x + 0.5) * step;
    const y = oy + (p.y + 0.5) * step;
    const arrival = !editing && i === stops.length - 1;
    ctx.fillStyle = i === 0 ? '#216b41' : arrival ? '#b74829' : '#225ea4';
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
    ctx.fillText(i === 0 ? '発' : arrival ? '着' : String(i), x, y);
  }
  ctx.restore();
}
