/**
 * @file 地域と間取りの保存・復元を行う。
 * @see [関連仕様](../../../docs/specs/L1/io.package-file.md)
 */
import { cloneDrawing } from '../../models/tile-layer.ts';
import { PRESET_LIMIT } from '../../models/presets.ts';
import { readLights } from '../lights/persistence.ts';
import type { Facility, MapDocument } from '../../models/map.ts';
import type { Floorplan } from '../floorplan/model.ts';
import { allFloors } from '../floorplan/floors.ts';
import { parseFloorplan, restoreFloorplan, validateRegionHeights } from '../floorplan/persistence.ts';
import { preparePalette } from '../palette/palette.ts';
import { projectJSON, type SavedLayers } from './serialization.ts';
import { splitPackage, unpackFloor } from './package-schema.ts';
import { createPackageZip } from './package-zip.ts';
import { PackageStore } from './package-store.ts';
import { parseMapModelValue, validateFixedDivision } from './files.ts';

/**
 * 文書を保存用に正規化し、未表示の間取りも引き継ぐ。
 * @param doc 保存文書
 * @param ids 施設 ID と間取り ID の対応
 * @param source 未展開の間取りを持つ保存元、または ID 別の保存元
 * @returns 圧縮パッケージ
 */
export async function encodePackage(
  doc: MapDocument,
  ids: ReadonlyMap<string, string>,
  source?: PackageStore | ReadonlyMap<string, PackageStore>,
): Promise<Blob> {
  return createPackageZip(await encodePackageFiles(doc, ids, source));
}

/**
 * 地域の保存用ファイルを生成し、未展開の間取りも引き継ぐ。
 * @param doc 保存文書
 * @param ids 施設と間取りの対応
 * @param source 未展開の間取りの保存元
 * @param copy 未展開間取りの専用コピー処理
 * @param layers PNGへ分離する編集層
 * @returns 地域のファイル一覧
 */
export async function encodePackageFiles(
  doc: MapDocument,
  ids: ReadonlyMap<string, string>,
  source?: PackageStore | ReadonlyMap<string, PackageStore>,
  copy?: (id: string, store: PackageStore) => Promise<Uint8Array<ArrayBuffer> | undefined>,
  layers?: SavedLayers,
): Promise<Map<string, Uint8Array<ArrayBuffer>>> {
  validateRegionHeights(doc);
  const canonical = JSON.parse(projectJSON(doc, layers)) as Record<string, unknown>;
  const documents = splitPackage(canonical, new Date().toISOString(), ids);
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  const encoder = new TextEncoder();
  const manifest = object(documents['manifest.json']);
  const namesIndex = object(manifest.furnitureNames);
  const usedNames = new Set<string>();
  for (const facility of doc.facilities) {
    if (facility.floorplan) {
      for (const floor of allFloors(facility.floorplan)) {
        for (const item of floor.objects) {
          if (item.kind === 'furniture') {
            usedNames.add(item.name);
          }
        }
      }
    } else if (facility.floorplanId) {
      const origin = source instanceof PackageStore ? source : source?.get(facility.floorplanId);
      if (!origin) {
        throw new Error('未表示の間取りの保存元がありません。');
      }
      for (const name of origin.namesFor(facility.floorplanId)) {
        usedNames.add(name);
      }
      const path = `floorplans/${facility.floorplanId}.json`;
      namesIndex[facility.floorplanId] = origin.namesFor(facility.floorplanId);
      files.set(
        path,
        (await copy?.(facility.floorplanId, origin)) ?? (await origin.floorplanBytes(facility.floorplanId)),
      );
      const inherited = object(manifest.floorplanPalettes ?? {});
      inherited[facility.floorplanId] = origin.palettesFor(facility.floorplanId);
      manifest.floorplanPalettes = inherited;
    }
  }
  const names = new Set<string>();
  for (const name of doc.objectNames.furniture) {
    if (usedNames.has(name)) {
      names.add(name);
    }
  }
  for (const name of usedNames) {
    names.add(name);
  }
  const region = object(documents['region.json']);
  region.objectNames = { ...doc.objectNames, furniture: [...names] };
  for (const [name, value] of Object.entries(documents)) {
    files.set(name, encoder.encode(JSON.stringify(value)));
  }
  return files;
}

/**
 * 保存元への参照を残して間取りの全階オブジェクトを解放する。
 * @param facility 対象施設
 * @returns なし
 */
export function unloadPackageFloorplan(facility: Facility): void {
  if (!facility.floorplanId) {
    throw new Error('保存元のない間取りはアンロードできません。');
  }
  delete facility.floorplan;
}

/**
 * JSON オブジェクトを検証する。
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
 * 間取りを展開せず、地域の文書だけを検証して作る。
 * @param store 保存元パッケージ
 * @param paletteMaximum 標準色を含む上限
 * @returns 地域文書
 */
export function packageMapDocument(
  store: PackageStore,
  paletteMaximum: 20 | typeof PRESET_LIMIT = PRESET_LIMIT,
): MapDocument {
  const region = object(store.region);
  const info = object(region.mapInfo);
  const drawing = object(region.drawingData);
  const doc = parseMapModelValue(
    {
      ...info,
      ...drawing,
      ...(drawing.lights === undefined ? {} : { lights: readLights(drawing.lights, info) }),
      facilities: cloneForPalette(drawing.facilities),
      labels: cloneForPalette(drawing.labels),
      palettes: store.palettes,
      objectNames: region.objectNames,
      viewport: region.viewport,
    },
    paletteMaximum,
    store.travelModes,
    store.workFormat,
  );
  if (
    doc.lights?.some(
      /**
       * 地域には天井がない。
       * @param light 光源
       * @returns 天井灯か
       */
      light => light.surface === '天井',
    )
  ) {
    throw new Error('地域には天井光源を設置できません。');
  }
  const ids = packageFloorplanIds(region);
  for (const facility of doc.facilities) {
    const id = ids.get(facility.id);
    if (id) {
      facility.floorplanId = id;
      facility.floorplanFurnitureNames = store.namesFor(id);
    }
  }
  const grid = store.editGrid();
  if (grid) {
    doc.editGrid = grid;
  }
  validateFixedDivision(doc);
  return doc;
}

/**
 * 表示色を書き込む要素だけを複製し、保存元の地形やセル集合は読み取り専用で共有する。
 * @param value 展開済みの施設または名称範囲
 * @returns 表示色の展開に使う値
 */
function cloneForPalette(value: unknown): unknown {
  if (!Array.isArray(value)) {
    return value;
  }
  return value.map(
    /**
     * オブジェクトだけを複製し、不正な値は後段の検証に渡す。
     * @param item 保存値
     * @returns 復元用の要素
     */
    (item: unknown) => (item && typeof item === 'object' && !Array.isArray(item) ? { ...item } : item),
  );
}

/**
 * 保存元の一つの間取りを展開・検証し、現在のパレットに合わせる。
 * @param doc 地域文書
 * @param facility 所属施設
 * @param store 保存元
 * @param validated Workerによる全体検証が成功済みか
 * @param paletteMaximum 標準色を含む上限
 * @returns 全階を含む間取り
 */
export async function loadPackageFloorplan(
  doc: MapDocument,
  facility: Facility,
  store: PackageStore,
  validated = false,
  paletteMaximum: 20 | typeof PRESET_LIMIT = PRESET_LIMIT,
): Promise<Floorplan> {
  if (!facility.floorplanId) {
    throw new Error('間取り ID がありません。');
  }
  const saved = object(await store.floorplan(facility.floorplanId, facility.id));
  const floorplan = restorePackageFloorplan(
    doc,
    saved.floorplan,
    store.palettesFor(facility.floorplanId),
    validated,
    paletteMaximum,
  );
  const grid = store.editGrid(facility.floorplanId);
  if (grid) {
    floorplan.editGrid = grid;
  }
  return floorplan;
}

/**
 * 保存済み間取りを、保存元パレットと現在の地域パレットを考慮して復元する。
 * @param doc 地域文書
 * @param value 全階を含む保存間取り
 * @param sourcePalettes 保存元パレット
 * @param validated 配置検証を省略するか
 * @param paletteMaximum 標準色を含む上限
 * @returns 復元した全階の間取り
 */
export function restorePackageFloorplan(
  doc: MapDocument,
  value: unknown,
  sourcePalettes: unknown,
  validated = false,
  paletteMaximum: 20 | typeof PRESET_LIMIT = PRESET_LIMIT,
): Floorplan {
  const raw = unpackFloor(cloneDrawing(value));
  const current = new Set<string>();
  for (const entry of doc.palettes.floorplan) {
    current.add(entry.id);
  }
  const source = object(sourcePalettes);
  const original = new Set<string>();
  if (!Array.isArray(source.floorplan)) {
    throw new Error('保存元のパレットが不正です。');
  }
  for (const entry of source.floorplan) {
    const color = object(entry);
    if (typeof color.id === 'string') {
      original.add(color.id);
    }
  }
  repairPalette(raw);
  const wrapper = { palettes: doc.palettes, facilities: [{ floorplan: raw }] };
  preparePalette(wrapper, paletteMaximum);
  const plan = validated ? restoreFloorplan(raw) : parseFloorplan(raw);
  for (const floor of allFloors(plan)) {
    if (floor.division !== 4) {
      throw new Error('間取りの全階の分割数は4である必要があります。');
    }
  }
  return plan;
  /**
   * 読み込み後に削除されたパレット参照を標準色へ戻す。
   * @param floor 保存用の階
   * @returns なし
   */
  function repairPalette(floor: Record<string, unknown>): void {
    for (const key of ['objects', 'stations', 'labels']) {
      const values = floor[key];
      if (!Array.isArray(values)) {
        continue;
      }
      for (const value of values) {
        const item = object(value);
        const id = item.paletteId;
        if (typeof id === 'string' && !current.has(id)) {
          if (!original.has(id)) {
            throw new Error('参照しているパレットの色がありません。');
          }
          item.paletteId = doc.palettes.floorplan[0].id;
        }
      }
    }
    if (floor.basement) {
      repairPalette(object(floor.basement));
    }
    if (Array.isArray(floor.upperFloors)) {
      for (const upper of floor.upperFloors) {
        repairPalette(object(upper));
      }
    }
  }
}

/**
 * 保存済みの地域から施設と間取りの ID 対応を取得する。
 * @param region 地域 JSON
 * @returns 対応表
 */
export function packageFloorplanIds(region: unknown): Map<string, string> {
  const result = new Map<string, string>();
  if (!region || typeof region !== 'object' || !('drawingData' in region)) {
    throw new Error('地域の形式が不正です。');
  }
  const drawing = region.drawingData;
  if (!drawing || typeof drawing !== 'object' || !('facilities' in drawing) || !Array.isArray(drawing.facilities)) {
    throw new Error('施設一覧が不正です。');
  }
  for (const value of drawing.facilities) {
    if (!value || typeof value !== 'object') {
      throw new Error('施設の形式が不正です。');
    }
    if (
      'floorplanId' in value &&
      typeof value.floorplanId === 'string' &&
      'id' in value &&
      typeof value.id === 'string'
    ) {
      result.set(value.id, value.floorplanId);
    }
  }
  return result;
}
