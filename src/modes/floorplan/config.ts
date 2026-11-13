/** 間取りモードの定数・換算定義。 */

/** 間取りの基準セル寸法（m）。 */
export const PLAN_CELL_METERS = 1 as const;
/** 引き継がない間取りの初期基準行列数。 */
export const PLAN_INITIAL_SIZE = 16;
/** 最小の2m敷地と四辺1m余白を保持できる基準行列数の下限。 */
export const PLAN_MIN_SIZE = 4;
/** 間取りの基準行列数の上限。 */
export const PLAN_MAX_SIZE = 256;
/** 引き継いだ敷地の四辺に確保する余白（1m基準セル）。道路もこの中へ描く。 */
export const PLAN_SITE_MARGIN = 1;
/** 四辺の余白を除いた、引き継げる敷地の外接寸法の上限（m）。 */
export const SITE_MAX_METERS = PLAN_MAX_SIZE - PLAN_SITE_MARGIN * 2;
/** 超過時の通知・ホバー・作成画面で共通に表示する説明。 */
export const SITE_LIMIT_MESSAGE = `施設の幅または高さが${SITE_MAX_METERS}mを超えたため、この形状を間取りへ引き継げません。マップ上の編集は続けられます。`;

/** 間取りモードの仕様定義まとめ。 */
export const FLOORPLAN_MODE_CONFIG = {
  cellMeters: PLAN_CELL_METERS,
  initialSize: PLAN_INITIAL_SIZE,
  minSize: PLAN_MIN_SIZE,
  maxSize: PLAN_MAX_SIZE,
  siteMargin: PLAN_SITE_MARGIN,
  siteMaxMeters: SITE_MAX_METERS,
} as const;
