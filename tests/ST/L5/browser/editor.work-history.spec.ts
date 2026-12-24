/**
 * @file 保存ショートカットの実行後もUndoでき、元に戻した内容で再保存できることを確認する。
 * @see [作品内の履歴操作](../../../../docs/specs/L5/editor.work-history.md)
 */
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { beginWorld, clickWorld } from '../../../helpers/world-editor.ts';

test('保存ショートカット後もUndoして再保存できる', /** 保存後の編集履歴と保存結果を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page); await page.getByRole('button', { name: '森林・林', exact: true }).click(); await clickWorld(page, 2, 2);
  let pending = page.waitForEvent('download'); await page.keyboard.press('Control+s'); await pending;
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  pending = page.waitForEvent('download'); await page.keyboard.press('Control+s'); const saved = await pending, path = await saved.path(); expect(path).not.toBeNull();
  const work = await WorkPackage.open(new Blob([new Uint8Array(await readFile(path!))])); expect(work.drawingBase().drawing.paint['2,2']).toBeUndefined();
  await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  await page.getByRole('button', { name: '選択', exact: true }).click(); await clickWorld(page, 2, 2); await expect(page.locator('.world-selection')).toHaveText('森林・林');
});
