import type { Edge } from '../../models/map.ts';

const NORTH_ANGLE: Record<Edge, number> = { top: 0, right: Math.PI / 2, bottom: Math.PI, left: -Math.PI / 2 };

/**
 * 固定した目盛りと赤いNの内側で、黒い矢印を地図の北へ回す。
 * @param ctx 描画先
 * @param width 地図幅
 * @param height 地図高
 * @param north 北の向き
 * @returns 描画完了
 */
export async function drawExportCompass(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  north: Edge,
): Promise<void> {
  const dial = new Image();
  const pointer = new Image();
  dial.src = new URL('../../assets/north-compass.svg', import.meta.url).href;
  pointer.src = new URL('../../assets/north-pointer.svg', import.meta.url).href;
  await Promise.all([dial.decode(), pointer.decode()]);

  const size = Math.min(64, width / 4, height / 4);
  const inset = size / 8;
  ctx.save();
  ctx.translate(width - inset - size, inset);
  ctx.scale(size / 64, size / 64);
  ctx.drawImage(dial, 0, 0);
  ctx.translate(32, 34);
  ctx.rotate(NORTH_ANGLE[north]);
  ctx.drawImage(pointer, -32, -34);
  ctx.restore();
}
