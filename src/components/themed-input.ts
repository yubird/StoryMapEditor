import WaInput from '@awesome.me/webawesome/dist/components/input/input.js';
import WaNumberInput from '@awesome.me/webawesome/dist/components/number-input/number-input.js';

import WaTextarea from '@awesome.me/webawesome/dist/components/textarea/textarea.js';

export { WaInput, WaNumberInput, WaTextarea };

/**
 * フォーカス中の数値欄上のホイールを増減操作へ渡す。
 * @param field 入力欄
 * @param step 上方向なら増加する処理
 * @returns なし
 */
function bindNumberWheel(field: WaNumberInput, step: (up: boolean) => void): void {
  field.addEventListener(
    'wheel',
    /**
     * 入力欄と背後の画面の同時スクロールを防ぐ。
     * @param event ホイール
     * @returns なし
     */
    event => {
      if (!event.deltaY || document.activeElement !== field || field.disabled || field.readonly) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      step(event.deltaY < 0);
    },
    { passive: false },
  );
}

/**
 * 数値入力のステッパーにアプリの文字色で表示できる記号を付ける。
 * @param field 数値入力
 * @returns なし
 */
export function numberStepperIcons(field: WaNumberInput): void {
  bindNumberWheel(
    field,
    /**
     * 内蔵増減ボタンと同じ操作を呼ぶ。
     * @param up 増加方向か
     * @returns なし
     */
    up => {
      const button = field.shadowRoot?.querySelector<HTMLButtonElement>(
        up ? '[part~=stepper-increment]' : '[part~=stepper-decrement]',
      );
      if (button && !button.disabled) {
        button.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'mouse' }));
      }
    },
  );
  for (const [slot, symbol] of [
    ['decrement-icon', '−'],
    ['increment-icon', '+'],
  ]) {
    const icon = document.createElement('span');
    icon.slot = slot;
    icon.textContent = symbol;
    icon.setAttribute('aria-hidden', 'true');
    field.append(icon);
  }
}

/**
 * 表示バーで小数のズーム倍率を入力できるようにする。
 * @param field 倍率欄
 * @param change 有効な倍率または空欄を確定したときの処理
 * @returns なし
 */
export function bindZoomInput(field: WaNumberInput, change: (ratio: number | null) => void): void {
  labelInput(field, 'ズーム倍率');
  bindNumberWheel(
    field,
    /**
     * 倍率欄の増減ボタンを操作する。
     * @param up 拡大方向か
     * @returns なし
     */
    up => {
      const button = up ? field.nextElementSibling : field.previousElementSibling;
      if (button instanceof HTMLElement) {
        button.click();
      }
    },
  );
  field.addEventListener(
    'change',
    /**
     * パーセント値を倍率へ換算する。
     * @param なし
     * @returns なし
     */
    () => {
      const value = field.value;
      change(value && Number.isFinite(Number(value)) ? Number(value) / 100 : null);
    },
  );
  field.addEventListener(
    'keydown',
    /**
     * Enterで入力を確定する。
     * @param event キー入力
     * @returns なし
     */
    event => {
      if (event.key !== 'Enter') {
        return;
      }
      event.preventDefault();
      field.blur();
    },
  );
}

/**
 * Web Awesomeのテキスト入力かを調べる。
 * @param element フォーカス先
 * @returns 入力欄か
 */
export function isThemedTextInput(element: Element | null): element is WaInput | WaNumberInput | WaTextarea {
  return element instanceof WaInput || element instanceof WaNumberInput || element instanceof WaTextarea;
}

/**
 * 入力のラベルを内部の操作欄へ渡す。
 * @param field 入力部品
 * @param label 入力名
 * @returns なし
 */
export function labelInput(field: WaInput | WaNumberInput | WaTextarea, label: string): void {
  void field.updateComplete.then(
    /**
     * 描画された入力欄へ名前を設定する。
     * @param なし
     * @returns なし
     */
    () => {
      field.shadowRoot?.querySelector('input, textarea')?.setAttribute('aria-label', label);
    },
  );
}

/**
 * ズーム倍率を表示する数値入力を更新する。
 * @param field 倍率欄
 * @param ratio 図面の倍率
 * @returns なし
 */
export function displayZoom(field: WaNumberInput, ratio: number): void {
  field.value = String(Number((ratio * 100).toFixed(1)));
}
