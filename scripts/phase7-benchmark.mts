import { performance } from 'node:perf_hooks';
import { createDocument, addFacility, addEdge, changeDivision } from '../src/features/map/document.ts';
import { createFloorplan } from '../src/features/floorplan/document.ts';
import { MapBlocks } from '../src/features/canvas/map-blocks.ts';
import { encodePackage } from '../src/features/persistence/package-file.ts';
import { readPackageModel } from './package-model.mts';
import { History } from '../src/features/history/history.ts';
import { key, point } from '../src/utils/grid.ts';

/** 広域の非空データで索引・操作・保存の速度とメモリを測定する。@param なし @returns 測定結果 */
async function benchmark(): Promise<object> {
  const doc = createDocument(2047, 2048); let start = performance.now();
  for (let y = 0; y < 1024; y++) for (let x = 0; x < 1024; x++) doc.paint[key(x, y)] = x < 512 ? 'forest' : 'water';
  const fillMs = performance.now() - start;
  for (let i = 0; i < 100; i++) { const facility = addFacility(doc, 300 + i * 2, 300); if (i === 0) facility.floorplan = createFloorplan(doc, facility, true); }
  doc.labels.push({ id: 'wide', name: '広域', cells: ['0,0', '1,0', '0,1', '1,1'], label: point(512, 512, 4), fontSize: 14 });
  for (let x = 0; x < 1024; x++) { const kind = Math.floor(x / 2) % 2 ? 'double' : 'single'; doc.tracks[key(x, 1024)] = { kind }; doc.tracks[key(x, 1025)] = { kind }; }
  const candidates = [];
  for (const size of [32, 64]) {
    start = performance.now(); const index = new MapBlocks(doc, size), buildMs = performance.now() - start;
    start = performance.now(); let count = 0;
    for (let iteration = 0; iteration < 1000; iteration++) for (const block of index.visible({ x: 100, y: 100, width: 30, height: 30 })) count += block.count;
    candidates.push({ size, blocks: index.blocks.size, buildMs, query1000Ms: performance.now() - start, referencedCells: count / 1000 });
  }
  start = performance.now(); const before = structuredClone(doc), snapshotMs = performance.now() - start, ledger = new History(); for (const at of ['0,0', '1,0', '0,1', '1,1'] as const) doc.paint[at] = 'gravel';
  start = performance.now(); ledger.record(before, doc); const recordMs = performance.now() - start;
  start = performance.now(); const undo = ledger.undo(doc), undoMs = performance.now() - start; start = performance.now(); ledger.redo(undo); const redoMs = performance.now() - start;
  start = performance.now(); const file = await encodePackage(doc, new Map()), saveMs = performance.now() - start;
  start = performance.now(); const loaded = await readPackageModel(file), loadMs = performance.now() - start;
  start = performance.now(); const coarse = changeDivision(doc, 2), resampleMs = performance.now() - start;
  start = performance.now(); addEdge(coarse, 'left', 1); const addEdgeMs = performance.now() - start;
  if (loaded.paint['0,0'] !== 'gravel' || undo.paint['0,0'] !== 'forest') throw new Error('ベンチマークの復元検証が失敗しました。');
  return { paintedCells: 1024 ** 2, tracks: 2048, facilities: 100, fillMs, candidates, snapshotMs, recordMs, undoMs, redoMs, saveMs, loadMs, compressedBytes: file.size, resampleMs, addEdgeMs, memoryMiB: { heapUsed: process.memoryUsage().heapUsed / 1048576, rss: process.memoryUsage().rss / 1048576 } };
}
console.log(JSON.stringify(await benchmark(), null, 2));
