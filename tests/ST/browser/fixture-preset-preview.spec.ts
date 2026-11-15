import { test, expect } from '@playwright/test';

/** サンプルの正面図をブラウザで表示する。@param page ページ @returns なし */
async function renderPreview(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(async () => {
    const modulePath = '/src/features/fixture-presets/preview.ts';
    const { fixturePreview } = await import(modulePath);
    const svg = fixturePreview('window', { sillHeightCm: 80, openingHeightCm: 60, treatment: 'materials', segments: [{ materialId: 'lattice', heightCm: 30 }, { materialId: 'open', heightCm: 30 }] });
    svg.dataset.testPreview = ''; document.body.append(svg);
  });
}

/** 正面図の開口位置、分割、素材画像の読み込みを確認する。@param context テスト環境 @returns なし */
async function previewTest({ page }: { page: import('@playwright/test').Page }): Promise<void> {
  await renderPreview(page);
  const svg = page.locator('[data-test-preview]');
  await expect(svg).toHaveAttribute('aria-label', '窓の正面図');
  await expect(svg.locator('rect').nth(1)).toHaveAttribute('y', '80');
  await expect(svg.locator('rect').nth(1)).toHaveAttribute('width', '120');
  await expect(svg.locator('[data-boundary=ceiling]')).toHaveAttribute('y', '-14'); await expect(svg.locator('[data-boundary=floor]')).toHaveAttribute('y', '220');
  await expect(svg.locator('text')).toHaveText(['天井', '床']);
  await expect(svg.locator('image')).toHaveCount(1);
  await expect(svg.locator('image')).toHaveAttribute('height', '30');
  const href = await svg.locator('image').getAttribute('href');
  expect(href).toBeTruthy();
  const imageLoaded = await page.evaluate(/** SVG素材を画像として読み込む。@param url 素材URL @returns 読み込めたか */ async url => {
    const image = new Image(); image.src = url;
    try { await image.decode(); return image.naturalWidth > 0; } catch { return false; }
  }, href!);
  expect(imageLoaded).toBe(true);
}
test('建具の正面図に開口と素材を表示する', previewTest);
