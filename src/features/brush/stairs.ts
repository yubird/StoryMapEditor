import { markDirectionPaintChange } from '../directions/markers.ts';
import { invalidateMapCell } from '../canvas/map-blocks.ts';
import type { CellKey, MapDocument, Paint, StairDirection } from '../../models/map.ts';

/** 階段の下地に使える地形か判定する。@param paint 地形 @returns 街道・その他の道・石垣なら真 */
export function supportsStairs(paint: Paint | undefined): boolean {
  return paint === 'road' || paint === 'street' || paint === 'stone';
}
/** 対応する下地の分割セルに階段を重ねる。@param doc 地図 @param at 分割セル @param direction 階段の向き @returns なし */
export function paintStairs(doc: Pick<MapDocument, 'paint' | 'stairs'>, at: CellKey, direction: StairDirection): void {
  if (supportsStairs(doc.paint[at])) { doc.stairs[at] = direction; invalidateMapCell(doc, at); }
}
/** 地形を塗り替え、下地が無くなる階段を除去する。@param doc 地図 @param at 分割セル @param paint 地形、未指定なら消去 @returns なし */
export function paintTerrain(doc: Pick<MapDocument, 'paint'> & Partial<Pick<MapDocument, 'stairs' | 'directions' | 'division'>>, at: CellKey, paint?: Paint): void {
  if (doc.paint[at] !== paint && doc.directions && doc.division) markDirectionPaintChange({ directions: doc.directions, division: doc.division }, at);
  if (paint) doc.paint[at] = paint; else delete doc.paint[at];
  if (!supportsStairs(paint) && doc.stairs) delete doc.stairs[at];
  invalidateMapCell(doc, at);
}
