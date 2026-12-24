import type { Cell, Bounds } from '../../models/map.ts';

/**
 * 画像の辺と線分の交点をパラメータで求める。
 * @param start 始点
 * @param end 終点
 * @param frame PNG寸法
 * @returns 画像内区間と切断の有無
 */
export function clipSegment(start: Cell, end: Cell, frame: Pick<Bounds, 'width' | 'height'>) {
  let lo = 0;
  let hi = 1;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  for (const [origin, delta, max] of [
    [start.x, dx, frame.width],
    [start.y, dy, frame.height],
  ]) {
    if (!delta) {
      if (origin < 0 || origin > max) {
        return null;
      }
      continue;
    }
    const a = -origin / delta;
    const b = (max - origin) / delta;
    lo = Math.max(lo, Math.min(a, b));
    hi = Math.min(hi, Math.max(a, b));
    if (hi < lo) {
      return null;
    }
  }
  return {
    startPixel: { x: start.x + lo * dx, y: start.y + lo * dy },
    endPixel: { x: start.x + hi * dx, y: start.y + hi * dy },
    startClipped: lo > 0,
    endClipped: hi < 1,
  };
}
