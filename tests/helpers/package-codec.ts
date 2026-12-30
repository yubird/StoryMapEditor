/**
 * @file 試験用の地域・作品ファイルを組み立て、比較用モデルを読み戻す。
 * @see [保存と読み込み](../../docs/specs/L1/io.package-file.md)
 */
import { writeRegionGraph } from '../../src/features/track/graph-file.ts';
import type { WorldLandmark } from '../../src/features/world/landmarks.ts';
import type { LineRoute } from '../../src/features/routing/network.ts';
import type { TravelMode } from '../../src/features/routing/travel-mode.ts';
import { crc32, deflateSync } from 'node:zlib';
import { splitPackage, joinPackage } from '../../src/features/persistence/package-schema.ts';
import { createPackageZip, PackageZip } from '../../src/features/persistence/package-zip.ts';
import { floorDrawings, saveDrawingTiles, TILED_WORK_FORMAT, type TileFiles } from '../../src/features/persistence/work-tiles.ts';
import { checkWorkTunnels } from '../../src/features/tunnel/persistence.ts';
import { WorkPackage } from '../../src/features/persistence/work-package.ts';
import { paletteJSON } from '../../src/features/palette/palette.ts';
import type { MapDocument } from '../../src/models/map.ts';
import { defaultPresets } from '../../src/features/fixture-presets/model.ts';
import { parseFixtureSettings } from '../../src/features/fixture-presets/fixture.ts';
import { allFloors } from '../../src/features/floorplan/floors.ts';
import { makeFixture } from '../../src/features/floorplan/document.ts';
import type { PlanFixture, PlanWall } from '../../src/features/floorplan/model.ts';

export const TEST_REGION_ID = '20000000-0000-4000-8000-000000000001';

/** 標準構成を明示したテスト用建具を作る。@param wall 親壁 @param division 分割数 @param kind 種類 @param offset 始点 @param length 長さ @returns 建具 */
export function makeTestFixture(wall: PlanWall, division: number, kind: PlanFixture['kind'], offset: number, length: number): PlanFixture {
  const fixture = makeFixture(wall, division, kind, offset, length), defaults = defaultPresets();
  fixture.configuration = structuredClone((kind === 'door' ? defaults.doors : defaults.windows)[0].configuration);
  if (kind === 'window') { fixture.shutters = true; }
  return fixture;
}

/** 指定寸法の単色PNGバイト列を同期生成する。@param width 横幅 @param height 縦幅 @returns PNGバイト列 */
export function solidPng(width: number, height: number): Buffer {
  /** PNGチャンクを作成する。@param type 種別 @param data 本体 @returns チャンク */
  function chunk(type: string, data: Buffer): Buffer {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body) >>> 0, 8 + data.length); return out;
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.alloc(1 + width * 3, 255); row[0] = 0;
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** 建具や光源の過去の見本を使って、旧坑口を含まない現行形式の試験作品を組み立てる。@param files メモリ上の見本 @returns 現行形式の試験用ファイル */
export function currentSampleFiles(files: TileFiles): TileFiles {
  const encoder = new TextEncoder(), decoder = new TextDecoder();
  for (const [path, bytes] of files) {
    if (path !== 'manifest.json' && path !== 'comments.json' && path !== 'world.json' && !(path.startsWith('regions/') && path.endsWith('.json'))) continue;
    const data = JSON.parse(decoder.decode(bytes));
    if (path === 'manifest.json') data.fileInfo.format = TILED_WORK_FORMAT;
    else if (path === 'world.json') {
      data.drawingData.routes = [];
      for (const marker of [...data.drawingData.regionPoints, ...data.drawingData.landmarks]) marker.position.anchor = 'center';
    } else if (path === 'comments.json') {
      for (const comment of data.comments) if (comment.commentTarget === 'world') comment.position.anchor = 'center';
    }
    else if (path.endsWith('/region.json')) { delete data.drawingData.tunnels; data.drawingData.routes = []; }
    else for (const floor of floorDrawings(data).values()) delete floor.tunnels;
    files.set(path, encoder.encode(JSON.stringify(data)));
  }
  files.set('travel-presets.json', encoder.encode(JSON.stringify({ presets: [] })));
  if (!files.has('light-presets.json')) files.set('light-presets.json', encoder.encode(JSON.stringify({ presets: [] })));
  return upgradeFixtureFiles(files);
}

/** 旧展開例の建具を現行試験用に変換する。@param files 展開済みファイル @returns 現行の入力 */
export function upgradeFixtureFiles(files: TileFiles): TileFiles {
  const decoder = new TextDecoder(), encoder = new TextEncoder();
  for (const [path, bytes] of files) {
    if (path.endsWith('/region.json')) {
      const region = JSON.parse(decoder.decode(bytes));
      writeRegionGraph(region);
      files.set(path, encoder.encode(JSON.stringify(region)));
      continue;
    }
    if (path !== 'manifest.json' && !(path.startsWith('regions/') && path.includes('/floorplans/') && path.endsWith('.json'))) continue;
    const data = JSON.parse(decoder.decode(bytes));
    if (path === 'manifest.json') data.fileInfo.format = TILED_WORK_FORMAT;
    else for (const floor of floorDrawings(data).values()) for (const item of floor.fixtures as Record<string, unknown>[]) {
      delete item.bodyState;
      delete item.shutterState;
    }
    files.set(path, encoder.encode(JSON.stringify(data)));
  }
  return files;
}

/** 標準分を保存しない各一覧に同数の追加データを用意する。@param files メモリ上の作品 @param count 一覧ごとの追加件数 @returns なし */
export function fillUserPresets(files: TileFiles, count: number): void {
  const encoder = new TextEncoder(), defaults = defaultPresets();
  const doors = [], windows = [], lights = [], modes = [];
  for (let i = 1; i <= count; i++) {
    doors.push({ id: crypto.randomUUID(), name: `戸${i}`, configuration: defaults.doors[0].configuration });
    windows.push({ id: crypto.randomUUID(), name: `窓${i}`, configuration: defaults.windows[0].configuration });
    lights.push({ id: crypto.randomUUID(), settings: { name: `光源${i}`, surface: 'ground', watts: 20, heightCm: 140 } });
    modes.push({ id: crypto.randomUUID(), name: `移動手段${i}`, instant:false, speeds: [6, 8, 10] });
  }
  files.set('fixture-presets.json', encoder.encode(JSON.stringify({ doors, windows })));
  files.set('light-presets.json', encoder.encode(JSON.stringify({ presets: lights })));
  files.set('travel-presets.json', encoder.encode(JSON.stringify({ presets: modes })));
}

/** UI試験の編集モデルJSONを作品ZIPパッケージへ格納する。@param source 編集モデルJSON @param routing ワールドのルート・目印と作品の追加移動手段 @returns パッケージのバイト列 */
export async function encodeFixture(source: string | Uint8Array, routing: {worldRoutes:LineRoute[];modes:TravelMode[];landmarks?:WorldLandmark[]} = {worldRoutes:[],modes:[]}): Promise<Buffer<ArrayBuffer>> {
  const raw = JSON.parse(typeof source === 'string' ? source : Buffer.from(source).toString()) as MapDocument;
  const {workComments}=raw;
  delete raw.workComments;
  delete raw.editGrid;
  const files = splitPackage(JSON.parse(paletteJSON(raw)), '2026-11-03T00:00:00Z');
  const regionManifest = files['manifest.json'] as { floorplans: string[]; furnitureNames: Record<string, string[]> };
  const palettes = files['palettes.json'] as { map: unknown[]; floorplan: unknown[] };
  const entries: TileFiles = new Map(), encoder = new TextEncoder();
  /** JSONを作品内の指定パスへ格納する。@param path 保存パス @param value 保存値 @returns なし */
  function write(path: string, value: unknown): void {
    entries.set(path, encoder.encode(JSON.stringify(value)));
  }
  write('manifest.json', {
    fileInfo: { format: TILED_WORK_FORMAT, savedTimestamp: '2026-11-03T00:00:00Z' },
    regions: [{ regionId: TEST_REGION_ID, floorplans: regionManifest.floorplans }],
  });
  const world = {
    worldInfo: { name: '試験ワールド', cols: 256, rows: 256, cellKilometers: 2, north: 'top', wideWorldApproved: false },
    drawingData: { routes: routing.worldRoutes, paint: {}, trackLines: [], tunnels: [], labels: [], regionPoints: [{ regionId: TEST_REGION_ID, position: { X: 2, Y: 2, SX: 0, SY: 0, anchor: 'center' } }], landmarks: structuredClone(routing.landmarks ?? []) },
    scenarioLayers: workComments?.layers ?? [],
    indexes: { furnitureNames: regionManifest.furnitureNames },
  };
  for (const landmark of world.drawingData.landmarks) landmark.position.anchor ??= 'center';
  for (const comment of workComments?.data.comments ?? []) if (comment.commentTarget === 'world') comment.position.anchor ??= 'center';
  await saveDrawingTiles(entries, 'world', world.drawingData, world.worldInfo, 'world');
  write('world.json', world);
  write('palettes.json', { world: palettes.map, map: palettes.map, floorplan: palettes.floorplan });
  write('comments.json', workComments?.data ?? { scenarioItems: [], comments: [] });
  write('travel-presets.json', {presets:routing.modes});
  write('light-presets.json', {presets:[]});
  write('fixture-presets.json', { doors: [], windows: [] });
  const regionPath = `regions/${TEST_REGION_ID}`;
  const region = files['region.json'] as { mapInfo: Record<string, unknown>; drawingData: Record<string, unknown> };
  region.drawingData.routes ??= [];
  checkWorkTunnels(region.drawingData.tunnels, true);
  await saveDrawingTiles(entries, regionPath, region.drawingData, region.mapInfo, 'region');
  writeRegionGraph(region);
  write(regionPath + '/region.json', region);
  entries.set(regionPath + '/thumbnail.png', new Uint8Array(solidPng(raw.cols, raw.rows)));
  for (const planId of regionManifest.floorplans) {
    const saved = files[`floorplans/${planId}.json`] as { floorplan: Record<string, unknown> };
    /** 各階の試験用建具を検証し保存形式に変換する。@param floor 階 @returns なし */
    function convert(floor: Record<string, unknown>): void {
      delete floor.editGrid;
      floor.fixtures = (floor.fixtures as Record<string, unknown>[]).map(/** 試験用建具を変換する。@param fixture 建具 @returns 保存用建具 */ fixture => {
        const { kind, ...settings } = parseFixtureSettings(fixture);
        return { id: fixture.id, parentId: fixture.parentId, kind, start: fixture.start, end: fixture.end, ...settings };
      });
      if (floor.basement) convert(floor.basement as Record<string, unknown>);
      if (Array.isArray(floor.upperFloors)) for (const upper of floor.upperFloors) convert(upper as Record<string, unknown>);
    }
    convert(saved.floorplan);
    const path = `${regionPath}/floorplans/${planId}`;
    for (const [floorId, floor] of floorDrawings(saved)) await saveDrawingTiles(entries, path + '/' + floorId, floor, floor, 'floor');
    write(path + '.json', saved);
  }
  return Buffer.from(await (await createPackageZip(entries, true)).arrayBuffer());
}

/** テストで保存した作品または地域のZIPから比較用の編集モデルを得る。@param source パッケージ @returns 編集モデルJSON */
export async function decodeFixture(source: Uint8Array): Promise<Buffer> {
  const blob = new Blob([new Uint8Array(source)]), zip = await PackageZip.open(blob), decoder = new TextDecoder();
  if (zip.names().includes('world.json')) {
    const work = await WorkPackage.open(blob), store = await work.regionStore(work.regions[0].id);
    const documents = await store.allDocuments(), joined = joinPackage(documents) as unknown as MapDocument;
    for (const label of joined.labels) delete (label as unknown as Record<string, unknown>).maskId;
    for (const facility of joined.facilities) {
      if (facility.floorplan) cleanFloor(facility.floorplan);
    }
    return Buffer.from(JSON.stringify(joined));
    /** 保存用マスクIDと空の任意レイヤーを比較用のモデルから外す。@param floor 編集用の階 @returns なし */
    function cleanFloor(floor: import('../../src/features/floorplan/model.ts').Floorplan): void {
      for (const label of floor.labels ?? []) delete (label as unknown as Record<string, unknown>).maskId;
      if (floor.stairs && !Object.keys(floor.stairs).length) delete floor.stairs;
      if (floor.basement) cleanFloor(floor.basement);
      for (const upper of floor.upperFloors ?? []) cleanFloor(upper);
    }
  }
  const documents: Record<string, unknown> = {};
  for (const name of zip.names()) if (name.endsWith('.json')) documents[name] = JSON.parse(decoder.decode(await zip.read(name)));
  return Buffer.from(JSON.stringify(joinPackage(documents)));
}

/** 敷地をセル所属として比較できるようにする。@param root 比較する間取り @returns なし */
export function sortFixtureMasks(root: import('../../src/features/floorplan/model.ts').Floorplan): void {
  for (const floor of allFloors(root)) { floor.site.sort(); }
}
