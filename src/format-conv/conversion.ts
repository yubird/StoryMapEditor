import { PackageZip, createPackageZip } from '../features/persistence/package-zip.ts';
import { PackageStore } from '../features/persistence/package-store.ts';
import { packageMapDocument } from '../features/persistence/package-file.ts';
import { savedFurnitureNames, type PackageDocuments } from '../features/persistence/package-schema.ts';
import { jsonObject, errorMessage, visitSavedFloors } from './json.ts';
import { diagnoseFloorplan, removeSavedElement } from './repair.ts';
export { jsonObject, errorMessage, visitSavedFloors } from './json.ts';
import { LATEST_FORMAT, compareFormats, type DataFormat, type ConversionIssue, type InspectionSummary } from './protocol.ts';

export interface InspectedPackage { summary: InspectionSummary; documents: PackageDocuments }
const decoder = new TextDecoder('utf-8', { fatal: true });

/** マニフェストの形式番号を厳密に読む。@param manifest マニフェスト @returns 形式番号 */
export function readDataFormat(manifest: unknown): DataFormat {
  const format = jsonObject(jsonObject(jsonObject(manifest).fileInfo).format);
  for (const key of ['formatVersion', 'subsetVersion']) {
    if (!Number.isSafeInteger(format[key]) || (format[key] as number) < (key === 'formatVersion' ? 1 : 0)) throw new Error('データフォーマットの番号が不正です。');
  }
  return { formatVersion: format.formatVersion as number, subsetVersion: format.subsetVersion as number };
}

/** 世代識別項目を4.0から除去、または5.0の検証用複製に復元する。@param floor 保存階 @param direction 変換方向 @returns なし */
function transformMarkers(floor: Record<string, unknown>, direction: 'remove' | 'restore'): void {
  for (const [field, marker, expected] of [['connections', 'layoutVersion', 2], ['fixtures', 'fixtureVersion', 1]] as const) {
    const values = floor[field]; if (values === undefined && field === 'connections') continue;
    if (!Array.isArray(values)) throw new Error(`${field} の一覧が不正です。`);
    for (const value of values) {
      const item = jsonObject(value);
      if (direction === 'remove') {
        if (item[marker] !== expected) throw new Error(`${marker}: ${expected} のデータのみ変換できます。旧配置や未対応の設定を推測して変換しません。`);
        delete item[marker];
      } else {
        if (marker in item) throw new Error(`5.0では ${marker} を含めることはできません。`);
        item[marker] = expected;
      }
    }
  }
}

/** JSONファイル群をZIP化する。@param documents JSONファイル群 @returns パッケージ */
export async function documentsBlob(documents: PackageDocuments): Promise<Blob> {
  const files = new Map<string, Uint8Array<ArrayBuffer>>(), encoder = new TextEncoder();
  for (const [path, value] of Object.entries(documents)) files.set(path, encoder.encode(JSON.stringify(value)));
  return createPackageZip(files);
}

/** 5.0の構造を検証し、現行本体の配置検証を利用するための4.0複製を作る。@param documents 元のJSONファイル群 @param format 入力の形式 @returns 検証専用複製 */
function validationDocuments(documents: PackageDocuments, format: DataFormat): PackageDocuments {
  const result = structuredClone(documents);
  if (format.formatVersion === 5) {
    const manifest = jsonObject(result['manifest.json']);
    jsonObject(manifest.fileInfo).format = { formatVersion: 4, subsetVersion: 0 };
    jsonObject(manifest.furnitureNames);
    for (const [path, value] of Object.entries(result)) if (path.startsWith('floorplans/')) {
      visitSavedFloors(jsonObject(value).floorplan, /** 5.0を検証用に展開する。@param floor 保存階 @returns なし */ floor => transformMarkers(floor, 'restore'));
    }
  }
  return result;
}

/** 地域と各間取りを検証し、要素単位の除去候補を集める。@param documents JSONファイル群 @param format 入力形式 @returns 検出した問題 */
async function validateDocuments(documents: PackageDocuments, format: DataFormat): Promise<ConversionIssue[]> {
  let store: PackageStore;
  try { store = await PackageStore.open(await documentsBlob(validationDocuments(documents, format))); }
  catch (error) { return [{ path: 'パッケージ', message: errorMessage(error), removable: false }]; }
  let doc;
  try { doc = packageMapDocument(store); }
  catch (error) { return [{ path: 'region.json / palettes.json', message: errorMessage(error), removable: false }]; }
  const issues: ConversionIssue[] = [];
  for (const facility of doc.facilities) if (facility.floorplanId) {
    const path = `floorplans/${facility.floorplanId}.json`;
    try {
      const saved = jsonObject(await store.floorplan(facility.floorplanId, facility.id));
      const diagnosis = diagnoseFloorplan(doc, saved.floorplan, store.palettesFor(facility.floorplanId));
      for (const issue of diagnosis.issues) issues.push({ ...issue, path, facilityName: facility.name });
      if (format.formatVersion === 4) {
        visitSavedFloors(diagnosis.repaired, /** 変換可能な配置か確認する。@param floor 保存階 @returns なし */ floor => transformMarkers(floor, 'remove'));
      }
    } catch (error) {
      issues.push({ path, facilityName: facility.name, message: errorMessage(error), removable: false });
    }
  }
  return issues;
}

/** ZIPから形式を判定し、対応形式について内容も検証する。@param blob 元パッケージ @param name 表示名 @returns 固定したデータと検査結果 */
export async function inspectPackage(blob: Blob, name: string): Promise<InspectedPackage> {
  const zip = await PackageZip.open(blob), manifest = JSON.parse(decoder.decode(await zip.read('manifest.json'))) as unknown, format = readDataFormat(manifest);
  const documents: PackageDocuments = { 'manifest.json': manifest };
  const comparison = compareFormats(format, LATEST_FORMAT);
  const summary: InspectionSummary = { name, format, status: comparison > 0 ? 'newer' : 'unsupported', issues: [] };
  if (comparison > 0 || !((format.formatVersion === 4 || format.formatVersion === 5) && format.subsetVersion === 0)) return { summary, documents };
  for (const path of zip.names()) if (path !== 'manifest.json') {
    try { documents[path] = JSON.parse(decoder.decode(await zip.read(path))) as unknown; }
    catch (error) { throw new Error(`${path}: ${errorMessage(error)}`); }
  }
  summary.issues = await validateDocuments(documents, format);
  summary.status = summary.issues.length ? 'damaged' : comparison === 0 ? 'latest' : 'convertible';
  return { summary, documents };
}

/** 検査済みパッケージを5.0へ変換し、必要なら特定した建具・設置物を取り除く。@param inspected 固定した元データ @param repair エラー部分の除去を利用者が選んだか @returns 検証済み出力と除去内容 */
export async function convertPackage(inspected: InspectedPackage, repair = false): Promise<{ blob: Blob; removed: string[] }> {
  const { summary } = inspected;
  if (summary.status !== 'convertible' && summary.status !== 'damaged') throw new Error('変換できるデータではありません。');
  if (summary.issues.length && (!repair || summary.issues.some(fatalIssue))) throw new Error('エラーの除去を試せないデータです。');
  const documents = structuredClone(inspected.documents), manifest = jsonObject(documents['manifest.json']);
  const removed: string[] = [];
  for (const issue of summary.issues) {
    if (!issue.target || !issue.removable) throw new Error('除去対象を特定できません。');
    const saved = jsonObject(documents[issue.path]);
    removeSavedElement(saved.floorplan, issue.target);
    if (issue.target.collection === 'objects' && manifest.furnitureNames !== undefined) {
      const id = issue.path.slice('floorplans/'.length, -'.json'.length);
      jsonObject(manifest.furnitureNames)[id] = savedFurnitureNames(saved.floorplan);
    }
    removed.push(`${issue.facilityName ?? ''} / ${issue.level ?? ''} / ${issue.elementName ?? issue.target.id}: ${issue.removal ?? ''}`);
  }
  // 索引がない4.0は既存の検証処理で内容を読み、索引を明示的に生成する。
  if (manifest.furnitureNames === undefined) {
    const store = await PackageStore.open(await documentsBlob(documents)), index: Record<string, string[]> = {};
    if (!Array.isArray(manifest.floorplans)) throw new Error('間取りの参照一覧が不正です。');
    for (const id of manifest.floorplans) { if (typeof id !== 'string') throw new Error('間取りIDが不正です。'); index[id] = store.namesFor(id); }
    manifest.furnitureNames = index;
  }
  if (summary.format.formatVersion === 4) for (const [path, value] of Object.entries(documents)) if (path.startsWith('floorplans/')) {
    visitSavedFloors(jsonObject(value).floorplan, /** 世代番号を削除する。@param floor 保存階 @returns なし */ floor => transformMarkers(floor, 'remove'));
  }
  const info = jsonObject(manifest.fileInfo); info.format = { ...LATEST_FORMAT }; info.savedTimestamp = new Date().toISOString();
  const issues = await validateDocuments(documents, LATEST_FORMAT);
  if (issues.length) throw new Error(`変換結果を検証できません: ${issues[0].message}`);
  return { blob: await documentsBlob(documents), removed };
}

/** 自動除去できない問題か判定する。@param issue 検出した問題 @returns 除去不可ならtrue */
export function fatalIssue(issue: ConversionIssue): boolean { return !issue.removable; }
