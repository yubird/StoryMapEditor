import type { Landscape } from '../brush/environment.ts';
import type { Floorplan } from './model.ts';

/**
 * 地形・線路・駅の共通処理に間取りのデータを渡す。配列・辞書は共有参照。
 * @param plan 間取り
 * @returns 共通描画・編集面
 */
export function landscape(plan: Floorplan): Landscape {
  return {
    cols: plan.cols,
    rows: plan.rows,
    division: plan.division,
    paint: plan.paint,
    tracks: plan.tracks,
    trackLines: plan.trackLines,
    facilities: plan.stations,
  };
}
