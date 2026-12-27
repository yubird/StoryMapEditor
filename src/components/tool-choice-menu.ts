/**
 * @file パレットの副メニューに図柄と選択状態を表示し、キーで選択候補を移動する。
 * @see [モード一覧](../../docs/specs/L4/ui.modes.md)
 */
import WaButtonGroup from '@awesome.me/webawesome/dist/components/button-group/button-group.js';
import { themedButton } from './themed-button.ts';
import { ToolTooltip } from './tool-tooltip.ts';

/** 親ボタンを基準に開く、単一選択の副メニュー。 */
export class ToolChoiceMenu {
  readonly group = new WaButtonGroup();
  private trigger?: HTMLElement;
  /**
   * 未表示のボタングループを作る。
   * @param title メニュー名
   * @returns メニュー
   */
  constructor(title: string) {
    this.group.className = 'brush-mode-menu';
    this.group.orientation = 'vertical';
    this.group.disableRole = true;
    this.group.setAttribute('role', 'menu');
    this.group.setAttribute('aria-label', title);
    this.group.hidden = true;
    document.body.append(this.group);
  }

  /**
   * 項目を差し替えて表示し、現在の項目にフォーカスを置く。
   * @param button 起点のツール
   * @param choices 選択可能な図柄と名前
   * @param current 選択中のID
   * @param attribute 項目IDのデータ属性名
   * @returns 表示の完了
   */
  async open(
    button: HTMLElement,
    choices: readonly { id: string; label: string; icon: string }[],
    current: string,
    attribute: string,
  ): Promise<void> {
    ToolTooltip.shared().hide();
    this.trigger = button;
    this.group.replaceChildren();
    for (const { id, label, icon } of choices) {
      const option = themedButton(label);
      option.innerHTML = icon;
      option.append(label);
      const glyph = option.querySelector('svg')!;
      glyph.setAttribute('slot', 'start');
      glyph.setAttribute('aria-hidden', 'true');
      option.dataset[attribute] = id;
      option.setAttribute('aria-checked', String(id === current));
      this.group.append(option);
    }
    this.group.hidden = false;
    const selected = this.group.querySelector<HTMLElement>('[aria-checked=true]')!;
    for (const option of this.group.querySelectorAll('wa-button')) {
      await option.updateComplete;
      option.button.setAttribute('role', 'menuitemradio');
      option.button.setAttribute('aria-checked', option.getAttribute('aria-checked')!);
    }
    if (this.group.hidden || !this.group.contains(selected)) {
      return;
    }
    const rect = button.getBoundingClientRect();
    this.group.style.left = Math.min(rect.right + 4, window.innerWidth - this.group.offsetWidth) + 'px';
    this.group.style.top = Math.max(0, Math.min(rect.top, window.innerHeight - this.group.offsetHeight)) + 'px';
    selected.focus();
  }

  /**
   * 閉じて親ボタンに入力を戻す。
   * @param なし
   * @returns なし
   */
  close(): void {
    this.group.hidden = true;
    this.trigger?.focus();
    ToolTooltip.shared().hide();
  }

  /**
   * 上下移動と取消を図面のキー処理より先に扱う。
   * @param event キー入力
   * @returns メニューが処理したか
   */
  key(event: KeyboardEvent): boolean {
    const target = event.target as Element;
    if (this.group.hidden || (!this.group.contains(target) && event.key !== 'Escape')) {
      return false;
    }
    if (event.key === 'Escape' || event.key === 'Tab') {
      this.close();
      if (event.key === 'Tab') {
        return true;
      }
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const buttons = Array.from(this.group.querySelectorAll('wa-button'));
      const index = buttons.indexOf(target as (typeof buttons)[number]);
      buttons[(index + (event.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length]?.focus();
    } else {
      return false;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    return true;
  }
}
