/**
 * @file ワールドの行列数と縮尺の選択肢を定める。
 * @see [ワールドの編集](../../../docs/specs/L5/editor.world.md)
 */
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
