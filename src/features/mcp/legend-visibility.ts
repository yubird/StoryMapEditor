import type { Bounds, CellKey } from '../../models/map.ts';
import { cell, key } from '../../utils/grid.ts';
import { shapeMembership } from '../canvas/shape-index.ts';
import { CANVAS_METRICS } from '../canvas/metrics.ts';
import { drawNameText, type Writing } from '../labels/writing.ts';

/**
 * 照会画素と重なる部分だけを透明な作業面に描き、空白と描画部分を区別する。
 * @param ctx 作業面
 * @param pixels 照会画素
 * @param rect 候補の画素範囲
 * @param draw 作業面左上を受け取る描画関数
 * @returns 描いた画素があるか
 */
export function painted(
  ctx: CanvasRenderingContext2D,
  pixels: Bounds,
  rect: Bounds,
  draw: (x: number, y: number) => void,
): boolean {
  const left = Math.floor(Math.max(pixels.x, rect.x));
  const top = Math.floor(Math.max(pixels.y, rect.y));
  const right = Math.ceil(Math.min(pixels.x + pixels.width, rect.x + rect.width));
  const bottom = Math.ceil(Math.min(pixels.y + pixels.height, rect.y + rect.height));
  if (left >= right || top >= bottom) {
    return false;
  }
  const { width, height } = ctx.canvas;
  for (let y = top; y < bottom; y += height) {
    for (let x = left; x < right; x += width) {
      ctx.clearRect(0, 0, width, height);
      ctx.save();
      draw(x, y);
      ctx.restore();
      const rgba = ctx.getImageData(0, 0, Math.min(right - x, width), Math.min(bottom - y, height)).data;
      for (let i = 3; i < rgba.length; i += 4) {
        if (rgba[i]) {
          return true;
        }
      }
    }
  }
  return false;
}

interface TextRow extends Bounds {
  text: string;
  size: number;
  stroke?: number;
  font?: string;
}

/**
 * 文字が画像や照会範囲の端に掛かる場合は、画像と同じ字体・方向で描き直して判定する。
 * @param ctx 作業面
 * @param pixels 照会範囲
 * @param row 文字の中心と寸法
 * @param writing 書字方向
 * @returns 名称または補足の一部が入るか
 */
export function visibleText(ctx: CanvasRenderingContext2D, pixels: Bounds, row: TextRow, writing?: Writing): boolean {
  if (!row.text.trim()) {
    return false;
  }
  const stroke = row.stroke ?? CANVAS_METRICS.stroke.textPx;
  const pad = stroke / 2 + row.size;
  const rect = {
    x: row.x - row.width / 2 - pad,
    y: row.y - row.height / 2 - pad,
    width: row.width + 2 * pad,
    height: row.height + 2 * pad,
  };
  if (
    row.size >= 1 &&
    pixels.x <= rect.x &&
    pixels.y <= rect.y &&
    pixels.x + pixels.width >= rect.x + rect.width &&
    pixels.y + pixels.height >= rect.y + rect.height
  ) {
    return true;
  }
  return painted(
    ctx,
    pixels,
    rect,
    /**
     * 文字と縁取りを再現する。
     * @param x 左端
     * @param y 上端
     * @returns なし
     */
    (x, y) => {
      ctx.font = row.font ?? `500 ${row.size}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = stroke;
      drawNameText(ctx, row.text, row.x - x, row.y - y, row.size, writing);
    },
  );
}

/**
 * 塗りのない敷地・建物は、登録セルの内側と描画した外周を区別する。
 * @param cells 登録範囲
 * @param n 分割数
 * @param area 基準セルでの照会範囲
 * @param scale 基準セルの幅
 * @param double 内側の二重線を含めるか
 * @returns 境界線の有無
 */
export function visibleBoundary(cells: CellKey[], n: number, area: Bounds, scale: number, double = false): boolean {
  const set = shapeMembership(cells);
  const step = scale / n;
  const outer = CANVAS_METRICS.stroke.outlinePx / 2 / step;
  const inner = double ? Math.max(outer, (6.25 * Math.min(1, step / 8)) / step) : outer;
  const left = area.x * n;
  const right = (area.x + area.width) * n;
  const top = area.y * n;
  const bottom = (area.y + area.height) * n;
  for (const value of cells) {
    const { x, y } = cell(value);
    if (right <= x - outer || left >= x + 1 + outer || bottom <= y - outer || top >= y + 1 + outer) {
      continue;
    }
    if (
      top < y + 1 &&
      bottom > y &&
      ((left < x + inner && !set.has(key(x - 1, y))) || (right > x + 1 - inner && !set.has(key(x + 1, y))))
    ) {
      return true;
    }
    if (
      left < x + 1 &&
      right > x &&
      ((top < y + inner && !set.has(key(x, y - 1))) || (bottom > y + 1 - inner && !set.has(key(x, y + 1))))
    ) {
      return true;
    }
  }
  return false;
}
