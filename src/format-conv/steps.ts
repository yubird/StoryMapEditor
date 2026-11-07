import { convertFormat4To5 } from './format4.ts';
import type { ConversionStep } from './pipeline.ts';

/** 製品用の変換手順。次の形式を追加するときは直前の形式からの処理を登録する。 */
export const CONVERSION_STEPS: readonly ConversionStep[] = [
  { from: { formatVersion: 4, subsetVersion: 0 }, to: { formatVersion: 5, subsetVersion: 0 }, convert: convertFormat4To5 },
];
