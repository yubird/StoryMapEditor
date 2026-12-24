/**
 * 必須の画面要素を取得する。
 * @param selector CSSセレクタ
 * @returns 要素
 */
export function element<T extends HTMLElement>(selector: string): T {
  const result = document.querySelector<T>(selector);
  if (!result) {
    throw new Error(`画面要素がありません: ${selector}`);
  }
  return result;
}

/**
 * 再描画した入力やボタンへ描画後にフォーカスを戻す。
 * @param control 対象の共通UI部品
 * @returns フォーカスの更新完了
 */
export async function focusRendered(
  control: (HTMLElement & { updateComplete: Promise<unknown> }) | null,
): Promise<void> {
  if (!control) {
    return;
  }
  await control.updateComplete;
  if (control.isConnected) {
    control.focus();
  }
}
