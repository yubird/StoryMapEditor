/**
 * @file ペンの入力から描画と消去を制御する。
 * @see [ブラシのペン曲線モード](../../../docs/specs/L5/editor.pen-brush.md)
 */
import { themedButton } from '../../components/themed-button.ts';
import { mountDropdown } from '../../components/themed-dropdown.ts';
import { CANVAS_METRICS } from '../canvas/metrics.ts';
import type { Cell } from '../../models/map.ts';
import { cell } from '../../utils/grid.ts';
import { penFootprint, penHandle, type PenNode } from './pen-path.ts';
import type { LineBrushContext } from './drawing-tool.ts';
/** 一時パスを編集し、確定時だけブラシへ渡す。 */
export class BrushPenTool {
  private rawHandle: Cell | null = null;
  private nodes: PenNode[] = [];
  private key = '';
  private dragging: number | null = null;
  private pointer: number | null = null;
  private closed = false;
  private fill = false;
  private hover: Cell | null = null;
  /**
   * 描画・右ペイン更新先を保持する。
   * @param canvas キャンバス
   * @param context 現在のブラシ
   * @param refresh 再描画
   * @returns ツール
   */
  constructor(
    private canvas: HTMLCanvasElement,
    private context: () => LineBrushContext | null,
    private refresh: () => void,
  ) {}
  /**
   * パス作成中か返す。
   * @param なし
   * @returns 作成中か
   */
  active(): boolean {
    return this.nodes.length > 0;
  }
  /**
   * 右ペインの再構築を通知する。
   * @param なし
   * @returns なし
   */
  private changed(): void {
    document.dispatchEvent(new Event('pen-brush-change'));
    this.refresh();
  }
  /**
   * パスと捕捉を破棄する。
   * @param なし
   * @returns なし
   */
  cancel(): void {
    if (this.pointer !== null && this.canvas.hasPointerCapture(this.pointer)) {
      this.canvas.releasePointerCapture(this.pointer);
    }
    this.nodes = [];
    this.rawHandle = null;
    this.dragging = null;
    this.pointer = null;
    this.closed = false;
    this.fill = false;
    this.hover = null;
  }
  /**
   * カーソルを連続セル座標へ変換する。
   * @param event ポインター
   * @param c 表示情報
   * @returns 座標
   */
  private at(event: PointerEvent, c: LineBrushContext): Cell {
    const r = this.canvas.getBoundingClientRect();
    return { x: (event.clientX - r.left - c.ox) / c.step, y: (event.clientY - r.top - c.oy) / c.step };
  }
  /**
   * アンカー追加または始点との閉合を始める。
   * @param event 押下
   * @param c 表示情報
   * @returns なし
   */
  down(event: PointerEvent, c: LineBrushContext): void {
    event.preventDefault();
    event.stopImmediatePropagation();
    this.canvas.focus();
    if (this.key !== c.key) {
      this.cancel();
      this.key = c.key;
    }
    if (this.closed) {
      return;
    }
    const p = this.at(event, c);
    const first = this.nodes[0];
    if (
      first &&
      this.nodes.length >= 2 &&
      Math.hypot(p.x - first.at.x, p.y - first.at.y) * c.step <= CANVAS_METRICS.pen.closeHitRadiusPx
    ) {
      this.closed = true;
      this.hover = null;
      this.changed();
      return;
    }
    this.nodes.push({ at: { x: Math.floor(p.x) + 0.5, y: Math.floor(p.y) + 0.5 }, handle: { x: 0, y: 0 } });
    this.dragging = this.nodes.length - 1;
    this.pointer = event.pointerId;
    this.hover = null;
    this.canvas.setPointerCapture(event.pointerId);
    this.changed();
  }
  /**
   * ハンドルまたは次の区間のプレビューを動かす。
   * @param event 移動
   * @returns 処理したか
   */
  move(event: PointerEvent): boolean {
    if (!this.active()) {
      return false;
    }
    const c = this.context();
    if (!c || c.key !== this.key) {
      this.cancel();
      this.changed();
      return false;
    }
    const p = this.at(event, c);
    if (this.dragging !== null) {
      const n = this.nodes[this.dragging];
      this.rawHandle = { x: p.x - n.at.x, y: p.y - n.at.y };
      n.handle = penHandle(this.rawHandle, event.shiftKey);
    } else {
      this.hover = this.closed ? null : p;
    }
    event.stopImmediatePropagation();
    this.refresh();
    return true;
  }
  /**
   * ドラッグ中はShiftの押下・解放だけでも角度制限を切り替える。
   * @param event キー入力
   * @returns なし
   */
  modifier(event: KeyboardEvent): void {
    if (event.key !== 'Shift' || this.dragging === null || !this.rawHandle) {
      return;
    }
    this.nodes[this.dragging].handle = penHandle(this.rawHandle, event.type === 'keydown');
    this.refresh();
  }
  /**
   * ハンドル操作を終えて次の点を待つ。
   * @param event 終了
   * @returns 処理したか
   */
  up(event: PointerEvent): boolean {
    if (!this.active()) {
      return false;
    }
    event.stopImmediatePropagation();
    this.dragging = null;
    this.rawHandle = null;
    if (this.pointer !== null && this.canvas.hasPointerCapture(this.pointer)) {
      this.canvas.releasePointerCapture(this.pointer);
    }
    this.pointer = null;
    this.changed();
    return true;
  }
  /**
   * 確定済みアンカーのみを一操作でブラシへ反映する。
   * @param なし
   * @returns なし
   */
  confirm(): void {
    const c = this.context();
    if (!c || c.key !== this.key || this.nodes.length < 2) {
      return;
    }
    const cells = [...penFootprint(this.nodes, this.closed, this.closed && this.fill, c.size, c.cols, c.rows)];
    this.cancel();
    c.apply?.(cells);
    this.changed();
  }
  /**
   * 右ペインへパスの確定と閉塞時の塗り方を追加する。
   * @param actions 操作欄
   * @returns なし
   */
  controls(actions: HTMLElement): void {
    if (!this.active()) {
      return;
    }
    const section = document.createElement('section');
    section.className = 'pen-controls';
    const title = document.createElement('p');
    title.textContent = `ペン曲線 · ${this.closed ? '閉じたパス' : '開いたパス'} · ${this.nodes.length}点`;
    section.append(title);
    if (this.closed) {
      const label = document.createElement('label');
      const select = document.createElement('select');
      label.append('閉じたパスの描画', select);
      select.setAttribute('aria-label', '閉じたパスの描画');
      select.add(new Option('輪郭のみ', 'line'));
      select.add(new Option('内部も塗りつぶす', 'fill'));
      select.value = this.fill ? 'fill' : 'line';
      select.addEventListener('change', this.fillChange.bind(this));
      section.append(label);
      mountDropdown(select, '閉じたパスの描画');
    }
    for (const [name, handler] of [
      ['確定', this.confirm.bind(this)],
      ['キャンセル', this.abort.bind(this)],
    ] as const) {
      const button = themedButton(name, handler, name === '確定');
      button.classList.add('side-action');
      button.disabled = name === '確定' && this.nodes.length < 2;
      section.append(button);
    }
    actions.prepend(section);
  }
  /**
   * 塗り方を切り替える。
   * @param event 選択
   * @returns なし
   */
  private fillChange(event: Event): void {
    this.fill = (event.target as HTMLSelectElement).value === 'fill';
    this.refresh();
  }
  /**
   * UIから取り消す。
   * @param なし
   * @returns なし
   */
  private abort(): void {
    this.cancel();
    this.changed();
  }
  /**
   * 塗り予定・アンカー・対称ハンドルを描く。
   * @param ctx 描画先
   * @returns なし
   */
  draw(ctx: CanvasRenderingContext2D): void {
    const c = this.context();
    if (!this.active() || !c) {
      return;
    }
    if (c.key !== this.key) {
      this.cancel();
      return;
    }
    const nodes = this.hover && !this.closed ? [...this.nodes, { at: this.hover, handle: { x: 0, y: 0 } }] : this.nodes;
    ctx.save();
    ctx.beginPath();
    ctx.rect(
      CANVAS_METRICS.rulerPx,
      CANVAS_METRICS.rulerPx,
      this.canvas.clientWidth - CANVAS_METRICS.rulerPx,
      this.canvas.clientHeight - CANVAS_METRICS.rulerPx,
    );
    ctx.clip();
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = c.color;
    for (const value of penFootprint(nodes, this.closed, this.closed && this.fill, c.size, c.cols, c.rows)) {
      const p = cell(value);
      ctx.fillRect(c.ox + p.x * c.step, c.oy + p.y * c.step, c.step, c.step);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#157fc0';
    ctx.lineWidth = CANVAS_METRICS.stroke.outlinePx;
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      const x = c.ox + n.at.x * c.step;
      const y = c.oy + n.at.y * c.step;
      const hx = n.handle.x * c.step;
      const hy = n.handle.y * c.step;
      ctx.beginPath();
      ctx.moveTo(x - hx, y - hy);
      ctx.lineTo(x + hx, y + hy);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.fillRect(
        x - CANVAS_METRICS.pen.anchorSizePx / 2,
        y - CANVAS_METRICS.pen.anchorSizePx / 2,
        CANVAS_METRICS.pen.anchorSizePx,
        CANVAS_METRICS.pen.anchorSizePx,
      );
      ctx.strokeRect(
        x - CANVAS_METRICS.pen.anchorSizePx / 2,
        y - CANVAS_METRICS.pen.anchorSizePx / 2,
        CANVAS_METRICS.pen.anchorSizePx,
        CANVAS_METRICS.pen.anchorSizePx,
      );
      for (const sign of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(x + sign * hx, y + sign * hy, CANVAS_METRICS.pen.handleRadiusPx, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    if (!this.closed && this.hover && this.nodes.length >= 2) {
      const first = this.nodes[0].at;
      if (Math.hypot(first.x - this.hover.x, first.y - this.hover.y) * c.step <= CANVAS_METRICS.pen.closeHitRadiusPx) {
        ctx.beginPath();
        ctx.arc(c.ox + first.x * c.step, c.oy + first.y * c.step, CANVAS_METRICS.pen.closeRadiusPx, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}
