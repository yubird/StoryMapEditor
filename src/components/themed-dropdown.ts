import type { WaSelectEvent } from '@awesome.me/webawesome/dist/events/select.js';
import WaDropdown from '@awesome.me/webawesome/dist/components/dropdown/dropdown.js';
import WaDropdownItem from '@awesome.me/webawesome/dist/components/dropdown-item/dropdown-item.js';
import { labelButton, themedButton } from './themed-button.ts';

const triggers = new WeakMap<HTMLSelectElement, ReturnType<typeof themedButton>>();
const menuWidths = new ResizeObserver(
  /**
   * 開いているメニューを開閉ボタンと同じ幅にする。
   * @param entries サイズの変更
   * @returns なし
   */
  entries => {
    for (const { target } of entries) {
      if (target.isConnected) {
        matchMenuWidth(target as HTMLElement);
      } else {
        menuWidths.unobserve(target);
      }
    }
  },
);

/**
 * メニューに開閉ボタンの外寸を渡す。
 * @param trigger 開閉ボタン
 * @returns なし
 */
function matchMenuWidth(trigger: HTMLElement): void {
  trigger.parentElement?.style.setProperty(
    '--editor-dropdown-menu-width',
    `${trigger.getBoundingClientRect().width}px`,
  );
}

/**
 * メニューを持つボタンを作る。
 * @param label 現在の表示名
 * @param name ボタンのアクセシブル名
 * @returns ドロップダウンと開閉ボタン
 */
export function themedDropdown(label: string, name: string) {
  const dropdown = new WaDropdown();
  dropdown.placement = 'bottom-start';
  const trigger = themedButton(label);
  trigger.slot = 'trigger';
  trigger.classList.add('dropdown-trigger');
  labelButton(trigger, name);
  const text = document.createElement('span');
  text.className = 'dropdown-trigger-text';
  text.textContent = label;
  trigger.replaceChildren(text);
  dropdown.append(trigger);
  return { dropdown, trigger };
}

/**
 * 既存の選択値とイベントを使うドロップダウンを取り付ける。
 * @param select 選択値を保持するフォーム部品
 * @param name アクセシブル名
 * @returns なし
 */
export function mountDropdown(select: HTMLSelectElement, name: string): void {
  const { dropdown, trigger } = themedDropdown('', `${name}を選択`);
  dropdown.className = 'editor-dropdown';
  dropdown.addEventListener(
    'wa-show',
    /**
     * 表示直前に幅を合わせてからリサイズを監視する。
     * @param なし
     * @returns なし
     */
    () => {
      matchMenuWidth(trigger);
      menuWidths.observe(trigger, { box: 'border-box' });
    },
  );
  dropdown.addEventListener(
    'wa-hide',
    /**
     * メニューを閉じたら幅の監視を解除する。
     * @param なし
     * @returns なし
     */
    () => menuWidths.unobserve(trigger),
  );
  for (const option of select.options) {
    const item = new WaDropdownItem();
    item.setAttribute('value', option.value);
    item.disabled = option.disabled;
    item.textContent = option.text;
    dropdown.append(item);
  }
  dropdown.addEventListener(
    'wa-select',
    /**
     * 選択値の変更を既存の編集操作へ通知する。
     * @param event 選択
     * @returns なし
     */
    event => {
      const item = (event as WaSelectEvent).detail.item as WaDropdownItem;
      if (select.disabled || select.value === item.value) {
        return;
      }
      select.value = item.value;
      syncDropdown(select);
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
    },
  );
  triggers.set(select, trigger);
  select.hidden = true;
  select.after(dropdown);
  syncDropdown(select);
}

/**
 * 選択中の項目と有効状態をドロップダウンへ反映する。
 * @param select 選択値
 * @returns なし
 */
export function syncDropdown(select: HTMLSelectElement): void {
  const trigger = triggers.get(select);
  if (!trigger) {
    return;
  }
  trigger.querySelector('.dropdown-trigger-text')!.textContent = select.selectedOptions[0]?.text ?? '';
  trigger.disabled = select.disabled;
}
