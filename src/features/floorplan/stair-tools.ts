import type { LevelConnection } from './model.ts';

/** 階段ツールの長押し・キーボード用種別メニュー。 */
export class StairTools {
  private button: HTMLButtonElement;
  private width: 1 | 0.5 = 1;
  private division = 1;
  private menu = document.createElement('div');
  private timer: ReturnType<typeof setTimeout> | undefined;
  private origin: { x: number; y: number } | null = null;
  private suppress = false;
  private selected: LevelConnection['stairKind'] = 'standard';
  /** 接続ツールの寸法メニューを登録する。@param choose 寸法選択処理 @param ladder 梯子用か @returns メニュー制御 */
  constructor(private choose: (kind: LevelConnection['stairKind'], width: 1 | 0.5) => void, private ladder = false) {
    this.button = document.querySelector<HTMLButtonElement>(`[data-plan-tool=${ladder ? 'ladder' : 'level-stairs'}]`)!;
    this.menu.id = ladder ? 'ladder-width-menu' : 'stair-kind-menu'; this.menu.className = 'fixture-material-menu'; this.menu.hidden = true; this.menu.setAttribute('role', 'menu'); document.body.append(this.menu);
    this.button.classList.add('has-subtools'); this.button.setAttribute('aria-haspopup', 'menu'); this.button.setAttribute('aria-controls', this.menu.id); this.button.setAttribute('aria-expanded', 'false'); this.button.dataset.tooltipDetail = '長押し、または↓キーで寸法を選択';
    for (const kind of ladder ? ['standard'] : ['standard', 'steep']) for (const width of [1, 0.5]) {
      const item = document.createElement('button'); item.type = 'button'; item.textContent = `${ladder ? '' : kind === 'standard' ? '標準（3セル）・' : '急（2セル）・'}${width === 1 ? '広（1m）' : '半（0.5m）'}`;
      item.dataset.stairKind = kind; item.dataset.width = String(width); item.setAttribute('role', 'menuitemradio'); item.addEventListener('click', this.pick.bind(this)); this.menu.append(item);
    }
    this.button.addEventListener('pointerdown', this.down.bind(this)); this.button.addEventListener('click', this.click.bind(this), true); this.button.addEventListener('keydown', this.key.bind(this));
    document.addEventListener('pointermove', this.move.bind(this)); document.addEventListener('pointerup', this.cancelPress.bind(this)); document.addEventListener('pointercancel', this.close.bind(this)); document.addEventListener('pointerdown', this.outside.bind(this), true); document.addEventListener('keydown', this.menuKey.bind(this), true);
    document.addEventListener('scroll', this.close.bind(this), true); window.addEventListener('blur', this.close.bind(this)); window.addEventListener('resize', this.close.bind(this)); this.update();
  }
  /** 現在の種別表示を更新する。@param なし @returns なし */
  private update(): void {
    this.button.dataset.tooltip = `${this.ladder ? '梯子' : `階段：${this.selected === 'standard' ? '標準（3セル）' : '急（2セル）'}`}・${this.width === 1 ? '広（1m）' : '半（0.5m）'}`;
    for (const item of this.menu.querySelectorAll<HTMLButtonElement>('button')) { item.disabled = item.dataset.width === '0.5' && this.division === 1; item.setAttribute('aria-checked', String(item.dataset.stairKind === this.selected && Number(item.dataset.width) === this.width)); }
  }
  /** 分割数に応じて半幅の選択可否を更新する。@param division 分割数 @returns なし */
  setDivision(division: number): void { this.division = division; if (division === 1) this.width = 1; this.update(); }
  /** 長押しを開始する。@param event 押下 @returns なし */
  private down(event: PointerEvent): void { if (event.button !== 0 || this.button.disabled) return; this.cancelPress(); this.suppress = false; this.origin = { x: event.clientX, y: event.clientY }; this.timer = setTimeout(this.longPress.bind(this), 400); }
  /** 長押しでメニューを開く。@param なし @returns なし */
  private longPress(): void { this.suppress = true; this.open(); }
  /** 大きく動いた押下を取り消す。@param event 移動 @returns なし */
  private move(event: PointerEvent): void { if (this.origin && Math.hypot(event.clientX - this.origin.x, event.clientY - this.origin.y) > 6) this.cancelPress(); }
  /** 長押しの待機を取り消す。@param なし @returns なし */
  private cancelPress(): void { clearTimeout(this.timer); this.timer = undefined; this.origin = null; }
  /** 長押し後の通常クリックを抑止する。@param event クリック @returns なし */
  private click(event: MouseEvent): void { if (this.suppress) { event.preventDefault(); event.stopImmediatePropagation(); this.suppress = false; } }
  /** キーボードで開く。@param event キー @returns なし */
  private key(event: KeyboardEvent): void { if (event.key === 'ArrowDown' || event.key === 'F10' && event.shiftKey) { event.preventDefault(); event.stopPropagation(); this.open(); } }
  /** メニューをボタンの隣に表示する。@param なし @returns なし */
  private open(): void { if (this.button.disabled || this.button.hidden) return; this.cancelPress(); this.update(); this.menu.hidden = false; this.button.setAttribute('aria-expanded', 'true'); const rect = this.button.getBoundingClientRect(); this.menu.style.left = `${Math.min(window.innerWidth - this.menu.offsetWidth - 8, rect.right + 8)}px`; this.menu.style.top = `${Math.max(8, Math.min(window.innerHeight - this.menu.offsetHeight - 8, rect.top))}px`; this.menu.querySelector<HTMLButtonElement>('[aria-checked=true]')?.focus(); }
  /** 種別を確定する。@param event 選択 @returns なし */
  private pick(event: MouseEvent): void { event.stopPropagation(); if (this.button.disabled || (event.currentTarget as HTMLButtonElement).disabled) { this.close(); return; } this.selected = (event.currentTarget as HTMLButtonElement).dataset.stairKind as LevelConnection['stairKind']; this.width = Number((event.currentTarget as HTMLButtonElement).dataset.width) as 1 | 0.5; this.choose(this.selected, this.width); this.update(); this.close(); this.button.focus(); }
  /** 外側の押下で閉じる。@param event 押下 @returns なし */
  private outside(event: PointerEvent): void { if (!this.menu.contains(event.target as Node) && !this.button.contains(event.target as Node)) this.close(); }
  /** メニュー内のキーボード操作を処理する。@param event キー @returns なし */
  private menuKey(event: KeyboardEvent): void {
    if (this.menu.hidden) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); this.close(); this.button.focus(); }
    else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) { event.preventDefault(); event.stopImmediatePropagation(); const items = [...this.menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')], index = items.indexOf(document.activeElement as HTMLButtonElement); items[event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length].focus(); }
    else if (event.key === 'Tab') this.close();
  }
  /** メニューと待機を閉じる。@param なし @returns なし */
  close(): void { this.cancelPress(); this.menu.hidden = true; this.button.setAttribute('aria-expanded', 'false'); }
}
