import type { MapDocument } from '../../models/map.ts';
import { allFloors } from '../floorplan/floors.ts';
import { applyPalette, type ColoredItem } from './palette.ts';

export type PaletteReferenceChange = {
  regionId: string;
  facilityId?: string;
  key: string;
  before: string;
  after: string;
};

/**
 * 階と要素種別を含めて、色参照を図面内で識別する。
 * @param doc 編集文書
 * @returns 色参照と識別情報
 */
export function* paletteTargets(doc: MapDocument): Iterable<{ facilityId?: string; key: string; item: ColoredItem }> {
  for (const field of ['facilities', 'labels'] as const) {
    for (const item of doc[field]) {
      yield { key: JSON.stringify([field, item.id]), item };
    }
  }
  for (const facility of doc.facilities) {
    if (!facility.floorplan) {
      continue;
    }
    for (const floor of allFloors(facility.floorplan)) {
      for (const field of ['objects', 'stations', 'labels'] as const) {
        for (const item of floor[field] ?? []) {
          yield { facilityId: facility.id, key: JSON.stringify([floor.level, field, item.id]), item };
        }
      }
    }
  }
}

/**
 * 一致する要素だけに色参照を適用する。
 * @param doc 編集文書
 * @param changes 地域内の参照差分
 * @param side 復元する側
 * @returns なし
 */
export function applyPaletteHistory(
  doc: MapDocument,
  changes: readonly PaletteReferenceChange[],
  side: 'before' | 'after',
): void {
  const index = new Map(
    changes.map(
      /**
       * 施設と要素で差分を引けるようにする。
       * @param change 色参照差分
       * @returns 索引項目
       */
      change => [JSON.stringify([change.facilityId, change.key]), change],
    ),
  );
  for (const { facilityId, key, item } of paletteTargets(doc)) {
    const change = index.get(JSON.stringify([facilityId, key]));
    const expected = side === 'before' ? change?.after : change?.before;
    if (change && item.paletteId === expected) {
      applyPalette(doc, facilityId ? 'floorplan' : 'map', item, change[side]);
    }
  }
}
