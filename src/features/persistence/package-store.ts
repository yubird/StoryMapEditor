import { PackageZip } from './package-zip.ts';
import { savedFurnitureNames, type PackageDocuments } from './package-schema.ts';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const decoder = new TextDecoder('utf-8', { fatal: true });

/** JSON のオブジェクトを検証する。@param value 入力値 @returns オブジェクト */
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('パッケージ内の JSON 形式が不正です。');
  return value as Record<string, unknown>;
}
/** ZIP の JSON 項目を読む。@param zip ZIP @param name ファイル名 @returns JSON 値 */
async function readJson(zip: PackageZip, name: string): Promise<unknown> {
  try { return JSON.parse(decoder.decode(await zip.read(name))); }
  catch (error) { throw new Error(`パッケージ内の ${name} を読み込めません: ${error instanceof Error ? error.message : '形式が不正です。'}`); }
}

/** 地域と未展開の間取りを別々に取得するパッケージ。 */
export class PackageStore {
  readonly region: unknown;
  readonly palettes: unknown;
  readonly manifest: unknown;
  private readonly zip: PackageZip;
  private readonly ids: Set<string>;
  private readonly furnitureNames: Map<string, string[]>;
  /** パッケージと検証済みの参照を保持する。@param zip ZIP @param manifest 目録 @param region 地域 @param palettes 色 @param ids 間取り ID @param names 家具名索引 @returns なし */
  private constructor(zip: PackageZip, manifest: unknown, region: unknown, palettes: unknown, ids: Set<string>, names: Map<string, string[]>) { this.zip = zip; this.manifest = manifest; this.region = region; this.palettes = palettes; this.ids = ids; this.furnitureNames = names; }

  /** 地域とパレットを展開し、旧試験データでは家具名索引を補う。@param file 保存ファイル @returns パッケージ */
  static async open(file: Blob): Promise<PackageStore> {
    const zip = await PackageZip.open(file), manifest = object(await readJson(zip, 'manifest.json')), info = object(manifest.fileInfo), format = object(info.format);
    if (format.formatVersion !== 4 || format.subsetVersion !== 0 || manifest.region !== 'region.json' || manifest.palettes !== 'palettes.json' || !Array.isArray(manifest.floorplans)) throw new Error('対応していないパッケージ形式です。');
    const ids = new Set<string>();
    for (const id of manifest.floorplans) { if (typeof id !== 'string' || !uuid.test(id) || ids.has(id)) throw new Error('間取り ID が不正です。'); ids.add(id); }
    const expected = new Set(['manifest.json', 'region.json', 'palettes.json']);
    for (const id of ids) expected.add(`floorplans/${id}.json`);
    const names = zip.names(); if (names.length !== expected.size || names.some(unexpected)) throw new Error('パッケージのファイル一覧が不正です。');
    /** 目録外ファイルかを確認する。@param name ZIP 内のファイル名 @returns 目録外なら true */
    function unexpected(name: string): boolean { return !expected.has(name); }
    const region = object(await readJson(zip, 'region.json')), palettes = await readJson(zip, 'palettes.json'), drawing = object(region.drawingData);
    if ('tracks' in drawing) throw new Error('旧方式の軌道データには対応していません。');
    if (!Array.isArray(drawing.facilities)) throw new Error('施設一覧が不正です。');
    const references = new Set<string>();
    for (const value of drawing.facilities) {
      const facility = object(value), id = facility.floorplanId;
      if (facility.floorplan !== undefined) throw new Error('地域データに間取り本体を埋め込むことはできません。');
      if (id === undefined) continue;
      if (typeof id !== 'string' || !ids.has(id) || references.has(id)) throw new Error('施設の間取り参照が不正です。');
      references.add(id);
    }
    if (references.size !== ids.size) throw new Error('施設から参照されない間取りがあります。');
    const namesIndex = manifest.furnitureNames === undefined ? null : object(manifest.furnitureNames), furnitureNames = new Map<string, string[]>();
    if (namesIndex && Object.keys(namesIndex).length !== ids.size) throw new Error('家具名索引が不正です。');
    for (const id of ids) {
      let names: unknown;
      if (namesIndex) names = namesIndex[id];
      else {
        try { names = savedFurnitureNames(object(await readJson(zip, `floorplans/${id}.json`)).floorplan); }
        catch {
          // 索引のない旧試験データでも、間取りの破損でマップを遮断しない。詳細はWorkerが検出する。
          const history = object(region.objectNames).furniture; names = Array.isArray(history) ? history : [];
        }
      }
      if (!Array.isArray(names) || names.length > 100000 || new Set(names).size !== names.length) throw new Error('家具名索引が不正です。');
      const validated: string[] = []; for (const name of names) { if (typeof name !== 'string' || !name.trim() || name.length > 300) throw new Error('家具名索引が不正です。'); validated.push(name); }
      furnitureNames.set(id, validated);
    }
    return new PackageStore(zip, manifest, region, palettes, ids, furnitureNames);
  }

  /** 固定済みの圧縮データをWorkerへ渡す。@param なし @returns 圧縮Blob */
  sourceBlob(): Blob { return this.zip.file; }

  /** 未編集の間取りを内容を変更せず保存する。読めない場合は保存全体を中止する。@param id 間取りID @returns 元JSONのバイト列 */
  async floorplanBytes(id: string): Promise<Uint8Array<ArrayBuffer>> {
    if (!this.ids.has(id)) throw new Error('指定された間取りがありません。');
    return this.zip.read(`floorplans/${id}.json`);
  }

  /** 元の間取りが参照していたパレットを取得する。@param id 間取りID @returns 元パレット */
  palettesFor(id: string): unknown {
    const index = object(this.manifest).floorplanPalettes;
    return index === undefined ? this.palettes : object(index)[id] ?? this.palettes;
  }

  /** 間取りを指定して展開する。@param id 間取り ID @param facilityId 所属する施設の ID @returns 間取り JSON */
  async floorplan(id: string, facilityId: string): Promise<unknown> {
    if (!this.ids.has(id)) throw new Error('指定された間取りがありません。');
    const plan = object(await readJson(this.zip, `floorplans/${id}.json`));
    if (plan.id !== id || plan.facilityId !== facilityId) throw new Error('間取りと施設の ID が一致しません。');
    const actual = savedFurnitureNames(plan.floorplan), expected = new Set(this.namesFor(id));
    if (actual.length !== expected.size || actual.some(unknownName)) throw new Error('間取りと家具名索引が一致しません。');
    /** 索引にない名称か調べる。@param name 家具名 @returns 不一致なら true */
    function unknownName(name: string): boolean { return !expected.has(name); }
    return plan;
  }

  /** 間取りを展開せず家具名を取得する。@param id 間取り ID @returns 家具名一覧 */
  namesFor(id: string): string[] { const names = this.furnitureNames.get(id); if (!names) throw new Error('間取りの家具名索引がありません。'); return [...names]; }

  /** 全ファイルを展開し、変換・検証用の一覧を返す。@param なし @returns パッケージ内 JSON */
  async allDocuments(): Promise<PackageDocuments> {
    const result: PackageDocuments = { 'manifest.json': this.manifest, 'region.json': this.region, 'palettes.json': this.palettes };
    for (const id of this.ids) result[`floorplans/${id}.json`] = await readJson(this.zip, `floorplans/${id}.json`);
    return result;
  }
}
