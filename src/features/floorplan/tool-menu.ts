/**
 * @file 間取りの選択と壁の副メニューを長押しまたはキーボードで操作する。
 * @see [間取り編集](../../../docs/specs/L5/editor.floorplan-editing.md)
 */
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
    this.button.setAttribute('aria-haspopup', 'menu');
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
    if (event.button !== 0 || this.button.hasAttribute('disabled')) {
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
   * @param keyboard キーボード操作で項目にフォーカスするか
   * @returns なし
   */
  private open(keyboard = false): void {
    for (const option of this.menu.querySelectorAll('button')) {
      option.disabled = excluded.has(option.dataset.planTool!);
    }
    const rect = this.button.getBoundingClientRect();
    ToolTooltip.shared().hide();
    this.suppressClick = !keyboard;
    this.menu.style.left = `${rect.right + 4}px`;
    this.menu.style.top = `${Math.min(rect.top, window.innerHeight - 100)}px`;
    this.menu.hidden = false;
    if (keyboard) {
      this.menu.querySelector<HTMLButtonElement>('button:enabled')?.focus();
    }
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
    this.close();
    if (this.menu.contains(target)) {
      this.button.focus();
      ToolTooltip.shared().hide();
    }
  }

  /**
   * 親ボタンから開き、有効な項目間の移動と親ボタンへの復帰を扱う。
   * @param event キー入力
   * @returns なし
   */
  private key(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    if (this.menu.hidden) {
      if (target !== this.button || this.button.hasAttribute('disabled') || event.key !== 'ArrowDown') {
        return;
      }
      this.release();
      this.open(true);
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      this.close();
      this.button.focus();
      ToolTooltip.shared().hide();
      if (event.key === 'Tab') {
        return;
      }
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const items = Array.from(this.menu.querySelectorAll<HTMLElement>('button:enabled'));
      const index = items.indexOf(target);
      const next = event.key === 'ArrowDown' ? (items[index + 1] ?? items[0]) : (items[index - 1] ?? items.at(-1));
      next?.focus();
    } else {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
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
