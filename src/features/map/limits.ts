/**
 * @file 地域マップの基準セル寸法と行列数を定める。
 * @see [地域・間取りの基本編集](../../../docs/specs/L5/editor.floorplan-editing.md)
 */
/** 地域マップの基準セル寸法（m）。 */
export const MAP_CELL_METERS = 8;
/** 地域マップの基準行列数の下限。 */
export const MAP_MIN_SIZE = 16;
/** 地域マップの基準行列数の上限。間取りの上限とは独立。 */
export const MAP_MAX_SIZE = 2048;
/** 新規地域マップの基準行列数。 */
export const MAP_INITIAL_SIZE = 128;
