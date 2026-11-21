/** 必須の画面要素を取得する。@param selector CSSセレクタ @returns 要素 */
export function element<T extends HTMLElement>(selector: string): T { const result = document.querySelector<T>(selector); if (!result) throw new Error(`画面要素がありません: ${selector}`); return result; }
