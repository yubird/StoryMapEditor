import { expect, type Page } from '@playwright/test';

/** PNGの出力内容を開く。@param page 操作画面 @returns 設定ダイアログ */
export async function openContent(page:Page) {
  await page.getByRole('button',{name:'出力内容を設定',exact:true}).click();
  const settings=page.locator('dialog[open]').filter({has:page.getByRole('heading',{name:'出力内容を設定'})});
  await expect(settings).toBeVisible();
  return settings;
}
