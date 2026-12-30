/**
 * @file 地域の地形を塗り替え、下地に応じて階段を配置・除去する。
 * @see [地形の編集](../../../docs/specs/L5/editor.terrain.md)
 */
import { tileLayer } from '../../models/tile-layer.ts';
import { markDirectionPaintChange } from '../directions/markers.ts';
import { invalidateMapCell, invalidateMapPixel } from '../canvas/map-blocks.ts';
import type { CellKey, MapDocument, Paint, StairDirection } from '../../models/map.ts';

/**
 * 階段の下地に使える地形か判定する。
 * @param paint 地形
 * @returns 街道・その他の道・石垣なら真
 */
export function supportsStairs(paint: Paint | undefined): boolean {
  return paint === 'road' || paint === 'street' || paint === 'stone';
}
/**
 * 対応する下地の分割セルに階段を重ねる。
 * @param doc 地図
 * @param at 分割セル
 * @param direction 階段の向き
 * @returns なし
 */
export function paintStairs(doc: Pick<MapDocument, 'paint' | 'stairs'>, at: CellKey, direction: StairDirection): void {
  if (supportsStairs(doc.paint[at])) {
    doc.stairs[at] = direction;
    invalidateMapCell(doc, at);
  }
}
/**
 * 地形を塗り替え、下地が無くなる階段を除去する。
 * @param doc 地図
 * @param at 分割セル
 * @param paint 地形、未指定なら消去
 * @returns なし
 */
export function paintTerrain(
  doc: Pick<MapDocument, 'paint'> & Partial<Pick<MapDocument, 'stairs' | 'directions' | 'division'>>,
  at: CellKey,
  paint?: Paint,
): void {
  const terrain = tileLayer(doc.paint);
  if (terrain) {
    const split = at.indexOf(',');
    paintTerrainAt(doc, Number(at.slice(0, split)), Number(at.slice(split + 1)), paint);
    return;
  }
  if (doc.paint[at] !== paint && doc.directions && doc.division) {
    markDirectionPaintChange({ directions: doc.directions, division: doc.division }, at);
  }
  if (paint) {
    doc.paint[at] = paint;
  } else {
    delete doc.paint[at];
  }
  if (!supportsStairs(paint) && doc.stairs) {
    delete doc.stairs[at];
  }
  invalidateMapCell(doc, at);
}

/**
 * ブラシの数値座標を維持し、行き先の警告と段差の解除を同じセルに反映する。
 * @param doc 地図
 * @param x 列
 * @param y 行
 * @param paint 地形、消去時は未指定
 * @returns なし
 */
export function paintTerrainAt(doc: Parameters<typeof paintTerrain>[0], x: number, y: number, paint?: Paint): void {
  const terrain = tileLayer(doc.paint);
  if (!terrain) {
    return paintTerrain(doc, `${x},${y}`, paint);
  }
  if (doc.directions?.length && doc.division && terrain.get(x, y) !== paint) {
    markDirectionPaintChange({ directions: doc.directions, division: doc.division }, `${x},${y}`);
  }
  terrain.set(x, y, paint);
  if (!supportsStairs(paint) && doc.stairs) {
    const stairs = tileLayer(doc.stairs);
    if (stairs) {
      stairs.set(x, y);
    } else {
      delete doc.stairs[`${x},${y}`];
    }
  }
  invalidateMapPixel(doc, x, y);
}
