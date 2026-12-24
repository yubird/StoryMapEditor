import type { ImageFilterState } from './object-visibility.ts';
import { runQuery } from './worker-query.ts';
import type { ImageView, PixelRect } from './image-frame.ts';
import type { Diagram } from './places.ts';
import type { RenderJob, RenderLayers } from './render.ts';
import type { Bounds, Cell } from '../../models/map.ts';

export interface LegendArgs {
  renderId?: string;
  point?: Cell;
  rect?: PixelRect;
  area?: Bounds;
  id?: string;
  offset?: number;
  limit?: number;
}
export interface RenderResult {
  png: ArrayBuffer;
  hiddenLayers: string[];
}
export interface ImageRecord extends ImageView {
  diagram: Diagram;
  baseLayers: RenderLayers;
  layers: RenderLayers;
  filterState?: ImageFilterState;
  queriedAt: string;
  revision: number;
}

const MAX_IMAGES = 8;
const LIFETIME_MINUTES = 5;
const LIFETIME_MS = LIFETIME_MINUTES * 60 * 1000;

/** 作品ごとに、元画像の参照先と描画条件だけを保持する。 */
export class RenderCache {
  private readonly lifetime = new AbortController();
  // 期限後は直近8件のIDだけを残し、未知のIDと区別する。
  private readonly entries = new Map<
    string,
    { record: ImageRecord; expires: number; timer: ReturnType<typeof setTimeout> } | undefined
  >();

  /**
   * 期限タイマーと描画条件を解放し、生成順を保つ。
   * @param id 描画ID
   * @returns なし
   */
  private expire(id: string): void {
    const entry = this.entries.get(id);
    if (entry) {
      clearTimeout(entry.timer);
      this.entries.set(id, undefined);
    }
  }

  /**
   * 作品を閉じたときに照会を取り消して全図面を解放する。
   * @param なし
   * @returns なし
   */
  dispose(): void {
    this.lifetime.abort();
    for (const id of this.entries.keys()) {
      this.expire(id);
    }
    this.entries.clear();
  }

  /**
   * 描画に成功した順に履歴を残す。
   * @param job 図面と範囲
   * @param record 保持する条件
   * @param signal 要求の寿命
   * @returns 描画IDと画像
   */
  async render(job: RenderJob, record: ImageRecord, signal: AbortSignal) {
    signal.throwIfAborted();
    if (this.lifetime.signal.aborted) {
      throw new Error('作品が変わりました。');
    }
    const active = AbortSignal.any([signal, this.lifetime.signal]);
    const worker = new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' });
    const { png, hiddenLayers } = await runQuery<RenderResult>(worker, { job }, active);
    active.throwIfAborted();
    if (this.entries.size >= MAX_IMAGES) {
      const oldest = this.entries.keys().next().value!;
      this.expire(oldest);
      this.entries.delete(oldest);
    }
    const renderId = crypto.randomUUID();
    this.entries.set(renderId, {
      record,
      expires: Date.now() + LIFETIME_MS,
      timer: setTimeout(this.expire.bind(this, renderId), LIFETIME_MS),
    });
    return { renderId, png, hiddenLayers };
  }

  /**
   * 有効な画像の条件を取得する。
   * @param renderId 画像ID
   * @returns 描画条件
   */
  lookup(renderId: string): ImageRecord {
    const entry = this.entries.get(renderId);
    if (!entry || Date.now() >= entry.expires) {
      const retry = 'renderIdを省いてrender_mapで画像を再取得し、新しいrenderIdを指定してください。';
      if (!this.entries.has(renderId)) {
        throw new Error(
          `[RENDER_ID_INVALID] この作品の履歴にrenderIdがありません。直近${MAX_IMAGES}件、生成から各${LIFETIME_MINUTES}分まで有効です。${retry}`,
        );
      }
      this.expire(renderId);
      throw new Error(
        `[RENDER_ID_EXPIRED] 画像の生成から${LIFETIME_MINUTES}分が経過し、renderIdの有効期限が切れました。${retry}`,
      );
    }
    return entry.record;
  }
}
