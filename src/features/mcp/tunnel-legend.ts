import { painted } from './legend-visibility.ts';
import type { Bounds, Cell } from '../../models/map.ts';
import type { ExportFrame } from '../export/frame.ts';
import { tunnelPath, type EndpointTunnel } from '../tunnel/endpoints.ts';
import { tunnelPortal } from '../tunnel/portal.ts';
import { drawTunnelPart, tunnelParts, tunnelText, type TunnelPart } from '../tunnel/render.ts';

/**
 * 各部位の描画を含む画素範囲を絞り込む。
 * @param ctx 文字計測用
 * @param tunnel トンネル
 * @param part 対象部位
 * @param step 分割セル画素
 * @param scale 基準セル画素
 * @returns 図面原点からの画素範囲
 */
export function partBounds(
  ctx: CanvasRenderingContext2D,
  tunnel: EndpointTunnel,
  part: TunnelPart,
  step: number,
  scale: number,
): Bounds {
  if (part === 'name' || part === 'subtitle') {
    const { x, y, size } = tunnelText(tunnel, part, step, scale);
    ctx.font = `${size}px sans-serif`;
    const vertical = tunnel.writing === 'vertical';
    const text = tunnel[part];
    const w = vertical ? size : ctx.measureText(text).width;
    const h = vertical ? Array.from(text).length * size : size;
    const pad = 2 + size;
    return { x: x - w / 2 - pad, y: y - h / 2 - pad, width: w + 2 * pad, height: h + 2 * pad };
  }
  let points: Cell[];
  let pad: number;
  if (part === 'path') {
    points = tunnelPath(tunnel);
    pad = 2;
  } else {
    const arc = tunnelPortal(tunnel, part === 'start' ? 0 : 1, step);
    points = [arc.start, arc.control, arc.end];
    pad = (arc.lineWidth * step) / 2 + 3;
  }
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const p of points) {
    left = Math.min(left, p.x * step);
    right = Math.max(right, p.x * step);
    top = Math.min(top, p.y * step);
    bottom = Math.max(bottom, p.y * step);
  }
  return { x: left - pad, y: top - pad, width: right - left + 2 * pad, height: bottom - top + 2 * pad };
}

/**
 * PNGの照会範囲に実際に描かれる点線・坑口・文字を小さな透明面で判別する。
 * @param ctx 照会内で共用する128画素四方の透明面
 * @param tunnel 確定済みトンネル
 * @param division 分割数
 * @param frame 元PNGの描画条件
 * @param pixels 照会画素範囲
 * @returns 重なる部位
 */
export function visibleTunnelParts(
  ctx: CanvasRenderingContext2D,
  tunnel: EndpointTunnel,
  division: number,
  frame: ExportFrame,
  pixels: Bounds,
): TunnelPart[] {
  const scale = frame.scale;
  const step = scale / division;
  const ox = -frame.area.x * scale;
  const oy = -frame.area.y * scale;
  const parts: TunnelPart[] = [];
  for (const part of tunnelParts(tunnel)) {
    const b = partBounds(ctx, tunnel, part, step, scale);
    const left = Math.max(Math.floor(pixels.x), Math.floor(b.x + ox));
    const top = Math.max(Math.floor(pixels.y), Math.floor(b.y + oy));
    const right = Math.min(Math.ceil(pixels.x + pixels.width), Math.ceil(b.x + ox + b.width));
    const bottom = Math.min(Math.ceil(pixels.y + pixels.height), Math.ceil(b.y + oy + b.height));
    if (left >= right || top >= bottom) {
      continue;
    }
    if (
      part !== 'name' &&
      part !== 'subtitle' &&
      left <= b.x + ox &&
      top <= b.y + oy &&
      right >= b.x + ox + b.width &&
      bottom >= b.y + oy + b.height
    ) {
      parts.push(part);
      continue;
    }
    if (
      painted(
        ctx,
        pixels,
        { ...b, x: b.x + ox, y: b.y + oy },
        /**
         * 画像の対象部位だけを再現する。
         * @param x 左端
         * @param y 上端
         * @returns なし
         */
        (x, y) => drawTunnelPart(ctx, tunnel, part, step, scale, ox - x, oy - y),
      )
    ) {
      parts.push(part);
    }
  }
  return parts;
}
