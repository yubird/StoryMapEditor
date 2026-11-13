import { PackageZip, createPackageZip } from '../../features/persistence/package-zip.ts';
import { PackageStore } from '../../features/persistence/package-store.ts';
import { packageMapDocument } from '../../features/persistence/package-file.ts';
import { savedFurnitureNames, type PackageDocuments } from '../../features/persistence/package-schema.ts';
import { jsonObject, errorMessage, visitSavedFloors } from './json.ts';
import { buildFormat4NamesIndex } from './format4.ts';
import { conversionPath, readDataFormat, runConversionChain } from './pipeline.ts';
import { CONVERSION_STEPS } from './steps.ts';
export { readDataFormat } from './pipeline.ts';
import { diagnoseFloorplan, removeSavedElement } from './repair.ts';
export { jsonObject, errorMessage, visitSavedFloors } from './json.ts';
import { LATEST_FORMAT, compareFormats, type DataFormat, type ConversionIssue, type InspectionSummary } from './protocol.ts';

export interface InspectedPackage { summary: InspectionSummary; documents: PackageDocuments }
const decoder = new TextDecoder('utf-8', { fatal: true });

/** JSONファイル群をZIP化する。@param documents JSONファイル群 @returns パッケージ */
export async function documentsBlob(documents: PackageDocuments): Promise<Blob> {
  const files = new Map<string, Uint8Array<ArrayBuffer>>(), encoder = new TextEncoder();
  for (const [path, value] of Object.entries(documents)) files.set(path, encoder.encode(JSON.stringify(value)));
  return createPackageZip(files);
}

/** 元形式を保ったまま、5.0の共通検証に渡す目録を準備する。@param documents 元のJSONファイル群 @param format 元の形式 @returns 検証専用複製 */
function validationDocuments(documents: PackageDocuments, format: DataFormat): PackageDocuments {
  const result = structuredClone(documents), manifest = jsonObject(result['manifest.json']);
  if (format.formatVersion === 4) {
    jsonObject(manifest.fileInfo).format = { ...LATEST_FORMAT };
    if (manifest.furnitureNames === undefined) manifest.furnitureNames = buildFormat4NamesIndex(result);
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
      const diagnosis = diagnoseFloorplan(doc, saved.floorplan, store.palettesFor(facility.floorplanId), format.formatVersion);
      for (const issue of diagnosis.issues) issues.push({ ...issue, path, facilityName: facility.name });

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
  if (comparison > 0 || conversionPath(format, LATEST_FORMAT, CONVERSION_STEPS) === null) return { summary, documents };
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
  const converted = await runConversionChain(documents, LATEST_FORMAT, CONVERSION_STEPS);
  jsonObject(jsonObject(converted['manifest.json']).fileInfo).savedTimestamp = new Date().toISOString();
  const issues = await validateDocuments(converted, LATEST_FORMAT);
  if (issues.length) throw new Error(`変換結果を検証できません: ${issues[0].message}`);
  return { blob: await documentsBlob(converted), removed };
}

/** 自動除去できない問題か判定する。@param issue 検出した問題 @returns 除去不可ならtrue */
export function fatalIssue(issue: ConversionIssue): boolean { return !issue.removable; }
