/**
 * @file 地域のルート設定ボタンで通常ルートと軌道ルートを切り替える。
 * @see [ルート設定](../../../docs/specs/L5/editor.route-search.md)
 */
import fork from '../../assets/tabler/arrow-fork.svg?raw';
import rail from '../../assets/rail-route.svg?raw';
import { ToolChoiceMenu } from '../../components/tool-choice-menu.ts';
import { labelButton, type themedButton } from '../../components/themed-button.ts';

const choices = [
  { id: 'normal', label: '通常ルート', icon: fork },
  { id: 'rail', label: '軌道ルート', icon: rail },
] as const;

/** 長押し・↓で選択するまでは現在のツールや下書きに触れない。 */
export class RouteMenu {
  private menu = new ToolChoiceMenu('ルート設定');
  private timer?: ReturnType<typeof setTimeout>;
  private suppressed = false;
  private readonly button: ReturnType<typeof themedButton>;
  rail = false;

  /**
   * 地域パレットだけに副メニューを付ける。
   * @param root 地域パレット
   * @param available 軌道を開始できるか確認する処理
   * @returns ルートの副メニュー
   */
  constructor(
    root: HTMLElement,
    private available: () => boolean,
  ) {
    this.button = root.querySelector<ReturnType<typeof themedButton>>('[data-tool="set-route"]')!;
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
    void this.menu.open(this.button, choices, this.rail ? 'rail' : 'normal', 'routeMode');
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
    const rail = target.dataset.routeMode === 'rail';
    if (this.button.disabled || (rail && !this.available())) {
      return;
    }
    this.display(rail);
    this.button.click();
  }

  /**
   * 地域の切替や通常ルートの再編集でも親の図柄を合わせる。
   * @param rail 軌道用の図柄にするか
   * @returns なし
   */
  display(rail: boolean): void {
    this.release();
    this.menu.group.hidden = true;
    this.rail = rail;
    this.button.innerHTML = choices[rail ? 1 : 0].icon;
    this.button.dataset.icon = rail ? 'rail-route' : 'arrow-fork';
    const name = rail ? '軌道ルート' : 'ルート設定';
    this.button.dataset.tooltip = name;
    labelButton(this.button, name);
  }
}
