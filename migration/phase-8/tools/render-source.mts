import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const directory = new URL('../output/osafune/', import.meta.url);
const source = JSON.parse(await readFile(new URL('source-extracted.json', directory), 'utf8'));
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1932, height: 1884 } });
  await page.setContent('<canvas width="1932" height="1884"></canvas><style>body{margin:0}</style>');
  await page.evaluate(drawSource, source);
  await page.locator('canvas').screenshot({ path: new URL('source-reference.png', directory).pathname });
  await page.screenshot({ path: new URL('source-residence.png', directory).pathname, clip: { x: 1236, y: 48, width: 660, height: 1104 } });
} finally { await browser.close(); }

/** 抽出した元シートの色・罫線・結合範囲の文字をキャンバスへ描く。@param source 元シートの抽出結果 @returns なし */
function drawSource(source: { cells: Array<{ x: number; y: number; fill: number; color: string; borders: Record<string, string>; text: string; rotation: number }>; merges: Array<{ x: number; y: number; width: number; height: number }> }): void {
  const ctx = document.querySelector('canvas')!.getContext('2d')!, scale = 12;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 1932, 1884);
  for (const c of source.cells) { ctx.fillStyle = c.color; ctx.fillRect(c.x * scale, c.y * scale, scale, scale); }
  ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.beginPath();
  for (const c of source.cells) {
    const x = c.x * scale, y = c.y * scale;
    for (const side of Object.keys(c.borders)) {
      const line = { left: [x, y, x, y + scale], right: [x + scale, y, x + scale, y + scale], top: [x, y, x + scale, y], bottom: [x, y + scale, x + scale, y + scale] }[side]!;
      ctx.moveTo(line[0], line[1]); ctx.lineTo(line[2], line[3]);
    }
  }
  ctx.stroke(); ctx.fillStyle = '#171717'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const c of source.cells) {
    if (!c.text) continue;
    let w = 1, h = 1;
    for (const m of source.merges) if (c.x === m.x && c.y === m.y) { w = m.width; h = m.height; break; }
    const x = (c.x + w / 2) * scale, y = (c.y + h / 2) * scale, lines = c.text.split('\n');
    if (c.rotation === 255) {
      const chars = Array.from(c.text.replaceAll('\n', '')), size = Math.min(14, w * scale * .9, h * scale / chars.length);
      ctx.font = `${size}px sans-serif`; for (let i = 0; i < chars.length; i++) ctx.fillText(chars[i], x, y + (i - (chars.length - 1) / 2) * size);
    } else {
      let length = 1; for (const line of lines) length = Math.max(length, line.length);
      const size = Math.min(15, w * scale / length); ctx.font = `${size}px sans-serif`;
      for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i], x, y + (i - (lines.length - 1) / 2) * size);
    }
  }
}
