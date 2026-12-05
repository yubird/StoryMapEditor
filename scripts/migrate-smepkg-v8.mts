import { readFile, writeFile } from 'node:fs/promises';
import { createPackageZip, PackageZip } from '../src/features/persistence/package-zip.ts';
import { floorDrawings, saveDrawingTiles, TILED_WORK_FORMAT, type TileFiles } from '../src/features/persistence/work-tiles.ts';
import { WorkPackage } from '../src/features/persistence/work-package.ts';
import { restorePackageFloorplan } from '../src/features/persistence/package-file.ts';
import { validateWorkFloorFixtures } from '../src/features/persistence/work-fixtures.ts';

const decoder = new TextDecoder('utf-8', { fatal: true });
const encoder = new TextEncoder();

/** 作品のJSONを読み出す。@param files 作品内のファイル @param path 読むパス @returns JSON */
function json(files: TileFiles, path: string): Record<string, any> {
  const bytes = files.get(path);
  if (!bytes) throw new Error('必須ファイルが見つかりません。' + path);
  return JSON.parse(decoder.decode(bytes));
}

/** v7.1原本をv8.0に変換する。出力先は新しいファイルに限定する。@param input 元の作品パス @param output 変換した作品パス @returns 完了 */
async function migrate(input: string, output: string): Promise<void> {
  if (Number(TILED_WORK_FORMAT.formatVersion) !== 8) throw new Error('v8.0への移行はPhase.25の版で実行してください。');
  const original = new Blob([await readFile(input)]), zip = await PackageZip.open(original), files: TileFiles = new Map();
  for (const file of zip.names()) files.set(file, await zip.read(file));
  const manifest = json(files, 'manifest.json');
  const { formatVersion, subsetVersion } = manifest.fileInfo.format;
  if (formatVersion !== 7 || subsetVersion !== 1) throw new Error('v7.1の作品を指定してください。');
  const world = json(files, 'world.json');
  await saveDrawingTiles(files, 'world', world.drawingData, world.worldInfo, 'world');
  files.set('world.json', encoder.encode(JSON.stringify(world)));
  for (const { regionId, floorplans } of manifest.regions) {
    const base = 'regions/' + regionId, regionPath = base + '/region.json', region = json(files, regionPath);
    await saveDrawingTiles(files, base, region.drawingData, region.mapInfo, 'region');
    files.set(regionPath, encoder.encode(JSON.stringify(region)));
    for (const id of floorplans) {
      const path = base + '/floorplans/' + id, plan = json(files, path + '.json');
      for (const [floorId, drawing] of floorDrawings(plan)) await saveDrawingTiles(files, path + '/' + floorId, drawing, drawing, 'floor');
      files.set(path + '.json', encoder.encode(JSON.stringify(plan)));
    }
  }
  manifest.fileInfo.format = { ...TILED_WORK_FORMAT };
  files.set('manifest.json', encoder.encode(JSON.stringify(manifest)));
  const result = await createPackageZip(files, true), work = await WorkPackage.open(result);
  work.drawingBase();
  for (const region of work.regions) {
    const { document, store } = await work.loadRegion(region.id);
    await work.thumbnailBytes(region.id);
    for (const facility of document.facilities) {
      if (!facility.floorplanId) continue;
      const saved = await store.floorplan(facility.floorplanId, facility.id) as { floorplan: unknown };
      validateWorkFloorFixtures(saved);
      restorePackageFloorplan(document, saved.floorplan, store.palettesFor(facility.floorplanId), false, 40);
    }
  }
  await writeFile(output, new Uint8Array(await result.arrayBuffer()), { flag: 'wx' });
  console.log(output, result.size, 'bytes', work.regions.length, 'regions');
}

const [, , input, output] = process.argv;
if (!input || !output) throw new Error('使い方: node scripts/migrate-smepkg-v8.mts 入力.smepkg 出力.smepkg');
await migrate(input, output);
