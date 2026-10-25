import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const directory = new URL('../work/saidaiji/', import.meta.url);
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
try {
  const page = await browser.newPage();
  for (const slug of ['residence', 'workshop', 'region']) {
    await page.setContent(await readFile(new URL(`${slug}-source.svg`, directory), 'utf8'));
    await page.locator('svg').screenshot({ path: new URL(`${slug}-source.png`, directory).pathname });
  }
} finally {
  await browser.close();
}
