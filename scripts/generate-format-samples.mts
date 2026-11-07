import { mkdir, writeFile } from 'node:fs/promises';
import { createDocument, addFacility } from '../src/features/map/document.ts';
import { createFloorplan, makeFixture } from '../src/features/floorplan/document.ts';
import { installConnection } from '../src/features/floorplan/levels.ts';
import { registerRoom } from '../src/features/floorplan/rooms.ts';
import { makeObject } from '../src/features/placed-assets/objects.ts';
import { point, rectangle } from '../src/utils/grid.ts';
import { projectJSON } from '../src/features/persistence/serialization.ts';
import { splitPackage } from '../src/features/persistence/package-schema.ts';
import { PackageZip } from '../src/features/persistence/package-zip.ts';
import { encodePaletteSet } from '../src/features/palette/file.ts';
import { inspectPackage, convertPackage, documentsBlob, visitSavedFloors, jsonObject } from '../src/format-conv/conversion.ts';

/** 実データと独立した、小さく再現可能な地域・間取りサンプルを作成する。@param なし @returns 保存用文書 */
function sampleDocument() {
  const doc = createDocument(16, 16); doc.name = '形式参照用の地域'; doc.paint['0,0'] = 'forest';
  doc.palettes.map.push({ id: 'water-blue', name: '水色', color: '#7faac4' });
  doc.palettes.floorplan.push({ id: 'desk-brown', name: '家具色', color: '#99704e' });
  const facility = addFacility(doc, 2, 2); facility.name = '雛形の家';
  const plan = createFloorplan(doc, facility, false); facility.floorplan = plan; plan.entrances = [];
  plan.cols = 16; plan.rows = 16; plan.site = rectangle({ x: 0, y: 0 }, { x: 63, y: 63 });
  for (const at of rectangle({ x: 4, y: 4 }, { x: 31, y: 31 })) plan.floors[at] = 'wood';
  plan.walls = [
    { id: 'wall-top', kind: 'wall', start: point(4, 4, 4), end: point(32, 4, 4) },
    { id: 'wall-right', kind: 'wall', start: point(32, 4, 4), end: point(32, 32, 4) },
    { id: 'wall-bottom', kind: 'wall', start: point(4, 32, 4), end: point(32, 32, 4) },
    { id: 'wall-left', kind: 'wall', start: point(4, 4, 4), end: point(4, 32, 4) },
  ];
  plan.fixtures = [makeFixture(plan.walls[0], 4, 'window', 2, 4)];
  const desk = makeObject('furniture', 2, 2, 4); desk.name = '机'; desk.paletteId = 'desk-brown'; plan.objects.push(desk);
  plan.pillars = [{ id: 'pillar', origin: point(28, 28, 4), width: 1, height: 1 }];
  registerRoom(plan, { x: 6, y: 6 }, '居間');
  installConnection(plan, { id: 'up', kind: 'stairs', stairKind: 'steep', length: 2.5, width: 1, direction: 'right', sourceLevel: 1, target: 2, origin: { x: 4, y: 3 }, previousFloors: {} });
  installConnection(plan, { id: 'down', kind: 'stairs', stairKind: 'steep', length: 2, width: .75, direction: 'right', sourceLevel: 1, target: 0, origin: { x: 4, y: 6 }, previousFloors: {} });
  const station = addFacility(doc, 10, 10, 'station'); station.name = '雛形駅';
  doc.trackLines = [{ id: 'track', start: point(42, 20, 4), end: point(46, 20, 4) }];
  doc.objectNames.furniture = ['机'];
  return doc;
}

/** サンプル内のランダムUUIDを順序が安定したUUIDへ置換する。@param value JSON値 @returns 再現可能なJSON値 */
function stableIds(value: unknown): unknown {
  const ids = new Map<string, string>();
  return JSON.parse(JSON.stringify(value, replace));
  /** UUIDの値を一貫して置換する。@param key キー @param item 値 @returns 置換済み値 */
  function replace(key: string, item: unknown): unknown {
    if (typeof item === 'string' && /^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(item)) {
      if (!ids.has(item)) ids.set(item, `00000000-0000-4000-8000-${String(ids.size + 1).padStart(12, '0')}`);
      return ids.get(item);
    }
    return item;
  }
}

/** 検証済みパッケージを人が読めるJSONとして保存する。@param blob 圧縮パッケージ @param version 配置する形式番号 @returns 保存完了 */
async function writeSample(blob: Blob, version: string): Promise<void> {
  const zip = await PackageZip.open(blob), destination = new URL(`../formats/smepkg/${version}/sample_smepkg/`, import.meta.url);
  for (const path of zip.names()) {
    const target = new URL(path, destination); await mkdir(new URL('.', target), { recursive: true });
    await writeFile(target, `${JSON.stringify(JSON.parse(new TextDecoder().decode(await zip.read(path))), null, 2)}\n`);
  }
}

const doc = sampleDocument();
const raw = stableIds(JSON.parse(projectJSON(doc))) as Record<string, unknown>;
const files = splitPackage(raw, '2026-11-07T00:00:00.000Z', new Map([[(raw.facilities as { id: string }[])[0].id, '10000000-0000-4000-8000-000000000001']]));
// 4.0の雛形は変換元の参照用に、旧識別項目を明示して作る。
jsonObject(jsonObject(files['manifest.json']).fileInfo).format = { formatVersion: 4, subsetVersion: 0 };
for (const [path, value] of Object.entries(files)) if (path.startsWith('floorplans/')) visitSavedFloors(jsonObject(value).floorplan, legacyMarkers);
/** 雛形の4.0識別項目を付ける。@param floor 保存階 @returns なし */
function legacyMarkers(floor: Record<string, unknown>): void { for (const value of floor.fixtures as unknown[]) jsonObject(value).fixtureVersion = 1; for (const value of floor.connections as unknown[] ?? []) jsonObject(value).layoutVersion = 2; }
const v4 = await documentsBlob(files), inspected = await inspectPackage(v4, 'sample.smepkg');
if (inspected.summary.status !== 'convertible') throw new Error(JSON.stringify(inspected.summary));
const v5 = await convertPackage(inspected);
await writeSample(v4, 'v4.0');
// サンプルの保存日時は生成日時に依存させない。
const converted = await inspectPackage(v5.blob, 'sample.smepkg');
(converted.documents['manifest.json'] as { fileInfo: { savedTimestamp: string } }).fileInfo.savedTimestamp = '2026-11-07T00:00:00.000Z';
await writeSample(await documentsBlob(converted.documents), 'v5.0');
const palettePath = new URL('../formats/smepalette/v1/sample.smepalette', import.meta.url);
await mkdir(new URL('.', palettePath), { recursive: true }); await writeFile(palettePath, `${await encodePaletteSet(doc.palettes).text()}\n`);
console.log('4.0・5.0・パレットv1の雛形を検証して生成しました。');
