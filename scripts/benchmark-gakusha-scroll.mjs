import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
const require = createRequire(new URL('../package.json', import.meta.url));
const { _electron, expect } = require('@playwright/test');
const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
const app = await _electron.launch({ executablePath: new URL('../release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', import.meta.url).pathname, env });
try {
  const page = await app.firstWindow(); await page.setViewportSize({ width: 1600, height: 1050 });
  await page.locator('#file').setInputFiles(decodeURIComponent(new URL('../migration/phase-8/output/okayama/岡山城下.storymap', import.meta.url).pathname));
  await expect(page.locator('#status')).toContainText('読み込みました');
  await page.locator('#objects').selectOption('facility:okayama-gakusha');
  await page.locator('#selection-actions').getByRole('button', { name: '間取りの編集', exact: true }).click();
  const session = await page.context().newCDPSession(page); await session.send('Profiler.enable'); await session.send('Profiler.start');
  const zoom = process.argv.includes('--zoom');
  const measurements = await page.evaluate(zoom ? measureZoom : measure);
  const { profile } = await session.send('Profiler.stop'); await writeFile(zoom ? '/private/tmp/gakusha-zoom-profile.json' : '/private/tmp/gakusha-scroll-profile.json', JSON.stringify(profile));
  const nodes = new Map(); for (const node of profile.nodes) nodes.set(node.id, node);
  const self = new Map(), inclusive = new Map(), parents = new Map();
  for (const node of profile.nodes) for (const child of node.children ?? []) parents.set(child, node.id);
  for (let i = 0; i < profile.samples.length; i++) { let id = profile.samples[i]; const weight = profile.timeDeltas[i] ?? 0; self.set(id, (self.get(id) ?? 0) + weight); while (id) { inclusive.set(id, (inclusive.get(id) ?? 0) + weight); id = parents.get(id); } }
  const rows = []; for (const [id, time] of inclusive) { const node = nodes.get(id); rows.push({ name: node.callFrame.functionName, file: node.callFrame.url.split('/').pop(), inclusiveMs: time / 1000, selfMs: (self.get(id) ?? 0) / 1000 }); }
  rows.sort(compare); console.log(JSON.stringify({ measurements, functions: rows.slice(0, 35) }, null, 2));
} finally { await app.evaluate(quit); }
/** スクロールと描画を含むフレーム待ち時間を計測する。@param なし @returns 計測値 */
async function measure() { /** 描画後のフレームまで待つ。@param resolve 完了通知 @returns なし */
function frame(resolve) { requestAnimationFrame(first); /** 次フレームへ進める。@param なし @returns なし */ function first() { requestAnimationFrame(resolve); } }
 const stage = document.querySelector('#stage'); const times = []; for (let i = 0; i < 24; i++) { const start = performance.now(); stage.scrollBy(0, i % 2 ? -60 : 60); await new Promise(frame); times.push(performance.now() - start); } return { zoom: document.querySelector('#zoom').textContent, frameWaitMs: times }; }
/** ズーム往復と描画を含むフレーム待ち時間を計測する。@param なし @returns 計測値 */
async function measureZoom() { /** 描画後のフレームまで待つ。@param resolve 完了通知 @returns なし */
function frame(resolve) { requestAnimationFrame(first); /** 次フレームへ進める。@param なし @returns なし */ function first() { requestAnimationFrame(resolve); } }
 const times = []; for (let i = 0; i < 24; i++) { const start = performance.now(); document.querySelector(i % 2 ? '[data-action=zoom-out]' : '[data-action=zoom-in]').click(); await new Promise(frame); times.push(performance.now() - start); } return { zoom: document.querySelector('#zoom').textContent, frameWaitMs: times }; }
/** 処理時間の降順で比較する。@param a 計測値 @param b 計測値 @returns 比較値 */
function compare(a, b) { return b.inclusiveMs - a.inclusiveMs; }
/** 検証用アプリを閉じる。@param electron Electron API @returns なし */
function quit({ app, BrowserWindow }) { for (const window of BrowserWindow.getAllWindows()) window.destroy(); app.quit(); }
