import { CANVAS_METRICS } from '../canvas/metrics.ts';
/** 新規作成時の文字サイズ。モード別に独立して変更でき、保存済みのサイズは上書きしない。 */
export const DEFAULT_FONT_SIZE = { map: 20, floorplan: 16 } as const;
/** 名称に対する補足文字のサイズ比。 */
export const SUBTITLE_SCALE = CANVAS_METRICS.text.subtitleRatio;

/** 入力と保存データで許可する文字サイズの下限。 */
export const MIN_FONT_SIZE = { map: 8, floorplan: 4 } as const;
