import { worldPoint } from './position.ts';
import type { WorldRegion } from './regions.ts';
import { drawDirectionName } from '../directions/appearance.ts';

/**
 * ワールド上の地域ポイントと名称を描く。
 * @param ctx 描画先
 * @param regions 地域ポイント
 * @param names 地域名称
 * @param scale 基準セルの画素数
 * @param ox 横原点
 * @param oy 縦原点
 * @param selected 選択中のID
 * @param validation 地域の検証状態（省略時は通常表示）
 * @param nameOpacity 地域名の不透明度
 * @returns なし
 */
export function drawRegionPoints(
  ctx: CanvasRenderingContext2D,
  regions: readonly WorldRegion[],
  names: ReadonlyMap<string, { name: string } | null>,
  scale: number,
  ox: number,
  oy: number,
  selected: string | null,
  validation?: ReadonlyMap<string, { status: string }>,
  nameOpacity = 1,
): void {
  const transform = ctx.getTransform();
  const width = ctx.canvas.width / Math.abs(transform.a || 1);
  const height = ctx.canvas.height / Math.abs(transform.d || 1);
  for (const region of regions) {
    const p = worldPoint(region.position);
    const x = ox + p.x * scale;
    const y = oy + p.y * scale;
    const name = region.name ?? names.get(region.id)?.name;
    if (name && nameOpacity > 0) {
      drawDirectionName(
        ctx,
        { ...region, name, warning: false, showLabel: region.showLabel ?? true },
        scale,
        x,
        y,
        nameOpacity,
      );
    }
    if (
      x < -12 ||
      y < -12 ||
      x > width + 12 ||
      y > height + 12 ||
      validation?.get(region.id)?.status === 'checking' ||
      validation?.get(region.id)?.status === 'error'
    ) {
      continue;
    }
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#285e9a';
    ctx.fill();
    ctx.lineWidth = selected === region.id ? 3 : 2;
    ctx.strokeStyle = selected === region.id ? '#31a565' : '#ffffff';
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
