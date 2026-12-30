/**
 * @file 線路のポイントを消去し、道セルの通行可否を判定する。
 * @see [線路編集](../../../docs/specs/L5/editor.track-lines.md)
 */
import type { CellKey, MapDocument } from '../../models/map.ts';
import { invalidateMapCell } from '../canvas/map-blocks.ts';

/**
 * 線種と線路を残し、ポイント属性だけを消す。
 * @param doc 線路を持つ編集面
 * @param at 対象セル
 * @returns なし
 */
export function eraseTrackPoint(doc: Pick<MapDocument, 'tracks'>, at: CellKey): void {
  const track = doc.tracks[at];
  if (!track?.point) {
    return;
  }
  delete track.point;
  invalidateMapCell(doc, at);
}

/**
 * 道セルの通行可否を返す。線路は道を分断しない。
 * @param doc マップ
 * @param value セル
 * @returns 道として通行可能ならtrue
 */
export function roadPassable(doc: Pick<MapDocument, 'paint' | 'tracks'>, value: CellKey): boolean {
  return doc.paint[value] === 'road' || doc.paint[value] === 'street';
}
