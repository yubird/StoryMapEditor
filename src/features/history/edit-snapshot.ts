import { cloneDrawing } from '../../models/tile-layer.ts';
import type { Facility, MapDocument } from '../../models/map.ts';

/**
 * 地域属性だけ複製し、地域編集では変更しない間取りを共有する。
 * @param facility 対象施設
 * @returns 地域編集前の施設
 */
export function regionFacilitySnapshot(facility: Facility): Facility {
  const { floorplan, ...region } = facility;
  const copy: Facility = structuredClone(region);
  if (floorplan) {
    copy.floorplan = floorplan;
  }
  return copy;
}
/**
 * 操作するモードだけ複製し、無関係な地域・間取りの走査を履歴から省く。操作中は対象モード以外を変更しないこと。
 * @param doc 文書
 * @param floorplanId 間取り編集中の施設ID、省略時は地域
 * @param targetId 地域の単一形状編集対象、省略時は地域全体
 * @returns 編集前のスナップショット
 */
export function editSnapshot(doc: MapDocument, floorplanId?: string, targetId?: string): MapDocument {
  const before = {
    ...doc,
    workComments: structuredClone(doc.workComments),
    directions: structuredClone(doc.directions),
  };
  if (floorplanId) {
    before.facilities = doc.facilities.slice();
    for (let i = 0; i < before.facilities.length; i++) {
      if (before.facilities[i].id === floorplanId) {
        before.facilities[i] = cloneDrawing(before.facilities[i]);
      }
    }
    before.objectNames = structuredClone(doc.objectNames);
    return before;
  }
  if (doc.lights) {
    before.lights = structuredClone(doc.lights);
  }
  if (doc.routes) {
    before.routes = structuredClone(doc.routes);
  }
  if (doc.tunnels) {
    before.tunnels = structuredClone(doc.tunnels);
  }
  before.trackLines = structuredClone(doc.trackLines ?? []);
  before.facilities = [];
  for (const item of doc.facilities) {
    before.facilities.push(!targetId || targetId === item.id ? regionFacilitySnapshot(item) : item);
  }
  before.labels = [];
  for (const item of doc.labels) {
    before.labels.push(!targetId || targetId === item.id ? cloneDrawing(item) : item);
  }
  if (!targetId) {
    before.paint = cloneDrawing(doc.paint);
    before.stairs = cloneDrawing(doc.stairs);
    before.tracks = structuredClone(doc.tracks);
  }
  return before;
}
