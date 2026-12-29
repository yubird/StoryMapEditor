/**
 * @file 生成したワールドをセル単位で描画し、移動・倍率変更と全体表示を扱う。
 * @see [ワールド地形生成](../../../../docs/specs/L5/editor.world-terrain.md)
 */
import { bindZoomInput, displayZoom, type WaNumberInput } from '../../../components/themed-input.ts';
import { labelZoomControls } from '../../../components/tool-icons.ts';
import { TERRAIN_SWATCHES } from './presets.ts';
import type { TerrainOutput } from './terrain.worker.ts';

/** 候補を入れ替えても寸法が同じなら注目位置を維持する。 */
export class TerrainPreview {
  private readonly stage: HTMLElement;
  private readonly surface: HTMLElement;
  private readonly legend: HTMLDetailsElement;
  private readonly zoom: WaNumberInput;
  private readonly observer: ResizeObserver;
  private canvas?: HTMLCanvasElement;
  private scale = 1;
  private whole = true;
  private drag?: { pointer: number; x: number; y: number; left: number; top: number };

  /**
   * 倍率欄・表示バーとスクロール領域を結ぶ。
   * @param root 専用画面
   * @returns プレビュー
   */
  constructor(root: HTMLElement) {
    this.stage = root.querySelector('.terrain-stage')!;
    this.surface = root.querySelector('.terrain-surface')!;
    this.legend = root.querySelector('.terrain-legend')!;
    this.zoom = root.querySelector('.zoom-value')!;
    labelZoomControls(root);
    bindZoomInput(
      this.zoom,
      /**
       * 入力した百分率から拡大率を求める。
       * @param ratio 倍率
       * @returns なし
       */
      ratio => {
        this.resize(ratio === null ? this.scale : ratio * 16);
      },
    );
    root.querySelector('[data-zoom-label="縮小"]')!.addEventListener(
      'click',
      /**
       * 表示を縮小する。
       * @param なし
       * @returns なし
       */
      () => this.resize(this.scale * 0.8),
    );
    root.querySelector('[data-zoom-label="拡大"]')!.addEventListener(
      'click',
      /**
       * 表示を拡大する。
       * @param なし
       * @returns なし
       */
      () => this.resize(this.scale * 1.25),
    );
    root.querySelector('.terrain-fit')!.addEventListener(
      'click',
      /**
       * 全体を表示する。
       * @param なし
       * @returns なし
       */
      () => this.resize(),
    );
    this.stage.addEventListener(
      'wheel',
      /**
       * 修飾キーとホイールで倍率を変える。
       * @param event ホイール操作
       * @returns なし
       */
      event => {
        if (event.ctrlKey || event.metaKey) {
          event.preventDefault();
          this.resize(this.scale * (event.deltaY < 0 ? 1.25 : 0.8));
        }
      },
      { passive: false },
    );
    this.stage.addEventListener(
      'pointerdown',
      /**
       * 移動開始時の表示位置を記録する。
       * @param event 押下
       * @returns なし
       */
      event => {
        if (event.defaultPrevented || this.drag || event.button > 1 || !this.canvas) {
          return;
        }
        this.drag = {
          pointer: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          left: this.stage.scrollLeft,
          top: this.stage.scrollTop,
        };
        this.stage.setPointerCapture(event.pointerId);
      },
    );
    this.stage.addEventListener(
      'pointermove',
      /**
       * ドラッグ中の位置に追従する。
       * @param event 移動
       * @returns なし
       */
      event => {
        const drag = this.drag;
        if (drag?.pointer === event.pointerId) {
          this.stage.scrollTo(drag.left + drag.x - event.clientX, drag.top + drag.y - event.clientY);
        }
      },
    );
    this.stage.addEventListener(
      'lostpointercapture',
      /**
       * 移動を終了する。
       * @param なし
       * @returns なし
       */
      () => {
        this.drag = undefined;
      },
    );
    this.observer = new ResizeObserver(
      /**
       * 画面寸法の変更時に全体表示を更新する。
       * @param なし
       * @returns なし
       */
      () => {
        if (this.whole) {
          this.resize();
        }
      },
    );
    this.observer.observe(this.stage);
  }

  /**
   * 描画できた画像だけを現在の候補と入れ替える。
   * @param output 1セル1画素の画像と使用した素材
   * @returns なし
   */
  show(output: TerrainOutput): void {
    const { image, used } = output;
    const labels = document.createDocumentFragment();
    for (const [i, item] of TERRAIN_SWATCHES.entries()) {
      if (!used[i]) {
        continue;
      }
      const row = document.createElement('li');
      const swatch = document.createElement('span');
      swatch.style.backgroundColor = item.color;
      row.append(swatch, item.name);
      labels.append(row);
    }
    const next = document.createElement('canvas');
    next.setAttribute('aria-label', '地形プレビュー');
    next.width = image.width;
    next.height = image.height;
    next.getContext('2d')!.putImageData(image, 0, 0);
    const fit = this.canvas?.width !== next.width || this.canvas.height !== next.height || this.whole;
    if (!fit && this.canvas) {
      next.style.cssText = this.canvas.style.cssText;
    }
    this.canvas?.remove();
    this.surface.prepend(next);
    this.legend.querySelector('ul')!.replaceChildren(labels);
    this.legend.hidden = false;
    this.canvas = next;
    if (fit) {
      this.resize();
    }
  }

  /**
   * 中心のセル位置を保って表示サイズを変える。
   * @param scale 1セルの幅、省略時は全体
   * @returns なし
   */
  private resize(scale?: number): void {
    const { canvas, stage } = this;
    if (!canvas) {
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const view = stage.getBoundingClientRect();
    const x = scale === undefined ? 0.5 : (view.left + stage.clientWidth / 2 - rect.left) / rect.width;
    const y = scale === undefined ? 0.5 : (view.top + stage.clientHeight / 2 - rect.top) / rect.height;
    this.whole = scale === undefined;
    this.scale =
      scale === undefined
        ? Math.max(
            0.01,
            Math.min(32, (stage.clientWidth - 48) / canvas.width, (stage.clientHeight - 48) / canvas.height),
          )
        : Math.max(0.05, Math.min(64, scale));
    canvas.style.width = canvas.width * this.scale + 'px';
    canvas.style.height = canvas.height * this.scale + 'px';
    displayZoom(this.zoom, this.scale / 16);
    const after = canvas.getBoundingClientRect();
    stage.scrollBy(
      after.left + x * after.width - view.left - stage.clientWidth / 2,
      after.top + y * after.height - view.top - stage.clientHeight / 2,
    );
  }

  /**
   * 寸法の監視を終了する。
   * @param なし
   * @returns なし
   */
  dispose(): void {
    this.observer.disconnect();
  }
}
