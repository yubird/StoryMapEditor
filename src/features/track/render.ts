import { clipTunnelTrack } from '../tunnel/render.ts';
import { TRACK_COLOR, type Cell } from '../../models/map.ts';
import { activeTrackConnection, trackEndpoint, trackPath } from './geometry.ts';
import type { TrackSurface, TrackSegment } from './model.ts';

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
/** 描画上の端点をキーへ変換する。@param p 端点 @returns 接続判定用キー */
function endpointKey(p: Cell): string { return `${p.x.toFixed(7)},${p.y.toFixed(7)}`; }
/** 軌道をセル幅の25%で描画し、2区間が接する角を丸める。@param ctx 描画先 @param surface 編集面 @param scale 基準セル画素 @param ox 横原点 @param oy 縦原点 @returns なし */
export function drawTrackLines(ctx: Context, surface: TrackSurface, scale: number, ox: number, oy: number): void {
  const step = scale / surface.division, lines = surface.trackLines ?? [], ends = new Map<string, { line: TrackSegment; end: 'start' | 'end'; p: Cell; far: Cell }[]>();
  for (const line of lines) for (const end of ['start', 'end'] as const) { const p = trackEndpoint(surface, line, end), entry = { line, end, p, far: trackEndpoint(surface, line, end === 'start' ? 'end' : 'start') }, k = endpointKey(p); const group = ends.get(k) ?? []; group.push(entry); ends.set(k, group); }
  const trims = new Map<string, Cell>(), curves: { from: Cell; at: Cell; to: Cell; id: string }[] = [];
  for (const group of ends.values()) {
    if (group.length !== 2 || group[0].line.id === group[1].line.id) continue;
    if (group.some(/** 駅への接点は丸めず外周まで描く。@param entry 端点 @returns 駅に接続しているか */ entry => { const connection = activeTrackConnection(surface, entry.line, entry.end); return !!connection && !('trackId' in connection); })) continue;
    const [a, b] = group, ux = a.far.x - a.p.x, uy = a.far.y - a.p.y, vx = b.far.x - b.p.x, vy = b.far.y - b.p.y, al = Math.hypot(ux, uy), bl = Math.hypot(vx, vy);
    if (al < 1e-8 || bl < 1e-8 || Math.abs(ux * vy - uy * vx) < 1e-8) continue;
    const trim = Math.min(.75, al / 3, bl / 3), from = { x: a.p.x + ux / al * trim, y: a.p.y + uy / al * trim }, to = { x: b.p.x + vx / bl * trim, y: b.p.y + vy / bl * trim };
    trims.set(`${a.line.id}:${a.end}`, from); trims.set(`${b.line.id}:${b.end}`, to); curves.push({ from, at: a.p, to, id: a.line.id });
  }
  ctx.save(); ctx.translate(ox, oy); ctx.scale(step, step); ctx.strokeStyle = TRACK_COLOR; ctx.lineWidth = .25; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath();
  if (!surface.tunnels?.some(/** 軌道の隧道があるか調べる。@param tunnel 隧道 @returns 軌道か */ tunnel => tunnel.kind === 'track')) {
  for (const line of lines) { const path = trackPath(surface, line); path[0] = trims.get(`${line.id}:start`) ?? path[0]; path[path.length - 1] = trims.get(`${line.id}:end`) ?? path[path.length - 1]; ctx.moveTo(path[0].x, path[0].y); for (const p of path.slice(1)) ctx.lineTo(p.x, p.y); }
  for (const c of curves) { ctx.moveTo(c.from.x, c.from.y); ctx.quadraticCurveTo(c.at.x, c.at.y, c.to.x, c.to.y); } ctx.stroke();
  } else {
  for (const line of lines) { ctx.save(); clipTunnelTrack(ctx, surface, line.id); ctx.beginPath(); const path = trackPath(surface, line); path[0] = trims.get(`${line.id}:start`) ?? path[0]; path[path.length - 1] = trims.get(`${line.id}:end`) ?? path[path.length - 1]; ctx.moveTo(path[0].x, path[0].y); for (const p of path.slice(1)) ctx.lineTo(p.x, p.y); ctx.stroke(); ctx.restore(); }
  for (const c of curves) { ctx.save(); clipTunnelTrack(ctx, surface, c.id); ctx.beginPath(); ctx.moveTo(c.from.x, c.from.y); ctx.quadraticCurveTo(c.at.x, c.at.y, c.to.x, c.to.y); ctx.stroke(); ctx.restore(); }
  }
  ctx.restore();
}
