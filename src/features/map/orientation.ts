import type { Edge } from '../../models/map.ts';

export const NORTH_DIRECTIONS: Record<Edge, { name: string; arrow: string }> = {
  top: { name: '上', arrow: '↑' },
  right: { name: '右', arrow: '→' },
  bottom: { name: '下', arrow: '↓' },
  left: { name: '左', arrow: '←' },
};

/** PNGの余白に北方向を描く。@param ctx 描画先 @param north 北方向 @param x 表示位置X @param y 表示位置Y @returns なし */
export function drawNorth(ctx: CanvasRenderingContext2D, north: Edge, x: number, y: number): void {
  ctx.save(); ctx.font = '600 16px system-ui, sans-serif'; ctx.fillStyle = '#374132'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(`北 ${NORTH_DIRECTIONS[north].arrow}`, x, y); ctx.restore();
}
