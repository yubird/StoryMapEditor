/**
 * @file ツールの名称、図柄、ショートカットや副メニューの有無を吹き出しで示す。
 * @see [ツールパレット](../../docs/specs/L4/ui.application-menu.md)
 */
/** パレットの名称を即時表示し、離れた時にフェードアウトする吹き出し。 */
export class ToolTooltip {
  private static instance: ToolTooltip | undefined;
  private bubble = document.createElement('div');
  private owner: HTMLElement | null = null;

  /**
   * 画面内の各ツールで使う共通の吹き出しを返す。
   * @param なし
   * @returns 吹き出し制御
   */
  static shared(): ToolTooltip {
    return (this.instance ??= new ToolTooltip());
  }

  /**
   * 画面最前面の吹き出しと終了イベントを用意する。
   * @param なし
   * @returns 吹き出し制御
   */
  private constructor() {
    this.bubble.id = 'tool-tooltip';
    this.bubble.className = 'tool-tooltip';
    this.bubble.setAttribute('role', 'tooltip');
    this.bubble.setAttribute('aria-hidden', 'true');
    document.body.append(this.bubble);
    document.addEventListener('scroll', this.hide.bind(this), true);
    document.addEventListener('dragstart', this.hide.bind(this));
    window.addEventListener('blur', this.hide.bind(this));
    window.addEventListener('resize', this.hide.bind(this));
  }

  /**
   * 一つのアイコンにホバー・キーボードフォーカス表示を付ける。
   * @param button 対象ボタン
   * @returns なし
   */
  attach(button: HTMLElement): void {
    button.removeAttribute('title');
    button.addEventListener('pointerenter', this.enter.bind(this));
    button.addEventListener('pointerleave', this.leave.bind(this));
    button.addEventListener('focus', this.enter.bind(this));
    button.addEventListener('blur', this.leave.bind(this));
  }

  /**
   * 指したアイコンの名称と補足をすぐに表示する。
   * @param event ホバーまたはフォーカス
   * @returns なし
   */
  private enter(event: Event): void {
    const button = event.currentTarget as HTMLElement;
    this.hide();
    this.owner = button;
    const row = document.createElement('div');
    row.className = 'tool-tooltip-name';
    const filterList = button.closest('.filter-checks');
    const vertical = !!filterList;
    const icon = vertical ? null : button.querySelector('svg')?.cloneNode(true);
    if (icon) {
      const preview = document.createElement('span');
      preview.className = 'tool-tooltip-icon';
      preview.append(icon);
      const badge = button.querySelector('.tool-badge')?.cloneNode(true);
      if (badge) {
        preview.append(badge);
      }
      row.append(preview);
    }
    const name = document.createElement('strong');
    name.textContent = button.dataset.tooltip ?? button.getAttribute('aria-label');
    row.append(name);
    this.bubble.replaceChildren(row);
    const shortcut = button.dataset.shortcut ?? (button.getAttribute('aria-haspopup') === 'menu' ? '長押し / ↓' : '');
    if (shortcut) {
      const detail = document.createElement('span');
      detail.className = 'tool-tooltip-detail';
      detail.textContent = shortcut;
      this.bubble.append(detail);
    }
    this.bubble.setAttribute('aria-hidden', 'false');
    button.setAttribute('aria-describedby', this.bubble.id);
    this.bubble.classList.add('visible');
    const rect = button.getBoundingClientRect();
    const width = this.bubble.offsetWidth;
    const height = this.bubble.offsetHeight;
    const below = filterList
      ? rect.bottom + height + 12 <= filterList.getBoundingClientRect().bottom
      : !!button.closest('.header');
    this.bubble.classList.toggle('opens-below', below);
    this.bubble.classList.toggle('opens-above', vertical && !below);
    if (below || vertical) {
      const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left));
      const top = below ? rect.bottom + 10 : rect.top - height - 10;
      this.bubble.style.left = `${left}px`;
      this.bubble.style.top = `${top}px`;
      this.bubble.style.setProperty('--tooltip-arrow-x', `${Math.max(10, rect.left + rect.width / 2 - left)}px`);
      this.bubble.classList.remove('opens-left');
      return;
    }
    const left =
      rect.right + 12 + width <= window.innerWidth - 8 ? rect.right + 12 : Math.max(8, rect.left - width - 12);
    const top = Math.max(8, Math.min(window.innerHeight - height - 8, rect.top + rect.height / 2 - height / 2));
    this.bubble.style.left = `${left}px`;
    this.bubble.style.top = `${top}px`;
    this.bubble.style.setProperty(
      '--tooltip-arrow-y',
      `${Math.max(10, Math.min(height - 10, rect.top + rect.height / 2 - top))}px`,
    );
    this.bubble.classList.toggle('opens-left', left < rect.left);
  }

  /**
   * 他のアイコンの遅い終了イベントで新しい名称を消さない。
   * @param event 離脱またはフォーカス解除
   * @returns なし
   */
  private leave(event: Event): void {
    if (event.currentTarget === this.owner) {
      this.hide();
    }
  }

  /**
   * 表示をフェードアウトし、参照先を解除する。
   * @param なし
   * @returns なし
   */
  hide(): void {
    this.owner?.removeAttribute('aria-describedby');
    this.owner = null;
    this.bubble.setAttribute('aria-hidden', 'true');
    this.bubble.classList.remove('visible');
  }
}

/**
 * 図面へキー入力を戻し、直前のツールの吹き出しを閉じる。
 * @param canvas 操作を再開する図面
 * @returns なし
 */
export function focusToolCanvas(canvas: HTMLCanvasElement): void {
  canvas.focus({ preventScroll: true });
  ToolTooltip.shared().hide();
}
