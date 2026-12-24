/**
 * @file 各モードの保存中に編集を止め、失敗後に操作を再開でき、成功時に完了を通知することを確認する。
 * @see [地域と間取りの入場制限](../../../../docs/specs/L4/ui.region-entry.md)
 */
import { test, expect } from '@playwright/test';
import { enterFloorplan, selectFacility } from '../../../helpers/canvas.ts';
import { packageFixture } from '../../../helpers/package.ts';
import { openPackage } from '../../../helpers/package-open.ts';

for (const mode of ['world', 'region', 'floorplan'] as const) {
  test(`${mode}の保存表示は書き込み中の編集を抑止し成功時に共通の完了通知を出す`, /** 各モードの操作と保存表示の解除を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
    const doc = packageFixture();
    await openPackage(page, doc, mode !== 'world');
    if (mode === 'floorplan') {
      await selectFacility(page, doc.facilities[0]);
      await enterFloorplan(page);
    }
    const toolbar = page.locator(mode === 'world' ? '.world-header' : '.shell .header');
    const save = toolbar.getByRole('button', { name: '保存', exact: true });
    const settings = page.locator('.extension-panel-rail').getByRole('button', { name: 'カラーパレット', exact: true });
    const progress = page.locator('#loading-dialog');
    await page.evaluate(/** 保存結果を保留する。@param なし @returns なし */ () => {
      const state = window.packageSaveState!;
      state.pause = true;
      state.outcome = 'fail';
    });
    await save.press('Enter');
    await expect(progress).toHaveAccessibleName('保存しています…');
    await expect(progress).toBeFocused();
    await expect(progress).toHaveCSS('outline-style', 'none');
    await expect.poll(/** 書き込みの応答待ちになったか調べる。@param なし @returns 応答待ちならtrue */ () => page.evaluate(
      /** 保存保留中か確認する。@param なし @returns 応答待ちならtrue */ () => !!window.packageSaveState?.release
    )).toBe(true);
    await expect(progress).toHaveAccessibleDescription('完了までしばらくお待ちください');
    await page.keyboard.press('Escape');
    const position = (await settings.boundingBox())!;
    await page.mouse.click(position.x + position.width / 2, position.y + position.height / 2);
    await expect(progress).toBeVisible();
    await expect(page.locator('.palette-editor[open]')).toHaveCount(0);

    await page.evaluate(/** 保留した保存結果を返す。@param なし @returns なし */ () => window.packageSaveState!.release!());
    await expect(progress).toBeHidden();
    await expect(page.locator(mode === 'world' ? '.world-status' : '#toast')).toContainText('テスト用の保存失敗');
    await settings.click();
    const palette = page.locator('.palette-editor[open]');
    await expect(palette).toBeVisible();
    await settings.click();
    await page.evaluate(/** 次の保存を成功させる。@param なし @returns なし */ () => {
      const state = window.packageSaveState!;
      state.pause = false;
      state.outcome = 'save';
    });
    await save.click();
    const toast = page.locator('#toast');
    await expect(toast).toHaveText('保存ファイルを書き出しました。');
    await expect(toast).toBeVisible();
    await expect(toast).not.toHaveClass(/error/);
    await expect(progress).toBeHidden();
  });
}
