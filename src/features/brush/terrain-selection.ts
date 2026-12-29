import type { Cell, CellKey, MapDocument, Paint } from '../../models/map.ts';
import { key } from '../../utils/grid.ts';
import { connectedPaint } from '../map/document.ts';
export interface TerrainSelection {
  kind: 'terrain';
  paint: Paint;
  cells: CellKey[];
}
/**
 * 変換対象の地形だけを同種・上下左右の連続範囲として選ぶ。
 * @param view 地形データ
 * @param at 分割セル
 * @returns 地形選択、道路や未塗りならnull
 */
export function selectTerrain(view: Pick<MapDocument, 'paint'>, at: Cell): TerrainSelection | null {
  const start = key(Math.floor(at.x), Math.floor(at.y));
  const paint = view.paint[start];
  return paint && ['water', 'earth', 'gravel', 'grass', 'forest', 'mountain', 'stone'].includes(paint)
    ? { kind: 'terrain', paint, cells: connectedPaint(view, start) }
    : null;
}
