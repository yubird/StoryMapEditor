/**
 * @file 配置済みの家具名を集約し、名称候補の履歴を整える。
 * @see [家具の配置](../../../docs/specs/L5/editor.placed-objects.md)
 */
import type { MapDocument } from '../../models/map.ts';
import { allFloors } from '../floorplan/floors.ts';
/**
 * 現在置かれている家具の名称だけを重複なく取得する。既存の表示順は維持する。
 * @param doc 対象マップ
 * @returns 使用中の家具名
 */
export function furnitureNames(doc: MapDocument): string[] {
  const used = new Set<string>();
  let unloaded = false;
  for (const facility of doc.facilities) {
    if (facility.floorplan) {
      for (const floor of allFloors(facility.floorplan)) {
        for (const item of floor.objects) {
          if (item.kind === 'furniture') {
            used.add(item.name);
          }
        }
      }
    } else if (facility.floorplanId) {
      if (facility.floorplanFurnitureNames) {
        for (const name of facility.floorplanFurnitureNames) {
          used.add(name);
        }
      } else {
        unloaded = true;
      }
    }
  }
  const names = new Set<string>();
  for (const name of doc.objectNames.furniture) {
    if (unloaded || used.has(name)) {
      names.add(name);
    }
  }
  for (const name of used) {
    names.add(name);
  }
  return [...names];
}
/**
 * 家具名履歴を現在の配置内容に合わせる。共有される編集前スナップショットは変更しない。
 * @param doc 対象マップ
 * @returns なし
 */
export function normalizeFurnitureNames(doc: MapDocument): void {
  doc.objectNames = { ...doc.objectNames, furniture: furnitureNames(doc) };
}
