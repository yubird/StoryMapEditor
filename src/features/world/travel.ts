/**
 * @file ワールドの移動速度と距離から所要時間を求める。
 * @see [ワールドと地域の操作](../../../docs/specs/L5/editor.world.md)
 */
import { walking } from '../routing/travel-mode.ts';
/** ワールド作成時に示す移動手段と参考速度（km/h）。 */
export const WORLD_TRAVEL = [
  { name: walking.name, speed: walking.speeds[1] },
  { name: '騎乗', speed: 10 },
  { name: '船', speed: 8 },
  { name: '自動車', speed: 40 },
] as const;

/**
 * セルの移動時間を分単位から読みやすい表記へ変換する。
 * @param kilometers セルの距離
 * @param speed 時速
 * @returns 所要時間
 */
export function travelTime(kilometers: number, speed: number): string {
  const minutes = (kilometers / speed) * 60;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return `${hours ? `${hours}時間` : ''}${remainder ? `${Number(remainder.toFixed(1))}分` : ''}`;
}
