import icon from '../../assets/tabler/brightness-up.svg?raw';
import type { Cell } from '../../models/map.ts';
import type { Mount } from './model.ts';

const paths = new Path2D();
// 同梱SVGのパスを画面と描画Workerの両方で使う。
for (const [, d] of icon.matchAll(/<path\b[^>]*\sd="([^"]+)"/g)) {
  paths.addPath(new Path2D(d));
}
const colors = { normal: '#ffda64', selected: '#42e7ff', valid: '#76eb9c', invalid: '#ff6671' };

/**
 * brightness-upの中心を設置面に合わせ、見えている床側にだけ描く。
 * @param ctx 描画先
 * @param origin 図面原点
 * @param step 分割セル画素数
 * @param mount 配置セル・吸着面・壁厚
 * @param state 表示状態
 * @returns なし
 */
export function drawLightMarker(
  ctx: CanvasRenderingContext2D,
  origin: Cell,
  step: number,
  mount: Mount,
  state: keyof typeof colors,
): void {
  const { cell, edges, insets } = mount;
  const x = origin.x + cell.x * step;
  const y = origin.y + cell.y * step;
  const left = edges.includes('left');
  const right = edges.includes('right');
  const top = edges.includes('top');
  const bottom = edges.includes('bottom');
  const x1 = x + (left ? (insets.left ?? 0) : 0) * step;
  const x2 = x + step - (right ? (insets.right ?? 0) : 0) * step;
  const y1 = y + (top ? (insets.top ?? 0) : 0) * step;
  const y2 = y + step - (bottom ? (insets.bottom ?? 0) : 0) * step;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x1, y1, x2 - x1, y2 - y1);
  ctx.clip();
  if (state === 'valid' || state === 'invalid') {
    ctx.fillStyle = colors[state] + '40';
    ctx.fillRect(x1, y1, x2 - x1, y2 - y1);
  }
  const center = edges.length && mount.capCenter ? mount.capCenter : { x: cell.x + 0.5, y: cell.y + 0.5 };
  ctx.translate(
    left ? x1 : right ? x2 : origin.x + center.x * step,
    top ? y1 : bottom ? y2 : origin.y + center.y * step,
  );
  ctx.scale(step / 24, step / 24);
  ctx.translate(-12, -12);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#263039';
  ctx.stroke(paths);
  ctx.lineWidth = 2;
  ctx.strokeStyle = colors[state];
  ctx.stroke(paths);
  ctx.restore();
}
