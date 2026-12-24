import type { PackageStore } from './package-store.ts';
import type { ValidationRequest, ValidationResult } from './package-validation.worker.ts';

export type ValidationState = { status: 'checking' } | { status: 'ready' } | { status: 'error'; error: string };

/** 保存元ごとの検証結果だけを保持し、差し替え時はWorkerを破棄する。 */
export class PackageValidation {
  private worker: Worker | null = null;
  private states = new Map<string, ValidationState>();
  /**
   * 対象施設を登録し、未検証ならWorkerを開始する。
   * @param store 固定済み保存元
   * @param changed 結果更新時の通知
   * @param verified 検証済みの間取りID
   * @returns なし
   */
  constructor(store: PackageStore, changed: () => void, verified?: ReadonlySet<string>) {
    const facilities = (store.region as { drawingData: { facilities: { id: string; floorplanId?: string }[] } })
      .drawingData.facilities;
    const targets: ValidationRequest['facilities'] = [];
    for (const facility of facilities) {
      if (facility.floorplanId) {
        if (verified?.has(facility.floorplanId)) {
          this.states.set(facility.floorplanId, { status: 'ready' });
        } else {
          targets.push({ id: facility.id, floorplanId: facility.floorplanId });
          this.states.set(facility.floorplanId, { status: 'checking' });
        }
      }
    }
    if (!targets.length) {
      return;
    }
    try {
      const worker = new Worker(new URL('./package-validation.worker.ts', import.meta.url), { type: 'module' });
      this.worker = worker;
      worker.onmessage =
        /**
         * 一施設の検証結果を反映する。
         * @param event 検証結果
         * @returns なし
         */
        (event: MessageEvent<ValidationResult>) => {
          if (this.worker !== worker || !this.states.has(event.data.id)) {
            return;
          }
          this.states.set(
            event.data.id,
            event.data.error === undefined ? { status: 'ready' } : { status: 'error', error: event.data.error },
          );
          changed();
          if (
            ![...this.states.values()].some(
              /**
               * 未完了を調べる。
               * @param state 検証状態
               * @returns 未完了か
               */
              state => state.status === 'checking',
            )
          ) {
            worker.terminate();
            this.worker = null;
          }
        };
      worker.onerror =
        /**
         * Worker自体の障害を全未完了施設へ反映する。
         * @param event 障害
         * @returns なし
         */
        (event: ErrorEvent) => {
          if (this.worker !== worker) {
            return;
          }
          event.preventDefault();
          for (const [id, state] of this.states) {
            if (state.status === 'checking') {
              this.states.set(id, {
                status: 'error',
                error: '間取りの検証処理が停止しました。ファイルを開き直してください。',
              });
            }
          }
          worker.terminate();
          this.worker = null;
          changed();
        };
      worker.postMessage({ ...store.validationSource(), facilities: targets } satisfies ValidationRequest);
    } catch {
      this.worker?.terminate();
      this.worker = null;
      for (const [id, state] of this.states) {
        if (state.status === 'checking') {
          this.states.set(id, { status: 'error', error: '間取りの検証処理を開始できませんでした。' });
        }
      }
      queueMicrotask(changed);
    }
  }
  /**
   * 間取りの検証状態を返す。
   * @param id 間取りID
   * @returns 状態
   */
  state(id: string): ValidationState {
    return this.states.get(id) ?? { status: 'error', error: '検証対象の間取りがありません。' };
  }
  /**
   * 同じ保存元を再び使うときに引き継げる検証済みIDを返す。
   * @param なし
   * @returns 検証済み間取りIDの集合
   */
  verifiedIds(): ReadonlySet<string> {
    const ids = new Set<string>();
    for (const [id, state] of this.states) {
      if (state.status === 'ready') {
        ids.add(id);
      }
    }
    return ids;
  }
  /**
   * 不要になったWorkerと結果を解放する。
   * @param なし
   * @returns なし
   */
  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.states.clear();
  }
}
