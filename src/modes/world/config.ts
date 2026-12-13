/** ワールドモードの定数・換算定義。 */

/** ワールドの最小セル数。 */
export const WORLD_MIN = 64;
/** 通常ワールドの最大セル数。 */
export const WORLD_STANDARD_MAX = 2048;
/** 広域ワールド許可時の最大セル数。 */
export const WORLD_MAX = 4096;
/** 新規ワールドの初期セル数。 */
export const WORLD_INITIAL_SIZE = 256;
/** ワールドで選択できる1セルの縮尺（km）。 */
export const WORLD_SCALES = [1, 2, 4, 8, 16] as const;

/** ワールドモードの仕様定義まとめ。 */
export const WORLD_MODE_CONFIG = {
  minSize: WORLD_MIN,
  standardMaxSize: WORLD_STANDARD_MAX,
  maxSize: WORLD_MAX,
  initialSize: WORLD_INITIAL_SIZE,
  scalesKm: WORLD_SCALES,
} as const;
