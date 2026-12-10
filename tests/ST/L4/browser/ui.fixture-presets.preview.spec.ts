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

test('建具の切り替え画面の天井帯で、現在値と候補それぞれの追従状態を比較できる', /** 同寸法で追従だけが異なる窓の選択と適用を検証する。@param context ブラウザー @returns 完了 */ async ({ page }) => {
  await page.goto('/');
  await page.evaluate(/** 追従指定のない旧建具と、追従・非追従の候補を開く。@param なし @returns ダイアログの表示完了 */ async () => {
    const path = '/src/features/fixture-presets/confirmation.ts';
    const { FixtureConfirmation } = await import(path);
    const config = { treatment: 'opening', sillHeightCm: 80, openingHeightCm: 80 };
    void new FixtureConfirmation().open('window', [{ widthMeters: 1.5, configuration: config }], [
      { id: 'fixed', name: '実寸窓', configuration: { ...config, fitToCeiling: false } },
      { id: 'fit', name: '追従窓', configuration: { ...config, fitToCeiling: true } },
    ]);
  });
  const dialog = page.getByRole('dialog', { name: '建具を設定' });
  const previews = dialog.getByRole('img', { name: '窓の正面図' });
  const current = previews.first(), candidate = previews.nth(1);
  await expect(previews).toHaveCount(1);
  await expect(current.locator('text')).toHaveText(['天井（追従）', '床']);
  await dialog.getByRole('button', { name: '実寸窓', exact: true }).click();
  await expect(current).toHaveAccessibleDescription('天井（追従）');
  await expect(candidate.locator('text')).toHaveText(['天井（非追従）', '床']);
  for (const preview of [current, candidate]) {
    for (const name of ['ceiling', 'floor']) {
      const band = preview.locator(`[data-boundary=${name}]`);
      const bounds = (await band.boundingBox())!, label = (await band.locator('+ text').boundingBox())!;
      expect(bounds.height).toBeGreaterThan(14);
      expect(label.x).toBeGreaterThanOrEqual(bounds.x);
      expect(label.x + label.width).toBeLessThanOrEqual(bounds.x + bounds.width);
      expect(label.y).toBeGreaterThanOrEqual(bounds.y);
      expect(label.y + label.height).toBeLessThanOrEqual(bounds.y + bounds.height);
    }
  }
  await dialog.getByRole('button', { name: 'プリセットを適用' }).click();
  await expect(dialog.getByRole('heading', { name: '変更後の建具' })).toBeVisible();
  await dialog.getByRole('button', { name: '追従窓', exact: true }).click();
  await expect(current.locator('text')).toHaveText(['天井（非追従）', '床']);
  await expect(candidate.locator('text')).toHaveText(['天井（追従）', '床']);
});
