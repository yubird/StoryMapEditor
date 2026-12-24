import { shapeBounds } from '../placed-assets/shape-bounds.ts';
import type { Facility, MapDocument } from '../../models/map.ts';
import { SITE_LIMIT_MESSAGE, SITE_MAX_METERS } from '../../modes/floorplan/config.ts';

export { SITE_LIMIT_MESSAGE, SITE_MAX_METERS };
/**
 * 施設の外接範囲が間取りへの引き継ぎ上限を超えるか調べる。
 * @param doc 地域の縮尺
 * @param facility 対象施設
 * @returns 超過していればtrue
 */
export function exceedsSiteLimit(doc: Pick<MapDocument, 'cellMeters' | 'division'>, facility: Facility): boolean {
  const area = shapeBounds(facility.cells);
  const meters = doc.cellMeters / doc.division;
  return area.width * meters > SITE_MAX_METERS || area.height * meters > SITE_MAX_METERS;
}
/**
 * 編集で初めて超過状態になった施設があるか調べる。
 * @param before 編集前
 * @param after 編集後
 * @returns 新規超過があればtrue
 */
export function newlyExceedsSiteLimit(before: MapDocument, after: MapDocument): boolean {
  const previous = new Map<string, Facility>();
  for (const facility of before.facilities) {
    previous.set(facility.id, facility);
  }
  for (const facility of after.facilities) {
    const old = previous.get(facility.id);
    if (exceedsSiteLimit(after, facility) && (!old || !exceedsSiteLimit(before, old))) {
      return true;
    }
  }
  return false;
}
