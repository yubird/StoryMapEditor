/**
 * @file 地域に属する間取りの保存元と索引を照合し、編集用データや照会用の色参照を読み出す。
 * @see [保存と読み込み](../../../docs/specs/L1/io.package-file.md)
 * @see [共有色の使用箇所](../../../docs/specs/L5/editor.brush-fill-and-palettes.md)
 */
import { savedPaletteReferences, type SavedPaletteReference } from '../palette/saved-references.ts';
import { unpackEntry } from './work-compression.ts';
import { floorDrawings } from './work-tiles.ts';
import { PackageZip } from './package-zip.ts';
import { PACKAGE_FORMAT, requirePackageFormat, checkObjectFormat, type PackageFormat } from './package-format.ts';
import { savedFurnitureNames, type PackageDocuments } from './package-schema.ts';
import type { TileFiles, WorkTileArchive } from './work-tiles.ts';
import type { DrawingGrid } from '../canvas/drawing-grid.ts';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const decoder = new TextDecoder('utf-8', { fatal: true });
export type PackageSource = { blob: Blob; regionId?: string };

/**
 * JSON のオブジェクトを検証する。
 * @param value 入力値
 * @returns オブジェクト
 */
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('パッケージ内の JSON 形式が不正です。');
  }
  return value as Record<string, unknown>;
}
/**
 * ZIP の JSON 項目を読む。
 * @param zip ZIP
 * @param name ファイル名
 * @returns JSON 値
 */
async function readJson(zip: PackageZip, name: string): Promise<unknown> {
  try {
    return JSON.parse(decoder.decode(await zip.read(name)));
  } catch (error) {
    throw new Error(
      `パッケージ内の ${name} を読み込めません: ${error instanceof Error ? error.message : '形式が不正です。'}`,
    );
  }
}

/** このセッション内で全ての天井灯の実寸を書き出した作品。 */
export const writtenWorkPackages = new WeakSet<Blob>();
const checkedFloors = new WeakMap<PackageZip, Map<string, Uint8Array<ArrayBuffer> | null>>();

/**
 * 未編集の間取りを引き継ぎ、古い天井灯の省略値だけを明記する。
 * @param zip 元作品
 * @param path 間取りJSON
 * @param format 元作品の形式
 * @returns 保存用バイト列
 */
export async function floorBytesForSave(
  zip: PackageZip,
  path: string,
  format: PackageFormat | undefined,
): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = await zip.readForSave(path);
  if (writtenWorkPackages.has(zip.file)) {
    return bytes;
  }
  const checked = checkedFloors.get(zip) ?? new Map<string, Uint8Array<ArrayBuffer> | null>();
  if (checked.has(path)) {
    return checked.get(path) ?? bytes;
  }
  const saved = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await unpackEntry(bytes)));
  let changed = false;
  for (const floor of floorDrawings(saved).values()) {
    checkObjectFormat(floor, format);
    if ('trackGraph' in floor) {
      throw new Error('間取りには線路の接続網を設定できません。');
    }
    if (floor.routes !== undefined || floor.railRoutes !== undefined) {
      throw new Error('間取りにルートは保存できません。');
    }
    if (floor.lights === undefined) {
      continue;
    }
    if (!Array.isArray(floor.lights)) {
      throw new Error('光源の保存データが不正です。');
    }
    for (const light of floor.lights) {
      const settings = object(object(light).settings);
      if (settings.surface === 'ceiling' && settings.heightCm === undefined) {
        settings.heightCm = 220;
        changed = true;
      }
    }
  }
  const updated = changed ? new TextEncoder().encode(JSON.stringify(saved)) : null;
  checked.set(path, updated);
  checkedFloors.set(zip, checked);
  return updated ?? bytes;
}

/** 地域と未展開の間取りを別々に取得するパッケージ。 */
export class PackageStore {
  travelModes?: readonly import('../routing/network.ts').TravelMode[];
  readonly region: unknown;
  readonly palettes: unknown;
  readonly manifest: unknown;
  private readonly zip: PackageZip;
  private readonly regionId?: string;
  private workTiles?: WorkTileArchive;
  workFormat?: PackageFormat;
  private workGrids?: ReadonlyMap<string, DrawingGrid>;
  private readonly ids: Set<string>;
  private readonly furnitureNames: Map<string, string[]>;
  /**
   * パッケージと検証済みの参照を保持する。
   * @param zip ZIP
   * @param manifest 目録
   * @param region 地域
   * @param palettes 色
   * @param ids 間取り ID
   * @param names 家具名索引
   * @param regionId 作品内の地域ID
   * @returns なし
   */
  private constructor(
    zip: PackageZip,
    manifest: unknown,
    region: unknown,
    palettes: unknown,
    ids: Set<string>,
    names: Map<string, string[]>,
    regionId?: string,
  ) {
    this.zip = zip;
    this.manifest = manifest;
    this.region = region;
    this.palettes = palettes;
    this.ids = ids;
    this.furnitureNames = names;
    this.regionId = regionId;
  }

  /**
   * 地域とパレットを展開し、必須の家具名索引を検証する。
   * @param file 保存ファイル
   * @returns パッケージ
   */
  static async open(file: Blob): Promise<PackageStore> {
    const zip = await PackageZip.open(file);
    const manifest = object(await readJson(zip, 'manifest.json'));
    const info = object(manifest.fileInfo);
    const format = object(info.format);
    requirePackageFormat(format);
    if (
      manifest.region !== 'region.json' ||
      manifest.palettes !== 'palettes.json' ||
      !Array.isArray(manifest.floorplans)
    ) {
      throw new Error('対応していないパッケージ形式です。');
    }
    const ids = new Set<string>();
    for (const id of manifest.floorplans) {
      if (typeof id !== 'string' || !uuid.test(id) || ids.has(id)) {
        throw new Error('間取り ID が不正です。');
      }
      ids.add(id);
    }
    const expected = new Set(['manifest.json', 'region.json', 'palettes.json']);
    for (const id of ids) {
      expected.add(`floorplans/${id}.json`);
    }
    const names = zip.names();
    if (names.length !== expected.size || names.some(unexpected)) {
      throw new Error('パッケージのファイル一覧が不正です。');
    }
    /**
     * 目録外ファイルかを確認する。
     * @param name ZIP 内のファイル名
     * @returns 目録外なら true
     */
    function unexpected(name: string): boolean {
      return !expected.has(name);
    }
    return PackageStore.fromDocuments(
      zip,
      manifest,
      await readJson(zip, 'region.json'),
      await readJson(zip, 'palettes.json'),
      ids,
    );
  }

  /**
   * 作品ZIPを保存元として地域を開く。
   * @param zip 作品ZIP
   * @param regionId 地域ID
   * @param region 地域JSON
   * @param palettes 共有色
   * @param plans 検証済み間取りID
   * @param furnitureNames 家具名索引
   * @param travelModes 作品の移動手段
   * @param format 作品全体の形式番号
   * @param tiles 作品内のタイル
   * @param grids セッション内で保持する行・列の対応
   * @returns 地域の保存元
   */
  static fromWork(
    zip: PackageZip,
    regionId: string,
    region: unknown,
    palettes: unknown,
    plans: readonly string[],
    furnitureNames: Record<string, unknown>,
    travelModes: readonly import('../routing/network.ts').TravelMode[],
    format: PackageFormat,
    tiles?: WorkTileArchive,
    grids?: ReadonlyMap<string, DrawingGrid>,
  ): PackageStore {
    const manifest = {
      fileInfo: { format: { ...PACKAGE_FORMAT } },
      region: 'region.json',
      palettes: 'palettes.json',
      floorplans: plans,
      furnitureNames,
    };
    const store = PackageStore.fromDocuments(zip, manifest, region, palettes, new Set(plans), regionId);
    store.travelModes = travelModes;
    store.workTiles = tiles;
    store.workFormat = format;
    store.workGrids = grids;
    return store;
  }

  /**
   * 保存元の行・列の対応を返す。
   * @param id 間取りID、省略時は地域
   * @returns セッション内の座標の対応
   */
  editGrid(id?: string): DrawingGrid | undefined {
    if (!this.regionId || !this.workTiles) {
      return undefined;
    }
    const path = id === undefined ? `regions/${this.regionId}` : this.floorplanPath(id).slice(0, -5);
    return this.workGrids?.get(path) ?? {};
  }

  /**
   * 地域と索引の参照を検証する。
   * @param zip 元のZIP
   * @param manifest 目録
   * @param value 地域JSON
   * @param palettes 色
   * @param ids 間取りID
   * @param regionId 作品内の地域ID
   * @returns 地域の保存元
   */
  private static fromDocuments(
    zip: PackageZip,
    manifest: Record<string, unknown>,
    value: unknown,
    palettes: unknown,
    ids: Set<string>,
    regionId?: string,
  ): PackageStore {
    const region = object(value);
    const drawing = object(region.drawingData);
    if ('tracks' in drawing) {
      throw new Error('旧方式の線路データには対応していません。');
    }
    if (!Array.isArray(drawing.facilities)) {
      throw new Error('施設一覧が不正です。');
    }
    const references = new Set<string>();
    for (const value of drawing.facilities) {
      const facility = object(value);
      const id = facility.floorplanId;
      if (facility.floorplan !== undefined) {
        throw new Error('地域データに間取り本体を埋め込むことはできません。');
      }
      if (id === undefined) {
        continue;
      }
      if (typeof id !== 'string' || !ids.has(id) || references.has(id)) {
        throw new Error('施設の間取り参照が不正です。');
      }
      references.add(id);
    }
    if (references.size !== ids.size) {
      throw new Error('施設から参照されない間取りがあります。');
    }
    const namesIndex = object(manifest.furnitureNames);
    const furnitureNames = new Map<string, string[]>();
    if (Object.keys(namesIndex).length !== ids.size) {
      throw new Error('家具名索引が不正です。');
    }
    for (const id of ids) {
      const names = namesIndex[id];
      if (!Array.isArray(names) || names.length > 100000 || new Set(names).size !== names.length) {
        throw new Error('家具名索引が不正です。');
      }
      const validated: string[] = [];
      for (const name of names) {
        if (typeof name !== 'string' || !name.trim() || name.length > 300) {
          throw new Error('家具名索引が不正です。');
        }
        validated.push(name);
      }
      furnitureNames.set(id, validated);
    }
    return new PackageStore(zip, manifest, region, palettes, ids, furnitureNames, regionId);
  }

  /**
   * Workerに元のZIPと作品内の地域IDを渡す。
   * @param なし
   * @returns 固定済み保存元
   */
  validationSource(): PackageSource {
    return { blob: this.zip.file, regionId: this.regionId };
  }

  /**
   * 元のZIP内の間取りパスを返す。
   * @param id 間取りID
   * @returns 元ファイルパス
   */
  private floorplanPath(id: string): string {
    return `${this.regionId === undefined ? '' : `regions/${this.regionId}/`}floorplans/${id}.json`;
  }

  /**
   * 未編集の間取りを内容を変更せず保存する。読めない場合は保存全体を中止する。
   * @param id 間取りID
   * @returns 元JSONのバイト列
   */
  async floorplanBytes(id: string): Promise<Uint8Array<ArrayBuffer>> {
    if (!this.ids.has(id)) {
      throw new Error('指定された間取りがありません。');
    }
    if (this.workTiles) {
      const plan = await this.readFloorplan(id);
      return new TextEncoder().encode(JSON.stringify(plan));
    }
    return this.zip.read(this.floorplanPath(id));
  }

  /**
   * 未編集のタイル付き間取りを保存先へコピーする。
   * @param id 間取りID
   * @param path 保存先の間取りパス
   * @param files 保存先ファイル一覧
   * @returns タイル付きの場合は元の間取りJSON
   */
  async copyTiledFloorplan(id: string, path: string, files: TileFiles): Promise<Uint8Array<ArrayBuffer> | undefined> {
    if (!this.workTiles || !this.ids.has(id)) {
      return undefined;
    }
    const original = this.floorplanPath(id);
    const source = original.slice(0, -5);
    const copied: TileFiles = new Map();
    await this.workTiles.copy(copied, source, this.zip.readForSave.bind(this.zip));
    for (const [name, bytes] of copied) {
      files.set('tiles/' + path + name.slice('tiles/'.length + source.length), bytes);
    }
    return floorBytesForSave(this.zip, original, this.workFormat);
  }

  /**
   * 元の間取りが参照していたパレットを取得する。
   * @param id 間取りID
   * @returns 元パレット
   */
  palettesFor(id: string): unknown {
    const index = object(this.manifest).floorplanPalettes;
    return index === undefined ? this.palettes : (object(index)[id] ?? this.palettes);
  }

  /**
   * 間取りを指定して展開する。
   * @param id 間取り ID
   * @param facilityId 所属する施設の ID
   * @param capture 検証したタイルの取得先
   * @returns 間取り JSON
   */
  async floorplan(id: string, facilityId: string, capture?: TileFiles): Promise<unknown> {
    return this.checkedFloorplan(id, facilityId, true, capture);
  }

  /**
   * 色参照だけを照会する。所属と家具名索引は通常の読取と同じ条件で確認する。
   * @param id 間取りID
   * @param facilityId 所属施設ID
   * @returns 各階の色参照
   */
  async floorplanPaletteReferences(id: string, facilityId: string): Promise<SavedPaletteReference[]> {
    const plan = await this.checkedFloorplan(id, facilityId, false);
    return savedPaletteReferences(plan.floorplan, true);
  }

  /**
   * 保存元と対応する間取りを取得する。
   * @param id 間取りID
   * @param facilityId 所属施設ID
   * @param hydrate タイルを展開するか
   * @param capture タイル取得先
   * @returns 照合済みの間取りJSON
   */
  private async checkedFloorplan(
    id: string,
    facilityId: string,
    hydrate: boolean,
    capture?: TileFiles,
  ): Promise<Record<string, unknown>> {
    if (!this.ids.has(id)) {
      throw new Error('指定された間取りがありません。');
    }
    const plan = await this.readFloorplan(id, capture, hydrate);
    if (plan.id !== id || plan.facilityId !== facilityId) {
      throw new Error('間取りと施設の ID が一致しません。');
    }
    const actual = savedFurnitureNames(plan.floorplan);
    const expected = new Set(this.namesFor(id));
    if (actual.length !== expected.size || actual.some(unknownName)) {
      throw new Error('間取りと家具名索引が一致しません。');
    }
    /**
     * 索引にない名称か調べる。
     * @param name 家具名
     * @returns 不一致なら true
     */
    function unknownName(name: string): boolean {
      return !expected.has(name);
    }
    return plan;
  }

  /**
   * 間取りJSONを読み、必要に応じて各階のタイルを展開する。
   * @param id 間取りID
   * @param capture 検証したタイルの取得先
   * @param hydrate タイルを展開するか
   * @returns 間取りJSON
   */
  private async readFloorplan(id: string, capture?: TileFiles, hydrate = true): Promise<Record<string, unknown>> {
    const path = this.floorplanPath(id);
    const plan = object(await readJson(this.zip, path));
    if (this.workTiles) {
      for (const floor of floorDrawings(plan).values()) {
        if ('trackGraph' in floor) {
          throw new Error('間取りには線路の接続網を設定できません。');
        }
        if (floor.routes !== undefined || floor.railRoutes !== undefined) {
          throw new Error('間取りにルートは保存できません。');
        }
        checkObjectFormat(floor, this.workFormat);
        if (floor.tunnels !== undefined) {
          throw new Error('間取りにトンネルは保存できません。');
        }
      }
    }
    if (hydrate) {
      await this.workTiles?.restorePlan(path.slice(0, -5), plan, capture);
    }
    return plan;
  }

  /**
   * 間取りを展開せず家具名を取得する。
   * @param id 間取り ID
   * @returns 家具名一覧
   */
  namesFor(id: string): string[] {
    const names = this.furnitureNames.get(id);
    if (!names) {
      throw new Error('間取りの家具名索引がありません。');
    }
    return [...names];
  }

  /**
   * 全ファイルを展開し、変換・検証用の一覧を返す。
   * @param なし
   * @returns パッケージ内 JSON
   */
  async allDocuments(): Promise<PackageDocuments> {
    const result: PackageDocuments = {
      'manifest.json': this.manifest,
      'region.json': this.region,
      'palettes.json': this.palettes,
    };
    for (const id of this.ids) {
      result[`floorplans/${id}.json`] = await this.readFloorplan(id);
    }
    return result;
  }
}
