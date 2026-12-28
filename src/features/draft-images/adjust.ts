import { beginDraftFilter } from '../selection-filter/model.ts';
import { mountFilterChecks } from '../selection-filter/checks.ts';
import { focusToolCanvas } from '../../components/tool-tooltip.ts';
import { selectionFilterGroups } from '../../components/tool-groups.ts';
import { themedButton } from '../../components/themed-button.ts';
import { PanelActions } from '../../components/panel-actions.ts';
import { CANVAS_METRICS } from '../canvas/metrics.ts';
import { VIEW_MARGIN } from '../canvas/viewport.ts';
import { fitDraft, type DraftPlacement, type DraftTarget } from './model.ts';

export interface DraftView {
  target: DraftTarget;
  grid: { cols: number; rows: number };
  canvas: HTMLCanvasElement;
  stage: HTMLElement;
  name(): string;
  scale(): number;
  update(): void;
  render(): void;
}
type Point = { x: number; y: number };
export interface DraftAdjustment {
  sync(): void;
  /** 差し替え後の画像寸法を反映する。@param image 新しい画像 @returns なし */
  updateImage(image: ImageBitmap): void;
  dirty(): boolean;
  close(): void;
}

/**
 * 拡張パネルと図面上のハンドルで仮配置を編集する。
 * @param view 図面
 * @param p 仮配置
 * @param image 元画像
 * @param controls パネルの操作欄
 * @param finish 確定・取消処理
 * @returns 編集中の表示と破棄処理
 */
export function adjustDraft(
  view: DraftView,
  p: DraftPlacement,
  image: ImageBitmap,
  controls: HTMLElement,
  finish: (apply: boolean) => void,
): DraftAdjustment {
  const { stage, canvas } = view;
  const workspace = stage.closest<HTMLElement>('.workspace, .world-main')!;
  const initial = { ...p };
  let aspect = image.height / image.width;
  let defaults = fitDraft(view.target, p.imageId, view.grid, image);
  const paused = workspace.parentElement!.querySelectorAll<HTMLElement>(
    ':scope > .header:not([inert]), :scope > div > wa-breadcrumb:not([inert]), :scope > main > :is(.inspector,.world-info):not([inert])',
  );
  for (const element of paused) {
    element.inert = true;
  }
  workspace.classList.add('draft-editing');
  // ステージの子に置き、スクロールと修飾キー付きホイールは通常の図面が処理する。
  const layer = document.createElement('div');
  layer.className = 'draft-overlay';
  layer.innerHTML = `<div class="draft-area"><div class="drawing-guides"><div class="draft-frame"></div>
    <button aria-label="回転" data-handle="rotate">↻</button>
    <button aria-label="拡大縮小" data-handle="scale"></button></div></div>`;
  stage.prepend(layer);
  const area = layer.querySelector<HTMLElement>('.draft-area')!;
  const frame = layer.querySelector<HTMLElement>('.draft-frame')!;
  const rotate = area.querySelector<HTMLElement>('[data-handle=rotate]')!;
  const scale = area.querySelector<HTMLElement>('[data-handle=scale]')!;
  controls.innerHTML = `<div class="draft-adjust fixture-preset-detail"><output></output>
    <label>不透明度 <input aria-label="不透明度" type="range" min="20" max="70" step="5"><span></span></label></div>`;
  const range = controls.querySelector('input')!;
  const percent = controls.querySelector('span')!;
  const values = controls.querySelector('output')!;
  const actions = new PanelActions(finish.bind(null, true), finish.bind(null, false));
  const reset = themedButton('調整を初期化', resetPlacement);
  reset.classList.add('dialog-secondary');
  const buttons = document.createElement('div');
  buttons.className = 'dialog-actions';
  buttons.append(reset, actions.element);
  const filter = document.createElement('div');
  filter.className = 'draft-filter';
  filter.setAttribute('role', 'group');
  filter.setAttribute('aria-label', '調整中の表示フィルター');
  controls.append(buttons, filter);
  let drag: { start: Point; original: DraftPlacement; mode: string; center: Point; scroll: Point } | undefined;
  /**
   * 仮配置を基準の配置と比較する。
   * @param base 比較する配置
   * @returns 調整値に差があるか
   */
  function differsFrom(base: DraftPlacement): boolean {
    return (
      p.x !== base.x ||
      p.y !== base.y ||
      p.baseWidth !== base.baseWidth ||
      p.scale !== base.scale ||
      p.rotation !== base.rotation ||
      p.opacity !== base.opacity
    );
  }
  /**
   * 調整開始時からの変更を調べる。
   * @param なし
   * @returns 変更の有無
   */
  function dirty(): boolean {
    return differsFrom(initial);
  }
  /**
   * 現在の図面への新規割り当てと同じ配置に戻し、確定まで仮配置として扱う。
   * @param なし
   * @returns なし
   */
  function resetPlacement(): void {
    Object.assign(p, defaults);
    draw();
  }
  /**
   * 操作点を表示範囲の内側に収める。
   * @param value 座標
   * @param size 表示寸法
   * @returns ハンドル中心座標
   */
  function clamp(value: number, size: number): number {
    return Math.max(CANVAS_METRICS.rulerPx + 13, Math.min(size - 13, value));
  }
  /**
   * ズーム・スクロールと表示枠を同期する。
   * @param なし
   * @returns なし
   */
  function sync(): void {
    const s = view.scale();
    const inset = CANVAS_METRICS.rulerPx + VIEW_MARGIN;
    const x = inset - stage.scrollLeft + p.x * s;
    const y = inset - stage.scrollTop + p.y * s;
    const w = p.baseWidth * p.scale * s;
    const h = w * aspect;
    const cx = x + w / 2;
    const cy = y + h / 2;
    const a = (p.rotation * Math.PI) / 180;
    const sin = Math.sin(a);
    const cos = Math.cos(a);
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    area.style.height = height + 'px';
    Object.assign(frame.style, {
      width: w + 'px',
      height: h + 'px',
      left: x + 'px',
      top: y + 'px',
      transform: 'rotate(' + p.rotation + 'deg)',
    });
    const rx = clamp(cx + (h * sin) / 2, width);
    const ry = clamp(cy - (h * cos) / 2, height);
    const sx = clamp(cx + (w * cos - h * sin) / 2, width);
    const sy = clamp(cy + (w * sin + h * cos) / 2, height);
    const overlap = Math.abs(rx - sx) < 24 && Math.abs(ry - sy) < 24;
    rotate.style.left = rx + 'px';
    rotate.style.top = (overlap ? clamp(sy + (sy < height / 2 ? 30 : -30), height) : ry) + 'px';
    scale.style.left = sx + 'px';
    scale.style.top = sy + 'px';
  }
  /**
   * 変更をパネルと編集画面に反映する。
   * @param なし
   * @returns なし
   */
  function draw(): void {
    range.value = String(p.opacity);
    percent.textContent = p.opacity + '%';
    values.textContent = '拡大率 ' + Number((p.scale * 100).toFixed(1)) + '%　回転 ' + p.rotation + '°';
    reset.disabled = !differsFrom(defaults);
    actions.update(dirty(), false, true);
    sync();
    view.render();
  }
  area.onpointerdown =
    /**
     * ハンドル操作、画像移動、図面のパンを開始する。
     * @param e 押下
     * @returns なし
     */
    e => {
      if (e.button !== 0 || drag) {
        return;
      }
      const r = frame.getBoundingClientRect();
      drag = {
        start: { x: e.clientX, y: e.clientY },
        original: { ...p },
        mode: e.altKey ? 'pan' : ((e.target as HTMLElement).dataset.handle ?? 'move'),
        center: { x: r.left + r.width / 2, y: r.top + r.height / 2 },
        scroll: { x: stage.scrollLeft, y: stage.scrollTop },
      };
      area.setPointerCapture(e.pointerId);
      canvas.focus({ preventScroll: true });
      e.preventDefault();
    };
  area.onpointermove =
    /**
     * 入力開始時の配置を基準に仮配置を更新する。
     * @param e 移動
     * @returns なし
     */
    e => {
      if (!drag) {
        return;
      }
      const { start, original, mode, center, scroll } = drag;
      if (mode === 'pan') {
        stage.scrollTo(scroll.x + start.x - e.clientX, scroll.y + start.y - e.clientY);
        return;
      }
      const dx = e.clientX - center.x;
      const dy = e.clientY - center.y;
      const sx = start.x - center.x;
      const sy = start.y - center.y;
      if (mode === 'scale') {
        p.scale = Math.min(
          10,
          Math.max(0.001, (original.scale * Math.hypot(dx, dy)) / Math.max(0.001, Math.hypot(sx, sy))),
        );
        const diff = (p.baseWidth * (original.scale - p.scale)) / 2;
        p.x = original.x + diff;
        p.y = original.y + diff * aspect;
      } else if (mode === 'rotate') {
        const step = e.shiftKey ? 15 : 1;
        const angle = original.rotation + ((Math.atan2(dy, dx) - Math.atan2(sy, sx)) * 180) / Math.PI;
        p.rotation = (Math.round(angle / step) * step + 360) % 360;
      } else {
        p.x = original.x + (e.clientX - start.x) / view.scale();
        p.y = original.y + (e.clientY - start.y) / view.scale();
      }
      draw();
    };
  area.onlostpointercapture =
    /**
     * ドラッグを終了する。
     * @param なし
     * @returns なし
     */
    () => {
      drag = undefined;
    };
  range.oninput =
    /**
     * 不透明度を反映する。
     * @param なし
     * @returns なし
     */
    () => {
      p.opacity = Number(range.value);
      draw();
    };
  /**
   * 通常ツールのキー操作を止め、Escapeで仮配置を破棄する。
   * @param e キー入力
   * @returns なし
   */
  function key(e: KeyboardEvent): void {
    if (document.querySelector('dialog:modal, wa-dropdown[open]')) {
      return;
    }
    if (e.key === 'Escape') {
      e.stopImmediatePropagation();
      e.preventDefault();
      finish(false);
    } else if (e.target === canvas || e.target === document.body || layer.contains(e.target as Node)) {
      e.stopImmediatePropagation();
    }
  }
  const temporary = new Set<string>();
  for (const [, items] of selectionFilterGroups()) {
    for (const { id } of items) {
      temporary.add(id);
    }
  }
  const restoreFilter = beginDraftFilter(temporary);
  const renderChecks = mountFilterChecks(filter, 'h4', temporary, changeFilter);
  /**
   * 調整中の図面だけを描き直す。
   * @param なし
   * @returns なし
   */
  function changeFilter(): void {
    renderChecks();
    view.render();
  }
  renderChecks();
  window.addEventListener('keydown', key, true);
  canvas.focus({ preventScroll: true });
  draw();
  /**
   * 通常のツールと操作先を復元する。
   * @param なし
   * @returns なし
   */
  function close(): void {
    restoreFilter();
    window.removeEventListener('keydown', key, true);
    workspace.classList.remove('draft-editing');
    for (const element of paused) {
      element.inert = false;
    }
    layer.remove();
    controls.replaceChildren();
    focusToolCanvas(canvas);
  }
  /**
   * 仮配置を保ったまま調整枠と初期化先を更新する。
   * @param replacement 新しい画像
   * @returns なし
   */
  function updateImage(replacement: ImageBitmap): void {
    aspect = replacement.height / replacement.width;
    defaults = fitDraft(view.target, p.imageId, view.grid, replacement);
    draw();
  }
  return { sync, close, dirty, updateImage };
}
