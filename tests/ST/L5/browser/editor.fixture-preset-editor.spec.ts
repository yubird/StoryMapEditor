import { selectChoice } from '../../../helpers/dropdown.ts';
import { test, expect, type Page } from '@playwright/test';

/** 編集画面をテスト用の保存処理で開く。@param page ページ @returns なし */
async function openEditor(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(async () => {
    const editorPath = '/src/features/fixture-presets/editor.ts', modelPath = '/src/features/fixture-presets/model.ts';
    const { FixturePresetEditor } = await import(editorPath), { defaultPresets } = await import(modelPath);
    const editor = new FixturePresetEditor();
    editor.open(defaultPresets(), /** 初回は保存失敗し、次は成功する。@param value 保存候補 @returns 保存できたか */ async (value: unknown) => {
      const state = window as unknown as { fixtureSaveCount?: number; fixtureSaved?: unknown };
      state.fixtureSaveCount = (state.fixtureSaveCount ?? 0) + 1; if (state.fixtureSaveCount === 1) return false;
      state.fixtureSaved = value; return true;
    });
  });
}

/** 編集画面の新規作成、保存失敗と再試行を確認する。@param context テスト環境 @returns なし */
async function editorTest({ page }: { page: Page }): Promise<void> {
  await openEditor(page);
  const dialog = page.getByRole('dialog', { name: '建具設定' });
  await expect(dialog).toBeVisible(); await expect(dialog.getByRole('button', { name: '編集', exact: true })).toBeDisabled();
  const selectedDoor = dialog.getByRole('button', { name: '標準的な木戸', exact: true });
  await expect(selectedDoor).toHaveAttribute('aria-pressed', 'true');
  await expect(selectedDoor).toHaveCSS('background-color', 'rgb(53, 77, 61)');
  await expect(selectedDoor).toHaveCSS('border-color', 'rgb(144, 174, 148)');
  await expect(dialog.getByRole('textbox', { name: 'プリセット名' })).toHaveValue('標準的な木戸');
  await dialog.getByRole('tab', { name: '窓' }).click(); await expect(dialog.getByRole('button', { name: '標準的な格子窓', exact: true })).toBeVisible();
  await expect(dialog.getByRole('textbox', { name: 'プリセット名' })).toHaveValue('標準的な格子窓'); await dialog.getByRole('tab', { name: '戸' }).click();
  await dialog.getByRole('button', { name: '追加する' }).click();
  await dialog.getByRole('textbox', { name: 'プリセット名' }).fill('試作戸');
  await expect(dialog.locator('svg.fixture-preset-preview rect')).toHaveCount(3); await expect(dialog.locator('svg.fixture-preset-preview text')).toHaveText(['天井', '床']);
  await dialog.getByRole('button', { name: '保存', exact: true }).click(); await expect(dialog.getByRole('status')).toHaveText('先に開口部を設けてください。');
  await dialog.getByRole('button', { name: '開口部を設ける' }).click();
  await selectChoice(dialog.getByLabel('開口部の処理'), 'materials');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog.getByRole('status')).toHaveText('開口部に素材を配置してください。');
  await dialog.getByRole('button', { name: '木板', exact: true }).click();
  await dialog.getByRole('button', { name: '格子', exact: true }).dragTo(dialog.locator('svg.fixture-preset-preview'));
  await expect(dialog.locator('svg.fixture-preset-preview image')).toHaveCount(2);
  const boundary = dialog.locator('[data-handle=boundary]'), box = await boundary.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2); await page.mouse.down();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2 + 24); await page.mouse.up();
  await expect(dialog.locator('svg.fixture-preset-preview image').first()).toHaveAttribute('height', '110');
  await expect(dialog.locator('.fixture-preset-segments > div').nth(1)).toHaveCSS('border-top-style', 'solid');
  await dialog.getByRole('button', { name: '格子を削除', exact: true }).click();
  await expect(dialog.locator('svg.fixture-preset-preview image')).toHaveCount(1); await expect(dialog.locator('svg.fixture-preset-preview image').first()).toHaveAttribute('height', '180');
  await dialog.getByRole('button', { name: '木板を削除', exact: true }).click(); await expect(dialog.locator('svg.fixture-preset-preview image')).toHaveCount(0);
  await dialog.getByRole('button', { name: '保存', exact: true }).click(); await expect(dialog.getByRole('status')).toHaveText('開口部に素材を配置してください。');
  await dialog.getByRole('button', { name: '木板', exact: true }).click();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog.getByRole('button', { name: '試作戸', exact: true })).toBeVisible();
  expect(await page.evaluate(/** 保存回数を取得する。@param なし @returns 保存回数 */ () => (window as unknown as { fixtureSaveCount?: number }).fixtureSaveCount ?? 0)).toBe(0);
  await dialog.getByRole('button', { name: '確定', exact: true }).click();
  await expect(dialog.getByRole('status')).toHaveText('保存できませんでした。');
  await expect(dialog.getByRole('textbox', { name: 'プリセット名' })).toHaveValue('試作戸');
  await expect(dialog.getByRole('button', { name: '編集', exact: true })).toBeEnabled();
  await dialog.getByRole('button', { name: '確定', exact: true }).click(); await expect(dialog).toBeHidden();
  const saved = await page.evaluate(/** 保存結果を取得する。@param なし @returns 保存値 */ () => (window as unknown as { fixtureSaved: { doors: Array<{ name: string }> } }).fixtureSaved);
  expect(saved.doors[1].name).toBe('試作戸');
}
test('建具プリセット編集は保存失敗後も入力を保持する', editorTest);

test('窓の開口を数値入力とドラッグで天井まで設定できる', /** 窓の上端220cmと数値の境界を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await openEditor(page);
  const dialog = page.getByRole('dialog', { name: '建具設定' });
  await dialog.getByRole('tab', { name: '窓' }).click();
  await dialog.getByRole('button', { name: '追加する' }).click();
  await dialog.getByRole('textbox', { name: 'プリセット名' }).fill('通気窓');
  await dialog.getByRole('button', { name: '開口部を設ける' }).click();
  const height = dialog.getByLabel('開口高さ（cm）'), sill = dialog.getByLabel('開口下端（cm）');
  await height.fill('30'); await height.blur();
  await sill.fill('190'); await sill.blur();
  const top = dialog.locator('[data-handle=top]');
  await expect(top).toHaveAttribute('y', '-4');
  await sill.fill('200'); await sill.blur();
  await expect(dialog.getByRole('status')).toContainText('開口部の高さが不正');
  await expect(sill).toHaveValue('190');
  await sill.fill('180'); await sill.blur();
  const bounds = (await top.boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2 - 10 * bounds.height / 8);
  await page.mouse.up();
  await expect(height).toHaveValue('40');
  await expect(top).toHaveAttribute('y', '-4');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog.getByRole('button', { name: '通気窓', exact: true })).toBeVisible();
});

/** 一覧の追加・編集・並べ替え・削除をキャンセルした場合に保存しないことを確認する。@param context テスト環境 @returns なし */
async function cancelChanges({ page }: { page: Page }): Promise<void> {
  await openEditor(page); const dialog = page.getByRole('dialog', { name: '建具設定' });
  for (const name of ['一時の戸1', '一時の戸2']) {
    await dialog.getByRole('button', { name: '追加する' }).click(); await dialog.getByRole('textbox', { name: 'プリセット名' }).fill(name);
    await dialog.getByRole('button', { name: '開口部を設ける' }).click(); await dialog.getByRole('button', { name: '保存', exact: true }).click();
  }
  await dialog.getByRole('button', { name: '一時の戸2を上へ' }).click();
  await dialog.getByRole('button', { name: '一時の戸1を削除' }).click();
  await dialog.getByRole('button', { name: '編集', exact: true }).click(); await dialog.getByRole('textbox', { name: 'プリセット名' }).fill('変更した戸');
  await dialog.getByRole('button', { name: '保存', exact: true }).click(); await expect(dialog.getByRole('button', { name: '変更した戸', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click(); await expect(dialog).toBeHidden();
  expect(await page.evaluate(/** 保存回数を取得する。@param なし @returns 保存回数 */ () => (window as unknown as { fixtureSaveCount?: number }).fixtureSaveCount ?? 0)).toBe(0);
}
test('プリセット一覧の変更をキャンセルすると保存しない', cancelChanges);
