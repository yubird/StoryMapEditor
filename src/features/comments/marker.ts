import type { Cell } from '../../models/map.ts';
import type { WorkComment } from './model.ts';

const radius = 7;
const strokeWidth = 2;

/**
 * コメントのマーカーを分割セルの中央へ描く。
 * @param ctx 描画先
 * @param at コメントの分割セル
 * @param step 分割セルの画素幅
 * @param origin 図面の原点
 * @param selected 選択中か
 * @returns なし
 */
export function drawCommentMarker(
  ctx: CanvasRenderingContext2D,
  at: Cell,
  step: number,
  origin: Cell,
  selected: boolean,
): void {
  ctx.fillStyle = selected ? '#d95225' : '#f3bc36';
  ctx.strokeStyle = '#46361c';
  ctx.lineWidth = strokeWidth;
  ctx.beginPath();
  ctx.arc(origin.x + (at.x + 0.5) * step, origin.y + (at.y + 0.5) * step, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

/**
 * マーカーをクリック位置から探す。
 * @param comments 現在の図面のコメント
 * @param at ポインタの分割セル座標
 * @param step 分割セルの画素幅
 * @param markerAt マーカーを表示するセルの位置を求める処理
 * @param includeCell 円の外でも割り当てられたセルを選べるか
 * @returns 最も近いマーカーまたは同じセルのコメント
 */
export function hitCommentMarker(
  comments: readonly WorkComment[],
  at: Cell,
  step: number,
  markerAt: (comment: WorkComment) => Cell,
  includeCell = true,
): WorkComment | undefined {
  let hit: WorkComment | undefined;
  let sameCell: WorkComment | undefined;
  let nearest = ((radius + strokeWidth / 2) / step) ** 2;
  const x = Math.floor(at.x);
  const y = Math.floor(at.y);
  for (const comment of comments) {
    const p = markerAt(comment);
    if (includeCell && p.x === x && p.y === y) {
      sameCell ??= comment;
    }
    const distance = (p.x + 0.5 - at.x) ** 2 + (p.y + 0.5 - at.y) ** 2;
    if (distance <= nearest) {
      hit = comment;
      nearest = distance;
    }
  }
  return hit ?? sameCell;
}
