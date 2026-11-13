import { savedFurnitureNames, type PackageDocuments } from '../../features/persistence/package-schema.ts';
import { jsonObject, visitSavedFloors } from './json.ts';

/** 4.0の保存間取りを検証し、5.0の構造を持つ複製に変換する。@param value 全階を含む4.0間取り @returns 個別版番号を除いた5.0間取り */
export function floorplan4To5(value: unknown): unknown {
  const result = structuredClone(value); visitSavedFloors(result, removeMarkers); return result;
}

/** 4.0の一階分の個別版番号を検証して除去する。@param floor 保存階 @returns なし */
function removeMarkers(floor: Record<string, unknown>): void {
  for (const [field, marker, expected] of [['connections', 'layoutVersion', 2], ['fixtures', 'fixtureVersion', 1]] as const) {
    const values = floor[field]; if (values === undefined && field === 'connections') continue;
    if (!Array.isArray(values)) throw new Error(`${field} の一覧が不正です。`);
    for (const value of values) {
      const item = jsonObject(value);
      if (item[marker] !== expected) throw new Error(`${marker}: ${expected} のデータのみ変換できます。旧配置や未対応の設定を推測して変換しません。`);
      delete item[marker];
    }
  }
}

/** 4.0の索引欠落時に全間取りから家具名を収集する。@param documents JSONファイル群 @returns 間取りIDごとの家具名 */
export function buildFormat4NamesIndex(documents: PackageDocuments): Record<string, string[]> {
  const ids = jsonObject(documents['manifest.json']).floorplans, result: Record<string, string[]> = {};
  if (!Array.isArray(ids)) throw new Error('間取りの参照一覧が不正です。');
  for (const id of ids) { if (typeof id !== 'string') throw new Error('間取りIDが不正です。'); result[id] = savedFurnitureNames(jsonObject(documents[`floorplans/${id}.json`]).floorplan); }
  return result;
}

/** パッケージ内の4.0固有項目を5.0の内容へ変換する。@param documents 作業用JSON @returns なし */
export function convertFormat4To5(documents: PackageDocuments): void {
  const manifest=jsonObject(documents['manifest.json']);
  if(manifest.furnitureNames===undefined)manifest.furnitureNames=buildFormat4NamesIndex(documents);
  for(const [path,value] of Object.entries(documents))if(path.startsWith('floorplans/')){
    const saved=jsonObject(value); saved.floorplan=floorplan4To5(saved.floorplan);
  }
}
