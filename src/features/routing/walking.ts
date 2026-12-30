/**
 * @file セル数から実距離と徒歩の所要時間を求める。
 * @see [ワールド・地域のルート設定と探索](../../../docs/specs/L5/editor.route-search.md)
 */
import { walking } from './travel-mode.ts';

/**
 * 指定のセル距離を図面の実寸に直す。
 * @param cells セル中心間の行程
 * @param scale 地図の縮尺
 * @returns 距離（m）
 */
export function routeMeters(cells: number, scale: { cellMeters: number; division: number }): number {
  return (cells * scale.cellMeters) / scale.division;
}

/**
 * アプリが仮定する一定速度ごとの徒歩時間を求める。
 * @param meters 地図上の行程距離
 * @returns 分単位に切り上げた参考値
 */
export function walkingEstimates(meters: number) {
  return (['ゆっくり目', '普通', '早足'] as const).map(
    /**
     * 一つの仮定速度を適用する。
     * @param name 名称
     * @param i 速度段階
     * @returns 速さと時間
     */
    (name, i) => {
      const speedKmh = walking.speeds[i];
      return { name, speedKmh, minutes: Math.max(1, Math.ceil(meters / ((speedKmh * 1000) / 60) - 1e-9)) };
    },
  );
}
