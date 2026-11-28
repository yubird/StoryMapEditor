import { expect, type Locator } from '@playwright/test';

/** キーボードでスイッチを指定の状態にする。@param control スイッチ @param checked 期待するオン状態 @returns 完了 */
export async function setSwitch(control: Locator, checked: boolean): Promise<void> {
  if (await control.isChecked() !== checked) await control.press('Space');
  await expect(control).toBeChecked({ checked });
}
