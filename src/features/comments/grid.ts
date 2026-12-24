import type { MapDocument } from '../../models/map.ts';
/**
 * 図面の行列変更へコメント座標を追従させる。
 * @param doc 地域
 * @param planId 間取りID、省略は地域
 * @param axis 軸
 * @param start 変更開始基準セル
 * @param count 増減数
 * @returns なし
 */
export function shiftComments(
  doc: MapDocument,
  planId: string | undefined | null,
  axis: 'x' | 'y',
  start: number,
  count: number,
): void {
  const work = doc.workComments;
  if (!work || planId === null) {
    return;
  }
  const key = axis === 'x' ? 'X' : 'Y';
  for (const comment of work.data.comments) {
    if (
      comment.regionId === work.regionId &&
      (planId
        ? comment.commentTarget === 'floorplan' && comment.floorplanId === planId
        : comment.commentTarget === 'region')
    ) {
      if (count < 0 && comment.position[key] >= start && comment.position[key] < start - count) {
        throw new Error('コメントがある行・列は削除できません。コメントを移動または削除してください。');
      }
      if (comment.position[key] >= (count < 0 ? start - count : start)) {
        comment.position[key] += count;
      }
    }
  }
}
