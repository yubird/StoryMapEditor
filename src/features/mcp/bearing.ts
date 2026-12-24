import type { Edge } from '../../models/map.ts';

/**
 * 図面上の差分を、指定された北に対する八方位へ直す。
 * @param dx 横差
 * @param dy 縦差
 * @param north 北方向
 * @returns 方位
 */
export function bearing(dx: number, dy: number, north: Edge): string {
  if (!dx && !dy) {
    return '同位置';
  }
  const turn = { top: 0, right: 2, bottom: 4, left: 6 }[north];
  return ['北', '北東', '東', '南東', '南', '南西', '西', '北西'][
    (Math.round((Math.atan2(dx, -dy) * 4) / Math.PI) - turn + 16) % 8
  ];
}
