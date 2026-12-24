/**
 * @file ヘッダーやパネルの操作が現在の編集状態に応じて利用できることを確認する。
 * @see [アプリの画面とメニュー](../../../../docs/specs/L4/ui.application-menu.md)
 */
import { fillUserPresets } from '../../../helpers/package-codec.ts';
import { sampleWorkFiles } from '../../../helpers/world-editor.ts';
import { createPackageZip } from '../../../../src/features/persistence/package-zip.ts';
import { pngPath } from '../../../helpers/evidence.ts';
import { test, expect, type Page } from '@playwright/test';
import { createDocument } from '../../../../src/features/map/document.ts';
import { load } from '../../../helpers/editor-workspace.ts';

/** ホバーの即時表示・切替・離脱フェードとスクロール時の終了を確認する。@param fixture 画面 @returns 完了 */
async function tooltipWorkflow({ page }: { page: Page }): Promise<void> {
  await page.goto('/'); const tooltip = page.locator('#tool-tooltip');
  await expect(tooltip).toHaveCount(1);
  await load(page, createDocument());
  const select = page.getByRole('button', { name: '選択', exact: true }); await select.hover();
  await expect(tooltip).toHaveClass(/visible/); await expect(tooltip).toContainText('選択');
  for (const name of ['土', '石垣', '水域', '線路', '駅', 'トンネル', '線路の再接続', '施設', '名称範囲']) {
    const button = page.locator(`#map-tools wa-button[data-label="${name}"]`); await button.hover();
    await expect(button.getByRole('button')).toHaveAccessibleName(name);
    await expect(button).not.toHaveAttribute('title'); await expect(tooltip).toHaveAttribute('aria-hidden', 'false'); await expect(tooltip.locator('strong')).toHaveText(name); await expect(tooltip).toHaveCSS('opacity', '1');
    await button.locator('svg').hover(); await expect(tooltip.locator('strong')).toHaveText(name);
  }
  await expect(tooltip).not.toContainText('ドラッグで配置'); await page.screenshot({ path: pngPath('toolbar-tooltip.png') });
  const palette = page.locator('.extension-panel-rail [data-panel=palette]');
  await palette.locator('svg').hover();
  await expect(tooltip.locator('strong')).toHaveText('カラーパレット');
  await expect(tooltip).toHaveClass(/opens-left/);
  await expect(palette).toHaveAttribute('aria-describedby', 'tool-tooltip');
  await page.mouse.move(600, 500); await expect(tooltip).not.toHaveClass(/visible/); await expect(tooltip).toHaveCSS('opacity', '0'); await expect(tooltip).toHaveCSS('visibility', 'hidden');
  await page.getByRole('button', { name: '土', exact: true }).focus(); await expect(tooltip.locator('strong')).toHaveText('土'); await expect(tooltip).toHaveClass(/visible/);
  await page.locator('#stage').hover(); await page.mouse.wheel(0, 150); await expect(tooltip).not.toHaveClass(/visible/);
}

test('ツール吹き出しの全対象即時表示・SVGホバー・フェード・フォーカス・スクロール', tooltipWorkflow);

/** ヘッダの配置・吹き出し・キー操作・改名・履歴の共通操作を確認する。@param fixture 画面 @returns 検証完了 */
async function headerWorkflow({ page }: { page: Page }): Promise<void> {
  await page.goto('/'); await expect(page.locator('.brand')).toHaveCount(0); await expect(page.locator('.inspector')).toBeHidden();
  const actions = page.locator('.header-actions wa-button[data-action]'); expect(await actions.evaluateAll(
    /** ツールバーの操作順を取り出す。@param buttons ボタン @returns 操作ID */
    (buttons) => buttons.map(
      /** 操作名を読む。@param button ボタン @returns ID */
      (button) => (button as HTMLButtonElement).dataset.action
    )
  )).toEqual(['new', 'open', 'save', 'export', 'undo', 'redo']);
  await expect(page.locator('.header-actions svg')).toHaveCount(6); await expect(page.locator('.header-actions [data-action=reload]')).toHaveCount(0); await expect(page.locator('.header [data-action=new]').getByRole('button')).toHaveAccessibleName('新規作成');
  await page.locator('.header [data-action=new]').hover(); const tooltip = page.getByRole('tooltip'); await expect(tooltip.locator('strong')).toHaveText('新規作成'); await expect(tooltip).toHaveClass(/opens-below/);
  await page.keyboard.press('Meta+n'); await expect(page.getByRole('dialog')).toBeVisible(); await page.keyboard.press('Meta+n'); await expect(page.getByRole('dialog')).toHaveCount(1);
  await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click();
  await load(page, createDocument()); await expect(page.locator('.inspector')).toBeVisible(); await expect(page.locator('#undo').getByRole('button')).toBeDisabled();
  await page.locator('#map-name [data-action=rename]').click(); await page.getByRole('dialog').getByLabel('名前', { exact: true }).fill('旭川周辺'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await expect(page.locator('#map-name')).toContainText('旭川周辺'); await page.locator('#undo').click(); await expect(page.locator('#map-name')).toContainText('新しい地域マップ'); await expect(page.locator('#redo').getByRole('button')).toBeEnabled();
  await page.keyboard.press('Meta+Shift+z'); await expect(page.locator('#map-name')).toContainText('旭川周辺');
  const waiting = page.waitForEvent('download'); await page.keyboard.press('Meta+Shift+e'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click(); expect((await waiting).suggestedFilename()).toMatch(/^\d{4}-\d{2}-\d{2}_試験ワールド_旭川周辺\.png$/);
  await page.mouse.move(800, 500); await page.screenshot({ path: pngPath('header-toolbar.png') });
}

test('左上のファイル編集アイコン・吹き出し・共通ショートカット・パンくず改名', headerWorkflow);

test('戸・窓・光源・移動手段は標準込み各40件で追加だけを止め、削除確定後に再開する', /** 作品の読み込みと各一覧の追加・削除の境界を確認する。@param page ブラウザ画面 @returns 完了 */ async ({ page }) => {
  const { files } = await sampleWorkFiles();
  fillUserPresets(files, 39);
  await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'full.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await (await createPackageZip(files)).arrayBuffer()) });
  await expect(page.locator('.world-name')).toHaveText('形式参照用の作品');
  await expect(page.locator('.world-region-validation.checking')).toHaveCount(0);
  await expect(page.locator('.world-region-validation.error')).toHaveCount(0);
  const panel = page.locator('#extension-panel'), rows = panel.locator('.fixture-preset-name');
  const add = panel.getByRole('button', { name: '追加する', exact: true });
  const apply = panel.getByRole('button', { name: '確定', exact: true });
  for (const [id, name] of [['fixture-presets','戸'], ['fixture-presets','窓'], ['light-presets','光源'], ['travel-modes','移動手段']]) {
    if (name === '窓') await panel.getByRole('tab', { name: '窓' }).click();
    else await page.locator(`[data-panel=${id}]`).click();
    await expect(rows).toHaveCount(40);
    await expect(add).toBeDisabled();
    await panel.getByRole('button', { name: name + '39', exact: true }).click();
    await expect(panel.getByRole('button', { name: '編集', exact: true })).toBeEnabled();
    await panel.getByRole('button', { name: name + '39を削除' }).click();
    await expect(rows).toHaveCount(39);
    await expect(add).toBeDisabled();
    await apply.click();
    await expect(add).toBeEnabled();
    await add.click();
    await panel.getByRole('textbox', { name: 'プリセット名' }).fill(name + '追加');
    await apply.click();
    await expect(rows).toHaveCount(40);
    await expect(add).toBeDisabled();
  }
});
