/**
 * @file 名称範囲の形状と名前を使って施設を作成する。
 * @see [設置物](../../../docs/specs/L5/editor.placements.md)
 */
import type { CellKey, Facility, MapDocument } from '../../models/map.ts';
import { bounds, cell, key, point } from '../../utils/grid.ts';
import { placementError } from './facility-placement.ts';

/**
 * 名称範囲の形状・文字・色を保って、出入り口のない未登場施設へ置き換える。
 * @param doc 地域マップ
 * @param id 名称範囲ID
 * @returns 変換した施設
 */
export function convertNameRangeToFacility(doc: MapDocument, id: string): Facility {
  const index = doc.labels.findIndex(
    /**
     * 対象範囲を探す。
     * @param item 名称範囲
     * @returns IDが一致するか
     */
    item => item.id === id,
  );
  if (index < 0) {
    throw new Error('変換する名称範囲がありません。');
  }
  const source = doc.labels[index];
  const area = bounds(source.cells);
  const cells: CellKey[] = [];
  for (const value of source.cells) {
    const at = cell(value);
    cells.push(key(at.x - area.x, at.y - area.y));
  }
  const facility: Facility = {
    id: crypto.randomUUID(),
    kind: 'facility',
    name: source.name,
    subtitle: source.subtitle,
    writing: source.writing,
    origin: point(area.x, area.y, doc.division),
    cells,
    label: { ...source.label },
    fontSize: source.fontSize,
    paletteId: source.paletteId,
    fillColor: source.fillColor,
    appeared: false,
    entrances: [],
  };
  const issue = placementError(doc, facility);
  if (issue) {
    throw new Error(issue);
  }
  doc.facilities.push(facility);
  doc.labels.splice(index, 1);
  return facility;
}
