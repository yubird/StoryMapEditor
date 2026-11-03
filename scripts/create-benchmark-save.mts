import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { createDocument, addFacility, recenterFacility } from '../src/features/map/document.ts';
import { encodePackage } from '../src/features/persistence/package-file.ts';
import { readPackageModel } from './package-model.mts';
import { MapBlocks } from '../src/features/canvas/map-blocks.ts';
import { key, point, rectangle } from '../src/utils/grid.ts';
import type { Paint } from '../src/models/map.ts';

const SEED = 20261012;
let state = SEED;
/** 同じ種から再現可能な乱数を返す。@param maximum 上限（含まない） @returns 0以上上限未満の整数 */
function random(maximum: number): number { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return Math.floor(state / 4294967296 * maximum); }
/** 最大領域全体へ雑多な塗りと施設を生成して、実際の保存形式で検証・出力する。@param なし @returns 完了 */
async function generate(): Promise<void> {
  const started = performance.now(), doc = createDocument(2048, 2048, 4), paints: Paint[] = ['forest', 'water', 'earth', 'stone', 'gravel', 'road', 'street'];
  doc.name = 'ベンチマーク：最大地域・混在ブラシ・4096施設';
  for (let by = 0; by < 64; by++) for (let bx = 0; bx < 64; bx++) {
    const ox = bx * 128, oy = by * 128;
    // 全4096マクロブロックに複数種の不規則なパッチと蛇行する道を配置する。
    const px = ox + random(72), py = oy + random(72), material = paints[random(paints.length)]!;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      if ((x + y) % 7 !== 0) doc.paint[key(px + x, py + y)] = (x * y) % 11 === 0 ? paints[random(paints.length)]! : material;
    }
    let x = ox + 24, y = oy + 24;
    for (let step = 0; step < 80; step++) {
      const size = [1, 2, 4][random(3)]!, paint = paints[random(paints.length)]!;
      for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) doc.paint[key(x + dx, y + dy)] = paint;
      x = Math.max(0, Math.min(124, x - ox + random(9) - 4)) + ox; y = Math.max(0, Math.min(124, y - oy + random(9) - 4)) + oy;
    }
    for (let x = 0; x < 128; x++) {
      const y = 86 + Math.floor(5 * Math.sin((x + bx * 7) / 11));
      doc.paint[key(ox + x, oy + y)] = bx % 2 ? 'street' : 'road';
      doc.paint[key(ox + x, oy + y + 1)] = bx % 2 ? 'street' : 'road';
    }
    const facility = addFacility(doc, bx * 32 + 14 + random(3), by * 32 + 12 + random(3));
    facility.id = `benchmark-facility-${by * 64 + bx}`; facility.name = `施設 ${bx + 1}-${by + 1}`; facility.appeared = random(2) === 1;
    const width = 4 + random(17), height = 4 + random(17); facility.cells = [];
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (x < Math.ceil(width / 3) || y < Math.ceil(height / 3) || (x > 1 && y > 1 && x < width - 2 && y < height - 2 && (x + y) % 3 !== 0)) facility.cells.push(key(x, y));
    }
    facility.brushed = true; recenterFacility(facility, doc.division);
  }
  console.log('全4096ブロックの分散データを生成しました。');
  // 左上1km四方弱の一部は密なノイズにし、詳細表示でも負荷を掛ける。
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) doc.paint[key(x, y)] = paints[random(paints.length)]!;
  for (let i = 0; i < 32; i++) {
    const x = (i * 61 % 64) * 128 + 104, y = (i * 29 % 64) * 128 + 108;
    for (let dx = -24; dx < 24; dx++) for (let dy = 0; dy < 4; dy++) doc.tracks[key(x + dx, y + dy)] = { kind: i % 2 ? 'double' : 'single' };
    const station = addFacility(doc, x / 4, y / 4, 'station'); station.id = `benchmark-station-${i}`; station.name = `試験駅 ${i + 1}`;
  }
  for (let i = 0; i < 64; i++) {
    const x = (i % 8) * 1024 + 256, y = Math.floor(i / 8) * 1024 + 256;
    const cells = rectangle({ x, y }, { x: x + 31, y: y + 15 });
    doc.labels.push({ id: `benchmark-label-${i}`, name: `試験地区 ${i + 1}`, cells, label: point(x + 16, y + 8, 4), fontSize: 18 });
  }
  const generateMs = performance.now() - started, jsonBytes = new TextEncoder().encode(JSON.stringify(doc)).length;
  const saveStarted = performance.now(), file = await encodePackage(doc, new Map()), saveMs = performance.now() - saveStarted;
  const loadStarted = performance.now(), loaded = await readPackageModel(file), loadMs = performance.now() - loadStarted;
  const indexStarted = performance.now(), index = new MapBlocks(loaded), indexMs = performance.now() - indexStarted;
  const paintCount = Object.keys(loaded.paint).length, trackCount = Object.keys(loaded.tracks).length;
  if (loaded.cols !== 2048 || loaded.rows !== 2048 || loaded.facilities.length !== 4128 || index.blocks.size !== 4096) throw new Error('生成ファイルの復元・領域検証に失敗しました。');
  const bytes = new Uint8Array(await file.arrayBuffer()), output = 'benchmarks/max-chaotic.smepkg';
  const report = { file: output, seed: SEED, canvas: { cols: 2048, rows: 2048, cellMeters: 8, division: 4, meters: 16384, totalSubcells: 8192 ** 2 }, paintedSubcells: paintCount, paintedCoveragePercent: paintCount / (8192 ** 2) * 100, trackSubcells: trackCount, facilities: 4096, stations: 32, labels: 64, nonemptyMacroblocks: index.blocks.size, macroblockBaseCells: 32, jsonBytes, packageBytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), timingsMs: { generate: generateMs, save: saveMs, load: loadMs, buildIndex: indexMs } };
  await mkdir('benchmarks', { recursive: true }); await writeFile(output, bytes); await writeFile('benchmarks/max-chaotic.json', JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
}
await generate();
