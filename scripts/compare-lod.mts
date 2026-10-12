import { _electron } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';

/** 同じ保存データ・画面寸法・縮尺で通常版とLOD版を順に計測する。@param なし @returns 完了 */
async function compare(): Promise<void> {
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) if (name !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[name] = value;
  const reports = [];
  for (const name of ['StoryMapEditor', 'StoryMapEditor-LOD']) {
    const root = name === 'StoryMapEditor' ? process.env.STORYMAP_BASELINE_ROOT ?? '/Users/yubird/Projects/storyMapEditor' : process.env.STORYMAP_LOD_ROOT ?? process.cwd();
    const app = await _electron.launch({ executablePath: `${root}/release/${name}-darwin-arm64/${name}.app/Contents/MacOS/${name}`, env });
    try {
      const page = await app.firstWindow(); await page.setViewportSize({ width: 1360, height: 900 });
      const start = performance.now(); await page.locator('#file').setInputFiles('benchmarks/max-chaotic.storymap');
      await page.locator('#status').filter({ hasText: '読み込みました' }).waitFor({ timeout: 120000 });
      const loadMs = performance.now() - start;
      await page.getByRole('button', { name: '全体表示', exact: true }).click({ timeout: 120000 });
      for (let i = 0; i < 3; i++) await page.getByRole('button', { name: '縮小', exact: true }).click();
      const timings = await page.evaluate(measure);
      await page.screenshot({ path: `benchmarks/${name}-comparison.png` });
      const report = { name, zoom: await page.locator('#zoom').innerText(), loadMs, ...timings };
      reports.push(report); console.log(JSON.stringify(report));
    } finally { await app.close(); }
  }
  await writeFile('benchmarks/lod-comparison.json', JSON.stringify({ baselineCommit: '042c0b1', note: '同一マシンで順次実行。再描画CPU時間と40フレームの往復パン間隔。初回縮小画像生成は別途発生。', reports }, null, 2) + '\n');
}
/** 描画のCPU時間と実スクロール時のフレーム間隔を計測する。@param なし @returns 中央値と95パーセンタイル */
async function measure(): Promise<{ redrawMedianMs: number; redrawP95Ms: number; panMedianMs: number; panP95Ms: number; dpr: number }> {
  const stage = document.querySelector<HTMLElement>('#stage')!, left = stage.scrollLeft, times: number[] = [], frames: number[] = [];
  for (let i = 0; i < 24; i++) { const start = performance.now(); stage.dispatchEvent(new Event('scroll')); times.push(performance.now() - start); }
  await new Promise<void>(pan);
  /** 40フレームで水平往復する。@param resolve 完了コールバック @returns なし */
  function pan(resolve: () => void): void {
    let index = 0, previous = 0;
    /** 各フレームで表示位置を更新する。@param now フレーム時刻 @returns なし */
    function tick(now: number): void {
      if (previous) frames.push(now - previous); previous = now;
      stage.scrollLeft = left + (index % 2) * 20;
      if (++index < 40) requestAnimationFrame(tick); else resolve();
    }
    requestAnimationFrame(tick);
  }
  /** 計測値から分位点を返す。@param values 計測値 @param ratio 分位 @returns ミリ秒 */
  function percentile(values: number[], ratio: number): number { values.sort(numeric); return values[Math.min(values.length - 1, Math.floor(values.length * ratio))]; }
  /** 数値を昇順に比較する。@param a 左値 @param b 右値 @returns 差 */
  function numeric(a: number, b: number): number { return a - b; }
  return { redrawMedianMs: percentile(times, .5), redrawP95Ms: percentile(times, .95), panMedianMs: percentile(frames, .5), panP95Ms: percentile(frames, .95), dpr: devicePixelRatio };
}
await compare();
