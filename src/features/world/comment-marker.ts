import { matchesWorldPoint, worldPoint } from './position.ts';
import type { Cell } from '../../models/map.ts';
import type { WorkComment } from '../comments/model.ts';
import type { WorldState } from './editing.ts';
import { landmarkAt } from './landmarks.ts';
import { regionAt } from './regions.ts';

/**
 * 地域ポイントや目印と重なるコメントを隣に描くための位置を返す。
 * @param state ワールド
 * @param scale 基準セルの画素幅
 * @param comment コメント
 * @returns 表示用の基準セル座標
 */
export function worldCommentMarker(
  state: Pick<WorldState, 'regions' | 'landmarks'> & { info: { cols: number; rows: number } },
  scale: number,
  comment: Pick<WorkComment, 'position'>,
): Cell {
  const point = worldPoint(comment.position);
  // 共通のコメント描画・判定は指定位置に半セルを加えて中心を求める。
  const at = { x: point.x - 0.5, y: point.y - 0.5 };
  const region = regionAt(state.regions, point);
  const landmark = landmarkAt(state.landmarks, point);
  if (
    !(region && matchesWorldPoint(region.position, point)) &&
    !(landmark && matchesWorldPoint(landmark.position, point))
  ) {
    return at;
  }
  const offset = 13 / scale;
  return {
    x: at.x + (at.x < state.info.cols / 2 ? offset : -offset),
    y: at.y + (at.y < state.info.rows / 2 ? offset : -offset),
  };
}
