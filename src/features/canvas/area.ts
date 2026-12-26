/**
 * @file 選択範囲の面積と外接寸法を整形する。
 * @see [家具・景観・駅と光源](../../../docs/specs/L5/editor.placed-objects.md)
 */
import type { CellKey } from '../../models/map.ts';
import { shapeBounds, trimmedBounds } from '../placed-assets/shape-bounds.ts';

/**
 * 実際の占有セル数から敷地・名称範囲の面積を表示する。
 * @param count 占有分割セル数
 * @param division 基準セルの分割数
 * @param cellMeters 基準セル一辺のメートル
 * @param tsubo 坪数を併記するか
 * @returns 面積の表示文字列
 */
export function formatShapeArea(count: number, division: number, cellMeters: number, tsubo = false): string {
  const squareMeters = count * (cellMeters / division) ** 2;
  const note = tsubo
    ? `（約${((squareMeters * 121) / 400).toLocaleString('ja-JP', { maximumFractionDigits: 1 })}坪）`
    : '';
  return `面積 ${squareMeters.toLocaleString('ja-JP', { maximumFractionDigits: 4 })}㎡${note}`;
}

/**
 * 面積と外接長方形の横・縦寸法を表示する。
 * @param cells 占有分割セル集合
 * @param division 基準セルの分割数
 * @param cellMeters 基準セル一辺のメートル
 * @param tsubo 坪数を併記するか
 * @param trim 矩形の端の補正
 * @returns 面積と寸法の表示文字列
 */
export function formatShapeMeasurements(
  cells: CellKey[],
  division: number,
  cellMeters: number,
  tsubo = false,
  trim?: { right: number; bottom: number },
): string {
  const area = trim ? trimmedBounds(cells, { x: 0, y: 0 }, trim) : shapeBounds(cells);
  const unit = cellMeters / division;
  return `${formatShapeArea(trim ? area.width * area.height : cells.length, division, cellMeters, tsubo)}\n横 ${(area.width * unit).toLocaleString('ja-JP', { maximumFractionDigits: 4 })}m × 縦 ${(area.height * unit).toLocaleString('ja-JP', { maximumFractionDigits: 4 })}m（外接）`;
}
