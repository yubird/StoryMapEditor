import { crc32, inflateRawSync } from 'node:zlib';
import { splitPackage, joinPackage } from '../../src/features/persistence/package-schema.ts';
import { paletteJSON } from '../../src/features/palette/palette.ts';
import type { MapDocument } from '../../src/models/map.ts';

/** UI試験の編集モデルJSONを標準ZIPパッケージへ格納する。@param source 編集モデルJSON @returns パッケージのバイト列 */
export function encodeFixture(source: string | Uint8Array): Buffer {
  const raw = JSON.parse(typeof source === 'string' ? source : Buffer.from(source).toString()), files = splitPackage(JSON.parse(paletteJSON(raw as MapDocument)), '2026-11-03T00:00:00Z');
  const local: Buffer[] = [], directory: Buffer[] = []; let offset = 0, size = 0;
  for (const [path, value] of Object.entries(files)) {
    const name = Buffer.from(path), bytes = Buffer.from(JSON.stringify(value)), crc = crc32(bytes), header = Buffer.alloc(30 + name.length);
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
  const files: Record<string, unknown> = {}; let cursor = bytes.readUInt32LE(end + 16);
  for (let i = 0; i < bytes.readUInt16LE(end + 10); i++) {
    if (bytes.readUInt32LE(cursor) !== 0x02014b50) throw new Error('ZIP目録が不正です。');
    const method = bytes.readUInt16LE(cursor + 10), length = bytes.readUInt32LE(cursor + 20), local = bytes.readUInt32LE(cursor + 42), nameLength = bytes.readUInt16LE(cursor + 28), name = bytes.subarray(cursor + 46, cursor + 46 + nameLength).toString();
    const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28), packed = bytes.subarray(start, start + length);
    if (method !== 0 && method !== 8) throw new Error('ZIP圧縮方式が不正です。');
    const value = method === 8 ? inflateRawSync(packed) : packed;
    if (crc32(value) !== bytes.readUInt32LE(cursor + 16)) throw new Error('ZIP CRCが不正です。');
    files[name] = JSON.parse(value.toString()); cursor += 46 + nameLength + bytes.readUInt16LE(cursor + 30) + bytes.readUInt16LE(cursor + 32);
  }
  return Buffer.from(JSON.stringify(joinPackage(files)));
}
