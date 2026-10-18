import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { parseDocument } from '../src/features/persistence/files.ts';
import { createPlacementCheck, placementError } from '../src/features/brush/tracks.ts';
import { shapeStroke } from '../src/features/brush/shape.ts';
import { recenterFacility } from '../src/features/map/document.ts';
import { cell, position } from '../src/utils/grid.ts';
const path = 'migration/phase-8/output/okayama/岡山城下.storymap', input = await readFile(path), doc = parseDocument(gunzipSync(input).toString());
let target; for (const item of doc.facilities) if (item.name.includes('岡山城')) { target = item; break; }
if (!target) throw new Error('岡山城がありません。');
const origin = position(target.origin, doc.division), relative = cell(target.cells[0]), at = { x: origin.x + relative.x, y: origin.y + relative.y };
const started = performance.now(), check = createPlacementCheck(doc, target), snapshotMs = performance.now() - started, results = {};
for (const mode of ['before', 'after']) {
  const samples = [];
  for (let i = 0; i < 20; i++) {
    const shapeStart = performance.now(), cells = shapeStroke(target.cells, origin, at, doc.division, 4, false, doc.cols, doc.rows), shapeMs = performance.now() - shapeStart;
    const candidate = { ...target, cells }, validateStart = performance.now(), issue = mode === 'before' ? placementError(doc, candidate) : check(candidate), validationMs = performance.now() - validateStart;
    if (issue) throw new Error(issue);
    const recenterStart = performance.now(); recenterFacility(candidate, doc.division); const recenterMs = performance.now() - recenterStart;
    if (i >= 4) samples.push({ shapeMs, validationMs, recenterMs, totalMs: shapeMs + validationMs + recenterMs });
  }
  results[mode] = { samples, median: {} };
  for (const field of ['shapeMs', 'validationMs', 'recenterMs', 'totalMs']) { const values = []; for (const sample of samples) values.push(sample[field]); values.sort(compare); results[mode].median[field] = values[values.length / 2]; }
}
const output = { name: target.name, cells: target.cells.length, snapshotMs, sha256: createHash('sha256').update(input).digest('hex'), notes: 'Nodeで実際のブラシ処理・従来検証・新検証・名称と出入り口調整を比較。描画、履歴、マウスイベント待機は含まない。セーブは読み取りのみ。', results };
await writeFile('benchmarks/okayama-facility-placement-20261018.json', JSON.stringify(output, null, 2) + '\n'); console.log(JSON.stringify({ snapshotMs, before: results.before.median, after: results.after.median }, null, 2));
/** 数値を昇順にする。@param a 左値 @param b 右値 @returns 比較結果 */
function compare(a, b) { return a - b; }
