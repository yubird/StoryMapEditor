import { expect, test } from '@playwright/test';
import { launchConverter } from '../../../../helpers/desktop-converter.ts';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { approveOpen, approveSave } from '../../../../helpers/desktop-editor.ts';
import { pngPath } from '../../../../helpers/evidence.ts';
import { selectChoice } from '../../../../helpers/dropdown.ts';
import { officialSamplePath } from '../../../../../scripts/official-sample.ts';
import { WorkPackage } from '../../../../../src/features/persistence/work-package.ts';

test('独立起動・保存取消・実行の排他・1kmへの移行と再読込', /** 公式サンプルを別名保存する。@param fixtures 実行環境 @param info 出力先 @returns 完了 */ async ({}, info) => {
  test.setTimeout(90000);
  const app = await launchConverter();
  try {
    const page = await app.firstWindow();
    const original = resolve(officialSamplePath({ formatVersion: 12, subsetVersion: 0 }));
    const before = await readFile(original), path = info.outputPath('result.smepkg');
    await app.evaluate(approveOpen, original);
    await page.locator('#open wa-button').click();
    await expect(page.locator('tbody tr').first()).toContainText('v12.0');
    await expect(page.locator('tbody tr').first()).toContainText('v13.0');
    await selectChoice(page.locator('#scale'), '1');
    await expect(page.locator('wa-dropdown-item').last()).toBeHidden();
    await expect(page.locator('tbody')).toContainText('940 × 580');
    await page.screenshot({ path: pngPath('converter-preview.png') });
    await app.evaluate(/** 保存先選択を取り消す。@param electron Electron API @returns なし */ ({ dialog }) => {
      dialog.showSaveDialog = /** 取消結果を返す。@param なし @returns 取消 */ async () => ({ canceled: true, filePath: '' });
    });
    const run = page.locator('#run wa-button');
    await run.click();
    await expect(page.locator('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Enter');
    await expect(page.locator('#status')).toContainText('取り消し', { timeout: 30000 });
    await app.evaluate(approveSave, path);
    await run.dblclick();
    await expect(page.locator('#status')).toContainText('保存しました', { timeout: 40000 });
    const result = await WorkPackage.open(new Blob([await readFile(path)]));
    expect(result.drawingBase().info).toMatchObject({ cellKilometers: 1, cols: 940, rows: 580 });
    expect(before.equals(await readFile(original))).toBeTruthy();
  } finally { await app.close(); }
});
