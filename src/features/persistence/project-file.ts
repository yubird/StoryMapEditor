import { allFloors } from '../floorplan/floors.ts';
import { furnitureNames } from '../placed-assets/name-history.ts';
import { normalizeRoomLabels } from '../floorplan/room-label.ts';
import { paletteJSON } from '../palette/palette.ts';
import type { MapDocument } from '../../models/map.ts';
import { parseDocument } from './files.ts';

export const PROJECT_EXTENSION = 'storymap';
export const PROJECT_MIME = 'application/x-storymap';
const MAX_BYTES = 100 * 1024 * 1024;

/** UTF-8のJSONをgzip圧縮してアプリ専用ファイルにする。@param doc 保存する文書 @returns 圧縮ファイル */
export async function encodeProject(doc: MapDocument): Promise<Blob> {
  const facilities: MapDocument['facilities'] = []; for (const facility of doc.facilities) facilities.push(facility.floorplan ? { ...facility, floorplan: normalizeRoomLabels(facility.floorplan) } : facility);
  for(const facility of facilities)if(facility.floorplan)for(const floor of allFloors(facility.floorplan)){const stations:typeof floor.stations=[];for(const station of floor.stations)stations.push({...station,entrances:[]});floor.stations=stations;}
  const json = new Blob([paletteJSON({ ...doc, facilities, objectNames: {...doc.objectNames,furniture:furnitureNames(doc)} })]); if (json.size > MAX_BYTES) throw new Error('保存データが100MBを超えています。');
  const compressed = await new Response(json.stream().pipeThrough(new CompressionStream('gzip'))).blob();
  return new Blob([compressed], { type: PROJECT_MIME });
}
/** gzip圧縮ファイルを展開し、サイズを制限して検証する。@param file 読み込むファイル @returns 検証済み文書 */
export async function decodeProject(file: Blob): Promise<MapDocument> {
  if (file.size > MAX_BYTES) throw new Error('100MBを超えるファイルは開けません。');
  const stream = file.stream().pipeThrough(new DecompressionStream('gzip'));
  const reader = stream.getReader(), chunks: Uint8Array<ArrayBuffer>[] = []; let size = 0;
  try {
    while (true) { const { value, done } = await reader.read(); if (done) break; size += value.byteLength; if (size > MAX_BYTES) { await reader.cancel(); throw new Error('展開した保存データが100MBを超えています。'); } chunks.push(value); }
  } catch (error) { if (size > MAX_BYTES) throw error; throw new Error('保存ファイルを展開できません。ファイルが壊れている可能性があります。'); }
  finally { reader.releaseLock(); }
  const text = await new Blob(chunks).text(); return parseDocument(text);
}
