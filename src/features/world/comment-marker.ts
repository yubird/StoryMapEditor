import type { Cell } from '../../models/map.ts';
import type { WorkComment } from '../comments/model.ts';
import type { WorldState } from './editing.ts';
import { landmarkAt } from './landmarks.ts';
import { regionAt } from './regions.ts';

/** 地域ポイントや目印と重なるコメントを隣に描くための位置を返す。@param state ワールド @param scale 基準セルの画素幅 @param comment コメント @returns 表示用の基準セル座標 */
export function worldCommentMarker(state: WorldState, scale: number, comment: WorkComment): Cell {
  const at = { x: comment.position.X, y: comment.position.Y };
  if (!regionAt(state.regions, at) && !landmarkAt(state.landmarks, at)) return at;
  const offset = 13 / scale;
  return {
    x: at.x + (at.x < state.info.cols / 2 ? offset : -offset),
    y: at.y + (at.y < state.info.rows / 2 ? offset : -offset),
  };
}
