import { excluded } from '../selection-filter/model.ts';
import { ToolTooltip } from '../../components/tool-tooltip.ts';

/** 間取りのパレットボタンを長押ししてサブツールを選ぶメニュー。 */
export class FloorplanToolMenu {
  private readonly button: HTMLElement;
  private readonly menu = document.createElement('menu');
  private timer: ReturnType<typeof setTimeout> | undefined;
  private suppressClick = false;

  /**
   * パレットボタンにメニューを登録する。
   * @param tool 起点のツールID
   * @param name メニューの名前
   * @param options 項目のツールIDと表示名
   * @returns メニュー管理
   */
  constructor(tool: string, name: string, options: readonly [string, string][]) {
    this.button = document.querySelector<HTMLElement>(`#plan-tools [data-plan-tool="${tool}"]`)!;
    this.menu.className = 'context';
    this.menu.hidden = true;
    this.menu.setAttribute('role', 'menu');
    this.menu.setAttribute('aria-label', name);
    for (const [id, label] of options) {
      const option = document.createElement('button');
      option.textContent = label;
      option.dataset.planTool = id;
      option.setAttribute('role', 'menuitem');
      this.menu.append(option);
    }
    document.body.append(this.menu);
    this.button.addEventListener('pointerdown', this.press.bind(this));
    this.button.addEventListener('pointerleave', this.release.bind(this));
    document.addEventListener('pointerup', this.release.bind(this));
    document.addEventListener('pointercancel', this.release.bind(this));
    document.addEventListener('click', this.click.bind(this), true);
    document.addEventListener('keydown', this.key.bind(this), true);
  }

  /**
   * 主ボタンの長押しを待つ。
   * @param event 押下
   * @returns なし
   */
  private press(event: PointerEvent): void {
    if (event.button !== 0) {
      return;
    }
    this.release();
    this.timer = setTimeout(this.open.bind(this), 450);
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
   * ボタンの右側にメニューを開く。
   * @param なし
   * @returns なし
   */
  private open(): void {
    for (const option of this.menu.querySelectorAll('button')) {
      option.disabled = excluded.has(option.dataset.planTool!);
    }
    const rect = this.button.getBoundingClientRect();
    ToolTooltip.shared().hide();
    this.suppressClick = true;
    this.menu.style.left = `${rect.right + 4}px`;
    this.menu.style.top = `${Math.min(rect.top, window.innerHeight - 100)}px`;
    this.menu.hidden = false;
  }

  /**
   * 長押しを短押しと区別し、項目選択または外側クリックで閉じる。
   * @param event クリック
   * @returns なし
   */
  private click(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    const button = target.closest<HTMLElement>('button, wa-button');
    const suppress = this.suppressClick && button === this.button;
    this.suppressClick = false;
    if (suppress) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (button?.dataset.planTool || !this.menu.contains(target)) {
      this.close();
    }
  }

  /**
   * Escapeでメニューを閉じる。
   * @param event キー入力
   * @returns なし
   */
  private key(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || this.menu.hidden) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    this.close();
    this.button.focus();
  }

  /**
   * 待機を解除してメニューを閉じる。
   * @param なし
   * @returns なし
   */
  close(): void {
    this.release();
    this.menu.hidden = true;
  }
}
