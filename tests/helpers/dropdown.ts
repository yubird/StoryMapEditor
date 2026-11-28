import type { Locator } from '@playwright/test';

/** 選択値のフォーム部品から表示中のドロップダウンを得る。@param select セレクト @returns ドロップダウン */
export function dropdownFor(select: Locator): Locator {
  return select.and(select.page().locator('select')).locator('xpath=following-sibling::wa-dropdown[1]');
}

/** 指定した値を画面の選択操作で選ぶ。@param select 選択欄 @param value 選択値 @returns 完了 */
export async function selectChoice(select: Locator, value: string): Promise<void> {
  const dropdown = dropdownFor(select);
  if (!(await dropdown.count())) { await select.selectOption(value); return; }
  await dropdown.getByRole('button').click();
  await dropdown.locator(`wa-dropdown-item[value=${JSON.stringify(value)}]`).click();
}
