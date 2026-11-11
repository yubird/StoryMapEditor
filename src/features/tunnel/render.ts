import { roadTunnelDots } from './road-guide.ts';
import { tunnelPortal } from './portal.ts';
import type { Cell } from '../../models/map.ts';
import { PAINTS, TRACK_COLOR } from '../../models/map.ts';
import { cell } from '../../utils/grid.ts';
import { drawNameText } from '../labels/writing.ts';
import type { Tunnel, TunnelSurface } from './model.ts';
import { distance, pathLength } from './geometry.ts';

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
/** 中央経路に沿って、非表示区間を囲む四角形を生成する。@param tunnel 隧道 @param surface 編集面 @param halfWidth 半幅 @returns 空き部分の四角形 */
export function tunnelGaps(tunnel: Tunnel, surface: Pick<TunnelSurface, 'cellMeters' | 'division'>, halfWidth: number): Cell[][] {
  const dash = surface.cellMeters >= 2000 ? .25 * surface.division : (surface.cellMeters === 8 ? 2 : .5) * surface.division / surface.cellMeters, result: Cell[][] = []; let along = 0;
  for (let i = 1; i < tunnel.path.length; i++) {
    const a = tunnel.path[i - 1], b = tunnel.path[i], length = distance(a, b); if (length < 1e-8) continue;
    const dx = (b.x - a.x) / length, dy = (b.y - a.y) / length; let at = 0;
    while (at < length - 1e-8) {
      const phase = Math.floor((along + at + 1e-8) / dash), next = Math.min(length, (phase + 1) * dash - along);
      if (phase % 2) { const p = { x: a.x + dx * at, y: a.y + dy * at }, q = { x: a.x + dx * next, y: a.y + dy * next }; result.push([{ x: p.x - dy * halfWidth, y: p.y + dx * halfWidth }, { x: q.x - dy * halfWidth, y: q.y + dx * halfWidth }, { x: q.x + dy * halfWidth, y: q.y - dx * halfWidth }, { x: p.x + dy * halfWidth, y: p.y - dx * halfWidth }]); }
      at = next;
    } along += length;
  } return result;
}
/** 多角形を現在のパスへ追加する。@param ctx 描画先 @param points 頂点 @returns なし */
function polygon(ctx: Context, points: Cell[]): void { ctx.moveTo(points[0].x, points[0].y); for (const p of points.slice(1)) ctx.lineTo(p.x, p.y); ctx.closePath(); }
/** 指定軌道の隧道の空き部分をクリップで除外する。座標系は分割セル単位。@param ctx 描画先 @param surface 編集面 @param trackId 軌道ID @returns なし */
export function clipTunnelTrack(ctx: Context, surface: Partial<TunnelSurface>, trackId: string): void {
  if (!surface.cellMeters || !surface.division) return;
  for (const tunnel of surface.tunnels ?? []) if (tunnel.kind === 'track' && tunnel.tracks.some(/** 所属する軌道を照合する。@param entry 軌道署名 @returns 対象か */ entry => entry.id === trackId)) {
    for (const points of tunnelGaps(tunnel, { cellMeters: surface.cellMeters, division: surface.division }, .135)) { ctx.beginPath(); ctx.rect(-1e6, -1e6, 2e6, 2e6); polygon(ctx, points); ctx.clip('evenodd'); }
  }
}
/** 坑口と名称を描く。@param ctx 描画先 @param surface 編集面 @param scale 基準セル画素 @param ox 横原点 @param oy 縦原点 @param hiddenId 一時的に表示しない隧道ID @returns なし */
export function drawTunnels(ctx: CanvasRenderingContext2D, surface: TunnelSurface, scale: number, ox: number, oy: number, hiddenId?: string): void {
  const step = scale / surface.division;
  for (const tunnel of surface.tunnels ?? []) {
    if (tunnel.id === hiddenId) continue;
    if (tunnel.kind === 'road') drawRoadDots(ctx, tunnel, surface, scale, ox, oy);
    ctx.save(); ctx.translate(ox, oy); ctx.scale(step, step); ctx.lineCap = 'round';
    for (const end of [0, 1] as const) { const portal = tunnelPortal(tunnel, end, step);
      ctx.beginPath(); ctx.moveTo(portal.start.x, portal.start.y); ctx.quadraticCurveTo(portal.control.x, portal.control.y, portal.end.x, portal.end.y);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = portal.lineWidth + 4 / step; ctx.stroke();
      ctx.strokeStyle = tunnel.kind === 'track' ? TRACK_COLOR : PAINTS.road.color; ctx.lineWidth = portal.lineWidth; ctx.stroke();
    } ctx.restore();
    if (tunnel.name || tunnel.subtitle) {
      const p = tunnelLabelPosition(tunnel, step), x = ox + p.x * step, y = oy + p.y * step, size = tunnel.fontSize * scale / 32;
      ctx.save(); ctx.font = `${size}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.strokeStyle = '#fffef9'; ctx.fillStyle = '#242722'; ctx.lineWidth = 3;
      drawNameText(ctx, tunnel.name, x, y, size, tunnel.writing); if (tunnel.subtitle) { const note = tunnelSubtitlePosition(tunnel, x, y, size); ctx.font = `${size * .8}px sans-serif`; drawNameText(ctx, tunnel.subtitle, note.x, note.y, size * .8, tunnel.writing); } ctx.restore();
    }
  }
}
/** 文字方向に合わせた補足の中心を返す。@param tunnel 隧道 @param x 名称の横位置 @param y 名称の縦位置 @param size 名称の文字高 @returns 補足の中心 */
function tunnelSubtitlePosition(tunnel: Tunnel, x: number, y: number, size: number): Cell { return tunnel.writing === 'vertical' ? { x: x - size, y } : { x, y: y + size * 1.1 }; }
/** 名称の中心を分割セル単位で返す。@param tunnel 隧道 @param step 分割セル当たりの画素 @returns 名称位置 */
export function tunnelLabelPosition(tunnel: Tunnel, step: number): Cell {
  if (tunnel.label) return tunnel.label;
  const p = halfway(tunnel.path); return { x: p.x, y: p.y - Math.max(...tunnel.widths) / 2 - 8 / step };
}
/** 実際に描く名称または補足へのクリックを判定する。@param ctx 描画先 @param tunnel 隧道 @param step 分割セル当たりの画素 @param scale 基準セル画素 @param ox 横原点 @param oy 縦原点 @param at 画面上の位置 @returns 文字を押したか */
export function hitTunnelLabel(ctx: CanvasRenderingContext2D, tunnel: Tunnel, step: number, scale: number, ox: number, oy: number, at: Cell): boolean {
  const p = tunnelLabelPosition(tunnel, step), x = ox + p.x * step, y = oy + p.y * step, size = tunnel.fontSize * scale / 32;
  ctx.save();
  /** 指定された文字列の描画範囲を調べる。@param text 文字列 @param cx 中心横座標 @param cy 中心縦座標 @param fontSize 文字高 @returns 範囲内か */
  function hit(text: string, cx: number, cy: number, fontSize: number): boolean {
    if (!text) return false;
    ctx.font = `${fontSize}px sans-serif`;
    const vertical = tunnel.writing === 'vertical', width = vertical ? fontSize : ctx.measureText(text).width, height = vertical ? Array.from(text).length * fontSize : fontSize;
    return Math.abs(at.x - cx) <= width / 2 + 3 && Math.abs(at.y - cy) <= height / 2 + 3;
  }
  const note = tunnelSubtitlePosition(tunnel, x, y, size), result = hit(tunnel.name, x, y, size) || hit(tunnel.subtitle, note.x, note.y, size * .8); ctx.restore(); return result;
}
/** 経路の距離中央を求める。@param path 中央経路 @returns 中央位置 */
function halfway(path: Cell[]): Cell { let remaining = pathLength(path) / 2; for (let i = 1; i < path.length; i++) { const length = distance(path[i - 1], path[i]); if (remaining <= length) return { x: path[i - 1].x + (path[i].x - path[i - 1].x) * remaining / length, y: path[i - 1].y + (path[i].y - path[i - 1].y) * remaining / length }; remaining -= length; } return path[0]; }

/** 道路上の点を描く。編集時は道の外にある点を赤く示す。@param ctx 描画先 @param tunnel 隧道 @param surface 編集面 @param scale 基準セル画素 @param ox 横原点 @param oy 縦原点 @param editing 編集中か @returns なし */
export function drawRoadDots(ctx: CanvasRenderingContext2D, tunnel: Tunnel, surface: TunnelSurface, scale: number, ox: number, oy: number, editing = false): void {
  const step = scale / surface.division, radius = Math.max(2, step * .3); ctx.save();
  for (const dot of roadTunnelDots(tunnel, surface)) { ctx.beginPath(); ctx.arc(ox + dot.point.x * step, oy + dot.point.y * step, radius, 0, Math.PI * 2); ctx.fillStyle = editing && !dot.onRoad ? '#d93434' : '#fff'; ctx.fill(); ctx.lineWidth = editing ? 2 : 1; ctx.strokeStyle = editing && !dot.onRoad ? '#8b1010' : editing ? '#26734c' : '#505050'; ctx.stroke(); }
  ctx.restore();
}
