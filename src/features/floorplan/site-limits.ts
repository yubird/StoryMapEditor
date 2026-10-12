import { shapeBounds } from '../placed-assets/shape-bounds.ts';
import type { Facility, MapDocument } from '../../models/map.ts';
import { PLAN_MAX_SIZE, PLAN_SITE_MARGIN } from './limits.ts';

/** 四辺の余白を除いた、引き継げる敷地の外接寸法の上限（m）。 */
export const SITE_MAX_METERS = PLAN_MAX_SIZE - PLAN_SITE_MARGIN * 2;
/** 超過時の通知・ホバー・作成画面で共通に表示する説明。 */
export const SITE_LIMIT_MESSAGE = `施設の幅または高さが${SITE_MAX_METERS}mを超えたため、この形状を間取りへ引き継げません。マップ上の編集は続けられます。`;
/** 施設の外接範囲が間取りへの引き継ぎ上限を超えるか調べる。@param doc 地域の縮尺 @param facility 対象施設 @returns 超過していればtrue */
export function exceedsSiteLimit(doc: Pick<MapDocument, 'cellMeters' | 'division'>, facility: Facility): boolean {
  const area = shapeBounds(facility.cells), meters = doc.cellMeters / doc.division;
  return area.width * meters > SITE_MAX_METERS || area.height * meters > SITE_MAX_METERS;
}
/** 編集で初めて超過状態になった施設があるか調べる。@param before 編集前 @param after 編集後 @returns 新規超過があればtrue */
export function newlyExceedsSiteLimit(before: MapDocument, after: MapDocument): boolean {
  const previous = new Map<string, Facility>();
  for (const facility of before.facilities) previous.set(facility.id, facility);
  for (const facility of after.facilities) {
    const old = previous.get(facility.id);
    if (exceedsSiteLimit(after, facility) && (!old || !exceedsSiteLimit(before, old))) return true;
  }
  return false;
}
