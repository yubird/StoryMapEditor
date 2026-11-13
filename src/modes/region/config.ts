/** 地域マップモードの定数・換算定義。 */

/** 地域マップの基準セル寸法（m）。 */
export const MAP_CELL_METERS = 8;
/** 地域マップの基準行列数の下限。 */
export const MAP_MIN_SIZE = 16;
/** 地域マップの基準行列数の上限。間取りの上限とは独立。 */
export const MAP_MAX_SIZE = 2048;
/** 新規地域マップの基準行列数。 */
export const MAP_INITIAL_SIZE = 128;

/** 地域マップモードの仕様定義まとめ。 */
export const REGION_MODE_CONFIG = {
  cellMeters: MAP_CELL_METERS,
  minSize: MAP_MIN_SIZE,
  maxSize: MAP_MAX_SIZE,
  initialSize: MAP_INITIAL_SIZE,
} as const;
