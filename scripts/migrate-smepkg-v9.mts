import { readFile, writeFile } from 'node:fs/promises';
import { createPackageZip, PackageZip } from '../src/features/persistence/package-zip.ts';
import { floorDrawings } from '../src/features/persistence/work-tiles.ts';
import { decodeTilePng } from '../src/features/persistence/tile-png.ts';
import { convertLabelCoordinates } from '../src/features/persistence/label-coordinates.ts';
import { createEndpointTunnel, moveEndpointLabel } from '../src/features/tunnel/endpoints.ts';

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error('移行元と新規出力先を指定してください。');
const archive = await PackageZip.open(new Blob([await readFile(input)]));
const files = new Map<string, Uint8Array<ArrayBuffer>>();
for (const name of archive.names()) files.set(name, await archive.read(name));

/** JSONを読み出す。@param path 論理パス @returns 展開済みJSON */
function read(path: string) {
  const bytes = files.get(path);
  if (!bytes) throw new Error(path + ' がありません。');
  return JSON.parse(new TextDecoder().decode(bytes));
}
/** 対象JSONを9.0の方式で格納する。@param path 論理パス @param data JSON @returns 完了 */
function store(path: string, data: unknown): void {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  files.set(path, bytes);
}

/** マスク原点を求め、旧名称座標・隧道・通行指定を変換する。@param drawing 図面 @param path タイル用図面パス @param division 分割数 @returns 完了 */
async function convert(drawing: Record<string, any>, path: string, division: number): Promise<void> {
  const base = 'tiles/' + path + '/', index = read(base + 'index.json');
  for (const label of drawing.labels ?? []) {
    const cells = [];
    for (const tile of index.labelMasks[label.maskId].tiles) {
      const pixels = await decodeTilePng(files.get(base + 'labels/' + label.maskId + '/' + tile.tileId + '.png')!, tile.width, tile.height, 0, false);
      for (let i = 0; i < pixels.length; i++) if (pixels[i]) cells.push((tile.x + i % tile.width) + ',' + (tile.y + Math.floor(i / tile.width)));
    }
    label.cells = cells;
  }
  for (const item of drawing.objects ?? []) {
    if (item.labelSpace !== 'local') throw new Error('8.0の設置物の座標形式が不正です。');
    delete item.labelSpace;
  }
  convertLabelCoordinates(drawing, division, true);
  for (const label of drawing.labels ?? []) delete label.cells;
  for (const group of ['directions', 'landmarks', 'regionPoints']) for (const marker of drawing[group] ?? []) marker.labelGap = 0;
  if (drawing.tunnels) drawing.tunnels = drawing.tunnels.map(convertTunnel);
  if (index.layers.walkable) {
    for (const tile of index.layers.walkable.tiles) files.delete(base + 'walkable/' + tile.tileId + '.png');
    delete index.layers.walkable;
  }
  store(base + 'index.json', index);
}

/** 旧隧道の坑口と手動名称位置を保持する。@param old 旧隧道 @returns 新隧道 */
function convertTunnel(old: Record<string, any>) {
  const path = old.path, tunnel = createEndpointTunnel(path[0], path.at(-1), old.fontSize);
  for (const [endpoint, adjacent] of [[tunnel.start, path[1]], [tunnel.end, path.at(-2)]]) {
    endpoint.angleDeg = (Math.atan2(adjacent.y - endpoint.y, adjacent.x - endpoint.x) * 180 / Math.PI + 360) % 360;
  }
  if (old.label) moveEndpointLabel(tunnel, old.label);
  return { ...tunnel, id: old.id, name: old.name, subtitle: old.subtitle, writing: old.writing };
}

const manifest = read('manifest.json');
if (manifest.fileInfo.format.formatVersion !== 8 || manifest.fileInfo.format.subsetVersion !== 0) throw new Error('8.0の作品を指定してください。');
const world = read('world.json');
await convert(world.drawingData, 'world', 1);
store('world.json', world);
for (const { regionId, floorplans } of manifest.regions) {
  const base = 'regions/' + regionId, region = read(base + '/region.json');
  await convert(region.drawingData, base, 4);
  store(base + '/region.json', region);
  for (const id of floorplans) {
    const path = base + '/floorplans/' + id, plan = read(path + '.json');
    for (const [level, floor] of floorDrawings(plan)) await convert(floor, path + '/' + level, 4);
    store(path + '.json', plan);
  }
}
manifest.fileInfo.format = { formatVersion: 9, subsetVersion: 0 };
store('manifest.json', manifest);
const result = await createPackageZip(files, true, true);
await writeFile(output, new Uint8Array(await result.arrayBuffer()), { flag: 'wx' });
