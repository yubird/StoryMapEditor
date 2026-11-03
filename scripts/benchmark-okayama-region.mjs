import { chromium, expect } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { readPackageModel } from './package-model.mts';
const input = '/private/tmp/okayama-profile-input.smepkg';
const source = JSON.stringify(await readPackageModel(new Blob([await readFile(input)])));
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1050 }, deviceScaleFactor: 2 });
  await page.goto('http://127.0.0.1:5173'); await page.locator('#file').setInputFiles(input); await expect(page.locator('#status')).toContainText('読み込みました');
  const session = await page.context().newCDPSession(page); await session.send('Profiler.enable'); await session.send('Profiler.setSamplingInterval', { interval: 500 });
  await session.send('Profiler.start'); const frames = await page.evaluate(interactions); const { profile } = await session.send('Profiler.stop');
  await writeFile('/private/tmp/okayama-region-interactions.cpuprofile', JSON.stringify(profile));
  const rendering = await page.evaluate(renderBench, source);
  const result = { frames, hotspots: summarize(profile).slice(0, 25), rendering };
  await writeFile('/private/tmp/okayama-region-performance.json', JSON.stringify(result, null, 2)); console.log(JSON.stringify(result, null, 2));
} finally { await browser.close(); }
/** 親子込みと自己時間をCPUプロファイルから集計する。@param profile プロファイル @returns 関数別時間 */
function summarize(profile) {
  const nodes = new Map(), parents = new Map(), inclusive = new Map(), self = new Map();
  for (const node of profile.nodes) { nodes.set(node.id, node); for (const child of node.children ?? []) parents.set(child, node.id); }
  for (let i = 0; i < (profile.samples ?? []).length; i++) { let id = profile.samples[i]; const time = profile.timeDeltas[i] ?? 0; self.set(id, (self.get(id) ?? 0) + time); while (id) { inclusive.set(id, (inclusive.get(id) ?? 0) + time); id = parents.get(id); } }
  const rows = []; for (const [id, time] of inclusive) { const node = nodes.get(id); if (node.callFrame.url.includes('/src/')) rows.push({ name: node.callFrame.functionName, file: node.callFrame.url.split('?')[0].replace('http://127.0.0.1:5173', ''), inclusiveMs: Math.round(time / 100) / 10, selfMs: Math.round((self.get(id) ?? 0) / 100) / 10 }); }
  rows.sort(/** 時間順に並べる。@param a 左 @param b 右 @returns 比較値 */ (a, b) => b.inclusiveMs - a.inclusiveMs); return rows;
}
/** 実画面でパンとズーム往復の応答を測る。@param なし @returns フレーム待ち時間 */
async function interactions() {
  /** 描画の次フレームまで待つ。@param なし @returns 完了 */
  async function frame() { await new Promise(/** 最初のフレーム。@param resolve 完了 @returns なし */ (resolve) => requestAnimationFrame(/** 次のフレームへ。@param なし @returns なし */ () => requestAnimationFrame(resolve))); }
  /** 分位を集計する。@param values 測定値 @returns 集計 */
  function stats(values) { const sorted = [...values].sort(/** 数値順。@param a 左 @param b 右 @returns 比較値 */ (a, b) => a - b); return { median: sorted[Math.floor(sorted.length / 2)], p95: sorted[Math.floor(sorted.length * .95)], max: Math.max(...values) }; }
  const stage = document.querySelector('#stage'), out = [];
  for (const level of ['100%', '32.8%', '全体']) {
    if (level === '32.8%') for (let i = 0; i < 5; i++) { document.querySelector('[data-action=zoom-out]').click(); await frame(); }
    if (level === '全体') { document.querySelector('[data-action=zoom-fit]').click(); await frame(); }
    stage.scrollTo(512 + Math.max(0, (stage.scrollWidth - 1024 - stage.clientWidth) / 2), 512 + Math.max(0, (stage.scrollHeight - 1024 - stage.clientHeight) / 2)); await frame();
    const pan = []; for (let i = 0; i < 16; i++) { const start = performance.now(); stage.scrollBy(i % 2 ? -45 : 45, i % 2 ? -30 : 30); await frame(); pan.push(performance.now() - start); }
    const zoom = []; for (let i = 0; i < 12; i++) { const start = performance.now(); document.querySelector(i % 2 ? '[data-action=zoom-out]' : '[data-action=zoom-in]').click(); await frame(); zoom.push(performance.now() - start); }
    out.push({ level: document.querySelector('#zoom').textContent, panFrameWaitMs: stats(pan), zoomFrameWaitMs: stats(zoom) });
  }
  return out;
}
/** 同じ地図の表示要素を切り分けて描画コストを比較する。@param source JSON @returns 描画時間と描画数 */
async function renderBench(source) {
  const { parseMapModel } = await import('/src/features/persistence/files.ts'); const { drawDocument } = await import('/src/features/canvas/render.ts'); const { mapBlocks } = await import('/src/features/canvas/map-blocks.ts');
  const original = parseMapModel(source), canvas = document.createElement('canvas'); canvas.width = 2400; canvas.height = 1600; const ctx = canvas.getContext('2d'); ctx.setTransform(2, 0, 0, 2, 0, 0);
  const result = [];
  for (const scale of [32, 8, 4, 2, 1]) {
    for (const variant of ['full', 'range-fill-off', 'labels-off', 'facilities-off', 'terrain-only', 'text-api-off']) {
      const doc = structuredClone(original); if (variant === 'range-fill-off') for (const label of doc.labels) label.showRange = false;
      if (variant === 'labels-off' || variant === 'terrain-only') doc.labels = [];
      if (variant === 'facilities-off' || variant === 'terrain-only') doc.facilities = [];
      const ox = 600 - doc.cols * scale / 2, oy = 400 - doc.rows * scale / 2;
      const counts = { fillText: 0, strokeText: 0, measureText: 0, rect: 0, lineTo: 0, drawImage: 0 }, methods = {};
      for (const name of Object.keys(counts)) { methods[name] = ctx[name]; ctx[name] = counted(name); }
      /** 描画APIを数え、文字APIだけを無効化できるラッパーを作る。@param name API名 @returns 描画関数 */
      function counted(name) { /** 呼出数を記録して元APIへ渡す。@param args API引数 @returns API返却値 */ return function (...args) { counts[name]++; if (variant === 'text-api-off' && ['fillText', 'strokeText', 'measureText'].includes(name)) return name === 'measureText' ? { width: 0 } : undefined; return Reflect.apply(methods[name], this, args); }; }
      drawDocument(ctx, doc, scale, ox, oy, true); drawDocument(ctx, doc, scale, ox, oy, true);
      for (const key of Object.keys(counts)) counts[key] = 0;
      const times = []; for (let i = 0; i < 12; i++) { const start = performance.now(); ctx.clearRect(0, 0, 1200, 800); drawDocument(ctx, doc, scale, ox + (i % 2) * 30, oy, true); times.push(performance.now() - start); }
      for (const name of Object.keys(methods)) ctx[name] = methods[name];
      times.sort(/** 時間順。@param a 左 @param b 右 @returns 比較値 */ (a, b) => a - b);
      const visible = mapBlocks(doc).view({ x: -ox / scale, y: -oy / scale, width: 1200 / scale, height: 800 / scale }); let labelCells = 0, facilityCells = 0;
      for (const label of visible.labels) if (label.showRange) labelCells += label.cells.length; for (const facility of visible.facilities) facilityCells += facility.cells.length;
      const calls = {}; for (const key of Object.keys(counts)) calls[key] = Math.round(counts[key] / 12);
      result.push({ scale, zoom: `${scale / 32 * 100}%`, variant, medianMs: times[6], p95Ms: times[11], visibleLabels: visible.labels.length, visibleLabelCells: labelCells, visibleFacilities: visible.facilities.length, visibleFacilityCells: facilityCells, callsPerFrame: calls });
    }
  }
  return result;
}
