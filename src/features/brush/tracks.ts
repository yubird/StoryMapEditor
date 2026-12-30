/**
 * @file 線路の有無にかかわらず道セルの通行可否を判定する。
 * @see [線路編集](../../../docs/specs/L5/editor.track-lines.md)
 */
import type { CellKey, MapDocument } from '../../models/map.ts';

/**
 * 道セルの通行可否を返す。線路は道を分断しない。
 * @param doc マップ
 * @param value セル
 * @returns 道として通行可能ならtrue
 */
export function roadPassable(doc: Pick<MapDocument, 'paint'>, value: CellKey): boolean {
  return doc.paint[value] === 'road' || doc.paint[value] === 'street';
}
