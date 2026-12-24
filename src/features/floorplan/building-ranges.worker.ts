import { receivedDrawing } from '../../models/tile-layer.ts';
import { calculateBuildingRanges, type RangeRequest } from './building-ranges.ts';

/**
 * 一つの間取りの未計算分を処理する。
 * @param event 判定要求
 * @returns なし
 */
self.onmessage = (event: MessageEvent<RangeRequest>): void => {
  self.postMessage(calculateBuildingRanges(receivedDrawing(event.data)));
};
