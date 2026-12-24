import { workerDrawing } from '../../models/tile-layer.ts';
import type { RasterJob, RasterResult } from './raster-protocol.ts';
interface Work {
  id: number;
  job: RasterJob;
  complete: (image?: ImageBitmap) => void;
}
const pending = new Map<object, Work>();
let worker: Worker | undefined;
let active: Work | undefined;
let disabled = false;
let serial = 0;
const idle: Array<() => void> = [];
/**
 * 表示キャッシュの完成時や同期描画への切り替え時に再描画を通知する。
 * @param kind 完成した描画ジョブの種類。同期描画に戻す場合は省略
 * @returns なし
 */
function redraw(kind?: RasterJob['kind']): void {
  window.dispatchEvent(new CustomEvent('render-cache-ready', { detail: { kind } }));
}
/**
 * 最新の待機画像を一つ生成する。入力の連続操作でジョブを積み上げない。
 * @param なし
 * @returns なし
 */
function pump(): void {
  if (!active && !pending.size) {
    for (const resolve of idle.splice(0)) {
      resolve();
    }
    return;
  }
  if (!worker || active) {
    return;
  }
  const key = [...pending.keys()].at(-1)!;
  active = pending.get(key)!;
  pending.delete(key);
  try {
    worker.postMessage({ id: active.id, job: active.job.kind === 'map' ? workerDrawing(active.job) : active.job });
  } catch {
    fail();
  }
}
/**
 * Worker障害時は同期描画へ戻し、待機状態を解消する。
 * @param なし
 * @returns なし
 */
function fail(): void {
  disabled = true;
  cancelRasterWork();
  redraw();
}
/**
 * 画面を離れたときに生成中・待機中の画像を破棄する。
 * @param なし
 * @returns なし
 */
export function cancelRasterWork(): void {
  worker?.terminate();
  worker = undefined;
  active?.complete();
  active = undefined;
  for (const work of pending.values()) {
    work.complete();
  }
  pending.clear();
  pump();
}
/**
 * 完成画像を所有者へ渡し、次の画像を生成する。
 * @param event 結果
 * @returns なし
 */
function received(event: MessageEvent<RasterResult>): void {
  const work = active;
  if (!work || event.data.id !== work.id) {
    event.data.image?.close();
    return;
  }
  if (event.data.error) {
    fail();
    return;
  }
  active = undefined;
  work.complete(event.data.image);
  redraw(work.job.kind);
  pump();
}
/**
 * 要求済みの画像が生成または破棄されるまで待つ。保存・検証用で入力処理は待たせない。
 * @param なし
 * @returns 待機完了
 */
export function rasterIdle(): Promise<void> {
  if (!active && !pending.size) {
    return Promise.resolve();
  }
  return new Promise(remember);
  /**
   * 完了通知を登録する。
   * @param resolve 待機完了
   * @returns なし
   */
  function remember(resolve: () => void): void {
    idle.push(resolve);
  }
}
/**
 * 画面用のキャッシュ画像を共通Workerへ依頼する。PNGや非対応環境は同期生成を使う。
 * @param ctx 描画先
 * @param owner 同じ要求をまとめるキー
 * @param job ブロック
 * @param complete 完成または失敗時
 * @returns 非同期生成を受け付けたか
 */
export function requestRaster(
  ctx: CanvasRenderingContext2D,
  owner: object,
  job: RasterJob,
  complete: (image?: ImageBitmap) => void,
): boolean {
  if (
    disabled ||
    ctx.canvas.id !== 'map-canvas' ||
    !ctx.canvas.isConnected ||
    typeof Worker === 'undefined' ||
    typeof OffscreenCanvas === 'undefined'
  ) {
    return false;
  }
  if (!worker) {
    try {
      worker = new Worker(new URL('./raster.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = received;
      worker.onerror = fail;
    } catch {
      disabled = true;
      return false;
    }
  }
  const previous = pending.get(owner);
  previous?.complete();
  pending.delete(owner);
  pending.set(owner, { id: ++serial, job, complete });
  if (pending.size > 128) {
    const first = pending.keys().next().value!;
    const dropped = pending.get(first)!;
    pending.delete(first);
    dropped.complete();
  }
  pump();
  return true;
}
