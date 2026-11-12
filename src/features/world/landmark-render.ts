import type { PaletteColor } from '../palette/palette.ts';
import type { WorldLandmark } from './landmarks.ts';
import { drawDirectionName } from '../directions/appearance.ts';
/** 目印を旗形の記号と名称で描く。@param ctx 描画先 @param landmarks 目印 @param palette ワールド用パレット @param scale 基準セル画素 @param ox 横原点 @param oy 縦原点 @param selected 選択中のID @returns なし */
export function drawLandmarks(ctx: CanvasRenderingContext2D, landmarks: readonly WorldLandmark[], palette: readonly PaletteColor[], scale: number, ox: number, oy: number, selected: string | null): void {
  const transform = ctx.getTransform(), width = ctx.canvas.width / Math.abs(transform.a || 1), height = ctx.canvas.height / Math.abs(transform.d || 1);
  for (const item of landmarks) {
    const x = ox + (item.position.X + .5) * scale, y = oy + (item.position.Y + .5) * scale;
    drawDirectionName(ctx, { ...item, warning: false, showLabel: true }, scale, x, y);
    if (x < -12 || y < -12 || x > width + 12 || y > height + 12) continue;
    const color = palette.find(/** 色IDを解決する。@param entry 色 @returns 一致するか */ entry => entry.id === item.paletteId)?.color ?? palette[0].color;
    ctx.save(); ctx.translate(x, y); ctx.strokeStyle = '#fffef9'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-4, 7); ctx.lineTo(-4, -7); ctx.lineTo(6, -4); ctx.lineTo(-4, 0); ctx.stroke(); ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = '#344236'; ctx.lineWidth = 1.5; ctx.stroke();
    if (item.id === selected) { ctx.strokeStyle = '#26734c'; ctx.lineWidth = 2; ctx.strokeRect(-9, -11, 20, 22); }
    ctx.restore();
  }
}
