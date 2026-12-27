/**
 * @file 図面と形状編集の描き方メニュー、ブラシの入力とプレビューを管理する。
 * @see [ブラシとカラーパレット](../../../docs/specs/L5/editor.brush-fill-and-palettes.md)
 */
import WaButtonGroup from '@awesome.me/webawesome/dist/components/button-group/button-group.js';
import { outline } from '../canvas/render.ts';
import { CANVAS_METRICS } from '../canvas/metrics.ts';
import { brushPointer } from './replay.ts';
import { BrushPenTool } from './pen-tool.ts';
import type { Cell, CellKey } from '../../models/map.ts';
import { cell, rectangle } from '../../utils/grid.ts';
import { lineFootprint } from './line.ts';
import { BRUSH_MODES, SHAPE_MODES, type BrushMode, type ShapeMode } from './modes.ts';
import { ShapeDraft } from './shape-draft.ts';
import { labelButton, pressButton, themedButton } from '../../components/themed-button.ts';
import { isThemedTextInput } from '../../components/themed-input.ts';
import { focusToolCanvas, ToolTooltip } from '../../components/tool-tooltip.ts';

export interface LineBrushContext {
  rectangle?: boolean;
  rectangleIssue?: (cells: CellKey[]) => string | undefined;
  label?: HTMLElement;
  key: string;
  size: number;
  cols: number;
  rows: number;
  step: number;
  ox: number;
  oy: number;
  color: string;
  aligned: boolean;
  fill?: (at: Cell) => CellKey[] | null;
  fillNotice?: (message: string) => void;
  apply?: (cells: CellKey[]) => void;
}

/** パレット長押しの描き方選択と直線・ペン曲線・塗りつぶしを管理する。 */
export class BrushLineTool {
  /**
   * フィルターの変更を止める未確定操作があるか調べる。
   * @param なし
   * @returns 作業中か
   */
  get editing(): boolean {
    return !!(this.shape || this.pending || this.drag || this.pen.active());
  }
  private events = new AbortController();
  private pen: BrushPenTool;
  private modes = new Map<string, BrushMode>();
  private shapeMode: ShapeMode = 'free';
  private shape: {
    id: string;
    draft: ShapeDraft;
    apply: (cells: CellKey[]) => void;
    notify: (message: string) => void;
  } | null = null;
  private palette: HTMLElement;
  private shapePen: HTMLElement;
  private drag: { pointer: number; last: Cell } | null = null;
  private menuTrigger: HTMLElement | null = null;
  private context: () => LineBrushContext | null;
  private pending: { key: string; start: Cell; end: Cell; shift: boolean } | null = null;
  private hover: PointerEvent | null = null;
  private shiftFill = false;
  private fillPreview: { key: string; at: Cell; cells: CellKey[] | null } | null = null;
  private replay = false;
  private panPointer: number | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private held: HTMLButtonElement | null = null;
  private suppressed: HTMLButtonElement | null = null;
  private readonly menu = new WaButtonGroup();

  /**
   * イベントを登録する。
   * @param canvas 編集キャンバス
   * @param surface 現在のブラシと表示座標
   * @param eligible パレットのブラシ判定
   * @param refresh プレビューの再描画
   * @param clearStatus 描き方や編集状態の切替時に通知を消す処理
   * @returns 操作管理
   */
  constructor(
    private canvas: HTMLCanvasElement,
    private surface: () => LineBrushContext | null,
    private eligible: (button: HTMLButtonElement) => boolean,
    private refresh: () => void,
    private clearStatus: () => void,
  ) {
    this.context = this.brushContext.bind(this);
    this.pen = new BrushPenTool(canvas, this.context, refresh);
    this.palette = document.createElement('div');
    this.palette.className = 'shape-palette ui-surface';
    this.palette.hidden = true;
    this.palette.setAttribute('role', 'group');
    this.palette.setAttribute('aria-label', '形状変更パレット');
    for (const mode of SHAPE_MODES) {
      if (mode === 'erase') {
        const separator = document.createElement('span');
        separator.className = 'shape-palette-separator';
        separator.setAttribute('aria-hidden', 'true');
        this.palette.append(separator);
      }
      const { label, icon } = BRUSH_MODES[mode];
      const button = themedButton(label, this.selectShapeMode.bind(this, mode));
      button.classList.add('icon-tool');
      button.dataset.shapeMode = mode;
      button.dataset.tooltip = label;
      button.innerHTML = icon;
      labelButton(button, label);
      ToolTooltip.shared().attach(button);
      this.palette.append(button);
    }
    this.shapePen = document.createElement('div');
    this.shapePen.className = 'shape-pen';
    const overlays = canvas.closest('.map-area')!.querySelector('.canvas-tool-overlays')!;
    overlays.querySelector('.floating-controls')!.append(this.shapePen);
    overlays.prepend(this.palette);
    this.menu.className = 'brush-mode-menu';
    this.menu.orientation = 'vertical';
    this.menu.disableRole = true;
    this.menu.setAttribute('role', 'menu');
    this.menu.setAttribute('aria-label', 'ブラシの描き方');
    this.menu.hidden = true;
    document.body.append(this.menu);
    document.addEventListener('pointerdown', this.hold.bind(this), { capture: true, signal: this.events.signal });
    document.addEventListener('pointerup', this.release.bind(this), { capture: true, signal: this.events.signal });
    document.addEventListener('pointercancel', this.cancelHold.bind(this), {
      capture: true,
      signal: this.events.signal,
    });
    document.addEventListener('pointermove', this.holdMove.bind(this), { capture: true, signal: this.events.signal });
    document.addEventListener('click', this.click.bind(this), { capture: true, signal: this.events.signal });
    document.addEventListener('keydown', this.keyboard.bind(this), { capture: true, signal: this.events.signal });
    document.addEventListener('keyup', this.modifier.bind(this), { capture: true, signal: this.events.signal });
    canvas.addEventListener('pointerdown', this.down.bind(this), { capture: true, signal: this.events.signal });
    canvas.addEventListener('pointermove', this.move.bind(this), { capture: true, signal: this.events.signal });
    canvas.addEventListener('pointerleave', this.clearHover.bind(this), { signal: this.events.signal });
    window.addEventListener('blur', this.clearHover.bind(this), { signal: this.events.signal });
    canvas.addEventListener('pointerup', this.up.bind(this), { capture: true, signal: this.events.signal });
    canvas.addEventListener('pointercancel', this.pointerCancel.bind(this), {
      capture: true,
      signal: this.events.signal,
    });
    canvas.addEventListener('contextmenu', this.contextMenu.bind(this), { capture: true, signal: this.events.signal });
  }
  /**
   * メニューを持つツールに見た目とアクセシビリティの目印を付ける。
   * @param root ツールの表示領域
   * @returns なし
   */
  registerMenuTriggers(root: ParentNode): void {
    for (const button of root.querySelectorAll<HTMLButtonElement>('button, wa-button')) {
      if (!this.eligible(button)) {
        continue;
      }
      button.setAttribute('aria-haspopup', 'menu');
    }
  }

  /**
   * メニューとイベントを解放する。
   * @param なし
   * @returns なし
   */
  dispose(): void {
    this.cancel();
    this.events.abort();
    this.menu.remove();
    this.palette.remove();
    this.shapePen.remove();
  }
  /**
   * 一時的なストローク、パス、メニューを閉じる。
   * @param なし
   * @returns なし
   */
  cancel(): void {
    this.hover = null;
    this.invalidateFill();
    this.panPointer = null;
    this.cancelDrag();
    this.pending = null;
    this.menu.hidden = true;
    this.cancelHold();
    const active = this.pen.active();
    this.pen.cancel();
    if (active) {
      document.dispatchEvent(new Event('pen-brush-change'));
    }
  }

  /**
   * 編集中の形状があるか調べる。
   * @param なし
   * @returns 編集中か
   */
  get editingShape(): boolean {
    return this.shape !== null;
  }

  /**
   * 描画で下書きと入れ替える対象のIDを返す。
   * @param なし
   * @returns 対象ID
   */
  get shapeId(): string | undefined {
    return this.shape?.id;
  }

  /**
   * 選択対象と作品履歴から独立した下書きを開く。
   * @param id 対象ID
   * @param cells 元の形状
   * @param origin 座標原点
   * @param apply 作品に反映する処理
   * @param notify 確定できない理由の通知
   * @returns なし
   */
  beginShape(
    id: string,
    cells: CellKey[],
    origin: Cell,
    apply: (cells: CellKey[]) => void,
    notify: (message: string) => void,
  ): void {
    this.cancel();
    this.clearStatus();
    this.shape = { id, draft: new ShapeDraft(cells, origin), apply, notify };
    this.shapeMode = 'free';
    this.canvas.focus();
  }

  /**
   * 下書きを閉じて選択操作へ戻る。
   * @param なし
   * @returns なし
   */
  closeShape(): void {
    if (!this.shape) {
      return;
    }
    this.shape = null;
    this.cancel();
    this.canvas.focus();
  }

  /**
   * 空形状や配置違反では下書きを保持し、有効な変更を一度だけ作品へ渡す。
   * @param なし
   * @returns なし
   */
  confirmShape(): void {
    const shape = this.shape;
    if (!shape) {
      return;
    }
    this.canvas.focus();
    if (this.pen.active() || this.pending || this.drag) {
      shape.notify('描画中の操作を確定するか、取り消してください。');
      return;
    }
    if (!shape.draft.cells.size) {
      shape.notify('形状を空にはできません。');
      return;
    }
    try {
      this.clearStatus();
      if (shape.draft.changed()) {
        shape.apply(shape.draft.result());
      }
      this.closeShape();
    } catch (error) {
      shape.notify((error as Error).message);
    }
  }

  /**
   * 下書きの履歴を使えるか返す。
   * @param direction 履歴の方向
   * @returns 使えるか
   */
  canReplayShape(direction: 'undo' | 'redo'): boolean {
    return !!this.shape?.draft.canReplay(direction);
  }

  /**
   * 作図途中の操作を閉じてから下書きの履歴を戻す。
   * @param direction 履歴の方向
   * @returns なし
   */
  replayShape(direction: 'undo' | 'redo'): void {
    this.cancel();
    this.shape?.draft.replay(direction);
  }

  /**
   * 形状パレットと右ペインの確定・取消を更新する。
   * @param actions 右ペインの操作欄
   * @param refresh 選択表示の更新
   * @returns なし
   */
  shapeControls(actions: HTMLElement, refresh: () => void): void {
    this.palette.hidden = !this.shape;
    this.shapePen.replaceChildren();
    if (!this.shape) {
      return;
    }
    for (const button of this.palette.querySelectorAll<ReturnType<typeof themedButton>>('[data-shape-mode]')) {
      pressButton(button, button.dataset.shapeMode === this.shapeMode);
    }
    this.pen.controls(this.shapePen);
    actions.replaceChildren(
      themedButton('形状を確定', this.finishShape.bind(this, true, refresh), true),
      themedButton('形状編集をキャンセル', this.finishShape.bind(this, false, refresh)),
    );
  }

  /**
   * 右ペインから下書きを確定・取消して表示を更新する。
   * @param confirm 確定か
   * @param refresh 選択表示の更新
   * @returns なし
   */
  private finishShape(confirm: boolean, refresh: () => void): void {
    if (confirm) {
      this.confirmShape();
    } else {
      this.clearStatus();
      this.closeShape();
    }
    refresh();
  }

  /**
   * 下書きを保持したまま描き方を切り替える。
   * @param mode 描き方
   * @returns なし
   */
  private selectShapeMode(mode: ShapeMode): void {
    if (this.shapeMode === mode) {
      return;
    }
    this.cancel();
    this.clearStatus();
    this.shapeMode = mode;
    document.dispatchEvent(new Event('pen-brush-change'));
  }

  /**
   * 下書きの座標と反映先で通常ブラシ情報を置き換える。
   * @param なし
   * @returns ブラシ情報
   */
  private brushContext(): LineBrushContext | null {
    const context = this.surface();
    const shape = this.shape;
    if (!context || !shape) {
      return context;
    }
    return {
      ...context,
      aligned: false,
      ox: context.ox + shape.draft.offset.x * context.step,
      oy: context.oy + shape.draft.offset.y * context.step,
      cols: context.cols - Math.ceil(shape.draft.offset.x),
      rows: context.rows - Math.ceil(shape.draft.offset.y),
      apply: this.applyShape.bind(this),
      fill: this.shapeFillCells.bind(this, context),
      fillNotice: shape.notify,
    };
  }

  /**
   * ペン・直線・塗りつぶしで選んだ範囲を一操作として反映する。
   * @param cells 操作セル
   * @returns なし
   */
  private applyShape(cells: Iterable<CellKey>): void {
    const draft = this.shape!.draft;
    draft.begin();
    draft.apply(cells);
    draft.end();
    document.dispatchEvent(new Event('pen-brush-change'));
  }

  /**
   * 下書きで囲んだ部分を調べる。
   * @param context 図面情報
   * @param at 起点
   * @returns セル集合、未閉塞ならnull
   */
  private shapeFillCells(context: LineBrushContext, at: Cell): CellKey[] | null {
    const draft = this.shape!.draft;
    return draft.fill(at, context.cols - Math.ceil(draft.offset.x), context.rows - Math.ceil(draft.offset.y));
  }

  /**
   * 編集や履歴移動の後に以前の範囲を破棄する。
   * @param なし
   * @returns なし
   */
  invalidateFill(): void {
    this.fillPreview = null;
  }

  /**
   * ポインター離脱時に範囲表示を片付ける。
   * @param なし
   * @returns なし
   */
  private clearHover(): void {
    if (!this.hover) {
      return;
    }
    this.hover = null;
    this.invalidateFill();
    this.refresh();
  }

  /**
   * 選択した描き方を保ち、操作時の塗りつぶしを判定する。
   * @param context ブラシ情報
   * @param shift Shiftの状態
   * @returns 塗りつぶしを使うか
   */
  private filling(context: LineBrushContext, shift: boolean): boolean {
    const mode = this.mode(context);
    return !!context.fill && (mode === 'fill' || (shift && mode !== 'erase'));
  }

  /**
   * 同じセルの再描画とクリックに同じ範囲を使う。
   * @param context 図面情報
   * @param at 起点
   * @returns 予定セル、未閉塞ならnull
   */
  private plannedFill(context: LineBrushContext, at: Cell): CellKey[] | null {
    const cached = this.fillPreview;
    if (cached && cached.key === context.key && cached.at.x === at.x && cached.at.y === at.y) {
      return cached.cells;
    }
    const cells = context.fill!(at);
    this.fillPreview = { key: context.key, at, cells };
    return cells;
  }

  /**
   * 現在のブラシの描き方を返す。
   * @param context ブラシ情報
   * @returns 描き方
   */
  private mode(context: LineBrushContext): BrushMode {
    return this.shape ? this.shapeMode : (this.modes.get(context.key) ?? 'free');
  }

  /**
   * 長押し候補のボタンを記録する。
   * @param event 押下
   * @returns なし
   */
  private hold(event: PointerEvent): void {
    if (event.button !== 0 || this.replay) {
      return;
    }
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button, wa-button');
    if (!button || !this.eligible(button) || button.disabled) {
      return;
    }
    this.held = button;
    this.timer = setTimeout(this.open.bind(this), 450);
  }
  /**
   * ボタン外へ動かした長押しを取り消す。
   * @param event 移動
   * @returns なし
   */
  private holdMove(event: PointerEvent): void {
    if (this.held && !this.held.contains(event.target as Node)) {
      this.cancelHold();
    }
  }
  /**
   * 長押し待機を解消する。
   * @param なし
   * @returns なし
   */
  private cancelHold(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.held = null;
  }
  /**
   * 押下終了時に長押し待機を解消する。
   * @param event 終了
   * @returns なし
   */
  private release(event: PointerEvent): void {
    if (!this.replay && event.button === 0) {
      this.cancelHold();
    }
  }
  /**
   * 長押ししたツールのメニューを開く。
   * @param なし
   * @returns なし
   */
  private open(): void {
    const button = this.held;
    if (!button || !this.openMenu(button)) {
      return;
    }
    this.suppressed = button;
  }

  /**
   * ツールを選んで使える描き方を表示する。
   * @param button 起点のボタン
   * @returns 開けたか
   */
  private openMenu(button: HTMLElement): boolean {
    this.cancel();
    button.click();
    const context = this.context();
    if (!context || this.shape) {
      return false;
    }
    const modes: BrushMode[] = ['free', 'line'];
    if (context.apply) {
      modes.push('pen');
    }
    if (context.fill) {
      modes.push('fill');
    }
    if (context.rectangle) {
      modes.push('rectangle');
    }
    this.menu.replaceChildren();
    const current = this.mode(context);
    const options = [];
    for (const mode of modes) {
      const { label, icon } = BRUSH_MODES[mode];
      const option = themedButton(label);
      option.innerHTML = icon;
      option.append(label);
      const glyph = option.querySelector('svg')!;
      glyph.setAttribute('slot', 'start');
      glyph.setAttribute('aria-hidden', 'true');
      option.dataset.brushMode = mode;
      const checked = String(current === mode);
      option.setAttribute('aria-checked', checked);
      this.menu.append(option);
      options.push(
        option.updateComplete.then(
          /**
           * シャドウDOMの実ボタンにメニュー内の役割を設定する。
           * @param なし
           * @returns なし
           */
          () => {
            option.button.setAttribute('role', 'menuitemradio');
            option.button.setAttribute('aria-checked', checked);
          },
        ),
      );
    }
    this.menuTrigger = button;
    this.menu.hidden = false;
    const selected = this.menu.querySelector<HTMLElement>('[aria-checked=true]')!;
    void Promise.all(options).then(
      /**
       * ボタン描画後の寸法で位置を決め、現在の描き方にフォーカスする。
       * @param なし
       * @returns なし
       */
      () => {
        if (this.menu.hidden || !this.menu.contains(selected)) {
          return;
        }
        const rect = button.getBoundingClientRect();
        this.menu.style.left = `${Math.min(rect.right + 4, window.innerWidth - this.menu.offsetWidth)}px`;
        this.menu.style.top = `${Math.max(0, Math.min(rect.top, window.innerHeight - this.menu.offsetHeight))}px`;
        selected.focus();
      },
    );
    return true;
  }
  /**
   * 描き方の選択とツール変更による取消を処理する。
   * @param event クリック
   * @returns なし
   */
  private click(event: MouseEvent): void {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button, wa-button');
    if (button && button === this.suppressed) {
      this.suppressed = null;
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    this.suppressed = null;
    if (button?.dataset.brushMode && this.menu.contains(button)) {
      const context = this.context();
      if (context) {
        this.modes.set(context.key, button.dataset.brushMode as BrushMode);
      }
      this.clearStatus();
      this.pen.cancel();
      document.dispatchEvent(new Event('pen-brush-change'));
      this.pending = null;
      this.menu.hidden = true;
      this.menuTrigger?.focus();
      ToolTooltip.shared().hide();
      event.stopImmediatePropagation();
      this.refresh();
      return;
    }
    if (!this.menu.contains(event.target as Node)) {
      this.menu.hidden = true;
    }
    if (button?.dataset.action === 'plan-level-menu') {
      return;
    }
    if (
      button &&
      (button.dataset.tool ||
        button.dataset.planTool ||
        button.dataset.worldTool ||
        (button.dataset.action &&
          !button.dataset.action.startsWith('zoom-') &&
          !['save', 'save-as', 'export'].includes(button.dataset.action)))
    ) {
      this.pen.cancel();
      document.dispatchEvent(new Event('pen-brush-change'));
      this.pending = null;
      this.refresh();
    }
  }
  /**
   * メニュー操作と図面上の未確定操作の確定・取消を処理する。
   * @param event キー入力
   * @returns なし
   */
  private keyboard(event: KeyboardEvent): void {
    const target = event.target as Element;
    if (event.key === 'Shift') {
      this.modifier(event);
    }
    if (
      target.closest('wa-dropdown[open], .extension-panel') ||
      document.querySelector('dialog[open]:not(.embedded-panel)')
    ) {
      return;
    }
    if (!this.menu.hidden && (this.menu.contains(target) || event.key === 'Escape')) {
      if (event.key === 'Escape') {
        this.menu.hidden = true;
        this.menuTrigger?.focus();
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        const buttons = Array.from(this.menu.querySelectorAll('wa-button'));
        const index = buttons.indexOf(target as (typeof buttons)[number]);
        buttons[(index + (event.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length]?.focus();
      } else if (event.key === 'Tab') {
        this.menu.hidden = true;
        this.menuTrigger?.focus();
        return;
      } else {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    const button = target.closest<HTMLButtonElement>('button, wa-button');
    if (
      !this.shape &&
      button &&
      this.eligible(button) &&
      !button.disabled &&
      (event.key === 'ArrowDown' || (event.key === 'F10' && event.shiftKey))
    ) {
      if (this.openMenu(button)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      return;
    }
    if (
      !this.context() ||
      isThemedTextInput(target) ||
      target.closest('input, select, textarea, [contenteditable=true]')
    ) {
      return;
    }
    if (event.key === 'Enter' && this.pen.active() && !button) {
      event.preventDefault();
      event.stopImmediatePropagation();
      this.pen.confirm();
      return;
    }
    if (event.key === 'Escape' && (this.pen.active() || this.pending || this.drag)) {
      this.cancel();
      focusToolCanvas(this.canvas);
      event.preventDefault();
      event.stopImmediatePropagation();
      this.refresh();
    }
  }
  /**
   * 修飾キーの解放をペンへ渡す。
   * @param event キー解放
   * @returns なし
   */
  private modifier(event: KeyboardEvent): void {
    this.pen.modifier(event);
    if (event.key !== 'Shift' || !this.hover) {
      return;
    }
    this.shiftFill = event.shiftKey;
    this.refresh();
  }
  /**
   * 右ペインに作成中のペンパスの操作を表示する。
   * @param actions 操作欄
   * @returns なし
   */
  controls(actions: HTMLElement): void {
    this.pen.controls(actions);
  }

  /**
   * 右クリックで未確定の線を取り消す。
   * @param event メニュー要求
   * @returns なし
   */
  private contextMenu(event: MouseEvent): void {
    if (this.pending || this.pen.active() || this.drag) {
      this.cancel();
      event.preventDefault();
      event.stopImmediatePropagation();
      this.refresh();
    }
  }
  /**
   * 表示座標から範囲内の分割セルを求める。
   * @param event ポインタ
   * @param context 表示情報
   * @returns セル位置
   */
  private at(event: PointerEvent, context: LineBrushContext): Cell {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(context.cols - 1, Math.floor((event.clientX - rect.left - context.ox) / context.step))),
      y: Math.max(0, Math.min(context.rows - 1, Math.floor((event.clientY - rect.top - context.oy) / context.step))),
    };
  }
  /**
   * 一点目を保留し、二点目で通常ブラシの一操作として確定する。
   * @param event 押下
   * @returns なし
   */
  private down(event: PointerEvent): void {
    if (!this.replay && event.button === 0 && event.altKey) {
      this.panPointer = event.pointerId;
      this.clearHover();
      return;
    }
    if (this.replay || event.button !== 0 || event.altKey || event.metaKey || event.ctrlKey) {
      return;
    }
    if (this.drag) {
      event.stopImmediatePropagation();
      return;
    }
    const context = this.context();
    const rect = this.canvas.getBoundingClientRect();
    if (!context) {
      return;
    }
    this.hover = event;
    this.shiftFill = event.shiftKey;
    const mode = this.mode(context);
    const fill = this.filling(context, event.shiftKey);
    if (!fill && mode === 'free' && !this.shape) {
      return;
    }
    if (this.shape || this.pending || this.pen.active()) {
      event.stopImmediatePropagation();
    }
    const rawX = (event.clientX - rect.left - context.ox) / context.step;
    const rawY = (event.clientY - rect.top - context.oy) / context.step;
    if (
      event.clientX - rect.left < CANVAS_METRICS.rulerPx ||
      event.clientY - rect.top < CANVAS_METRICS.rulerPx ||
      rawX < 0 ||
      rawY < 0 ||
      rawX >= context.cols ||
      rawY >= context.rows
    ) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    this.canvas.focus();
    const at = this.at(event, context);
    if (fill) {
      const cells = this.plannedFill(context, at);
      if (!cells) {
        context.fillNotice?.('選択位置に閉じた範囲がありません。');
      } else if (cells.length) {
        context.apply?.(cells);
      }
      this.invalidateFill();
      this.refresh();
      return;
    }
    if (mode === 'pen') {
      this.pen.down(event, context);
      return;
    }
    if (mode === 'rectangle' || mode === 'free' || mode === 'erase') {
      this.drag = { pointer: event.pointerId, last: at };
      this.canvas.setPointerCapture(event.pointerId);
      if (mode === 'rectangle') {
        this.pending = { key: context.key, start: at, end: at, shift: false };
      } else {
        this.shape!.draft.begin();
        this.shapeStroke(at, context);
      }
      this.refresh();
      return;
    }
    if (!this.pending || this.pending.key !== context.key) {
      this.pending = { key: context.key, start: at, end: at, shift: event.shiftKey };
      this.refresh();
      return;
    }
    const pending = this.pending;
    this.pending = null;
    if (this.shape) {
      this.applyShape(lineFootprint(pending.start, at, context.size, context.cols, context.rows, false));
      return;
    }
    this.replay = true;
    try {
      const points = [pending.start, at];
      for (let i = 0; i < points.length; i++) {
        const point = points[i];
        this.canvas.dispatchEvent(
          brushPointer(i === 0 ? 'pointerdown' : 'pointermove', {
            bubbles: true,
            pointerId: event.pointerId,
            pointerType: event.pointerType,
            button: 0,
            buttons: 1,
            shiftKey: pending.shift,
            clientX: rect.left + context.ox + (point.x + 0.5) * context.step,
            clientY: rect.top + context.oy + (point.y + 0.5) * context.step,
          }),
        );
      }
      this.canvas.dispatchEvent(
        brushPointer('pointerup', {
          bubbles: true,
          pointerId: event.pointerId,
          button: 0,
          clientX: event.clientX,
          clientY: event.clientY,
          shiftKey: pending.shift,
        }),
      );
    } finally {
      this.replay = false;
      this.refresh();
    }
  }
  /**
   * 進行中の矩形または下書きのストロークを更新する。
   * @param at 操作位置
   * @param context ブラシ情報
   * @returns なし
   */
  private dragTo(at: Cell, context: LineBrushContext): void {
    if (this.mode(context) === 'rectangle') {
      this.pending!.end = at;
    } else {
      this.shapeStroke(at, context);
    }
    this.drag!.last = at;
  }

  /**
   * 前の位置から今回の位置まで下書きを塗る。
   * @param at 操作位置
   * @param context ブラシ情報
   * @returns なし
   */
  private shapeStroke(at: Cell, context: LineBrushContext): void {
    const erase = this.shapeMode === 'erase';
    const cells = lineFootprint(this.drag!.last, at, context.size, context.cols, context.rows, false);
    this.shape!.draft.apply(cells, erase);
  }

  /**
   * 進行中のドラッグとそのプレビューを破棄する。
   * @param なし
   * @returns なし
   */
  private cancelDrag(): void {
    if (!this.drag) {
      return;
    }
    const { pointer } = this.drag;
    this.drag = null;
    if (this.canvas.hasPointerCapture(pointer)) {
      this.canvas.releasePointerCapture(pointer);
    }
    this.shape?.draft.cancelStroke();
  }

  /**
   * ポインターの中断で進行中の操作だけを破棄する。
   * @param event 中断イベント
   * @returns なし
   */
  private pointerCancel(event: PointerEvent): void {
    if (!this.drag && !this.pending && !this.pen.active()) {
      return;
    }
    event.stopImmediatePropagation();
    this.cancel();
    this.refresh();
  }

  /**
   * 予定終点かドラッグ中のセルを更新する。
   * @param event 移動
   * @returns なし
   */
  private move(event: PointerEvent): void {
    if (this.panPointer !== null || this.replay) {
      return;
    }
    const context = this.context();
    this.hover = event;
    this.shiftFill = event.shiftKey;
    if (context && !event.buttons && (this.filling(context, event.shiftKey) || this.fillPreview)) {
      this.refresh();
    }
    if (context && this.drag?.pointer === event.pointerId) {
      this.dragTo(this.at(event, context), context);
      event.stopImmediatePropagation();
      this.refresh();
      return;
    }
    if (!event.altKey && this.pen.move(event)) {
      return;
    }
    if (!this.pending || event.altKey || event.buttons) {
      return;
    }
    if (!context || context.key !== this.pending.key) {
      this.pending = null;
      return;
    }
    this.pending.end = this.at(event, context);
    event.stopImmediatePropagation();
    this.refresh();
  }

  /**
   * ドラッグを1操作として確定する。
   * @param event 終了
   * @returns なし
   */
  private up(event: PointerEvent): void {
    if (this.panPointer === event.pointerId) {
      this.panPointer = null;
      return;
    }
    if (this.replay) {
      return;
    }
    if (this.hover) {
      this.hover = event;
      this.shiftFill = event.shiftKey;
      const context = this.context();
      if (context && this.filling(context, event.shiftKey)) {
        this.refresh();
      }
    }
    if (this.drag?.pointer === event.pointerId) {
      event.stopImmediatePropagation();
      const context = this.context();
      if (!context) {
        this.cancel();
        return;
      }
      this.dragTo(this.at(event, context), context);
      this.drag = null;
      if (this.canvas.hasPointerCapture(event.pointerId)) {
        this.canvas.releasePointerCapture(event.pointerId);
      }
      if (this.mode(context) === 'rectangle') {
        const pending = this.pending!;
        this.pending = null;
        context.apply?.(rectangle(pending.start, pending.end));
      } else {
        this.shape!.draft.end();
        document.dispatchEvent(new Event('pen-brush-change'));
      }
      this.refresh();
      return;
    }
    if (!this.pen.up(event) && this.pending) {
      event.stopImmediatePropagation();
    }
  }

  /**
   * 予定の塗り範囲と下書きを半透明で描く。
   * @param ctx 描画先
   * @returns なし
   */
  draw(ctx: CanvasRenderingContext2D): void {
    const context = this.context();
    const mode = context ? this.mode(context) : 'free';
    this.canvas.dataset.brushMode = mode;
    const label = context?.label;
    if (label) {
      label.textContent = `${label.textContent?.replace(/ · (フリー|直線|塗りつぶし|ペン曲線|矩形|消しゴム)$/, '') ?? ''} · ${BRUSH_MODES[mode].label}`;
    }
    if (!context) {
      return;
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(
      CANVAS_METRICS.rulerPx,
      CANVAS_METRICS.rulerPx,
      this.canvas.clientWidth - CANVAS_METRICS.rulerPx,
      this.canvas.clientHeight - CANVAS_METRICS.rulerPx,
    );
    ctx.clip();
    const draft = this.shape?.draft;
    const pending = this.pending;
    if (draft) {
      this.drawCells(ctx, context, draft.cells, '#25c485', 0.45);
      ctx.globalAlpha = 1;
      outline(ctx, draft.outlineCells(), context.step, context.ox, context.oy, '#226e48');
    }
    const hover = this.hover;
    if (
      hover &&
      !hover.buttons &&
      !hover.altKey &&
      !hover.ctrlKey &&
      !hover.metaKey &&
      this.filling(context, this.shiftFill)
    ) {
      const rect = this.canvas.getBoundingClientRect();
      const x = hover.clientX - rect.left;
      const y = hover.clientY - rect.top;
      const at = { x: Math.floor((x - context.ox) / context.step), y: Math.floor((y - context.oy) / context.step) };
      if (
        x >= CANVAS_METRICS.rulerPx &&
        y >= CANVAS_METRICS.rulerPx &&
        x < rect.width &&
        y < rect.height &&
        at.x >= 0 &&
        at.y >= 0 &&
        at.x < context.cols &&
        at.y < context.rows
      ) {
        const cells = this.plannedFill(context, at);
        if (cells?.length) {
          this.drawCells(ctx, context, cells, context.rectangleIssue?.(cells) ? '#d34c57' : '#25c485', 0.45);
        }
      }
      ctx.restore();
      return;
    }
    if (pending?.key === context.key) {
      const size =
        pending.shift && !this.shape && !context.key.includes('shape:') && !context.key.endsWith(':name-brush')
          ? 1
          : context.size;
      if (mode === 'rectangle') {
        const cells = rectangle(pending.start, pending.end);
        this.drawCells(ctx, context, cells, context.rectangleIssue?.(cells) ? '#d34c57' : context.color, 0.45);
      } else {
        this.drawCells(
          ctx,
          context,
          lineFootprint(pending.start, pending.end, size, context.cols, context.rows, context.aligned),
          context.color,
          0.45,
        );
      }
    }
    ctx.restore();
    this.pen.draw(ctx);
  }

  /**
   * 表示領域に重なるブラシセルを描く。
   * @param ctx 描画先
   * @param context ブラシ情報
   * @param cells 描画セル
   * @param color 色
   * @param alpha 不透明度
   * @returns なし
   */
  private drawCells(
    ctx: CanvasRenderingContext2D,
    context: LineBrushContext,
    cells: Iterable<CellKey>,
    color: string,
    alpha: number,
  ): void {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    for (const value of cells) {
      const at = cell(value);
      const x = context.ox + at.x * context.step;
      const y = context.oy + at.y * context.step;
      if (
        x + context.step < CANVAS_METRICS.rulerPx ||
        y + context.step < CANVAS_METRICS.rulerPx ||
        x >= this.canvas.clientWidth ||
        y >= this.canvas.clientHeight
      ) {
        continue;
      }
      ctx.fillRect(x, y, context.step, context.step);
    }
  }
}
