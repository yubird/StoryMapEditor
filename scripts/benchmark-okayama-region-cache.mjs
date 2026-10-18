import { chromium, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
const results = [];
try {
  for (const dpr of [1, 2]) {
    const context = await browser.newContext({ viewport: { width: 1600, height: 1050 }, deviceScaleFactor: dpr }), page = await context.newPage();
    await page.goto('http://127.0.0.1:5173'); await page.locator('#file').setInputFiles('/private/tmp/okayama-profile-input.storymap'); await expect(page.locator('#status')).toContainText('読み込みました');
    results.push(await page.evaluate(measure)); await context.close();
  }
  await writeFile('/private/tmp/okayama-region-cache.json', JSON.stringify(results, null, 2)); console.log(JSON.stringify(results, null, 2));
} finally { await browser.close(); }
/** 描画画像の再生成と、カーソルの当たり判定を実画面で計測する。@param なし @returns 計測結果 */
async function measure() {
  const canvas = document.querySelector('#map-canvas'), stage = document.querySelector('#stage'), original = CanvasRenderingContext2D.prototype.fillRect;
  let generated = new Set(), fills = 0;
  /** メイン画面以外でのブロック生成を数える。@param args 塗り引数 @returns なし */
  function count(...args) { if (this.canvas !== canvas) { generated.add(this.canvas); fills++; } return Reflect.apply(original, this, args); }
  /** 二つ目の描画フレームまで待つ。@param なし @returns 完了 */
  async function frame() { await new Promise(/** フレーム待機。@param resolve 完了 @returns なし */ (resolve) => requestAnimationFrame(/** 次のフレーム。@param なし @returns なし */ () => requestAnimationFrame(resolve))); }
  CanvasRenderingContext2D.prototype.fillRect = count;
  const rows = [];
  try {
    for (const phase of ['100%', '32.8%', '全体']) {
      if (phase === '32.8%') for (let i = 0; i < 5; i++) { document.querySelector('[data-action=zoom-out]').click(); await frame(); }
      if (phase === '全体') { document.querySelector('[data-action=zoom-fit]').click(); await frame(); }
      stage.scrollTo(512 + Math.max(0, (stage.scrollWidth - 1024 - stage.clientWidth) / 2), 512 + Math.max(0, (stage.scrollHeight - 1024 - stage.clientHeight) / 2)); await frame();
      const steps = [];
      for (let i = 0; i < 12; i++) { generated = new Set(); fills = 0; const start = performance.now(); stage.scrollBy(i % 2 ? -45 : 45, i % 2 ? -30 : 30); await frame(); steps.push({ ms: performance.now() - start, regeneratedImages: generated.size, filledCells: fills }); }
      const rect = canvas.getBoundingClientRect(), pointerMs = [];
      for (let i = 0; i < 24; i++) { const start = performance.now(); canvas.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, buttons: 0, clientX: rect.left + 150 + i * 31 % 800, clientY: rect.top + 200 + i * 23 % 500 })); pointerMs.push(performance.now() - start); }
      rows.push({ zoom: document.querySelector('#zoom').textContent, steps, pointerMs });
    }
  } finally { CanvasRenderingContext2D.prototype.fillRect = original; }
  return { dpr: window.devicePixelRatio, width: stage.clientWidth, height: stage.clientHeight, rows };
}
