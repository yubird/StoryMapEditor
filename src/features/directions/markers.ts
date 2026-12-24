import { CANVAS_METRICS, directionMetrics, gridPixels } from '../canvas/metrics.ts';
import { shapeAt } from '../canvas/shape-index.ts';
import type { Cell, CellKey, DirectionMarker, MapDocument } from '../../models/map.ts';
import { cell, key, point, position } from '../../utils/grid.ts';

/** 通常倍率の丸と輪郭を含む設置半径（基準セル単位）。 */
export const DIRECTION_PLACEMENT_RADIUS = CANVAS_METRICS.direction.placementRadiusBasePx / CANVAS_METRICS.baseCellPx;

/**
 * 丸の表示範囲が重なる分割セルを左右対称に求める。
 * @param at マーカー中心
 * @param division 分割数
 * @returns 円が重なるセル
 */
export function directionFootprint(at: Cell, division: number): CellKey[] {
  const radius = DIRECTION_PLACEMENT_RADIUS * division;
  const cells: CellKey[] = [];
  for (let y = Math.floor(at.y - radius); y <= Math.floor(at.y + radius); y++) {
    for (let x = Math.floor(at.x - radius); x <= Math.floor(at.x + radius); x++) {
      const dx = Math.max(x - at.x, 0, at.x - x - 1);
      const dy = Math.max(y - at.y, 0, at.y - y - 1);
      if (dx * dx + dy * dy < radius * radius) {
        cells.push(key(x, y));
      }
    }
  }
  return cells;
}
/**
 * 行き先が属する分割セルを返す。
 * @param marker 行き先
 * @param division 分割数
 * @returns 下地セル
 */
export function directionCell(marker: DirectionMarker, division: number): CellKey {
  const at = position(marker.position, division);
  return key(Math.floor(at.x), Math.floor(at.y));
}
/**
 * 丸が施設に覆われていない有効な塗りに一部でも重なるか返す。
 * @param doc 地域マップ
 * @param at マーカー中心
 * @returns 設置可能か
 */
export function canPlaceDirection(doc: MapDocument, at: Cell): boolean {
  if (!Number.isFinite(at.x) || !Number.isFinite(at.y)) {
    return false;
  }
  if (at.x < 0 || at.y < 0 || at.x >= doc.cols * doc.division || at.y >= doc.rows * doc.division) {
    return false;
  }
  for (const value of directionFootprint(at, doc.division)) {
    const candidate = cell(value);
    const { x, y } = candidate;
    const paint = doc.paint[value];
    if (
      x >= 0 &&
      y >= 0 &&
      x < doc.cols * doc.division &&
      y < doc.rows * doc.division &&
      paint &&
      paint !== 'water' &&
      !shapeAt(doc.facilities, candidate, doc.division)
    ) {
      return true;
    }
  }
  return false;
}
/**
 * 分割セルの半刻みで、中心・辺中央・交差点へ吸着する。
 * @param at 分割セル単位のポインタ位置
 * @returns 最も近い設置位置
 */
export function snapDirection(at: Cell): Cell {
  return { x: Math.round(at.x * 2) / 2, y: Math.round(at.y * 2) / 2 };
}
/**
 * 行き先を半刻みの位置へ置き、有効な移動先で警告を解除する。
 * @param doc 地域マップ
 * @param marker 行き先
 * @param at 移動先の小数位置
 * @returns 移動できたか
 */
export function moveDirection(doc: MapDocument, marker: DirectionMarker, at: Cell): boolean {
  const snapped = snapDirection(at);
  if (!canPlaceDirection(doc, snapped)) {
    return false;
  }
  marker.position = point(snapped.x, snapped.y, doc.division);
  marker.warning = false;
  return true;
}
/**
 * 丸が重なる下地が実際に変わった行き先へ警告を残す。
 * @param doc 行き先と分割数
 * @param at 変更セル
 * @returns なし
 */
export function markDirectionPaintChange(doc: Pick<MapDocument, 'directions' | 'division'>, at: CellKey): void {
  for (const marker of doc.directions) {
    if (directionFootprint(position(marker.position, doc.division), doc.division).includes(at)) {
      marker.warning = true;
    }
  }
}
/**
 * 後から施設を重ねた場合なども、行き先を消さず警告にする。
 * @param doc 地域マップ
 * @returns なし
 */
export function refreshDirectionWarnings(doc: MapDocument): void {
  for (const marker of doc.directions) {
    if (!canPlaceDirection(doc, position(marker.position, doc.division))) {
      marker.warning = true;
    }
  }
}
/**
 * 表示半径内の行き先を手前から探す。
 * @param doc 地域マップ
 * @param at 分割セル座標
 * @param scale 基準セル画素
 * @returns 行き先、なければ未定義
 */
export function directionAt(doc: MapDocument, at: Cell, scale: number): DirectionMarker | undefined {
  for (let i = doc.directions.length - 1; i >= 0; i--) {
    const marker = doc.directions[i];
    const p = position(marker.position, doc.division);
    if (Math.hypot(at.x - p.x, at.y - p.y) * gridPixels(scale, doc.division) <= directionMetrics(scale).hitRadiusPx) {
      return marker;
    }
  }
  return undefined;
}
