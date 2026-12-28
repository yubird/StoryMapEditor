/**
 * @file パレットの副メニューに図柄と選択状態を表示し、キーで選択候補を移動する。
 * @see [モード一覧](../../docs/specs/L4/ui.modes.md)
 */
import WaButtonGroup from '@awesome.me/webawesome/dist/components/button-group/button-group.js';
import { themedButton, labelButton } from './themed-button.ts';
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

interface ToolOption {
  id: string;
  label: string;
  icon: string;
  iconName: string;
}

/** 長押し・↓で選択するまでは現在のツールや下書きに触れない。 */
export class ToolPairMenu {
  private readonly menu: ToolChoiceMenu;
  private timer?: ReturnType<typeof setTimeout>;
  private suppressed = false;
  private readonly button: ReturnType<typeof themedButton>;
  secondary = false;

  /**
   * 2種類のツールを同じ親ボタンから呼び出す。
   * @param root ツールパレット
   * @param tool 親ツールのID
   * @param title 親ツールとメニューの名前
   * @param choices 通常と副ツールの順に並べた選択肢
   * @param attribute 項目IDのデータ属性名
   * @param available 副ツールに移れるか確認する処理
   * @returns 副メニュー
   */
  constructor(
    root: HTMLElement,
    tool: string,
    private title: string,
    private choices: readonly [ToolOption, ToolOption],
    private attribute: string,
    private available?: () => boolean,
  ) {
    this.menu = new ToolChoiceMenu(title);
    this.button = root.querySelector<ReturnType<typeof themedButton>>(`[data-tool="${tool}"]`)!;
    this.button.setAttribute('aria-haspopup', 'menu');
    this.button.addEventListener('pointerdown', this.hold.bind(this));
    this.button.addEventListener('pointerleave', this.release.bind(this));
    document.addEventListener('pointerup', this.release.bind(this));
    document.addEventListener('pointercancel', this.release.bind(this));
    document.addEventListener('click', this.click.bind(this), true);
    document.addEventListener('keydown', this.key.bind(this), true);
  }

  /**
   * 左ボタンの長押しを待つ。
   * @param event 押下
   * @returns なし
   */
  private hold(event: PointerEvent): void {
    this.release();
    this.suppressed = false;
    if (event.button === 0 && !this.button.disabled) {
      this.timer = setTimeout(this.open.bind(this, true), 450);
    }
  }

  /**
   * 長押しの待機を解除する。
   * @param なし
   * @returns なし
   */
  private release(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  /**
   * 選択中の項目にフォーカスする。
   * @param held 長押し後のクリックを止めるか
   * @returns なし
   */
  private open(held: boolean): void {
    this.release();
    if (this.button.disabled || !this.button.getClientRects().length) {
      return;
    }
    this.suppressed = held;
    void this.menu.open(this.button, this.choices, this.choices[this.secondary ? 1 : 0].id, this.attribute);
  }

  /**
   * メニュー内の移動か親ボタンからの展開を処理する。
   * @param event キー操作
   * @returns なし
   */
  private key(event: KeyboardEvent): void {
    if (this.menu.key(event) || event.target !== this.button || this.button.disabled) {
      return;
    }
    if (event.key === 'ArrowDown' || (event.key === 'F10' && event.shiftKey)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      this.open(false);
    }
  }

  /**
   * 確認できた項目だけを親ボタンに反映し、通常のツール切替を通す。
   * @param event クリック
   * @returns なし
   */
  private click(event: MouseEvent): void {
    const target = (event.target as HTMLElement).closest('wa-button');
    const suppressed = this.suppressed && target === this.button;
    this.suppressed = false;
    if (suppressed) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (!target || !this.menu.group.contains(target)) {
      this.menu.group.hidden = true;
      return;
    }
    event.stopImmediatePropagation();
    this.menu.close();
    const secondary = target.dataset[this.attribute] === this.choices[1].id;
    if (this.button.disabled || (secondary && this.available && !this.available())) {
      return;
    }
    this.display(secondary);
    this.button.click();
  }

  /**
   * メニューを閉じて親の図柄と名前を選択にそろえる。
   * @param secondary 副ツールを選択するか
   * @returns なし
   */
  display(secondary: boolean): void {
    this.release();
    this.menu.group.hidden = true;
    this.secondary = secondary;
    const choice = this.choices[secondary ? 1 : 0];
    this.button.innerHTML = choice.icon;
    this.button.dataset.icon = choice.iconName;
    const name = secondary ? choice.label : this.title;
    this.button.dataset.tooltip = name;
    labelButton(this.button, name);
  }
}
