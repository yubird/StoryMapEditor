import { FIXTURE_MATERIALS, materialIds, type FixtureMaterialId } from './materials.ts';
import type { PlanFixture } from './model.ts';

type Kind = PlanFixture['kind'];
const NAMES: Record<Kind, string> = { door: '戸', window: '窓', gate: '門' };
/** 建具ツールの長押し素材メニュー。選択値は編集側で種類ごとに保持する。 */
export class FixtureTools {
  private menu = document.createElement('div');
  private owner: HTMLButtonElement | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pressed: HTMLButtonElement | null = null;
  private origin = { x: 0, y: 0 };
  private suppress: HTMLButtonElement | null = null;

  /** 長押し・キーボード操作・閉じる操作を登録する。@param selected 種類別の現在素材 @param choose 素材選択時の処理 @returns メニュー制御 */
  constructor(private selected: Record<Kind, FixtureMaterialId>, private choose: (kind: Kind, id: FixtureMaterialId) => void) {
    this.menu.id = 'fixture-material-menu'; this.menu.className = 'fixture-material-menu'; this.menu.hidden = true; this.menu.setAttribute('role', 'menu'); document.body.append(this.menu);
    for (const kind of ['door', 'window', 'gate'] as const) {
      const button = document.querySelector<HTMLButtonElement>(`[data-plan-tool=${kind}]`)!;
      button.classList.add('has-subtools'); button.setAttribute('aria-haspopup', 'menu'); button.setAttribute('aria-controls', this.menu.id); button.setAttribute('aria-expanded', 'false'); button.dataset.tooltipDetail = '長押し、または↓キーで素材を選択';
      button.addEventListener('pointerdown', this.down.bind(this)); button.addEventListener('click', this.click.bind(this), true); button.addEventListener('keydown', this.buttonKey.bind(this));
    }
    document.addEventListener('pointermove', this.move.bind(this)); document.addEventListener('pointerup', this.cancelPress.bind(this)); document.addEventListener('pointercancel', this.cancelPress.bind(this));
    document.addEventListener('pointerdown', this.outside.bind(this), true); document.addEventListener('keydown', this.menuKey.bind(this), true);
    document.addEventListener('scroll', this.close.bind(this), true); window.addEventListener('blur', this.close.bind(this)); window.addEventListener('resize', this.close.bind(this));
    this.update();
  }
  /** 吹き出しと素材IDを現在値に更新する。通常のアクセシブル名称は維持する。@param なし @returns なし */
  update(): void {
    for (const kind of ['door', 'window', 'gate'] as const) { const button = document.querySelector<HTMLButtonElement>(`[data-plan-tool=${kind}]`)!; button.dataset.tooltip = `${NAMES[kind]}：${FIXTURE_MATERIALS[this.selected[kind]].name}`; button.dataset.material = this.selected[kind]; }
  }
  /** 左ボタンの長押しを開始する。@param event 押下 @returns なし */
  private down(event: PointerEvent): void {
    if (event.button !== 0) return; this.cancelPress(); this.suppress = null; this.pressed = event.currentTarget as HTMLButtonElement; this.origin = { x: event.clientX, y: event.clientY }; this.timer = setTimeout(this.longPress.bind(this), 400);
  }
  /** 押したままのボタンでメニューを開き、離した際のクリックを抑止する。@param なし @returns なし */
  private longPress(): void { if (!this.pressed) return; const button = this.pressed; this.suppress = button; this.open(button); }
  /** 大きく動いた押下は長押しとして扱わない。@param event 移動 @returns なし */
  private move(event: PointerEvent): void { if (this.pressed && Math.hypot(event.clientX - this.origin.x, event.clientY - this.origin.y) > 6) this.cancelPress(); }
  /** 長押しの待機を終了する。@param なし @returns なし */
  private cancelPress(): void { clearTimeout(this.timer); this.timer = undefined; this.pressed = null; }
  /** 長押し後のクリックで通常ツール操作に戻らないようにする。@param event クリック @returns なし */
  private click(event: MouseEvent): void { if (event.currentTarget === this.suppress) { event.preventDefault(); event.stopImmediatePropagation(); this.suppress = null; } }
  /** キーボードから素材メニューを開く。@param event キー @returns なし */
  private buttonKey(event: KeyboardEvent): void { if (event.key === 'ArrowDown' || event.key === 'F10' && event.shiftKey) { event.preventDefault(); event.stopPropagation(); this.open(event.currentTarget as HTMLButtonElement); } }
  /** 種類に適合した素材だけを表示し、現在値へフォーカスする。@param button 親ツール @returns なし */
  private open(button: HTMLButtonElement): void {
    this.close(); this.owner = button; const kind = button.dataset.planTool as Kind; this.menu.replaceChildren(); this.menu.setAttribute('aria-label', `${NAMES[kind]}の素材`);
    for (const id of materialIds(kind)) { const item = document.createElement('button'); item.type = 'button'; item.textContent = FIXTURE_MATERIALS[id].name; item.setAttribute('aria-label', FIXTURE_MATERIALS[id].name); item.dataset.material = id; item.setAttribute('role', 'menuitemradio'); item.setAttribute('aria-checked', String(id === this.selected[kind])); item.addEventListener('click', this.pick.bind(this)); this.menu.append(item); }
    this.menu.hidden = false; button.setAttribute('aria-expanded', 'true');
    const rect = button.getBoundingClientRect(); this.menu.style.left = `${Math.min(window.innerWidth - this.menu.offsetWidth - 8, rect.right + 8)}px`; this.menu.style.top = `${Math.max(8, Math.min(window.innerHeight - this.menu.offsetHeight - 8, rect.top))}px`;
    this.menu.querySelector<HTMLButtonElement>('[aria-checked=true]')?.focus();
  }
  /** 素材を選び、その種類を連続配置ツールとして有効にする。@param event 選択 @returns なし */
  private pick(event: MouseEvent): void { event.stopPropagation(); const owner = this.owner!; this.choose(owner.dataset.planTool as Kind, (event.currentTarget as HTMLButtonElement).dataset.material as FixtureMaterialId); this.update(); this.close(); owner.focus(); }
  /** メニュー外のクリックで閉じる。@param event 押下 @returns なし */
  private outside(event: PointerEvent): void { if (!this.menu.contains(event.target as Node) && !this.owner?.contains(event.target as Node)) this.close(); }
  /** メニュー内の移動とEscape取消を処理する。@param event キー @returns なし */
  private menuKey(event: KeyboardEvent): void {
    if (this.menu.hidden) return; const items = [...this.menu.querySelectorAll<HTMLButtonElement>('button')], index = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); const owner = this.owner; this.close(); owner?.focus(); }
    else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) { event.preventDefault(); event.stopImmediatePropagation(); const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; items[next].focus(); }
    else if (event.key === 'Tab') this.close();
  }
  /** 表示と長押し待機を終了する。@param なし @returns なし */
  close(): void { this.cancelPress(); this.owner?.setAttribute('aria-expanded', 'false'); this.owner = null; this.menu.hidden = true; }
}
