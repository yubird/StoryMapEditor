import type { DraftPlacement } from './model.ts';

export interface DraftLayer {
  image: ImageBitmap;
  placement: DraftPlacement;
}

/**
 * 背景と通常の塗りの間に、表示範囲にクリップした下書きを合成する。
 * @param ctx 編集画面
 * @param grid 図面
 * @param scale セル幅
 * @param ox 左端
 * @param oy 上端
 * @param layer 使用画像と調整値
 * @returns なし
 */
export function drawDraft(
  ctx: CanvasRenderingContext2D,
  grid: { cols: number; rows: number },
  scale: number,
  ox: number,
  oy: number,
  layer: DraftLayer,
): void {
  const { image, placement: p } = layer;
  const w = p.baseWidth * p.scale * scale;
  const h = (w * image.height) / image.width;
  ctx.save();
  ctx.beginPath();
  ctx.rect(ox, oy, grid.cols * scale, grid.rows * scale);
  ctx.clip();
  ctx.translate(ox + p.x * scale + w / 2, oy + p.y * scale + h / 2);
  ctx.rotate((p.rotation * Math.PI) / 180);
  ctx.globalAlpha *= p.opacity / 100;
  ctx.drawImage(image, -w / 2, -h / 2, w, h);
  ctx.restore();
}
