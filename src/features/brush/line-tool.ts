import { CANVAS_METRICS } from '../canvas/metrics.ts';
import { brushPointer } from './replay.ts';
import { BrushPenTool } from './pen-tool.ts';
import type { Cell, CellKey } from '../../models/map.ts';
import { cell } from '../../utils/grid.ts';
import { lineFootprint } from './line.ts';

export interface LineBrushContext {
  label?: HTMLElement; key: string; size: number; cols: number; rows: number; step: number; ox: number; oy: number; color: string; aligned: boolean; fill?: (at: Cell) => void; apply?: (cells: CellKey[]) => void;
}

/** パレット長押しの描き方選択と直線・ペン曲線・塗りつぶしを管理する。 */
export class BrushLineTool {
  private events = new AbortController();
  private pen: BrushPenTool;
  private modes = new Map<string, 'free' | 'line' | 'fill' | 'pen'>();
  private pending: { key: string; start: Cell; end: Cell; shift: boolean } | null = null;
  private replay = false;
  private panPointer: number | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private held: HTMLButtonElement | null = null;
  private suppressed: HTMLButtonElement | null = null;
  private menu: HTMLDivElement;

  /** イベントを登録する。@param canvas 編集キャンバス @param context 現在のブラシと表示座標 @param eligible パレットのブラシ判定 @param refresh プレビューの再描画 @returns 操作管理 */
  constructor(private canvas: HTMLCanvasElement, private context: () => LineBrushContext | null, private eligible: (button: HTMLButtonElement) => boolean, private refresh: () => void) {
    this.pen = new BrushPenTool(canvas, context, refresh);
    this.menu = document.createElement('div'); this.menu.className = 'brush-mode-menu'; this.menu.setAttribute('role', 'menu'); this.menu.setAttribute('aria-label', 'ブラシの描き方'); this.menu.hidden = true; document.body.append(this.menu);
    document.addEventListener('pointerdown', this.hold.bind(this), { capture: true, signal: this.events.signal });
    document.addEventListener('pointerup', this.release.bind(this), { capture: true, signal: this.events.signal });
    document.addEventListener('pointercancel', this.cancelHold.bind(this), { capture: true, signal: this.events.signal });
    document.addEventListener('pointermove', this.holdMove.bind(this), { capture: true, signal: this.events.signal });
    document.addEventListener('click', this.click.bind(this), { capture: true, signal: this.events.signal });
    document.addEventListener('keydown', this.keyboard.bind(this), { capture: true, signal: this.events.signal });
    document.addEventListener('keyup', this.modifier.bind(this), { capture: true, signal: this.events.signal });
    canvas.addEventListener('pointerdown', this.down.bind(this), { capture: true, signal: this.events.signal });
    canvas.addEventListener('pointermove', this.move.bind(this), { capture: true, signal: this.events.signal });
    canvas.addEventListener('pointerup', this.up.bind(this), { capture: true, signal: this.events.signal });
    canvas.addEventListener('pointercancel', this.cancel.bind(this), { signal: this.events.signal });
    canvas.addEventListener('contextmenu', this.contextMenu.bind(this), { capture: true, signal: this.events.signal });
  }
  /** メニューとイベントを解放する。@param なし @returns なし */
  dispose(): void { this.cancel(); this.events.abort(); this.menu.remove(); }
  /** 未確定の線を取り消す。@param なし @returns なし */
  cancel(): void { this.panPointer = null; const active = this.pen.active(); this.pen.cancel(); if (active) document.dispatchEvent(new Event('pen-brush-change')); this.pending = null; this.menu.hidden = true; this.cancelHold(); }
  /** 長押し候補のボタンを記録する。@param event 押下 @returns なし */
  private hold(event: PointerEvent): void {
    if (event.button !== 0 || this.replay) return;
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button, wa-button');
    if (!button || !this.eligible(button) || button.disabled) return;
    this.held = button; this.timer = setTimeout(this.open.bind(this), 450);
  }
  /** ボタン外へ動かした長押しを取り消す。@param event 移動 @returns なし */
  private holdMove(event: PointerEvent): void { if (this.held && !this.held.contains(event.target as Node)) this.cancelHold(); }
  /** 長押し待機を解消する。@param なし @returns なし */
  private cancelHold(): void { clearTimeout(this.timer); this.timer = undefined; this.held = null; }
  /** 押下終了時に長押し待機を解消する。@param event 終了 @returns なし */
  private release(event: PointerEvent): void { if (!this.replay && event.button === 0) this.cancelHold(); }
  /** 長押ししたツールを選び、描き方メニューを表示する。@param なし @returns なし */
  private open(): void {
    const button = this.held; if (!button) return;
    this.pen.cancel(); this.pending = null;
    document.dispatchEvent(new Event('pen-brush-change'));
    const shape = this.context()?.key.includes('shape:') && (button.dataset.tool ?? button.dataset.planTool) === 'select';
    if (!shape) button.click();
    this.suppressed = button;
    this.menu.replaceChildren();
    for (const mode of (this.context()?.apply ? ['free', 'line', 'pen', 'fill'] : this.context()?.fill ? ['free', 'line', 'fill'] : ['free', 'line']) as ('free' | 'line' | 'fill' | 'pen')[]) {
      const option = document.createElement('button'); option.textContent = mode === 'free' ? 'フリー' : mode === 'line' ? '直線' : mode === 'pen' ? 'ペン曲線' : '塗りつぶし'; option.dataset.brushMode = mode; option.setAttribute('role', 'menuitemradio'); option.setAttribute('aria-checked', String((this.modes.get(this.context()?.key ?? '') ?? 'free') === mode)); this.menu.append(option);
    }
    const rect = button.getBoundingClientRect(); this.menu.style.left = `${Math.min(rect.right + 4, window.innerWidth - 150)}px`; this.menu.style.top = `${Math.min(rect.top, window.innerHeight - 100)}px`; this.menu.hidden = false;
  }
  /** 描き方の選択とツール変更による取消を処理する。@param event クリック @returns なし */
  private click(event: MouseEvent): void {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button, wa-button');
    if (button && button === this.suppressed) { this.suppressed = null; event.preventDefault(); event.stopImmediatePropagation(); return; }
    this.suppressed = null;
    if (button?.dataset.brushMode && this.menu.contains(button)) {
      const context = this.context(); if (context) this.modes.set(context.key, button.dataset.brushMode as 'free' | 'line' | 'fill' | 'pen');
      this.pen.cancel(); document.dispatchEvent(new Event('pen-brush-change')); this.pending = null; this.menu.hidden = true; event.stopImmediatePropagation(); this.refresh(); return;
    }
    if (!this.menu.contains(event.target as Node)) this.menu.hidden = true;
    if (button?.dataset.action === 'plan-level-menu') return;
    if (button && (button.dataset.tool || button.dataset.planTool || button.dataset.worldTool || button.dataset.action && !button.dataset.action.startsWith('zoom-') && !['save', 'save-as', 'export'].includes(button.dataset.action))) { this.pen.cancel(); document.dispatchEvent(new Event('pen-brush-change')); this.pending = null; this.refresh(); }
  }
  /** Escapeで未確定の線だけを取り消す。@param event キー入力 @returns なし */
  private keyboard(event: KeyboardEvent): void {
    if ((event.target as Element).closest('wa-dropdown[open]') || document.querySelector('dialog[open]') || !this.context()) return;
    this.pen.modifier(event);
    if (event.key === 'Enter' && this.pen.active() && !(event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.target instanceof HTMLTextAreaElement)) { event.preventDefault(); event.stopImmediatePropagation(); this.pen.confirm(); return; }
    if (event.key === 'Escape' && (this.pen.active() || this.pending || !this.menu.hidden)) { this.cancel(); event.preventDefault(); event.stopImmediatePropagation(); this.refresh(); }
  }
  /** 修飾キーの解放をペンへ渡す。@param event キー解放 @returns なし */
  private modifier(event: KeyboardEvent): void { this.pen.modifier(event); }
  /** 右ペインに作成中のペンパスの操作を表示する。@param actions 操作欄 @returns なし */
  controls(actions: HTMLElement): void { this.pen.controls(actions); }

  /** 右クリックで未確定の線を取り消す。@param event メニュー要求 @returns なし */
  private contextMenu(event: MouseEvent): void { if (this.pending || this.pen.active()) { this.cancel(); event.preventDefault(); event.stopImmediatePropagation(); this.refresh(); } }
  /** 表示座標から範囲内の分割セルを求める。@param event ポインタ @param context 表示情報 @returns セル位置 */
  private at(event: PointerEvent, context: LineBrushContext): Cell {
    const rect = this.canvas.getBoundingClientRect();
    return { x: Math.max(0, Math.min(context.cols - 1, Math.floor((event.clientX - rect.left - context.ox) / context.step))), y: Math.max(0, Math.min(context.rows - 1, Math.floor((event.clientY - rect.top - context.oy) / context.step))) };
  }
  /** 一点目を保留し、二点目で通常ブラシの一操作として確定する。@param event 押下 @returns なし */
  private down(event: PointerEvent): void {
    if (!this.replay && event.button === 0 && event.altKey) { this.panPointer = event.pointerId; return; }
    if (this.replay || event.button !== 0 || event.altKey || event.metaKey || event.ctrlKey) return;
    const context = this.context(), rect = this.canvas.getBoundingClientRect();
    if (!context || !['line', 'fill', 'pen'].includes(this.modes.get(context.key) ?? 'free')) return;
    if (event.clientX - rect.left < CANVAS_METRICS.rulerPx || event.clientY - rect.top < CANVAS_METRICS.rulerPx) { if (this.pending || this.pen.active()) { event.preventDefault(); event.stopImmediatePropagation(); } return; }
    const rawX = (event.clientX - rect.left - context.ox) / context.step, rawY = (event.clientY - rect.top - context.oy) / context.step;
    if (rawX < 0 || rawY < 0 || rawX >= context.cols || rawY >= context.rows) { if (this.pending || this.pen.active()) { event.preventDefault(); event.stopImmediatePropagation(); } return; }
    event.preventDefault(); event.stopImmediatePropagation(); this.canvas.focus();
    const at = this.at(event, context);
    if (this.modes.get(context.key) === 'pen') { this.pen.down(event, context); return; }
    if (this.modes.get(context.key) === 'fill') { this.pending = null; context.fill?.(at); return; }
    if (!this.pending || this.pending.key !== context.key) { this.pending = { key: context.key, start: at, end: at, shift: event.shiftKey }; this.refresh(); return; }
    const pending = this.pending; this.pending = null; this.replay = true;
    try {
      const points = [pending.start, at];
      for (let i = 0; i < points.length; i++) {
        const point = points[i];
        this.canvas.dispatchEvent(brushPointer(i === 0 ? 'pointerdown' : 'pointermove', { bubbles: true, pointerId: event.pointerId, pointerType: event.pointerType, button: 0, buttons: 1, shiftKey: pending.shift, clientX: rect.left + context.ox + (point.x + .5) * context.step, clientY: rect.top + context.oy + (point.y + .5) * context.step }));
      }
      this.canvas.dispatchEvent(brushPointer('pointerup', { bubbles: true, pointerId: event.pointerId, button: 0, clientX: event.clientX, clientY: event.clientY, shiftKey: pending.shift }));
    } finally { this.replay = false; this.refresh(); }
  }
  /** 予定終点だけを更新し文書を変更せず再描画する。@param event 移動 @returns なし */
  private move(event: PointerEvent): void {
    if (this.panPointer !== null) return;
    if (!this.replay && !event.altKey && this.pen.move(event)) return;
    if (this.replay || !this.pending || event.altKey || event.buttons) return;
    const context = this.context(); if (!context || context.key !== this.pending.key) { this.pending = null; return; }
    this.pending.end = this.at(event, context); event.stopImmediatePropagation(); this.refresh();
  }
  /** 一点目を離しても確定しないよう通常操作への伝播を止める。@param event 終了 @returns なし */
  private up(event: PointerEvent): void { if (this.panPointer === event.pointerId) { this.panPointer = null; return; } if (!this.replay && this.pen.up(event)) return; if (!this.replay && this.pending) event.stopImmediatePropagation(); }
  /** 予定の塗り範囲を半透明で描く。@param ctx 描画先 @returns なし */
  draw(ctx: CanvasRenderingContext2D): void {
    const context = this.context();
    const mode = context ? this.modes.get(context.key) ?? 'free' : 'free'; this.canvas.dataset.brushMode = mode;
    const label = context?.label ?? document.querySelector<HTMLElement>('#active-tool-name'); if (label) label.textContent = `${label.textContent?.replace(/ · (フリー|直線|塗りつぶし|ペン曲線)$/, '') ?? ''}${context ? ` · ${mode === 'line' ? '直線' : mode === 'fill' ? '塗りつぶし' : mode === 'pen' ? 'ペン曲線' : 'フリー'}` : ''}`;
    this.pen.draw(ctx);
    if (!context || context.key !== this.pending?.key) { this.pending = null; return; }
    const pending = this.pending, size = pending.shift && !context.key.includes('shape:') && !context.key.endsWith(':name-brush') ? 1 : context.size;
    ctx.save(); ctx.beginPath(); ctx.rect(CANVAS_METRICS.rulerPx, CANVAS_METRICS.rulerPx, this.canvas.clientWidth - CANVAS_METRICS.rulerPx, this.canvas.clientHeight - CANVAS_METRICS.rulerPx); ctx.clip(); ctx.globalAlpha = .45; ctx.fillStyle = context.color;
    for (const value of lineFootprint(pending.start, pending.end, size, context.cols, context.rows, context.aligned)) { const p = cell(value); ctx.fillRect(context.ox + p.x * context.step, context.oy + p.y * context.step, context.step, context.step); }
    ctx.restore();
  }
}
