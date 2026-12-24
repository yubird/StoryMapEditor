import { workerDrawing } from '../../models/tile-layer.ts';
import type { MapDocument } from '../../models/map.ts';
import { restore, type HistoryEntry } from '../history/history.ts';
import { allFloors, floorAt, floorNumber } from './floors.ts';
import { reviewEditedBuildings } from './buildings.ts';
import { structureInventory, type RangeRequest, type RangeResult, type StructureInventory } from './building-ranges.ts';
import type { Floorplan } from './model.ts';

export interface RangeHistory {
  peek(direction: 'undo' | 'redo'): HistoryEntry | undefined;
  amend(current: MapDocument, next: MapDocument): void;
}

interface Pending {
  id: string;
  origins: Map<string, StructureInventory>;
  /** 建具の修正待ちを残したまま、配置に使える範囲だけ反映したか。 */
  placementReady?: boolean;
}

interface Transition {
  before?: Pending;
  after?: Pending;
}
interface Job {
  result: Promise<RangeResult>;
  worker: Worker;
  users: number;
  done: boolean;
}

/** 変更を記録した履歴位置と、遅延算出する建物の範囲を対応させる。 */
export class BuildingUpdates {
  private readonly transitions = new WeakMap<HistoryEntry, Transition>();
  private readonly jobs = new WeakMap<Pending, Job>();

  /**
   * 現在の履歴位置で未算出の棟を調べる。
   * @param history 使用中の履歴
   * @returns 未算出の状態
   */
  pending(history: RangeHistory): Pending | undefined {
    const previous = history.peek('undo');
    const following = history.peek('redo');
    return previous ? this.transitions.get(previous)?.after : following && this.transitions.get(following)?.before;
  }

  /**
   * 編集直前から存在する構造を初回だけ保持する。
   * @param history 履歴
   * @param before 編集前
   * @param after 編集後
   * @returns 記録する遷移
   */
  review(history: RangeHistory, before: MapDocument, after: MapDocument): Transition {
    const prior = this.pending(history);
    const affected = new Set<string>();
    reviewEditedBuildings(before, after, affected, prior?.origins);
    if (!affected.size && !prior) {
      return {};
    }
    for (const facility of after.facilities) {
      const root = facility.floorplan;
      if (!root?.buildings?.length) {
        continue;
      }
      const old = before.facilities.find(
        /**
         * 元の施設を探す。
         * @param item 施設
         * @returns 対象か
         */
        item => item.id === facility.id,
      )?.floorplan;
      if (!old) {
        continue;
      }
      const base = prior?.id === root.id ? prior : undefined;
      const origins = new Map<string, StructureInventory>();
      let inventory: StructureInventory | undefined;
      // 同伴する天井灯の高さや、配列の添字を使う差分も編集時点に固定する。
      let touched = root.cols !== old.cols || root.rows !== old.rows || root.buildings.length !== old.buildings?.length;
      if (base && !touched) {
        for (const floor of allFloors(root)) {
          const previous = floorAt(old, floorNumber(floor));
          if (
            JSON.stringify(floor.lights) !== JSON.stringify(previous?.lights) ||
            JSON.stringify(floor.fixtures) !== JSON.stringify(previous?.fixtures)
          ) {
            touched = true;
          }
        }
      }
      for (const building of root.buildings) {
        if (!building.needsReview) {
          continue;
        }
        const original = base?.origins.get(building.id);
        if (affected.has(building.id)) {
          touched = true;
          origins.set(building.id, original ?? (inventory ??= structureInventory(old)));
        } else if (original) {
          origins.set(building.id, original);
        }
      }
      if (!origins.size) {
        continue;
      }
      if (!touched && base?.origins.size === origins.size) {
        return { before: prior, after: base };
      }
      return { before: prior, after: { id: root.id, origins, placementReady: base?.placementReady && !affected.size } };
    }
    return { before: prior };
  }

  /**
   * 記録済みの差分に、保存対象外の算出状態を関連付ける。
   * @param history 履歴
   * @param change 編集した位置の前後
   * @returns なし
   */
  recorded(history: RangeHistory, change: Transition): void {
    const edit = history.peek('undo');
    if (edit && (change.before || change.after)) {
      this.transitions.set(edit, change);
    }
  }

  /**
   * 同じ編集時点の要求を一つのWorkerで処理する。
   * @param pending 未計算分
   * @param root 間取り
   * @returns 共用する計算
   */
  private start(pending: Pending, root: Floorplan): Job {
    const worker = new Worker(new URL('./building-ranges.worker.ts', import.meta.url), { type: 'module' });
    const result = new Promise<RangeResult>(
      /**
       * 受信結果を呼出元に渡す。
       * @param resolve 正常終了
       * @param reject 失敗
       * @returns なし
       */
      (resolve, reject) => {
        /**
         * 読み込みや処理に失敗した判定を中断する。
         * @param なし
         * @returns なし
         */
        function fail(): void {
          reject(new Error('建物の範囲を確認できませんでした。'));
        }
        worker.addEventListener('error', fail);
        worker.addEventListener('messageerror', fail);
        worker.onmessage =
          /**
           * 判定差分を渡す。
           * @param event 差分
           * @returns なし
           */
          (event: MessageEvent<RangeResult>) => resolve(event.data);
        worker.postMessage(workerDrawing({ root, origins: pending.origins } satisfies RangeRequest));
      },
    );
    const job = { worker, result, users: 0, done: false };
    this.jobs.set(pending, job);
    /**
     * 終了時にWorkerを解放する。
     * @param なし
     * @returns なし
     */
    function finish(): void {
      job.done = true;
      worker.terminate();
    }
    void result.then(
      finish,
      /**
       * 失敗した計算だけを再試行可能にする。
       * @param なし
       * @returns なし
       */
      () => {
        finish();
        if (this.jobs.get(pending) === job) {
          this.jobs.delete(pending);
        }
      },
    );
    return job;
  }

  /**
   * 参照には建具の修正を必要としない差分だけを使う。
   * @param history 編集履歴
   * @param root 間取り
   * @param signal 取消通知
   * @returns 参照可能な間取り
   */
  async preview(history: RangeHistory, root: Floorplan, signal?: AbortSignal): Promise<Floorplan> {
    const { delta } = await this.resolve(history, root, signal);
    return delta ? (restore(root, delta, 'after') as Floorplan) : root;
  }

  /**
   * 最後の利用者が取り消したときだけ処理を停止する。
   * @param history 現在の履歴
   * @param root 読み取る間取り
   * @param signal 参照の寿命
   * @returns 算出した差分
   */
  private async resolve(history: RangeHistory, root: Floorplan, signal?: AbortSignal): Promise<RangeResult> {
    const pending = this.pending(history);
    if (!pending || pending.id !== root.id) {
      return {};
    }
    signal?.throwIfAborted();
    const position = history.peek('undo');
    const future = history.peek('redo');
    const job = this.jobs.get(pending) ?? this.start(pending, root);
    job.users++;
    let abort: (() => void) | undefined;
    try {
      const result = signal
        ? await Promise.race([
            job.result,
            new Promise<never>(
              /**
               * 個別の照会の中止を受け取る。
               * @param _resolve 未使用
               * @param reject 中断処理
               * @returns なし
               */
              (_resolve, reject) => {
                abort =
                  /**
                   * 中止理由を渡す。
                   * @param なし
                   * @returns なし
                   */
                  () => reject(signal.reason);
                signal.addEventListener('abort', abort, { once: true });
              },
            ),
          ])
        : await job.result;
      if (position !== history.peek('undo') || future !== history.peek('redo')) {
        throw new Error('間取りが変更されました。');
      }
      return result;
    } finally {
      if (abort) {
        signal?.removeEventListener('abort', abort);
      }
      if (--job.users === 0 && !job.done) {
        this.jobs.delete(pending);
        job.worker.terminate();
      }
    }
  }

  /**
   * 保存・表示が成功した時だけ現在の編集位置に算出結果を適用する。
   * @param history 現在の履歴
   * @param doc 編集中の文書
   * @param signal 表示要求の寿命
   * @returns 下書きと確定処理
   */
  async prepare(history: RangeHistory, doc: MapDocument, signal?: AbortSignal) {
    const pending = this.pending(history);
    const facility =
      pending &&
      doc.facilities.find(
        /**
         * 対象の間取りを取得する。
         * @param item 施設
         * @returns 計算対象か
         */
        item => item.floorplan?.id === pending.id,
      );
    const root = facility?.floorplan;
    if (!pending || !root || !facility) {
      return { document: doc };
    }
    const previous = history.peek('undo');
    const following = history.peek('redo');
    const { delta, repair } = await this.resolve(history, root, signal);
    const next = delta ? (restore(root, delta, 'after') as Floorplan) : root;
    const draft = repair ? (restore(next, repair, 'after') as Floorplan) : undefined;
    const document =
      next === root
        ? doc
        : {
            ...doc,
            facilities: doc.facilities.map(
              /**
               * 対象間取りのみ下書きに差し替える。
               * @param item 施設
               * @returns 書き出す施設
               */
              item => (item === facility ? { ...item, floorplan: next } : item),
            ),
          };
    /**
     * 書き出し失敗時や、別の編集に移った後には適用しない。
     * @param なし
     * @returns なし
     */
    const apply = (): void => {
      if (
        signal?.aborted ||
        this.pending(history) !== pending ||
        facility.floorplan !== root ||
        previous !== history.peek('undo') ||
        following !== history.peek('redo')
      ) {
        return;
      }
      if (document !== doc) {
        history.amend(doc, document);
        facility.floorplan = next;
      }
      // 設置時は安全な差分だけを反映する。修正待ちの棟は建物選択・保存時の確認対象に残す。
      const remaining = repair ? { ...pending, placementReady: true } : undefined;
      if (previous) {
        this.transitions.set(previous, { before: this.transitions.get(previous)?.before, after: remaining });
      }
      if (following) {
        this.transitions.set(following, { before: remaining, after: this.transitions.get(following)?.after });
      }
    };
    return { document, apply, draft };
  }
}
