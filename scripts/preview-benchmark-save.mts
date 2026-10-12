import { chromium } from '@playwright/test';
import { performance } from 'node:perf_hooks';
import { writeFile } from 'node:fs/promises';

/** 生成した最大領域を実画面で読み込み、全体表示・ズーム・パンを確認する。@param なし @returns 完了 */
async function preview(): Promise<void> {
  const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 900 } }); await page.goto('http://127.0.0.1:5173');
    const start = performance.now(); await page.locator('#file').setInputFiles('benchmarks/max-chaotic.storymap');
    await page.locator('#status').filter({ hasText: '読み込みました' }).waitFor({ timeout: 120000 });
    const loadMs = performance.now() - start;
    await page.getByRole('button', { name: '全体表示', exact: true }).click({ timeout: 120000 });
    await page.screenshot({ path: 'benchmarks/max-chaotic-overview.png' });
    await page.getByRole('button', { name: '拡大', exact: true }).click(); await page.getByRole('button', { name: '縮小', exact: true }).click();
    /** 表示位置を大きく移動して戻す。@param なし @returns なし */
    function pan(): void { const stage = document.querySelector<HTMLElement>('#stage')!; stage.scrollTo(10000, 10000); stage.scrollTo(480, 480); }
    await page.evaluate(pan); await page.getByRole('button', { name: '全体表示', exact: true }).click();
    if (await page.locator('#toast.error:not([hidden])').count()) throw new Error(await page.locator('#toast').innerText());
    const report = { loadAndFirstRenderMs: loadMs, mapInfo: await page.locator('#map-info').innerText(), zoom: await page.locator('#zoom').innerText(), verified: ['read', 'fit-all', 'zoom-in-out', 'pan'], screenshot: 'benchmarks/max-chaotic-overview.png' };
    await writeFile('benchmarks/max-chaotic-preview.json', JSON.stringify(report, null, 2) + '\n'); console.log(JSON.stringify(report, null, 2));
  } finally { await browser.close(); }
}
await preview();
