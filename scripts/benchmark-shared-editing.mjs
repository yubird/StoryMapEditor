import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { parseDocument } from '../src/features/persistence/files.ts';
import { facilityCells } from '../src/features/map/document.ts';
import { objectCells } from '../src/features/placed-assets/objects.ts';
import { shapeAt } from '../src/features/canvas/shape-index.ts';
import { editSnapshot } from '../src/features/history/edit-snapshot.ts';
import { History } from '../src/features/history/history.ts';
const input = await readFile('migration/phase-8/output/okayama/岡山城下.storymap'), source = parseDocument(gunzipSync(input).toString()), rows = [];
for (const multiplier of [1, 5]) {
  const doc = structuredClone(source);
  if (multiplier > 1) {
    for (let k = 1; k < multiplier; k++) {
      for (const item of source.facilities) { const copy = structuredClone(item); copy.id += `:load-${k}`; delete copy.floorplan; doc.facilities.push(copy); }
      for (const item of source.labels) { const copy = structuredClone(item); copy.id += `:load-${k}`; doc.labels.push(copy); }
    }
  }
  let parent; for (const item of doc.facilities) if (item.floorplan && item.name.includes('学舎')) { parent = item; break; }
  if (!parent) throw new Error('学舎の間取りがありません。');
  const plan = parent.floorplan;
  if (multiplier > 1) {
    const objects = plan.objects.slice(), labels = (plan.labels ?? []).slice(), stations = plan.stations.slice();
    for (let k = 1; k < multiplier; k++) for (const [collection, items] of [[plan.objects, objects], [plan.labels ??= [], labels], [plan.stations, stations]]) for (const item of items) { const copy = structuredClone(item); copy.id += `:load-${k}`; collection.push(copy); }
  }
  for (const mode of ['map', 'floorplan']) {
    const surface = mode === 'map' ? doc : plan, facilities = mode === 'map' ? doc.facilities : plan.stations, objects = mode === 'map' ? [] : plan.objects, labels = surface.labels ?? [], at = { x: -1, y: -1 };
    let castle; for (const item of doc.facilities) if (item.name.includes('岡山城')) { castle = item; break; }
    const target = mode === 'map' ? castle : plan.objects[0] ?? plan.stations[0] ?? labels[0];
    if (!target) throw new Error('編集対象がありません。');
    /** 従来の空白位置へのポインター照合を行う。@param なし @returns なし */
    function oldHit() { for (let i = facilities.length - 1; i >= 0; i--) if (facilityCells(facilities[i], surface.division).includes('-1,-1')) break; for (let i = objects.length - 1; i >= 0; i--) if (objectCells(objects[i], surface.division).includes('-1,-1')) break; for (let i = labels.length - 1; i >= 0; i--) if (labels[i].cells.includes('-1,-1')) break; }
    /** 共通索引で同じ位置を照合する。@param なし @returns なし */
    function newHit() { shapeAt(facilities, at, surface.division); shapeAt(objects, at, surface.division); shapeAt(labels, at, surface.division); }
    /** 従来の全文書複製・JSON比較・履歴探索を計測する。@param なし @returns なし */
    function oldHistory() { const before = structuredClone(doc), font = target.fontSize; target.fontSize++; if (JSON.stringify(before) !== JSON.stringify(doc)) new History().record(before, doc); target.fontSize = font; }
    /** モード・対象を限定した複製と履歴探索を計測する。@param なし @returns なし */
    function newHistory() { const before = mode === 'map' ? editSnapshot(doc, undefined, target.id) : editSnapshot(doc, parent.id), font = target.fontSize; target.fontSize++; new History().record(before, doc); target.fontSize = font; }
    rows.push({ mode, multiplier, facilities: facilities.length, objects: objects.length, labels: labels.length, hitBeforeMs: measure(oldHit), hitAfterMs: measure(newHit), historyBeforeMs: measure(oldHistory), historyAfterMs: measure(newHistory) });
  }
}
const result = { sourceSha256: createHash('sha256').update(input).digest('hex'), notes: 'Node、20回計測し最初の4回を除く中央値。空白位置の検索と文字サイズ1変更の履歴処理。5倍データは負荷試験用の重複配置で正式マップではない。描画・入出力・警告更新は含まない。', rows };
await writeFile('benchmarks/shared-editing-20261018.json', JSON.stringify(result, null, 2) + '\n'); console.log(JSON.stringify(rows, null, 2));
/** 暖機後の実行時間中央値を求める。@param action 操作 @returns ミリ秒 */
function measure(action) { const values = []; for (let i = 0; i < 20; i++) { const start = performance.now(); action(); if (i >= 4) values.push(performance.now() - start); } values.sort(compare); return values[values.length / 2]; }
/** 数値順に並べる。@param a 左値 @param b 右値 @returns 比較結果 */
function compare(a, b) { return a - b; }
