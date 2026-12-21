import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { mapBlocks } from '../../../src/features/canvas/map-blocks.ts';
import { PackageZip } from '../../../src/features/persistence/package-zip.ts';
import { decodeTilePng } from '../../../src/features/persistence/tile-png.ts';
import { restoreDrawingTiles } from '../../../src/features/persistence/work-tiles.ts';

const output = new URL('../../../output/work_20261221_route-search-review/', import.meta.url);
const results = { date: new Date().toISOString(), node: process.version, cpu: cpus()[0].model, cases: {} };

/** 12回の中央値を求める。@param samples 各回の時間（ms） @returns 中央値（ms） */
function median(samples) {
  const sorted = samples.toSorted(/** 昇順で比較する。@param a 左 @param b 右 @returns 差 */ (a, b) => a - b);
  return (sorted[5] + sorted[6]) / 2;
}

for (const name of ['dense', 'sparse']) {
  const zip = await PackageZip.open(new Blob([await readFile(new URL(name + '/tiles.zip', output))]));
  const path = 'regions/benchmark';
  const base = 'tiles/' + path + '/';
  const index = JSON.parse(new TextDecoder().decode(await zip.read(base + 'index.json')));
  const division = index.pixelsPerBaseCell;
  const doc = { cols: index.width / division, rows: index.height / division, division, tracks: {}, facilities: [], labels: [] };
  await restoreDrawingTiles(zip.read.bind(zip), path, doc, doc, 'region');
  const { palette, tiles } = index.layers.terrain;
  for (const tile of tiles) {
    const bytes = await zip.read(base + 'terrain/' + tile.tileId + '.png');
    tile.pixels = await decodeTilePng(bytes, tile.width, tile.height, palette.length);
  }
  const packed = { palette, tiles };
  const samples = { keys: [], tiles: [], blocks: [] };
  for (let i = -3; i < 12; i++) {
    let paint, copy;
    const start = performance.now();
    if (i % 2) copy = structuredClone(packed);
    else paint = structuredClone(doc.paint);
    const mid = performance.now();
    if (i % 2) paint = structuredClone(doc.paint);
    else copy = structuredClone(packed);
    const end = performance.now();
    // 新しい文書で、以前の描画索引を再利用しない場合だけを測る。
    const blocks = mapBlocks({ ...doc, paint });
    const built = performance.now();
    if (i >= 0) {
      samples.keys.push(i % 2 ? end - mid : mid - start);
      samples.tiles.push(i % 2 ? mid - start : end - mid);
      samples.blocks.push(built - end);
    }
    assert.equal(blocks.blocks.size, tiles.length);
    let painted = 0;
    for (const { x, y, width, pixels } of copy.tiles) {
      for (let k = 0; k < pixels.length; k++) {
        const at = (x + k % width) + ',' + (y + Math.floor(k / width));
        assert.equal(copy.palette[pixels[k]] ?? undefined, paint[at]);
        if (pixels[k]) painted++;
      }
    }
    assert.equal(painted, Object.keys(paint).length);
  }
  const medianMs = { keys: median(samples.keys), tiles: median(samples.tiles), blocks: median(samples.blocks) };
  results.cases[name] = { samples, medianMs };
  console.log(name, medianMs);
}
await writeFile(new URL('render-prep.json', output), JSON.stringify(results, null, 2) + '\n');
