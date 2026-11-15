import { crc32, deflateSync, inflateRawSync } from 'node:zlib';
import { splitPackage, joinPackage } from '../../src/features/persistence/package-schema.ts';
import { paletteJSON } from '../../src/features/palette/palette.ts';
import type { MapDocument } from '../../src/models/map.ts';
import { defaultPresets } from '../../src/features/fixture-presets/model.ts';
import { parseFixtureSettings } from '../../src/features/fixture-presets/fixture.ts';
import { makeFixture } from '../../src/features/floorplan/document.ts';
import type { PlanFixture, PlanWall } from '../../src/features/floorplan/model.ts';

const TEST_REGION_ID = '20000000-0000-4000-8000-000000000001';

/** 標準構成を明示したテスト用建具を作る。@param wall 親壁 @param division 分割数 @param kind 種類 @param offset 始点 @param length 長さ @returns 建具 */
export function makeTestFixture(wall: PlanWall, division: number, kind: PlanFixture['kind'], offset: number, length: number): PlanFixture {
  const fixture = makeFixture(wall, division, kind, offset, length), defaults = defaultPresets();
  fixture.configuration = structuredClone((kind === 'door' ? defaults.doors : defaults.windows)[0].configuration); fixture.bodyState = 'closed';
  if (kind === 'window') { fixture.shutters = true; fixture.shutterState = 'open'; }
  return fixture;
}

/** 指定寸法の単色PNGバイト列を同期生成する。@param width 横幅 @param height 縦幅 @returns PNGバイト列 */
function solidPng(width: number, height: number): Buffer {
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

/** UI試験の編集モデルJSONを作品ZIPパッケージへ格納する。@param source 編集モデルJSON @returns パッケージのバイト列 */
export function encodeFixture(source: string | Uint8Array): Buffer {
  const raw = JSON.parse(typeof source === 'string' ? source : Buffer.from(source).toString()) as MapDocument;
  const files = splitPackage(JSON.parse(paletteJSON(raw)), '2026-11-03T00:00:00Z');
  const regionManifest = files['manifest.json'] as { floorplans: string[]; furnitureNames: Record<string, string[]> };
  const palettes = files['palettes.json'] as { map: unknown[]; floorplan: unknown[] };
  const entries = new Map<string, Buffer>();
  entries.set('manifest.json', Buffer.from(JSON.stringify({
    fileInfo: { format: { formatVersion: 7, subsetVersion: 0 }, savedTimestamp: '2026-11-03T00:00:00Z' },
    regions: [{ regionId: TEST_REGION_ID, floorplans: regionManifest.floorplans }],
  })));
  entries.set('world.json', Buffer.from(JSON.stringify({
    worldInfo: { name: '試験ワールド', cols: 256, rows: 256, cellKilometers: 2, north: 'top', wideWorldApproved: false },
    drawingData: { paint: {}, trackLines: [], tunnels: [], labels: [], regionPoints: [{ regionId: TEST_REGION_ID, position: { X: 2, Y: 2, SX: 0, SY: 0 } }], landmarks: [] },
    scenarioLayers: [],
    indexes: { furnitureNames: regionManifest.furnitureNames },
  })));
  entries.set('palettes.json', Buffer.from(JSON.stringify({ world: palettes.map, map: palettes.map, floorplan: palettes.floorplan })));
  entries.set('comments.json', Buffer.from(JSON.stringify({ scenarioItems: [], comments: [] })));
  entries.set('fixture-presets.json', Buffer.from(JSON.stringify({ doors: [], windows: [] })));
  entries.set(`regions/${TEST_REGION_ID}/region.json`, Buffer.from(JSON.stringify(files['region.json'])));
  entries.set(`regions/${TEST_REGION_ID}/thumbnail.png`, solidPng(raw.cols, raw.rows));
  for (const planId of regionManifest.floorplans) {
    const saved = files[`floorplans/${planId}.json`] as { floorplan: Record<string, unknown> };
    /** 各階の試験用建具を検証し保存形式に変換する。@param floor 階 @returns なし */
    function convert(floor: Record<string, unknown>): void {
      floor.fixtures = (floor.fixtures as Record<string, unknown>[]).map(/** 試験用建具を変換する。@param fixture 建具 @returns 保存用建具 */ fixture => {
        const settings = parseFixtureSettings(fixture), result = { id: fixture.id, parentId: fixture.parentId, kind: settings.kind, start: fixture.start, end: fixture.end, configuration: settings.configuration, bodyState: settings.bodyState };
        return settings.kind === 'window' ? { ...result, shutters: settings.shutters, shutterState: settings.shutterState } : result;
      });
      if (floor.basement) convert(floor.basement as Record<string, unknown>);
      if (Array.isArray(floor.upperFloors)) for (const upper of floor.upperFloors) convert(upper as Record<string, unknown>);
    }
    convert(saved.floorplan); entries.set(`regions/${TEST_REGION_ID}/floorplans/${planId}.json`, Buffer.from(JSON.stringify(saved)));
  }
  const local: Buffer[] = [], directory: Buffer[] = []; let offset = 0, size = 0;
  for (const [path, bytes] of entries) {
    const name = Buffer.from(path), crc = crc32(bytes), header = Buffer.alloc(30 + name.length);
    header.writeUInt32LE(0x04034b50); header.writeUInt16LE(20, 4); header.writeUInt16LE(0x800, 6); header.writeUInt32LE(crc, 14); header.writeUInt32LE(bytes.length, 18); header.writeUInt32LE(bytes.length, 22); header.writeUInt16LE(name.length, 26); name.copy(header, 30);
    const record = Buffer.alloc(46 + name.length); record.writeUInt32LE(0x02014b50); record.writeUInt16LE(20, 4); record.writeUInt16LE(20, 6); record.writeUInt16LE(0x800, 8); record.writeUInt32LE(crc, 16); record.writeUInt32LE(bytes.length, 20); record.writeUInt32LE(bytes.length, 24); record.writeUInt16LE(name.length, 28); record.writeUInt32LE(offset, 42); name.copy(record, 46);
    local.push(header, bytes); directory.push(record); offset += header.length + bytes.length; size += record.length;
  }
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(directory.length, 8); end.writeUInt16LE(directory.length, 10); end.writeUInt32LE(size, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, ...directory, end]);
}

/** UI試験の保存結果から全JSONを復元し、比較用の編集モデルJSONを返す。@param source パッケージ @returns 編集モデルJSON */
export function decodeFixture(source: Uint8Array): Buffer {
  const bytes = Buffer.from(source), end = bytes.length - 22;
  if (end < 0 || bytes.readUInt32LE(end) !== 0x06054b50) throw new Error('ZIP終端が不正です。');
  const rawFiles: Record<string, Buffer> = {}; let cursor = bytes.readUInt32LE(end + 16);
  for (let i = 0; i < bytes.readUInt16LE(end + 10); i++) {
    if (bytes.readUInt32LE(cursor) !== 0x02014b50) throw new Error('ZIP目録が不正です。');
    const method = bytes.readUInt16LE(cursor + 10), length = bytes.readUInt32LE(cursor + 20), local = bytes.readUInt32LE(cursor + 42), nameLength = bytes.readUInt16LE(cursor + 28), name = bytes.subarray(cursor + 46, cursor + 46 + nameLength).toString();
    const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28), packed = bytes.subarray(start, start + length);
    if (method !== 0 && method !== 8) throw new Error('ZIP圧縮方式が不正です。');
    const value = method === 8 ? inflateRawSync(packed) : packed;
    if (crc32(value) !== bytes.readUInt32LE(cursor + 16)) throw new Error('ZIP CRCが不正です。');
    rawFiles[name] = value; cursor += 46 + nameLength + bytes.readUInt16LE(cursor + 30) + bytes.readUInt16LE(cursor + 32);
  }
  const manifest = JSON.parse(rawFiles['manifest.json'].toString()) as { fileInfo: { format: { formatVersion: number }; savedTimestamp: string }; regions?: { regionId: string; floorplans: string[] }[] };
  if (manifest.fileInfo.format.formatVersion !== 6 && manifest.fileInfo.format.formatVersion !== 7) {
    const legacy: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(rawFiles)) if (name.endsWith('.json')) legacy[name] = JSON.parse(value.toString());
    return Buffer.from(JSON.stringify(joinPackage(legacy)));
  }
  const regionEntry = manifest.regions![0], id = regionEntry.regionId;
  const world = JSON.parse(rawFiles['world.json'].toString()) as { indexes: { furnitureNames: Record<string, string[]> } };
  const palettes = JSON.parse(rawFiles['palettes.json'].toString()) as { map: unknown[]; floorplan: unknown[] };
  const furnitureNames: Record<string, string[]> = {};
  for (const planId of regionEntry.floorplans) furnitureNames[planId] = world.indexes.furnitureNames[planId] ?? [];
  const regionFiles: Record<string, unknown> = {
    'manifest.json': { fileInfo: { format: { formatVersion: 5, subsetVersion: 1 }, savedTimestamp: manifest.fileInfo.savedTimestamp }, region: 'region.json', palettes: 'palettes.json', floorplans: regionEntry.floorplans, furnitureNames },
    'region.json': JSON.parse(rawFiles[`regions/${id}/region.json`].toString()),
    'palettes.json': { map: palettes.map, floorplan: palettes.floorplan },
  };
  for (const planId of regionEntry.floorplans) {
    regionFiles[`floorplans/${planId}.json`] = JSON.parse(rawFiles[`regions/${id}/floorplans/${planId}.json`].toString());
  }
  return Buffer.from(JSON.stringify(joinPackage(regionFiles)));
}
