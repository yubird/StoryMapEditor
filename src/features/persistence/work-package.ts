/**
 * @file 作品の目録と各図面を照合し、地域単位の読取、共有設定の更新と作品全体の書出しを担う。
 * @see [保存と読み込み](../../../docs/specs/L1/io.package-file.md)
 * @see [共有色の使用箇所](../../../docs/specs/L5/editor.brush-fill-and-palettes.md)
 */
import { cloneDrawing, tileLayer } from '../../models/tile-layer.ts';
import {
  savedDrafts,
  validateDraftImages,
  inspectDraftImages,
  type DraftIssue,
  type DraftImages,
} from '../draft-images/model.ts';
import type { WorldPosition } from '../world/position.ts';
import { regionRouteReferences, restoreRegionGraph, writeRegionGraph } from '../track/graph-file.ts';
import { readRailRoutes, saveRailRoutes } from '../routing/rail-persistence.ts';
import { checkLegacyRoutes, readRoutes, readTravelPresets, saveTravelPresets } from '../routing/persistence.ts';
import type { LineRoute } from '../routing/network.ts';
import type { TravelMode } from '../routing/travel-mode.ts';
import { checkWorkTunnels } from '../tunnel/persistence.ts';
import { readLightPresets, saveLightPresets } from '../lights/persistence.ts';
import type { Preset } from '../lights/model.ts';
import { isCompressedEntry, unpackEntry } from './work-compression.ts';
import type { DrawingGrid } from '../canvas/drawing-grid.ts';
import { createPackageZip, PackageZip } from './package-zip.ts';
import {
  supportsRailRoutes,
  isReadableWorkFormat,
  readPackageFormat,
  supportsDimensionSettings,
  supportsDraftImages,
  type PackageFormat,
} from './package-format.ts';
import { parseWorldRegions, type WorldRegion } from '../world/regions.ts';
import { worldCreationError } from '../world/model.ts';
import { parseCommentData, pruneUnusedScenarioItems, type CommentData, type ScenarioLayer } from '../comments/model.ts';
import type { WorldState } from '../world/editing.ts';
import { defaultPalettes } from '../palette/palette.ts';
import { validateWorldPalette } from '../world/palette.ts';
import { savedPaletteReferences, replaceSavedPaletteReferences } from '../palette/saved-references.ts';
import { parseLandmarks, type WorldLandmark } from '../world/landmarks.ts';
import type { PaletteColor } from '../palette/palette.ts';
import { worldState } from '../world/editing.ts';
import type { WorldDocument } from '../world/model.ts';
import type { CellKey, Paint } from '../../models/map.ts';
import { readRangeAppearance } from '../labels/appearance.ts';
import { readWriting } from '../labels/writing.ts';
import { MAP_MIN_SIZE, MAP_MAX_SIZE } from '../map/limits.ts';
import { PackageStore, floorBytesForSave, writtenWorkPackages } from './package-store.ts';
import { SavedLayers } from './serialization.ts';
import { encodePackageFiles, packageFloorplanIds, packageMapDocument } from './package-file.ts';
import type { MapDocument } from '../../models/map.ts';
import { parsePresets, serializePresets } from '../fixture-presets/persistence.ts';
import type { PresetCollection } from '../fixture-presets/model.ts';
import { serializeFixtureFloorplan } from '../fixture-presets/floorplan-serialization.ts';
import {
  floorDrawings,
  retainMaskIds,
  checkSourceTileFormat,
  saveDrawingTiles,
  WORLD_TERRAIN,
  TILED_WORK_FORMAT,
  WorkTileArchive,
  type TileFiles,
} from './work-tiles.ts';

export type WorkRegionUpdate = {
  id: string;
  doc: MapDocument;
  ids: ReadonlyMap<string, string>;
  sources: ReadonlyMap<string, PackageStore>;
  thumbnail: Uint8Array<ArrayBuffer>;
};

const gridsByPackage = new WeakMap<Blob, ReadonlyMap<string, DrawingGrid>>();

/**
 * ZIPのバイト列と同じセッション内で、編集用の座標対応を保持する。
 * @param files 出力ファイル
 * @param grids 図面ごとの座標の対応
 * @returns 作品パッケージ
 */
async function zipWithGrids(files: TileFiles, grids: ReadonlyMap<string, DrawingGrid>): Promise<Blob> {
  const blob = await createPackageZip(files, true, true);
  writtenWorkPackages.add(blob);
  if (grids.size) {
    gridsByPackage.set(blob, grids);
  }
  return blob;
}

/**
 * 保存後の図面座標を記録する。
 * @param grids 図面の対応表
 * @param path 図面パス
 * @param grid 編集後の座標
 * @returns なし
 */
function retainGrid(grids: Map<string, DrawingGrid>, path: string, grid?: DrawingGrid): void {
  if (grid) {
    grids.set(path, grid);
  } else {
    grids.delete(path);
  }
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const decoder = new TextDecoder('utf-8', { fatal: true });
/**
 * マニフェストが対応する作品形式を指定しているか検証する。
 * @param value 保存形式番号
 * @returns なし
 */
function requireWorkFormat(value: unknown): void {
  const format = readPackageFormat(value);
  const label = `v${format.formatVersion}.${format.subsetVersion}`;
  if (isReadableWorkFormat(format)) {
    return;
  }
  const guidance =
    format.formatVersion >= TILED_WORK_FORMAT.formatVersion
      ? '対応する新しいStoryMapEditorへ更新してください。'
      : ['v12.0', 'v13.0', 'v13.1', 'v14.0', 'v14.1'].includes(label)
        ? 'StoryMapConverterで変換してください。対応形式はv15.0・v15.1です。'
        : '対応形式はv15.0・v15.1です。';
  throw new Error(`対応していない作品の保存形式 ${label} です。${guidance}`);
}

/**
 * ワールドの任意表示位置を検証する。
 * @param value 保存値
 * @returns 有効な表示位置または未設定
 */
function worldViewport(value: unknown): import('../../models/map.ts').MapViewport | undefined {
  if (value === undefined) {
    return undefined;
  }
  const data = object(value);
  const { zoom, left, top } = data;
  if (
    typeof zoom !== 'number' ||
    !Number.isFinite(zoom) ||
    zoom < 0.05 / 16 ||
    zoom > 4 ||
    typeof left !== 'number' ||
    !Number.isFinite(left) ||
    left < 0 ||
    left > Number.MAX_SAFE_INTEGER ||
    typeof top !== 'number' ||
    !Number.isFinite(top) ||
    top < 0 ||
    top > Number.MAX_SAFE_INTEGER
  ) {
    throw new Error('ワールドの表示位置が不正です。');
  }
  return { zoom, left, top };
}

/**
 * 編集中の地点を保存形式に合わせる。
 * @param position 編集位置
 * @returns 保存位置
 */
function savedWorldPosition(position: WorldPosition): WorldPosition {
  return { ...position, anchor: position.anchor ?? 'center' };
}

/**
 * コメントのうちワールド上の地点だけを保存形式に合わせる。
 * @param data コメントと構成
 * @returns 保存用のコメント一覧
 */
function savedComments(data: CommentData): CommentData {
  return {
    ...data,
    comments: data.comments.map(
      /**
       * ワールド上の位置を明示する。
       * @param item コメント
       * @returns 保存用のコメント
       */
      item => (item.commentTarget === 'world' ? { ...item, position: savedWorldPosition(item.position) } : item),
    ),
  };
}

/**
 * 地域ポイントと目印を同一形式で出力する。
 * @param state ワールド
 * @returns 保存用の記号一覧
 */
function savedMarkers(state: WorldState) {
  const regionPoints = state.regions.map(
    /**
     * 地域の表示設定を保存する。
     * @param region 地域
     * @returns 地域ポイント
     */
    region => savedRegionPoint(region),
  );
  const landmarks = state.landmarks.map(
    /**
     * 目印の位置を明示する。
     * @param item 目印
     * @returns 保存用の目印
     */
    item => ({ ...item, position: savedWorldPosition(item.position) }),
  );
  return { regionPoints, landmarks };
}

/**
 * 地域ポイントの表示設定を作品形式に変換する。
 * @param region 編集中の地域
 * @returns 保存データ
 */
function savedRegionPoint(region: WorldRegion): Record<string, unknown> {
  const { id, position, fontSize, labelSide, writing } = region;
  return {
    regionId: id,
    position: savedWorldPosition(position),
    labelGap: region.labelGap ?? 0,
    showLabel: region.showLabel ?? true,
    ...(fontSize === undefined ? {} : { fontSize }),
    ...(labelSide === undefined ? {} : { labelSide }),
    ...(writing === undefined ? {} : { writing }),
  };
}

/**
 * 地域のない新規作品を保存用ZIPへ変換する。
 * @param state ワールド編集状態
 * @param savedTimestamp 保存日時
 * @returns 作品パッケージ
 */
export async function encodeNewWork(state: WorldState, savedTimestamp: string): Promise<Blob> {
  if (state.regions.length) {
    throw new Error('地域を含む作品の保存には地域データが必要です。');
  }
  const info = state.info;
  const error = worldCreationError(info.name, info.cols, info.rows, info.cellKilometers, info.wideWorldApproved);
  if (error) {
    throw new Error(error);
  }
  const palette = validateWorldPalette(state.palette);
  const markers = savedMarkers(state);
  parseLandmarks(
    markers.landmarks,
    info.cols,
    info.rows,
    new Set(
      palette.map(
        /**
         * 色IDを取り出す。
         * @param entry 色
         * @returns ID
         */
        entry => entry.id,
      ),
    ),
  );
  const commentData = { ...state.commentData };
  pruneUnusedScenarioItems(commentData);
  const drawingData = {
    routes: state.drawing.routes ?? [],
    paint: state.drawing.paint,
    labels: cloneDrawing(state.drawing.labels),
    ...markers,
  };
  const files: TileFiles = new Map();
  const encoder = new TextEncoder();
  await saveDrawingTiles(files, 'world', drawingData, object(info), 'world');
  const documents: Record<string, unknown> = {
    'manifest.json': { fileInfo: { format: { ...TILED_WORK_FORMAT }, savedTimestamp }, regions: [] },
    'world.json': {
      worldInfo: info,
      draftImages: savedDrafts(state.draftImages, []),
      ...(state.viewport === undefined ? {} : { viewport: worldViewport(state.viewport) }),
      drawingData,
      scenarioLayers: state.scenarioLayers,
      indexes: { furnitureNames: {} },
    },
    'palettes.json': { world: state.palette, ...defaultPalettes() },
    'travel-presets.json': saveTravelPresets(state.travelModes),
    'light-presets.json': saveLightPresets(state.lightPresets),
    'fixture-presets.json': { doors: [], windows: [] },
    'comments.json': savedComments(commentData),
  };
  for (const [path, value] of Object.entries(documents)) {
    files.set(path, encoder.encode(JSON.stringify(value)));
  }
  const grids = new Map<string, DrawingGrid>();
  retainGrid(grids, 'world', state.drawing.editGrid);
  const blob = await zipWithGrids(files, grids);
  const restored = await WorkPackage.open(blob);
  restored.drawingBase(true);
  return blob;
}

/**
 * 保存データのオブジェクトを検証する。
 * @param value 入力値
 * @returns オブジェクト
 */
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('作品パッケージのJSONが不正です。');
  }
  return value as Record<string, unknown>;
}

/**
 * 作品のパレットを標準色と40色上限で検証する。
 * @param value 保存値
 * @returns 検証済みの色
 */
function workPalette(value: unknown): PaletteColor[] {
  if (!Array.isArray(value)) {
    throw new Error('作品のパレットが不正です。');
  }
  const entries: PaletteColor[] = [];
  for (const raw of value) {
    const item = object(raw);
    if (typeof item.id !== 'string' || typeof item.name !== 'string' || typeof item.color !== 'string') {
      throw new Error('作品のパレットが不正です。');
    }
    entries.push({ id: item.id, name: item.name, color: item.color });
  }
  return validateWorldPalette(entries);
}

/**
 * ZIP内のJSONを読み取る。
 * @param zip 保存元
 * @param path ファイル名
 * @returns JSONの値
 */
async function readJson(zip: PackageZip, path: string): Promise<unknown> {
  try {
    return JSON.parse(decoder.decode(await zip.read(path)));
  } catch (error) {
    throw new Error(`${path} を読み込めません: ${error instanceof Error ? error.message : '形式が不正です。'}`);
  }
}

/**
 * 指定した図面と子階のタイルを取り除く。
 * @param files 保存ファイル
 * @param path 図面パス
 * @returns なし
 */
function removeTiles(files: TileFiles, path: string): void {
  const prefix = `tiles/${path}/`;
  for (const name of files.keys()) {
    if (name.startsWith(prefix)) {
      files.delete(name);
    }
  }
}

/**
 * 保存用の間取りを各階のメタデータとタイルに分ける。
 * @param files ファイル一覧
 * @param path 間取りパス
 * @param plan 保存する間取り
 * @param previous 前回の間取り
 * @param grids 保存元と編集中の座標の対応
 * @returns 完了
 */
async function writeTiledPlan(
  files: TileFiles,
  path: string,
  plan: unknown,
  previous: unknown,
  grids: { source?: DrawingGrid; target?: DrawingGrid },
): Promise<void> {
  const prior = previous === undefined ? undefined : floorDrawings(previous);
  const floors = floorDrawings(plan);
  for (const id of prior?.keys() ?? []) {
    if (!floors.has(id)) {
      removeTiles(files, `${path}/${id}`);
    }
  }
  for (const [id, floor] of floors) {
    const old = prior?.get(id);
    if (old) {
      retainMaskIds(floor, old);
    }
    await saveDrawingTiles(files, `${path}/${id}`, floor, floor, 'floor', grids);
  }
}

/** 地域の参照と未展開ファイルを保持する作品パッケージ。地域や間取りの内容は個別検証が必要。 */
export class WorkPackage {
  private readonly zip: PackageZip;
  readonly world: Record<string, unknown>;
  readonly regions: WorldRegion[];
  readonly format: PackageFormat;
  readonly floorplans: ReadonlyMap<string, readonly string[]>;
  readonly palette: PaletteColor[];
  readonly landmarks: WorldLandmark[];
  readonly commentData: CommentData;
  readonly fixturePresets: PresetCollection;
  readonly lightPresets: Preset[];
  readonly travelModes: TravelMode[];
  private readonly routes: LineRoute[];
  readonly tiles: WorkTileArchive;
  private readonly grids: ReadonlyMap<string, DrawingGrid>;
  private readonly removedUnusedScenarioItems: boolean;
  /**
   * 目録と作品を保持する。
   * @param format 読み込み時の形式
   * @param zip 保存元
   * @param world ワールドJSON
   * @param regions 地域ポイント
   * @param floorplans 地域ごとの間取りID
   * @param palette ワールド用パレット
   * @param landmarks 目印
   * @param commentData コメント
   * @param travelModes 作品の移動手段
   * @param routes ワールドのルート
   * @param lightPresets 光源プリセット
   * @param fixturePresets 建具プリセット
   * @param tiles タイルの保存元
   * @param grids 編集座標の対応
   * @returns なし
   */
  private constructor(
    format: PackageFormat,
    zip: PackageZip,
    world: Record<string, unknown>,
    regions: WorldRegion[],
    floorplans: ReadonlyMap<string, readonly string[]>,
    palette: PaletteColor[],
    landmarks: WorldLandmark[],
    commentData: CommentData,
    travelModes: TravelMode[],
    routes: LineRoute[],
    lightPresets: Preset[],
    fixturePresets: PresetCollection,
    tiles: WorkTileArchive,
    grids: ReadonlyMap<string, DrawingGrid>,
  ) {
    this.format = format;
    this.travelModes = travelModes;
    this.routes = routes;
    this.removedUnusedScenarioItems = pruneUnusedScenarioItems(commentData);
    this.commentData = commentData;
    this.zip = zip;
    this.world = world;
    this.regions = regions;
    this.floorplans = floorplans;
    this.palette = palette;
    this.landmarks = landmarks;
    this.lightPresets = lightPresets;
    this.fixturePresets = fixturePresets;
    this.tiles = tiles;
    this.grids = grids;
  }

  /**
   * 作品の構造と目録・地域ポイントの対応を検証する。
   * @param file パッケージ
   * @returns 未展開の地域を保持する作品
   */
  static async open(file: Blob): Promise<WorkPackage> {
    return WorkPackage.read(file, requireWorkFormat);
  }

  /**
   * 形式を検査した後、共通の構造検証を行う。
   * @param file パッケージ
   * @param checkFormat 形式を検証し必要なら検証用JSONの変換処理を返す関数
   * @param draftIssues 変換アプリの診断時だけ不正配置を収集する配列
   * @param checkLegacyPresets 旧形式のプリセット検証
   * @returns 検証済みの作品
   */
  static async read(
    file: Blob,
    checkFormat: (
      value: unknown,
    ) => void | ((world: Record<string, unknown>, comments: Record<string, unknown>) => void),
    draftIssues?: DraftIssue[],
    checkLegacyPresets?: (value: unknown) => void,
  ): Promise<WorkPackage> {
    const zip = await PackageZip.open(file);
    const manifest = object(await readJson(zip, 'manifest.json'));
    const fileInfo = object(manifest.fileInfo);
    const prepare = checkFormat(fileInfo.format);
    const timestamp = fileInfo.savedTimestamp;
    if (
      typeof timestamp !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(timestamp) ||
      !Number.isFinite(Date.parse(timestamp)) ||
      new Date(timestamp).toISOString() !== timestamp.replace(/Z$/, timestamp.includes('.') ? 'Z' : '.000Z')
    ) {
      throw new Error('作品の保存日時が不正です。');
    }
    if (!Array.isArray(manifest.regions)) {
      throw new Error('地域目録が不正です。');
    }
    const expected = new Set(['manifest.json', 'world.json', 'palettes.json', 'comments.json']);
    const floorplans = new Map<string, readonly string[]>();
    const planIds = new Set<string>();
    expected.add('fixture-presets.json');
    expected.add('light-presets.json');
    expected.add('travel-presets.json');
    for (const raw of manifest.regions) {
      const region = object(raw);
      const id = region.regionId;
      if (typeof id !== 'string' || !uuid.test(id) || floorplans.has(id) || !Array.isArray(region.floorplans)) {
        throw new Error('地域目録のIDが不正または重複しています。');
      }
      const plans: string[] = [];
      for (const plan of region.floorplans) {
        if (typeof plan !== 'string' || !uuid.test(plan) || planIds.has(plan)) {
          throw new Error('間取り目録のIDが不正または重複しています。');
        }
        plans.push(plan);
        planIds.add(plan);
        expected.add(`regions/${id}/floorplans/${plan}.json`);
      }
      floorplans.set(id, plans);
      expected.add(`regions/${id}/region.json`);
      expected.add(`regions/${id}/thumbnail.png`);
    }
    const tileNames: string[] = [];
    for (const name of zip.names()) {
      if (expected.delete(name)) {
        continue;
      }
      if (!name.startsWith('tiles/')) {
        throw new Error('作品パッケージのファイル一覧が不正です。');
      }
      tileNames.push(name);
    }
    if (expected.size) {
      throw new Error('作品パッケージのファイル一覧が不正です。');
    }
    const format = readPackageFormat(fileInfo.format);
    const tiles = new WorkTileArchive(tileNames, floorplans, zip.read.bind(zip), format);
    const world = object(await readJson(zip, 'world.json'));
    const info = object(world.worldInfo);
    const drawing = object(world.drawingData);
    const comments = object(await readJson(zip, 'comments.json'));
    if ('draftImages' in world) {
      if (!supportsDraftImages(readPackageFormat(fileInfo.format))) {
        throw new Error('この保存形式では下書き画像を使用できません。');
      }
      if (draftIssues) {
        const issues = inspectDraftImages(world.draftImages, floorplans, planIds);
        for (const issue of issues) {
          draftIssues.push(issue);
        }
        // 診断専用のモデルに不正な値を渡さない。原本のZIPは修復時まで変更しない。
        if (issues.length) {
          delete world.draftImages;
        }
      } else {
        validateDraftImages(world.draftImages, floorplans, planIds);
      }
    }
    prepare?.(world, comments);
    worldViewport(world.viewport);
    if (
      typeof info.name !== 'string' ||
      typeof info.cols !== 'number' ||
      typeof info.rows !== 'number' ||
      typeof info.cellKilometers !== 'number' ||
      typeof info.wideWorldApproved !== 'boolean' ||
      worldCreationError(info.name, info.cols, info.rows, info.cellKilometers, info.wideWorldApproved) ||
      !['top', 'right', 'bottom', 'left'].includes(String(info.north))
    ) {
      throw new Error('ワールドの設定が不正です。');
    }
    const regions = parseWorldRegions(drawing.regionPoints, info.cols, info.rows);
    if (
      regions.length !== floorplans.size ||
      regions.some(
        /**
         * 目録にない地域を調べる。
         * @param region 地域ポイント
         * @returns 目録外ならtrue
         */
        region => !floorplans.has(region.id),
      )
    ) {
      throw new Error('地域ポイントと地域目録が一致しません。');
    }
    const furnitureNames = object(object(world.indexes).furnitureNames);
    if (Object.keys(furnitureNames).length !== planIds.size) {
      throw new Error('家具名索引と間取り目録が一致しません。');
    }
    for (const [id, names] of Object.entries(furnitureNames)) {
      if (
        !planIds.has(id) ||
        !Array.isArray(names) ||
        names.length > 100000 ||
        new Set(names).size !== names.length ||
        names.some(
          /**
           * 家具名を検査する。
           * @param name 名称
           * @returns 不正か
           */
          name => typeof name !== 'string' || !name.trim() || name.length > 300,
        )
      ) {
        throw new Error('家具名索引が不正です。');
      }
    }
    const palettes = object(await readJson(zip, 'palettes.json'));
    const palette = workPalette(palettes.world);
    const colors = new Set(
      palette.map(
        /**
         * パレットのIDを取り出す。
         * @param entry 色
         * @returns 色ID
         */
        entry => entry.id,
      ),
    );
    workPalette(palettes.map);
    workPalette(palettes.floorplan);
    const landmarks = parseLandmarks(drawing.landmarks, info.cols, info.rows, colors);
    const parsed = parseCommentData(world.scenarioLayers, comments, floorplans, info.cols, info.rows);
    const rawFixtures = object(await readJson(zip, 'fixture-presets.json'));
    if (format.formatVersion < 14) {
      checkLegacyPresets?.(rawFixtures);
    }
    const fixturePresets = parsePresets(rawFixtures, undefined, supportsDimensionSettings(format));
    const rawLights = object(await readJson(zip, 'light-presets.json'));
    const lightPresets = readLightPresets(rawLights);
    if ('trackGraph' in drawing) {
      throw new Error('ワールドには線路の接続網を設定できません。');
    }
    if ('railRoutes' in drawing) {
      throw new Error('ワールドには軌道ルートを設定できません。');
    }
    const travelModes = readTravelPresets(await readJson(zip, 'travel-presets.json'), format);
    const routes = readRoutes(drawing.routes, worldState(info as unknown as WorldDocument).drawing, travelModes, {
      regions,
      landmarks,
    });
    await tiles.restore('world', drawing, info, 'world');
    return new WorkPackage(
      format,
      zip,
      world,
      regions,
      floorplans,
      palette,
      landmarks,
      parsed.data,
      travelModes,
      routes,
      lightPresets,
      fixturePresets,
      tiles,
      gridsByPackage.get(file) ?? new Map(),
    );
  }

  /**
   * 目録にある地域ファイルを展開する。
   * @param id 地域ID
   * @returns 地域JSONのバイト列
   */
  async regionBytes(id: string): Promise<Uint8Array<ArrayBuffer>> {
    if (!this.floorplans.has(id)) {
      throw new Error('指定された地域がありません。');
    }
    return this.zip.read(`regions/${id}/region.json`);
  }
  /**
   * 検証Workerへ渡す固定済みパッケージを返す。
   * @param なし
   * @returns 保存元Blob
   */
  sourceBlob(): Blob {
    return this.zip.file;
  }

  /**
   * 地域と間取りで共有するパレットを返す。
   * @param なし
   * @returns 共有パレット
   */
  async sharedPalettes(): Promise<MapDocument['palettes']> {
    const palettes = object(await readJson(this.zip, 'palettes.json'));
    return { map: workPalette(palettes.map), floorplan: workPalette(palettes.floorplan) };
  }

  /**
   * 共有プリセットを検証して置き換えた新しいパッケージを作る。
   * @param presets 保存する一覧
   * @returns 元ファイルを変更しない作品
   */
  async replaceFixturePresets(presets: PresetCollection): Promise<Blob> {
    const validated = serializePresets(presets);
    const files = await this.copyFilesForSave();
    files.set('fixture-presets.json', new TextEncoder().encode(JSON.stringify(validated)));
    const blob = await zipWithGrids(files, this.grids);
    await WorkPackage.open(blob);
    return blob;
  }

  /**
   * 保存済み作品の削除色参照を置換した一時パッケージを作る。
   * @param next 確定するパレット
   * @param thumbnail 地域のサムネイル生成処理
   * @returns 元ファイルを変更しない一時作品
   */
  async replaceSharedPalettes(
    next: MapDocument['palettes'],
    thumbnail: (doc: MapDocument) => Promise<Uint8Array<ArrayBuffer>>,
  ): Promise<WorkPackage> {
    const original = await this.sharedPalettes();
    const removed = { map: new Set<string>(), floorplan: new Set<string>() };
    for (const scope of ['map', 'floorplan'] as const) {
      const validated = workPalette(next[scope]);
      const ids = new Set(
        validated.map(
          /**
           * 色IDを得る。
           * @param entry 色
           * @returns 色ID
           */
          entry => entry.id,
        ),
      );
      for (const entry of original[scope]) {
        if (!ids.has(entry.id)) {
          removed[scope].add(entry.id);
        }
      }
    }
    const files = await this.copyFilesForSave();
    const encoder = new TextEncoder();
    for (const region of this.regions) {
      const regionPath = `regions/${region.id}/region.json`;
      const data = object(JSON.parse(decoder.decode(await unpackEntry(files.get(regionPath)!))));
      if (replaceSavedPaletteReferences(object(data.drawingData), false, removed.map, next.map[0].id)) {
        files.set(regionPath, encoder.encode(JSON.stringify(data)));
      }
      for (const planId of this.floorplans.get(region.id) ?? []) {
        const path = `regions/${region.id}/floorplans/${planId}.json`;
        const plan = object(JSON.parse(decoder.decode(await unpackEntry(files.get(path)!))));
        if (replaceSavedPaletteReferences(object(plan.floorplan), true, removed.floorplan, next.floorplan[0].id)) {
          files.set(path, encoder.encode(JSON.stringify(plan)));
        }
      }
    }
    const palettes = object(JSON.parse(decoder.decode(files.get('palettes.json')!)));
    palettes.map = next.map;
    palettes.floorplan = next.floorplan;
    files.set('palettes.json', encoder.encode(JSON.stringify(palettes)));
    const temporary = await WorkPackage.open(await zipWithGrids(files, this.grids));
    for (const region of temporary.regions) {
      const loaded = await temporary.loadRegion(region.id);
      files.set(`regions/${region.id}/thumbnail.png`, await thumbnail(loaded.document));
    }
    return WorkPackage.open(await zipWithGrids(files, this.grids));
  }

  /**
   * 保存済み作品に含まれる指定色の使用箇所を列挙する。
   * @param scope 地域または間取り
   * @param paletteId 色ID
   * @param excludeRegion 編集中の地域ID、省略時は全地域
   * @returns 地域名と施設名を含む使用箇所
   */
  async paletteUsages(scope: 'map' | 'floorplan', paletteId: string, excludeRegion?: string): Promise<string[]> {
    const usages: string[] = [];
    for (const region of this.regions) {
      if (region.id === excludeRegion) {
        continue;
      }
      for (const name of await this.regionPaletteUsages(region.id, scope, paletteId)) {
        usages.push(name);
      }
    }
    return usages;
  }

  /**
   * 指定地域の保存項目だけから色の使用箇所を得る。
   * @param id 地域ID
   * @param scope 地域または間取り
   * @param paletteId 色ID
   * @param name 地域名の上書き
   * @returns 使用箇所
   */
  async regionPaletteUsages(
    id: string,
    scope: 'map' | 'floorplan',
    paletteId: string,
    name?: string,
  ): Promise<string[]> {
    const store = await this.regionStore(id, undefined, false);
    const data = object(store.region);
    const drawing = object(data.drawingData);
    const regionName = name ?? String(object(data.mapInfo).name);
    const usages: string[] = [];
    if (scope === 'map') {
      for (const item of savedPaletteReferences(drawing, false)) {
        if (item.paletteId === paletteId) {
          usages.push(`${regionName}：${item.name}`);
        }
      }
      return usages;
    }
    if (!Array.isArray(drawing.facilities)) {
      throw new Error('施設一覧が不正です。');
    }
    for (const raw of drawing.facilities) {
      const facility = object(raw);
      if (typeof facility.floorplanId !== 'string' || typeof facility.id !== 'string') {
        continue;
      }
      for (const item of await store.floorplanPaletteReferences(facility.floorplanId, facility.id)) {
        if (item.paletteId === paletteId) {
          usages.push(`${regionName} ＞ ${String(facility.name)}：${item.name}`);
        }
      }
    }
    return usages;
  }

  /**
   * 作品内の地域を既存の地域・間取り読込処理へ接続する保存元を作る。
   * @param id 地域ID
   * @param capture 検証したタイルの取得先
   * @param hydrate 地域のタイルを展開するか
   * @returns 地域の保存元
   */
  async regionStore(id: string, capture?: TileFiles, hydrate = true): Promise<PackageStore> {
    const plans = this.floorplans.get(id);
    if (!plans) {
      throw new Error('指定された地域がありません。');
    }
    const palettes = object(await readJson(this.zip, 'palettes.json'));
    const indexes = object(this.world.indexes);
    const names = object(indexes.furnitureNames);
    const furnitureNames: Record<string, unknown> = {};
    for (const plan of plans) {
      if (!Array.isArray(names[plan])) {
        throw new Error('間取りの家具名索引がありません。');
      }
      furnitureNames[plan] = names[plan];
    }
    const path = `regions/${id}`;
    const region = object(await readJson(this.zip, path + '/region.json'));
    if (supportsRailRoutes(this.format)) {
      restoreRegionGraph(region);
    } else if ('trackGraph' in object(region.drawingData)) {
      throw new Error('この保存形式では線路の接続網を使用できません。');
    }
    checkWorkTunnels(object(region.drawingData).tunnels);
    if (hydrate) {
      await this.tiles.restore(path, object(region.drawingData), object(region.mapInfo), 'region', capture);
    }
    return PackageStore.fromWork(
      this.zip,
      id,
      region,
      { map: palettes.map, floorplan: palettes.floorplan },
      plans,
      furnitureNames,
      this.travelModes,
      this.format,
      this.tiles,
      this.grids,
    );
  }

  /**
   * 作品内の地域を40色上限で検証し編集用に復元する。
   * @param id 地域ID
   * @param capture 検証したタイルの取得先
   * @returns 地域モデルと未表示の間取りの保存元
   */
  async loadRegion(id: string, capture?: TileFiles): Promise<{ document: MapDocument; store: PackageStore }> {
    const store = await this.regionStore(id, capture);
    const document = packageMapDocument(store);
    for (const comment of this.commentData.comments) {
      if (comment.regionId === id) {
        let bounds = document;
        if (comment.commentTarget === 'floorplan') {
          const saved = object(
            await store.floorplan(
              comment.floorplanId!,
              document.facilities.find(
                /**
                 * 所属施設を探す。
                 * @param item 施設
                 * @returns 一致か
                 */
                item => item.floorplanId === comment.floorplanId,
              )?.id ?? '',
            ),
          );
          const root = object(saved.floorplan);
          const floors = [
            root,
            ...(root.basement ? [object(root.basement)] : []),
            ...((root.upperFloors ?? []) as unknown[]).map(object),
          ];
          const floor = floors.find(
            /**
             * 階を探す。
             * @param item 階
             * @returns 一致か
             */
            item => item.floorId === comment.floorId,
          );
          if (!floor) {
            throw new Error('コメントの階がありません。');
          }
          bounds = floor as unknown as MapDocument;
        }
        const p = comment.position;
        if (p.X >= bounds.cols || p.Y >= bounds.rows || p.SX >= bounds.division || p.SY >= bounds.division) {
          throw new Error('コメントの座標が図面の範囲外です。');
        }
      }
    }
    return { document, store };
  }

  /**
   * 地域ポイントの表示に必要な名称と基準セル寸法を読む。
   * @param id 地域ID
   * @returns 地域の概要
   */
  async regionSummary(id: string): Promise<{ name: string; cols: number; rows: number }> {
    if (!this.floorplans.has(id)) {
      throw new Error('指定された地域がありません。');
    }
    const region = object(await readJson(this.zip, `regions/${id}/region.json`));
    const info = object(region.mapInfo);
    if (
      typeof info.name !== 'string' ||
      !info.name.trim() ||
      info.name.length > 300 ||
      typeof info.cols !== 'number' ||
      typeof info.rows !== 'number' ||
      !Number.isInteger(info.cols) ||
      !Number.isInteger(info.rows) ||
      info.cols < MAP_MIN_SIZE ||
      info.rows < MAP_MIN_SIZE ||
      info.cols > MAP_MAX_SIZE ||
      info.rows > MAP_MAX_SIZE
    ) {
      throw new Error('地域の名称または寸法が不正です。');
    }
    return { name: info.name, cols: info.cols, rows: info.rows };
  }

  /**
   * 地域と寸法が一致するPNGサムネイルを展開する。
   * @param id 地域ID
   * @returns PNGのバイト列
   */
  async thumbnailBytes(id: string): Promise<Uint8Array<ArrayBuffer>> {
    if (!this.floorplans.has(id)) {
      throw new Error('指定された地域がありません。');
    }
    const bytes = await this.zip.read(`regions/${id}/thumbnail.png`);
    const info = await this.regionSummary(id);
    const signature = [137, 80, 78, 71, 13, 10, 26, 10];
    if (
      bytes.length < 33 ||
      signature.some(
        /**
         * PNG署名を確認する。
         * @param byte 期待値
         * @param index 位置
         * @returns 不一致か
         */
        (byte, index) => bytes[index] !== byte,
      )
    ) {
      throw new Error('地域サムネイルのPNG形式が不正です。');
    }
    const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (
      header.getUint32(8) !== 13 ||
      String.fromCharCode(...bytes.subarray(12, 16)) !== 'IHDR' ||
      header.getUint32(16) !== info.cols ||
      header.getUint32(20) !== info.rows
    ) {
      throw new Error('地域サムネイルの寸法が地域と一致しません。');
    }
    return bytes;
  }

  /**
   * 目録にある間取りファイルを展開する。
   * @param regionId 地域ID
   * @param planId 間取りID
   * @returns 間取りJSONのバイト列
   */
  async floorplanBytes(regionId: string, planId: string): Promise<Uint8Array<ArrayBuffer>> {
    if (!this.floorplans.get(regionId)?.includes(planId)) {
      throw new Error('指定された間取りがありません。');
    }
    return this.zip.read(`regions/${regionId}/floorplans/${planId}.json`);
  }

  /**
   * 保存元の全ファイルを展開し、破損時は保存を中止できるようにする。
   * @param なし
   * @returns ファイル名と検証済みバイト列
   */
  async copyFiles(): Promise<Map<string, Uint8Array<ArrayBuffer>>> {
    const files = new Map<string, Uint8Array<ArrayBuffer>>();
    for (const name of this.zip.names()) {
      files.set(name, await this.zip.read(name));
    }
    return files;
  }

  /**
   * 保存用コピーの形式を更新し、共有プリセットを反映する。
   * @param presets 保存する光源プリセット
   * @param travelModes 作品の移動手段
   * @returns 保存用ファイル一覧
   */
  private async copyFilesForSave(
    presets = this.lightPresets,
    travelModes = this.travelModes,
  ): Promise<Map<string, Uint8Array<ArrayBuffer>>> {
    const files: TileFiles = new Map();
    for (const name of this.zip.names()) {
      if (!supportsRailRoutes(this.format) && name.endsWith('/region.json')) {
        const region = object(await readJson(this.zip, name));
        checkLegacyRoutes(object(region.drawingData));
      }
      const floor = name.startsWith('regions/') && name.includes('/floorplans/') && name.endsWith('.json');
      const bytes = floor ? await floorBytesForSave(this.zip, name, this.format) : await this.zip.readForSave(name);
      if (name.endsWith('/index.json')) {
        await checkSourceTileFormat(name, bytes, this.format);
      }
      files.set(name, bytes);
    }
    const encoder = new TextEncoder();
    const manifest = object(JSON.parse(decoder.decode(files.get('manifest.json'))));
    requireWorkFormat(object(manifest.fileInfo).format);
    object(manifest.fileInfo).format = TILED_WORK_FORMAT;
    files.set('manifest.json', encoder.encode(JSON.stringify(manifest)));
    files.set('travel-presets.json', encoder.encode(JSON.stringify(saveTravelPresets(travelModes))));
    files.set('light-presets.json', encoder.encode(JSON.stringify(saveLightPresets(presets))));
    if (this.removedUnusedScenarioItems) {
      files.set('comments.json', new TextEncoder().encode(JSON.stringify(savedComments(this.commentData))));
    }
    return files;
  }

  /**
   * 編集した地域と間取りを作品へ書き戻す。
   * @param id 地域ID
   * @param doc 編集文書
   * @param ids 施設と間取りの対応
   * @param sources 未展開間取りの保存元
   * @param thumbnail 地域と同寸法のPNG
   * @param savedTimestamp 保存日時
   * @param state 新規地域を含むワールド状態
   * @param removedFloorplan 削除色のID
   * @returns 検証済み作品
   */
  async encodeRegion(
    id: string,
    doc: MapDocument,
    ids: ReadonlyMap<string, string>,
    sources: ReadonlyMap<string, PackageStore>,
    thumbnail: Uint8Array<ArrayBuffer>,
    savedTimestamp: string,
    state?: WorldState,
    removedFloorplan: ReadonlySet<string> = new Set(),
  ): Promise<Blob> {
    return this.encodeRegions([{ id, doc, ids, sources, thumbnail }], savedTimestamp, removedFloorplan, state);
  }

  /**
   * 複数地域の変更を一つの作品に組み立てる。
   * @param updates 地域の更新一覧
   * @param savedTimestamp 保存日時
   * @param removedFloorplan 削除色のID
   * @param state 新規地域を含むワールド状態
   * @param drafts 作品に保存する下書き画像。省略時は指定したワールド状態または保存元の下書き画像を使う
   * @returns 検証済み作品
   */
  async encodeRegions(
    updates: Iterable<WorkRegionUpdate> | AsyncIterable<WorkRegionUpdate>,
    savedTimestamp: string,
    removedFloorplan: ReadonlySet<string> = new Set(),
    state?: WorldState,
    drafts = state ? state.draftImages : (this.world.draftImages as DraftImages | undefined),
  ): Promise<Blob> {
    let files: Map<string, Uint8Array<ArrayBuffer>> | undefined;
    const changed = new Set<string>();
    const grids = new Map(this.grids);
    for await (const update of updates) {
      if (update.doc.routes?.length) {
        readRoutes(update.doc.routes, update.doc, state?.travelModes ?? this.travelModes, undefined, true);
      }
      if (update.doc.railRoutes?.length) {
        readRailRoutes(saveRailRoutes(update.doc.railRoutes), update.doc, state?.travelModes ?? this.travelModes);
      }
      files ??= await this.copyFilesForSave(state?.lightPresets, state?.travelModes);
      await this.writeRegionFiles(files, grids, update, savedTimestamp, removedFloorplan, state);
      changed.add(update.id);
    }
    if (
      !files &&
      this.format.formatVersion === TILED_WORK_FORMAT.formatVersion &&
      this.format.subsetVersion === TILED_WORK_FORMAT.subsetVersion
    ) {
      return this.sourceBlob();
    }
    // 地域の変更がない旧作品でも、保存時には形式番号を更新する。
    files ??= await this.copyFilesForSave(state?.lightPresets, state?.travelModes);
    const world = JSON.parse(decoder.decode(files.get('world.json')));
    const manifest = JSON.parse(decoder.decode(files.get('manifest.json')));
    if (!changed.size) {
      manifest.fileInfo.savedTimestamp = savedTimestamp;
      files.set('manifest.json', new TextEncoder().encode(JSON.stringify(manifest)));
    }
    // 地域ごとの索引が揃ってから、共通の地形と地点を一度だけ書き出す。
    if (state && changed.size) {
      world.worldInfo = state.info;
      if (state.viewport === undefined) {
        delete world.viewport;
      } else {
        world.viewport = worldViewport(state.viewport);
      }
      const drawing = object(world.drawingData);
      delete drawing.trackLines;
      delete drawing.tunnels;
      Object.assign(drawing, {
        routes: state.drawing.routes ?? [],
        paint: state.drawing.paint,
        labels: cloneDrawing(state.drawing.labels),
        ...savedMarkers(state),
      });
      retainMaskIds(drawing, object(this.world.drawingData));
      await saveDrawingTiles(files, 'world', drawing, object(world.worldInfo), 'world', {
        source: grids.get('world'),
        target: state.drawing.editGrid,
      });
      retainGrid(grids, 'world', state.drawing.editGrid);
    }
    world.draftImages = savedDrafts(drafts, manifest.regions);
    files.set('world.json', new TextEncoder().encode(JSON.stringify(world)));
    const blob = await zipWithGrids(files, grids);
    const restored = await WorkPackage.open(blob);
    for (const id of changed) {
      await restored.thumbnailBytes(id);
      await restored.loadRegion(id);
    }
    return blob;
  }

  /**
   * 一地域分のファイルと目録を組み立て中の作品へ反映する。
   * @param files 作品のファイル一覧
   * @param grids 図面ごとの座標の対応
   * @param update 地域の更新
   * @param savedTimestamp 保存日時
   * @param removedFloorplan 削除色のID
   * @param state 新規地域を含むワールド状態
   * @returns 完了
   */
  private async writeRegionFiles(
    files: TileFiles,
    grids: Map<string, DrawingGrid>,
    { id, doc, ids, sources, thumbnail }: WorkRegionUpdate,
    savedTimestamp: string,
    removedFloorplan: ReadonlySet<string>,
    state?: WorldState,
  ): Promise<void> {
    const manifest = object(JSON.parse(decoder.decode(files.get('manifest.json')!)));
    const regions = (manifest.regions as unknown[]).map(object);
    const entry = regions.find(
      /**
       * 目録の更新対象を探す。
       * @param region 地域目録
       * @returns 一致ならtrue
       */
      region => region.regionId === id,
    );
    const previous = (entry?.floorplans ?? []) as string[];
    if (
      !entry &&
      (!state ||
        !uuid.test(id) ||
        !state.regions.some(
          /**
           * 追加対象を探す。
           * @param region 地域ポイント
           * @returns 一致するか
           */
          region => region.id === id,
        ))
    ) {
      throw new Error('指定された地域がありません。');
    }
    const comments = JSON.parse(decoder.decode(files.get('comments.json')!)) as CommentData;
    if (doc.workComments) {
      if (doc.workComments.regionId !== id) {
        throw new Error('コメントの地域が一致しません。');
      }
      Object.assign(comments, structuredClone(doc.workComments.data));
    }
    const palettes = object(JSON.parse(decoder.decode(files.get('palettes.json')!)));
    for (const scope of ['map', 'floorplan'] as const) {
      const original = workPalette(palettes[scope]);
      const next = workPalette(doc.palettes[scope]);
      if (
        original.some(
          /**
           * 削除された色を調べる。
           * @param color 変更前の色
           * @returns 削除されたか
           */
          color =>
            !next.some(
              /**
               * 同じIDを探す。
               * @param item 変更後の色
               * @returns 一致するか
               */
              item => item.id === color.id,
            ),
        )
      ) {
        throw new Error('共有パレットの色削除を含む保存にはまだ対応していません。');
      }
      palettes[scope] = next;
    }
    const regionPath = `regions/${id}`;
    const inheritedTiles: TileFiles = new Map();
    const copiedPlans = new Set<string>();
    const layers = new SavedLayers();
    const regionFiles = await encodePackageFiles(doc, ids, sources, copyPlan, layers);
    /**
     * タイル付きの未編集間取りを元のバイト列のまま引き継ぐ。
     * @param plan 間取りID
     * @param store 保存元
     * @returns 引き継いだメタデータ
     */
    async function copyPlan(plan: string, store: PackageStore): Promise<Uint8Array<ArrayBuffer> | undefined> {
      const data = await store.copyTiledFloorplan(plan, `${regionPath}/floorplans/${plan}`, inheritedTiles);
      if (data) {
        copiedPlans.add(plan);
      }
      return data;
    }
    const regionManifest = object(JSON.parse(decoder.decode(regionFiles.get('manifest.json')!)));
    if (!Array.isArray(regionManifest.floorplans)) {
      throw new Error('間取り目録が不正です。');
    }
    const plans = regionManifest.floorplans as string[];
    const otherPlans = new Set<string>();
    for (const region of regions) {
      if (region !== entry) {
        for (const plan of region.floorplans as string[]) {
          otherPlans.add(plan);
        }
      }
    }
    if (
      plans.some(
        /**
         * 他地域との重複を調べる。
         * @param plan 間取りID
         * @returns 重複するか
         */
        plan => otherPlans.has(plan),
      )
    ) {
      throw new Error('他の地域と間取りIDが重複しています。');
    }
    const encoder = new TextEncoder();
    const previousFiles = new Map<string, Uint8Array<ArrayBuffer>>();
    for (const plan of previous) {
      const path = `${regionPath}/floorplans/${plan}.json`;
      const original = files.get(path);
      if (original) {
        previousFiles.set(plan, original);
      }
      if (!plans.includes(plan) || copiedPlans.has(plan)) {
        removeTiles(files, path.slice(0, -5));
      }
      if (!plans.includes(plan)) {
        grids.delete(path.slice(0, -5));
      }
      files.delete(path);
    }
    const editedPlans = new Map<string, DrawingGrid | undefined>();
    const regionName = regionPath + '/region.json';
    let regionBytes = regionFiles.get('region.json')!;
    const data = object(JSON.parse(decoder.decode(regionBytes)));
    const drawing = object(data.drawingData);
    const original = files.get(regionName);
    layers.attach(drawing);
    drawing.routes = doc.routes ?? [];
    writeRegionGraph(data);
    checkWorkTunnels(drawing.tunnels, true);
    const savedPlanIds = packageFloorplanIds(data);
    for (const facility of doc.facilities) {
      const planId = savedPlanIds.get(facility.id);
      if (planId && facility.floorplan) {
        editedPlans.set(planId, facility.floorplan.editGrid);
      }
    }
    if (original) {
      retainMaskIds(drawing, object(object(JSON.parse(decoder.decode(await unpackEntry(original)))).drawingData));
    }
    await saveDrawingTiles(files, regionPath, drawing, object(data.mapInfo), 'region', {
      source: grids.get(regionPath),
      target: doc.editGrid,
    });
    retainGrid(grids, regionPath, doc.editGrid);
    regionBytes = encoder.encode(JSON.stringify(data));
    for (const [name, bytes] of inheritedTiles) {
      files.set(name, bytes);
    }
    files.set(regionName, regionBytes);
    files.set(regionPath + '/thumbnail.png', thumbnail);
    for (const plan of plans) {
      const path = `regions/${id}/floorplans/${plan}.json`;
      const bytes = regionFiles.get(`floorplans/${plan}.json`)!;
      const planPath = path.slice(0, -5);
      const grid = editedPlans.has(plan) ? editedPlans.get(plan) : sources.get(plan)?.editGrid(plan);
      if (copiedPlans.has(plan) && isCompressedEntry(bytes) && !removedFloorplan.size) {
        retainGrid(grids, planPath, grid);
        files.set(path, bytes);
        continue;
      }
      const original = JSON.parse(decoder.decode(await unpackEntry(bytes)));
      const data = serializeFixtureFloorplan(original);
      const changedPalette =
        removedFloorplan.size > 0 &&
        replaceSavedPaletteReferences(object(data.floorplan), true, removedFloorplan, doc.palettes.floorplan[0].id);
      if (!copiedPlans.has(plan)) {
        if (editedPlans.has(plan)) {
          for (const floor of floorDrawings(data).values()) {
            layers.attach(floor);
          }
        }
        const prior = previousFiles.get(plan);
        await writeTiledPlan(files, planPath, data, prior && JSON.parse(decoder.decode(await unpackEntry(prior))), {
          source: grids.get(planPath),
          target: grid,
        });
      }
      retainGrid(grids, planPath, grid);
      files.set(
        path,
        !changedPalette && JSON.stringify(original) === JSON.stringify(data)
          ? bytes
          : encoder.encode(JSON.stringify(data)),
      );
    }
    if (entry) {
      entry.floorplans = plans;
    } else {
      (manifest.regions as unknown[]).push({ regionId: id, floorplans: plans });
    }
    object(manifest.fileInfo).savedTimestamp = savedTimestamp;
    const world = object(JSON.parse(decoder.decode(files.get('world.json')!)));
    const names = object(object(world.indexes).furnitureNames);
    const newNames = object(regionManifest.furnitureNames);
    if (doc.workComments) {
      world.scenarioLayers = structuredClone(doc.workComments.layers);
    }
    pruneUnusedScenarioItems(comments);
    files.set('comments.json', encoder.encode(JSON.stringify(savedComments(comments))));
    for (const plan of previous) {
      delete names[plan];
    }
    for (const plan of plans) {
      names[plan] = newNames[plan];
    }
    if (state) {
      palettes.world = state.palette;
    }
    files.set('manifest.json', encoder.encode(JSON.stringify(manifest)));
    files.set('world.json', encoder.encode(JSON.stringify(world)));
    files.set('palettes.json', encoder.encode(JSON.stringify(palettes)));
  }

  /**
   * ワールドの編集を既存作品へ反映する。
   * @param state 編集状態
   * @param savedTimestamp 保存日時
   * @param archived Undo用の地域保存元
   * @param assignments 地域ごとのルート割り当て差分
   * @param railAssignments 移動手段変更に伴う地域別の軌道ルート一覧
   * @returns 検証済み作品パッケージ
   */
  async encodeWorld(
    state: WorldState,
    savedTimestamp: string,
    archived: ReadonlyMap<string, WorkPackage> = new Map(),
    assignments?: ReadonlyMap<string, ReadonlyMap<string, string>>,
    railAssignments?: ReadonlyMap<string, readonly import('../routing/rail-persistence.ts').SavedRailRoute[]>,
  ): Promise<Blob> {
    const expected = new Set(
      state.regions.map(
        /**
         * 地域IDを取り出す。
         * @param region 地域ポイント
         * @returns ID
         */
        region => region.id,
      ),
    );
    for (const id of expected) {
      if (!this.floorplans.has(id) && !archived.has(id)) {
        throw new Error('地域の保存元がありません。');
      }
    }
    const files = await this.copyFilesForSave(state.lightPresets, state.travelModes);
    const encoder = new TextEncoder();
    const grids = new Map(this.grids);
    const manifest = object(JSON.parse(decoder.decode(files.get('manifest.json')!)));
    const info = object(manifest.fileInfo);
    info.savedTimestamp = savedTimestamp;
    const world = cloneDrawing(this.world);
    const drawing = object(world.drawingData);
    const palettes = object(JSON.parse(decoder.decode(files.get('palettes.json')!)));
    const index = object(object(world.indexes).furnitureNames);
    const entries: { regionId: string; floorplans: readonly string[] }[] = [];
    const comments = structuredClone(state.commentData);
    let commentsChanged = JSON.stringify(comments) !== JSON.stringify(this.commentData);
    for (const [id, plans] of this.floorplans) {
      if (!expected.has(id)) {
        commentsChanged = true;
        comments.comments = comments.comments.filter(
          /**
           * 削除対象以外のコメントを残す。
           * @param comment コメント
           * @returns 残すか
           */
          comment => comment.regionId !== id,
        );
        files.delete(`regions/${id}/region.json`);
        files.delete(`regions/${id}/thumbnail.png`);
        removeTiles(files, `regions/${id}`);
        grids.delete(`regions/${id}`);
        for (const plan of plans) {
          grids.delete(`regions/${id}/floorplans/${plan}`);
        }
        for (const plan of plans) {
          files.delete(`regions/${id}/floorplans/${plan}.json`);
          delete index[plan];
        }
      }
    }
    for (const id of expected) {
      const origin = this.floorplans.has(id) ? this : archived.get(id)!;
      const plans = origin.floorplans.get(id)!;
      if (origin !== this) {
        commentsChanged = true;
        const thumbnailPath = `regions/${id}/thumbnail.png`;
        files.set(`regions/${id}/region.json`, await origin.zip.readForSave(`regions/${id}/region.json`));
        files.set(thumbnailPath, await origin.zip.read(thumbnailPath));
        const oldNames = object(object(origin.world.indexes).furnitureNames);
        for (const plan of plans) {
          files.set(
            `regions/${id}/floorplans/${plan}.json`,
            await floorBytesForSave(origin.zip, `regions/${id}/floorplans/${plan}.json`, origin.format),
          );
          index[plan] = oldNames[plan];
        }
        await origin.tiles.copy(files, `regions/${id}`, origin.zip.readForSave.bind(origin.zip));
        retainGrid(grids, `regions/${id}`, origin.grids.get(`regions/${id}`));
        for (const plan of plans) {
          const path = `regions/${id}/floorplans/${plan}`;
          retainGrid(grids, path, origin.grids.get(path));
        }
        const existingIds = new Set(
          comments.comments.map(
            /**
             * 現在のコメントIDを取得する。
             * @param comment コメント
             * @returns ID
             */
            comment => comment.commentId,
          ),
        );
        comments.comments.push(
          ...origin.commentData.comments.filter(
            /**
             * 未復元の地域コメントを探す。
             * @param comment コメント
             * @returns 復元が必要か
             */
            comment => comment.regionId === id && !existingIds.has(comment.commentId),
          ),
        );
      }
      entries.push({ regionId: id, floorplans: plans });
      const region = state.regions.find(
        /**
         * 対象地域を探す。
         * @param entry 地域
         * @returns 一致するか
         */
        entry => entry.id === id,
      );
      const routes = assignments?.get(id);
      const railRoutes = railAssignments?.get(id);
      if (region?.name !== undefined || routes?.size || railRoutes) {
        const path = `regions/${id}/region.json`;
        const data = object(JSON.parse(decoder.decode(await unpackEntry(files.get(path)!))));
        if (region?.name !== undefined) {
          object(data.mapInfo).name = region.name;
        }
        if (railRoutes) {
          const drawing = object(data.drawingData);
          if (railRoutes.length) {
            drawing.railRoutes = regionRouteReferences(data, railRoutes);
          } else {
            delete drawing.railRoutes;
          }
        }
        if (routes?.size) {
          const saved = object(data.drawingData).routes;
          if (!Array.isArray(saved)) {
            throw new Error('ルート一覧が不正です。');
          }
          for (const raw of saved) {
            const route = object(raw);
            const mode = routes.get(String(route.id));
            if (mode !== undefined) {
              route.travelModeId = mode;
            }
          }
        }
        files.set(path, encoder.encode(JSON.stringify(data)));
      }
    }
    manifest.regions = entries;
    world.draftImages = savedDrafts(state.draftImages, entries);
    if (pruneUnusedScenarioItems(comments) || commentsChanged) {
      files.set('comments.json', encoder.encode(JSON.stringify(savedComments(comments))));
    }
    world.worldInfo = state.info;
    world.scenarioLayers = state.scenarioLayers;
    if (state.viewport === undefined) {
      delete world.viewport;
    } else {
      world.viewport = worldViewport(state.viewport);
    }
    delete drawing.trackLines;
    delete drawing.tunnels;
    Object.assign(drawing, {
      routes: state.drawing.routes ?? [],
      paint: state.drawing.paint,
      labels: cloneDrawing(state.drawing.labels),
      ...savedMarkers(state),
    });
    retainMaskIds(drawing, object(this.world.drawingData));
    await saveDrawingTiles(files, 'world', drawing, object(world.worldInfo), 'world', {
      source: grids.get('world'),
      target: state.drawing.editGrid,
    });
    retainGrid(grids, 'world', state.drawing.editGrid);
    palettes.world = state.palette;
    files.set('manifest.json', encoder.encode(JSON.stringify(manifest)));
    files.set('world.json', encoder.encode(JSON.stringify(world)));
    files.set('palettes.json', encoder.encode(JSON.stringify(palettes)));
    const blob = await zipWithGrids(files, grids);
    const restored = await WorkPackage.open(blob);
    restored.drawingBase(true);
    return blob;
  }

  /**
   * 保存されたワールドの地形と線路を検証する。
   * @param numeric 編集用に画素配列を維持するか
   * @returns 編集状態の基礎
   */
  drawingBase(numeric = false): WorldState {
    const state = worldState(this.world.worldInfo as unknown as WorldDocument);
    const raw = object(this.world.drawingData);
    const paint = object(raw.paint);
    // 目録・パレット・PNGの検証はWorkTileArchive.restoreで完了している。
    const terrain = tileLayer(paint);
    if (numeric && terrain) {
      state.drawing.paint = cloneDrawing(paint) as typeof state.drawing.paint;
    } else if (terrain) {
      terrain.visit(
        /**
         * 通常の読込結果を組み立てる。
         * @param x 列
         * @param y 行
         * @param id 素材
         * @returns なし
         */
        (x, y, id) => {
          state.drawing.paint[`${x},${y}`] = id as Paint;
        },
      );
    } else {
      for (const [key, value] of Object.entries(paint)) {
        const match = /^(0|[1-9]\d*),(0|[1-9]\d*)$/.exec(key);
        if (
          !match ||
          Number(match[1]) >= state.info.cols ||
          Number(match[2]) >= state.info.rows ||
          typeof value !== 'string' ||
          !WORLD_TERRAIN.includes(value)
        ) {
          throw new Error('ワールドの地形が不正です。');
        }
        state.drawing.paint[key as CellKey] = value as Paint;
      }
    }
    if (!Array.isArray(raw.labels)) {
      throw new Error('名称範囲一覧が不正です。');
    }
    const ids = new Set<string>();
    for (const item of raw.labels) {
      const label = object(item);
      const position = object(label.label);
      if (
        typeof label.id !== 'string' ||
        !label.id ||
        ids.has(label.id) ||
        typeof label.name !== 'string' ||
        label.name.length > 300 ||
        typeof label.fontSize !== 'number' ||
        !Number.isInteger(label.fontSize) ||
        label.fontSize < 8 ||
        label.fontSize > 72 ||
        !Array.isArray(label.cells) ||
        !label.cells.length
      ) {
        throw new Error('名称範囲が不正です。');
      }
      if (
        !Number.isInteger(position.X) ||
        !Number.isInteger(position.Y) ||
        (position.X as number) < 0 ||
        (position.Y as number) < 0 ||
        (position.X as number) >= state.info.cols ||
        (position.Y as number) >= state.info.rows ||
        typeof position.SX !== 'number' ||
        !(position.SX >= 0 && position.SX < 1) ||
        typeof position.SY !== 'number' ||
        !(position.SY >= 0 && position.SY < 1)
      ) {
        throw new Error('名称範囲の表示位置が不正です。');
      }
      const cells = new Set<CellKey>();
      if (!numeric || !tileLayer(label.cells)) {
        for (const cell of label.cells) {
          if (typeof cell !== 'string') {
            throw new Error('名称範囲のセルが不正です。');
          }
          const match = /^(0|[1-9]\d*),(0|[1-9]\d*)$/.exec(cell);
          if (
            !match ||
            Number(match[1]) >= state.info.cols ||
            Number(match[2]) >= state.info.rows ||
            cells.has(cell as CellKey)
          ) {
            throw new Error('名称範囲のセルが不正です。');
          }
          cells.add(cell as CellKey);
        }
      }
      const appearance = readRangeAppearance(label);
      if (
        appearance.paletteId &&
        !this.palette.some(
          /**
           * 色参照を確認する。
           * @param entry 色
           * @returns 一致するか
           */
          entry => entry.id === appearance.paletteId,
        )
      ) {
        throw new Error('名称範囲のパレット参照が不正です。');
      }
      ids.add(label.id);
      state.drawing.labels.push({
        ...appearance,
        ...readWriting(label.writing),
        id: label.id,
        name: label.name,
        cells: numeric && tileLayer(label.cells) ? cloneDrawing(label.cells) : [...cells],
        label: { X: position.X as number, Y: position.Y as number, SX: position.SX, SY: position.SY },
        fontSize: label.fontSize,
      });
    }
    if (this.world.draftImages) {
      state.draftImages = structuredClone(this.world.draftImages as DraftImages);
    }
    state.scenarioLayers = structuredClone(this.world.scenarioLayers as ScenarioLayer[]);
    state.commentData = structuredClone(this.commentData);
    const viewport = worldViewport(this.world.viewport);
    if (viewport) {
      state.viewport = viewport;
    }
    state.drawing.editGrid = this.grids.get('world') ?? {};
    state.travelModes = structuredClone(this.travelModes);
    state.drawing.routes = structuredClone(this.routes);
    state.lightPresets = structuredClone(this.lightPresets);
    state.palette = structuredClone(this.palette);
    state.landmarks = structuredClone(this.landmarks);
    state.regions = structuredClone(this.regions);
    return state;
  }
}
