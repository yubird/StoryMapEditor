import { worldPoint } from './position.ts';
import type { PaletteColor } from '../palette/palette.ts';
import type { Cell } from '../../models/map.ts';
import { landmarkAt, type WorldLandmark } from './landmarks.ts';
import { drawDirectionName } from '../directions/appearance.ts';

const flag = { left: -4, right: 6, height: 7, stroke: 4 };

/**
 * ワールド上の旗か、旗を置いたセルから目印を取得する。
 * @param landmarks 目印
 * @param at クリック位置の基準セル座標
 * @param scale 基準セル画素
 * @returns 最も近い目印
 */
export function hitLandmark(landmarks: readonly WorldLandmark[], at: Cell, scale: number): WorldLandmark | undefined {
  let hit: WorldLandmark | undefined;
  let nearest = Infinity;
  const pad = flag.stroke / 2;
  for (const item of landmarks) {
    const p = worldPoint(item.position);
    const x = (at.x - p.x) * scale;
    const y = (at.y - p.y) * scale;
    if (x < flag.left - pad || x > flag.right + pad || Math.abs(y) > flag.height + pad) {
      continue;
    }
    const distance = x * x + y * y;
    if (distance <= nearest) {
      hit = item;
      nearest = distance;
    }
  }
  return hit ?? landmarkAt(landmarks, at);
}
/**
 * 目印を旗形の記号と名称で描く。
 * @param ctx 描画先
 * @param landmarks 目印
 * @param palette ワールド用パレット
 * @param scale 基準セル画素
 * @param ox 横原点
 * @param oy 縦原点
 * @param selected 選択中のID
 * @param nameOpacity 目印名の不透明度
 * @returns なし
 */
export function drawLandmarks(
  ctx: CanvasRenderingContext2D,
  landmarks: readonly WorldLandmark[],
  palette: readonly PaletteColor[],
  scale: number,
  ox: number,
  oy: number,
  selected: string | null,
  nameOpacity = 1,
): void {
  const transform = ctx.getTransform();
  const width = ctx.canvas.width / Math.abs(transform.a || 1);
  const height = ctx.canvas.height / Math.abs(transform.d || 1);
  for (const item of landmarks) {
    const p = worldPoint(item.position);
    const x = ox + p.x * scale;
    const y = oy + p.y * scale;
    if (nameOpacity > 0) {
      drawDirectionName(ctx, { ...item, warning: false, showLabel: item.showLabel ?? true }, scale, x, y, nameOpacity);
    }
    if (x < -12 || y < -12 || x > width + 12 || y > height + 12) {
      continue;
    }
    const color =
      palette.find(
        /**
         * 色IDを解決する。
         * @param entry 色
         * @returns 一致するか
         */
        entry => entry.id === item.paletteId,
      )?.color ?? palette[0].color;
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = '#fffef9';
    ctx.lineWidth = flag.stroke;
    ctx.beginPath();
    ctx.moveTo(flag.left, flag.height);
    ctx.lineTo(flag.left, -flag.height);
    ctx.lineTo(flag.right, -4);
    ctx.lineTo(flag.left, 0);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#344236';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (item.id === selected) {
      ctx.strokeStyle = '#26734c';
      ctx.lineWidth = 2;
      ctx.strokeRect(-9, -11, 20, 22);
    }
    ctx.restore();
  }
}
