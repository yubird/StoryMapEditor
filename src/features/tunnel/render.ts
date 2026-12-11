import { traceTunnelPath } from './mountain-draft.ts';
import { endpointLabelPosition, tunnelPath } from './endpoints.ts';
import { tunnelPortal } from './portal.ts';
import type { Cell } from '../../models/map.ts';
import { PAINTS } from '../../models/map.ts';
import { drawNameText } from '../labels/writing.ts';
import type { Tunnel, TunnelSurface } from './model.ts';

const selectedTunnelColor = '#08764f';

/** 経路・坑口・名称を描く。@param ctx 描画先 @param surface 編集面 @param scale 基準セル画素 @param ox 横原点 @param oy 縦原点 @param hiddenId 一時的に表示しないトンネルID @param selectedId 選択中の地域トンネルID @returns なし */
export function drawTunnels(ctx: CanvasRenderingContext2D, surface: TunnelSurface, scale: number, ox: number, oy: number, hiddenId?: string, selectedId?: string): void {
  const step = scale / surface.division;
  for (const tunnel of surface.tunnels ?? []) {
    if (tunnel.id === hiddenId) continue;
    const selected = tunnel.controls !== undefined && tunnel.id === selectedId;
    ctx.save(); ctx.translate(ox, oy); ctx.scale(step, step); ctx.lineCap = 'round';
    if (tunnel.controls) {
      traceTunnelPath(ctx, tunnelPath(tunnel)); ctx.setLineDash([3/step,5/step]);
      ctx.strokeStyle = selected ? selectedTunnelColor : 'rgba(40,93,87,.45)';
      ctx.lineWidth = (selected ? 2.5 : 1.5) / step; ctx.stroke(); ctx.setLineDash([]);
    }
    for (const end of [0, 1] as const) { const portal = tunnelPortal(tunnel, end, step);
      ctx.beginPath(); ctx.moveTo(portal.start.x, portal.start.y); ctx.quadraticCurveTo(portal.control.x, portal.control.y, portal.end.x, portal.end.y);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = portal.lineWidth + 4 / step; ctx.stroke();
      ctx.strokeStyle = selected ? selectedTunnelColor : PAINTS.road.color; ctx.lineWidth = portal.lineWidth; ctx.stroke();
    } ctx.restore();
    if (tunnel.name || tunnel.subtitle) {
      const p = endpointLabelPosition(tunnel), x = ox + p.x * step, y = oy + p.y * step, size = tunnel.fontSize * scale / 32;
      ctx.save(); ctx.font = `${size}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.strokeStyle = '#fffef9'; ctx.fillStyle = '#242722'; ctx.lineWidth = 3;
      drawNameText(ctx, tunnel.name, x, y, size, tunnel.writing); if (tunnel.subtitle) { const note = tunnelSubtitlePosition(tunnel, x, y, size); ctx.font = `${size * .8}px sans-serif`; drawNameText(ctx, tunnel.subtitle, note.x, note.y, size * .8, tunnel.writing); } ctx.restore();
    }
  }
}
/** 文字方向に合わせた補足の中心を返す。@param tunnel トンネル @param x 名称の横位置 @param y 名称の縦位置 @param size 名称の文字高 @returns 補足の中心 */
function tunnelSubtitlePosition(tunnel: Tunnel, x: number, y: number, size: number): Cell { return tunnel.writing === 'vertical' ? { x: x - size, y } : { x, y: y + size * 1.1 }; }
/** 実際に描く名称または補足へのクリックを判定する。@param ctx 描画先 @param tunnel トンネル @param step 分割セル当たりの画素 @param scale 基準セル画素 @param ox 横原点 @param oy 縦原点 @param at 画面上の位置 @returns 文字を押したか */
export function hitTunnelLabel(ctx: CanvasRenderingContext2D, tunnel: Tunnel, step: number, scale: number, ox: number, oy: number, at: Cell): boolean {
  const p = endpointLabelPosition(tunnel), x = ox + p.x * step, y = oy + p.y * step, size = tunnel.fontSize * scale / 32;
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
