import { PackageStore } from '../src/features/persistence/package-store.ts';
import { packageMapDocument, loadPackageFloorplan } from '../src/features/persistence/package-file.ts';
import type { MapDocument } from '../src/models/map.ts';

/** 計測用パッケージの地域と全間取りを編集モデルへ展開する。@param blob パッケージ @returns 全間取りを含む文書 */
export async function readPackageModel(blob: Blob): Promise<MapDocument> {
  const store = await PackageStore.open(blob), doc = packageMapDocument(store);
  for (const facility of doc.facilities) if (facility.floorplanId) {
    facility.floorplan = await loadPackageFloorplan(doc, facility, store);
    delete facility.floorplanId; delete facility.floorplanFurnitureNames;
  }
  return doc;
}
