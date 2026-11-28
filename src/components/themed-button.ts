import WaButton from '@awesome.me/webawesome/dist/components/button/button.js';
import closeIcon from '../assets/tabler/x.svg?raw';

export type EditorButton = HTMLButtonElement | WaButton;

/** アイコンなどの操作名をWeb Awesomeのボタンへ渡す。@param button 共通ボタン @param name 操作名 @returns なし */
export function labelButton(button: WaButton, name: string): void {
  button.removeAttribute('aria-label');
  button.dataset.label = name;
  void button.updateComplete.then(/** 描画先へ操作名を渡す。@param なし @returns なし */ () => {
    button.shadowRoot?.querySelector('[part~="base"]')?.setAttribute('aria-label', name);
  });
}

/** 共通ボタンの押下状態を読み上げと見た目に反映する。@param button 共通ボタン @param pressed 選択中か @returns なし */
export function pressButton(button: WaButton, pressed: boolean): void {
  button.setAttribute('aria-pressed', String(pressed));
  void button.updateComplete.then(/** 描画先へ押下状態を渡す。@param なし @returns なし */ () => {
    button.shadowRoot?.querySelector('[part~="base"]')?.setAttribute('aria-pressed', String(pressed));
  });
}

/** タブに選択状態を付ける。@param button タブ用のボタン @param selected 選択中か @returns なし */
export function tabButton(button: WaButton, selected: boolean): void {
  button.dataset.tabSelected = String(selected);
  void button.updateComplete.then(/** 描画先へタブの意味を渡す。@param なし @returns なし */ () => {
    button.button?.setAttribute('role', 'tab');
    button.button?.setAttribute('aria-selected', String(selected));
  });
}

/** 既存ボタンのラベル・属性・内容を共通ボタンへ移す。@param source 元のボタン @returns 共通ボタン */
export function upgradeButton(source: HTMLButtonElement): WaButton {
  const replacement = themedButton(source.textContent ?? '');
  for (const attribute of source.attributes) replacement.setAttribute(attribute.name, attribute.value);
  replacement.type = 'button';
  replacement.disabled = source.disabled;
  replacement.replaceChildren(...source.childNodes);
  source.replaceWith(replacement);
  return replacement;
}

/** Tablerアイコンとアクセシブル名を持つ閉じるボタンを作る。@param close 閉じる処理 @returns 閉じるボタン */
export function themedCloseButton(close: () => void): WaButton {
  const button = themedButton('閉じる', close);
  button.className = 'themed-close';
  button.setAttribute('title', '閉じる');
  button.innerHTML = `${closeIcon}<span>閉じる</span>`;
  button.querySelector('svg')!.setAttribute('aria-hidden', 'true');
  return button;
}

/** 共通テーマに従う操作ボタンを作成する。@param label ボタンの表示名 @param action 操作 @param primary 主操作か @returns Web Awesomeのボタン */
export function themedButton(label: string, action?: () => void, primary = false): WaButton {
  const button = new WaButton();
  button.className = primary ? 'themed-primary' : 'themed-action';
  button.appearance = primary ? 'accent' : 'filled-outlined';
  button.variant = primary ? 'brand' : 'neutral';
  button.textContent = label;
  if (action) button.addEventListener('click', /** 呼び出し先へクリックイベントを渡さずに起動する。@param なし @returns なし */ () => action());
  return button;
}
