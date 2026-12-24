import { traceTunnelPath } from './mountain-draft.ts';
import { endpointLabelPosition, tunnelPath } from './endpoints.ts';
import { tunnelPortal } from './portal.ts';
import type { Cell } from '../../models/map.ts';
import { PAINTS } from '../../models/map.ts';
import { drawNameText } from '../labels/writing.ts';
import type { Tunnel, TunnelSurface } from './model.ts';

const selectedTunnelColor = '#08764f';

export type TunnelPart = 'path' | 'start' | 'end' | 'name' | 'subtitle';

/**
 * 通常の重なり順に描画する部位を列挙する。
 * @param tunnel トンネル
 * @returns 表示部位
 */
export function* tunnelParts(tunnel: Tunnel): Generator<TunnelPart> {
  if (tunnel.controls) {
    yield 'path';
  }
  yield 'start';
  yield 'end';
  if (tunnel.name) {
    yield 'name';
  }
  if (tunnel.subtitle) {
    yield 'subtitle';
  }
}

/**
 * 図面とPNG凡例で同じ経路・坑口・文字の形を描く。
 * @param ctx 描画先
 * @param tunnel トンネル
 * @param part 部位
 * @param step 分割セル画素
 * @param scale 基準セル画素
 * @param ox 横原点
 * @param oy 縦原点
 * @param selected 選択色で描くか
 * @returns なし
 */
export function drawTunnelPart(
  ctx: CanvasRenderingContext2D,
  tunnel: Tunnel,
  part: TunnelPart,
  step: number,
  scale: number,
  ox: number,
  oy: number,
  selected = false,
): void {
  ctx.save();
  if (part === 'name' || part === 'subtitle') {
    const text = tunnelText(tunnel, part, step, scale);
    ctx.font = `${text.size}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#fffef9';
    ctx.fillStyle = '#242722';
    ctx.lineWidth = 3;
    drawNameText(ctx, tunnel[part], ox + text.x, oy + text.y, text.size, tunnel.writing);
  } else {
    ctx.translate(ox, oy);
    ctx.scale(step, step);
    ctx.lineCap = 'round';
    if (part === 'path') {
      traceTunnelPath(ctx, tunnelPath(tunnel));
      ctx.setLineDash([3 / step, 5 / step]);
      ctx.strokeStyle = selected ? selectedTunnelColor : 'rgba(40,93,87,.45)';
      ctx.lineWidth = (selected ? 2.5 : 2) / step;
      ctx.stroke();
    } else {
      const portal = tunnelPortal(tunnel, part === 'start' ? 0 : 1, step);
      ctx.beginPath();
      ctx.moveTo(portal.start.x, portal.start.y);
      ctx.quadraticCurveTo(portal.control.x, portal.control.y, portal.end.x, portal.end.y);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = portal.lineWidth + 4 / step;
      ctx.stroke();
      ctx.strokeStyle = selected ? selectedTunnelColor : PAINTS.road.color;
      ctx.lineWidth = portal.lineWidth;
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * 各トンネルの確定した部位を順に描く。
 * @param ctx 描画先
 * @param surface 編集面
 * @param scale 基準セル画素
 * @param ox 横原点
 * @param oy 縦原点
 * @param hiddenId 非表示ID
 * @param selectedId 選択ID
 * @param names 名称・補足表示
 * @returns なし
 */
export function drawTunnels(
  ctx: CanvasRenderingContext2D,
  surface: TunnelSurface,
  scale: number,
  ox: number,
  oy: number,
  hiddenId?: string,
  selectedId?: string,
  names = true,
): void {
  const step = scale / surface.division;
  for (const tunnel of surface.tunnels ?? []) {
    if (tunnel.id === hiddenId) {
      continue;
    }
    for (const part of tunnelParts(tunnel)) {
      if (names || (part !== 'name' && part !== 'subtitle')) {
        drawTunnelPart(ctx, tunnel, part, step, scale, ox, oy, !!tunnel.controls && tunnel.id === selectedId);
      }
    }
  }
}

/**
 * 名称または補足の中心と文字高を画像座標で求める。
 * @param tunnel トンネル
 * @param part 文字部位
 * @param step 分割セル画素
 * @param scale 基準セル画素
 * @returns 原点からの画素位置と文字高
 */
export function tunnelText(tunnel: Tunnel, part: 'name' | 'subtitle', step: number, scale: number) {
  const p = endpointLabelPosition(tunnel);
  const x = p.x * step;
  const y = p.y * step;
  const size = (tunnel.fontSize * scale) / 32;
  return part === 'name' ? { x, y, size } : { ...tunnelSubtitlePosition(tunnel, x, y, size), size: size * 0.8 };
}
/**
 * 文字方向に合わせた補足の中心を返す。
 * @param tunnel トンネル
 * @param x 名称の横位置
 * @param y 名称の縦位置
 * @param size 名称の文字高
 * @returns 補足の中心
 */
function tunnelSubtitlePosition(tunnel: Tunnel, x: number, y: number, size: number): Cell {
  return tunnel.writing === 'vertical' ? { x: x - size, y } : { x, y: y + size * 1.1 };
}
/**
 * 実際に描く名称または補足へのクリックを判定する。
 * @param ctx 描画先
 * @param tunnel トンネル
 * @param step 分割セル当たりの画素
 * @param scale 基準セル画素
 * @param ox 横原点
 * @param oy 縦原点
 * @param at 画面上の位置
 * @returns 文字を押したか
 */
export function hitTunnelLabel(
  ctx: CanvasRenderingContext2D,
  tunnel: Tunnel,
  step: number,
  scale: number,
  ox: number,
  oy: number,
  at: Cell,
): boolean {
  const p = endpointLabelPosition(tunnel);
  const x = ox + p.x * step;
  const y = oy + p.y * step;
  const size = (tunnel.fontSize * scale) / 32;
  ctx.save();
  /**
   * 指定された文字列の描画範囲を調べる。
   * @param text 文字列
   * @param cx 中心横座標
   * @param cy 中心縦座標
   * @param fontSize 文字高
   * @returns 範囲内か
   */
  function hit(text: string, cx: number, cy: number, fontSize: number): boolean {
    if (!text) {
      return false;
    }
    ctx.font = `${fontSize}px sans-serif`;
    const vertical = tunnel.writing === 'vertical';
    const width = vertical ? fontSize : ctx.measureText(text).width;
    const height = vertical ? Array.from(text).length * fontSize : fontSize;
    return Math.abs(at.x - cx) <= width / 2 + 3 && Math.abs(at.y - cy) <= height / 2 + 3;
  }
  const note = tunnelSubtitlePosition(tunnel, x, y, size);
  const result = hit(tunnel.name, x, y, size) || hit(tunnel.subtitle, note.x, note.y, size * 0.8);
  ctx.restore();
  return result;
}
