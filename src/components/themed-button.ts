import WaButton from '@awesome.me/webawesome/dist/components/button/button.js';
import closeIcon from '../assets/tabler/x.svg?raw';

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
export function themedButton(label: string, action: () => void, primary = false): WaButton {
  const button = new WaButton();
  button.className = primary ? 'themed-primary' : 'themed-action';
  button.appearance = primary ? 'accent' : 'filled-outlined';
  button.variant = primary ? 'brand' : 'neutral';
  button.textContent = label;
  button.addEventListener('click', /** ボタンの操作を実行する。@param なし @returns なし */ () => action());
  return button;
}
