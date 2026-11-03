import { PackageStore } from '../../src/features/persistence/package-store.ts';
import { packageMapDocument, loadPackageFloorplan } from '../../src/features/persistence/package-file.ts';
import { createDocument, addFacility } from '../../src/features/map/document.ts';
import { createFloorplan } from '../../src/features/floorplan/document.ts';
import { makeObject, objectCells } from '../../src/features/placed-assets/objects.ts';
import { applyPalette } from '../../src/features/palette/palette.ts';
import type { MapDocument } from '../../src/models/map.ts';

/** 二つの施設・間取り・家具を持つ有効な文書を作る。@param なし @returns パッケージ試験用文書 */
export function packageFixture(): MapDocument {
  const doc = createDocument(16, 16); doc.name = 'パッケージ試験';
  doc.palettes.floorplan.push({ id: 'custom', name: '試験色', color: '#123456' });
  for (let i = 0; i < 2; i++) {
    const facility = addFacility(doc, 2 + i * 6, 2); facility.name = i === 0 ? '第一施設' : '第二施設';
    const plan = createFloorplan(doc, facility, false); plan.entrances = []; facility.floorplan = plan;
    const desk = makeObject('furniture', 2, 2, 4); desk.name = i === 0 ? '机' : '棚';
    applyPalette(doc, 'floorplan', desk, 'custom'); plan.objects.push(desk);
    for (const at of objectCells(desk, 4)) { if (!plan.site.includes(at)) plan.site.push(at); plan.floors[at] = 'wood'; }
  }
  doc.objectNames.furniture = ['机', '棚']; return doc;
}

/** 全階を含むパッケージを比較用モデルに復元する。@param blob 保存パッケージ @returns 復元した編集モデル */
export async function readPackageModel(blob: Blob): Promise<MapDocument> {
  const store = await PackageStore.open(blob);
  const doc = packageMapDocument(store);
  for (const facility of doc.facilities) if (facility.floorplanId) {
    facility.floorplan = await loadPackageFloorplan(doc, facility, store);
    delete facility.floorplanId; delete facility.floorplanFurnitureNames;
  }
  return doc;
}
