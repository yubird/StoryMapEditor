/**
 * @file ルート探索中の仮線と待機表示を管理する。
 * @see [ルート探索](../../../docs/specs/L5/editor.route-search.md)
 */
import type { Cell, CellKey } from '../../models/map.ts';
import { cell } from '../../utils/grid.ts';
import { CANVAS_METRICS } from '../canvas/metrics.ts';

/** 図面の再描画や探索を要求せずに、末尾からの仮線と探索中表示を更新する。 */
export class RouteFeedback {
  private readonly guide = document.createElement('div');
  private readonly status = document.createElement('div');
  private timer?: number;
  private pointer?: Cell;
  private origin?: Cell;
  private start?: Cell;
  private bounds?: { left: number; top: number; right: number; bottom: number };

  /**
   * 表示中の図面の上に一時表示を重ねる。
   * @param canvas 探索対象のキャンバス
   * @returns 一時表示
   */
  constructor(canvas: HTMLCanvasElement) {
    this.guide.className = 'route-guide';
    this.guide.setAttribute('aria-hidden', 'true');
    this.status.className = 'route-progress';
    this.status.setAttribute('role', 'status');
    this.status.textContent = 'ルート探索中…';
    this.status.hidden = this.guide.hidden = true;
    canvas.closest('.map-area')!.querySelector(':scope > .drawing-guides')!.append(this.guide, this.status);
    canvas.addEventListener('pointermove', this.move.bind(this));
    canvas.addEventListener('pointerleave', this.leave.bind(this));
  }

  /**
   * 初回描画前のポインタ移動も受け付ける。
   * @param at 末尾の地点
   * @returns なし
   */
  begin(at?: CellKey): void {
    if (!at) {
      this.resetGuide();
      return;
    }
    this.start = undefined;
    this.guide.hidden = true;
    this.origin = cell(at);
  }

  /**
   * スクロールや倍率変更後の末尾の地点と図面範囲を受け取る。
   * @param x 原点横
   * @param y 原点縦
   * @param step 分割セル幅
   * @param width 図面幅
   * @param height 図面高さ
   * @returns なし
   */
  layout(x: number, y: number, step: number, width: number, height: number): void {
    const p = this.origin;
    if (!p) {
      return;
    }
    this.start = { x: x + (p.x + 0.5) * step, y: y + (p.y + 0.5) * step };
    this.bounds = {
      left: Math.max(x, CANVAS_METRICS.rulerPx),
      top: Math.max(y, CANVAS_METRICS.rulerPx),
      right: x + width,
      bottom: y + height,
    };
    this.draw();
  }

  /**
   * 図面上のカーソルを追う。
   * @param event 移動位置
   * @returns なし
   */
  private move(event: PointerEvent): void {
    if (!this.origin) {
      return;
    }
    this.pointer = { x: event.offsetX, y: event.offsetY };
    this.draw();
  }

  /**
   * 図面外で仮線を隠す。
   * @param なし
   * @returns なし
   */
  private leave(): void {
    this.pointer = undefined;
    this.guide.hidden = true;
  }

  /**
   * 次の地点の入力待ちを終了する。
   * @param なし
   * @returns なし
   */
  private resetGuide(): void {
    this.origin = undefined;
    this.start = undefined;
    this.leave();
  }

  /**
   * 末尾のマーカーの縁からカーソルまでの直線を配置する。
   * @param なし
   * @returns なし
   */
  private draw(): void {
    const p = this.pointer;
    const a = this.start;
    const b = this.bounds;
    if (!p || !a || !b || p.x < b.left || p.y < b.top || p.x >= b.right || p.y >= b.bottom) {
      this.guide.hidden = true;
      return;
    }
    const dx = p.x - a.x;
    const dy = p.y - a.y;
    const r = CANVAS_METRICS.route.radiusPx;
    const length = Math.hypot(dx, dy) - r;
    this.guide.hidden = length <= 0;
    if (length <= 0) {
      return;
    }
    this.guide.style.width = length + 'px';
    this.guide.style.transform = `translate(${a.x}px,${a.y}px) rotate(${Math.atan2(dy, dx)}rad) translateX(${r}px)`;
  }

  /**
   * 短い探索では中央の表示を省く。
   * @param busy 探索中か
   * @returns なし
   */
  setBusy(busy: boolean): void {
    this.resetGuide();
    window.clearTimeout(this.timer);
    this.status.hidden = true;
    if (busy) {
      this.timer = window.setTimeout(
        /**
         * 待機表示を出す。
         * @param なし
         * @returns なし
         */
        () => {
          this.status.hidden = false;
        },
        150,
      );
    }
  }
}
