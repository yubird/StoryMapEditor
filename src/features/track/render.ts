/**
 * @file 接続点を共有する線路を描き、分岐のない角だけ丸める。
 * @see [地域・間取りの線路編集](../../../docs/specs/L5/editor.track-lines.md)
 */
import { TRACK_COLOR, type Cell } from '../../models/map.ts';
import { buildTrackGraph, type TrackMark, type TrackNode } from './graph.ts';
import type { TrackSurface } from './model.ts';

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
/**
 * 線路をセル幅の25%で描画し、2区間が接する角を丸める。
 * @param ctx 描画先
 * @param surface 編集面
 * @param scale 基準セル画素
 * @param ox 横原点
 * @param oy 縦原点
 * @returns なし
 */
export function drawTrackLines(ctx: Context, surface: TrackSurface, scale: number, ox: number, oy: number): void {
  const step = scale / surface.division;
  const graph = buildTrackGraph(surface);
  const ends = new Map<TrackNode, { mark: TrackMark; p: Cell; far: Cell }[]>();
  for (const span of graph.spans) {
    for (const mark of [span.start, span.end]) {
      if (mark.node.degree !== 2 || mark.center || mark.boundary.trackId !== span.trackId) {
        continue;
      }
      const other = mark === span.start ? span.end : span.start;
      const group = ends.get(mark.node) ?? [];
      group.push({ mark, p: mark.node.point, far: other.center ?? other.node.point });
      ends.set(mark.node, group);
    }
  }
  const trims = new Map<TrackMark, Cell>();
  const curves: { from: Cell; at: Cell; to: Cell }[] = [];
  for (const group of ends.values()) {
    if (group.length !== 2) {
      continue;
    }
    const [a, b] = group;
    const ux = a.far.x - a.p.x;
    const uy = a.far.y - a.p.y;
    const vx = b.far.x - b.p.x;
    const vy = b.far.y - b.p.y;
    const al = Math.hypot(ux, uy);
    const bl = Math.hypot(vx, vy);
    if (al < 1e-8 || bl < 1e-8 || Math.abs(ux * vy - uy * vx) < 1e-8) {
      continue;
    }
    const trim = Math.min(0.75, al / 3, bl / 3);
    const from = { x: a.p.x + (ux / al) * trim, y: a.p.y + (uy / al) * trim };
    const to = { x: b.p.x + (vx / bl) * trim, y: b.p.y + (vy / bl) * trim };
    trims.set(a.mark, from);
    trims.set(b.mark, to);
    curves.push({ from, at: a.p, to });
  }
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(step, step);
  ctx.strokeStyle = TRACK_COLOR;
  ctx.lineWidth = 0.25;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const { start, end } of graph.spans) {
    const a = trims.get(start) ?? start.node.point;
    const b = trims.get(end) ?? end.node.point;
    ctx.moveTo(a.x, a.y);
    if (start.center) {
      ctx.lineTo(start.center.x, start.center.y);
    }
    if (end.center) {
      ctx.lineTo(end.center.x, end.center.y);
    }
    ctx.lineTo(b.x, b.y);
  }
  for (const c of curves) {
    ctx.moveTo(c.from.x, c.from.y);
    ctx.quadraticCurveTo(c.at.x, c.at.y, c.to.x, c.to.y);
  }
  ctx.stroke();
  ctx.restore();
}
/**
 * 交差だけの線には縁を残し、実際に共有する点と各線の未接続端を別の位置・形で示す。
 * @param ctx 編集画面
 * @param surface 地域の下書き
 * @param step 分割セルの画素数
 * @param ox 横原点
 * @param oy 縦原点
 * @returns なし
 */
export function drawTrackConnections(
  ctx: CanvasRenderingContext2D,
  surface: TrackSurface,
  step: number,
  ox: number,
  oy: number,
): void {
  const graph = buildTrackGraph(surface);
  const size = Math.max(3, Math.min(6, step * 0.35));
  const loose: { x: number; y: number; dx: number; dy: number }[] = [];
  ctx.save();
  ctx.translate(ox, oy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const span of graph.spans) {
    const a = span.start.node.point;
    const b = span.end.node.point;
    ctx.beginPath();
    ctx.moveTo(a.x * step, a.y * step);
    for (const p of [span.start.center, span.end.center, b]) {
      if (p) {
        ctx.lineTo(p.x * step, p.y * step);
      }
    }
    ctx.strokeStyle = '#152a37';
    ctx.lineWidth = size + 3;
    ctx.stroke();
    ctx.strokeStyle = '#97eaff';
    ctx.lineWidth = size;
    ctx.stroke();
    for (const end of [span.start, span.end]) {
      if (end.node.degree !== 1 || end.node.stationId || end.node.facilityId) {
        continue;
      }
      const at = end.node.point;
      const far = end === span.start ? b : a;
      const dx = far.x - at.x;
      const dy = far.y - at.y;
      const length = Math.hypot(dx, dy) || 1;
      const shift = Math.min(size * 2.6, length * step * 0.4) / length;
      loose.push({ x: at.x * step, y: at.y * step, dx: dx * shift, dy: dy * shift });
    }
  }
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#152a37';
  for (const node of graph.nodes.values()) {
    const x = node.point.x * step;
    const y = node.point.y * step;
    ctx.beginPath();
    if (node.stationId || node.facilityId) {
      ctx.fillStyle = node.stationId ? '#6bff9a' : '#e6b2ff';
      if (node.stationId) {
        ctx.rect(x - size, y - size, 2 * size, 2 * size);
      } else {
        ctx.moveTo(x, y - size * 1.4);
        ctx.lineTo(x + size * 1.4, y);
        ctx.lineTo(x, y + size * 1.4);
        ctx.lineTo(x - size * 1.4, y);
        ctx.closePath();
      }
    } else if (node.degree >= 2) {
      ctx.fillStyle = node.degree > 2 ? '#fff' : '#97eaff';
      ctx.arc(x, y, node.degree > 2 ? size * 1.28 : size * 0.85, 0, Math.PI * 2);
    } else {
      continue;
    }
    ctx.fill();
    ctx.stroke();
  }
  for (const { x, y, dx, dy } of loose) {
    ctx.beginPath();
    // 重なった端点でも分岐を隠さず、印の位置からどの線の端か読み取れるようにする。
    ctx.arc(x + dx, y + dy, size, 0, Math.PI * 2);
    ctx.fillStyle = '#152a37';
    ctx.fill();
    ctx.strokeStyle = '#ff8357';
    ctx.stroke();
  }
  ctx.restore();
}
