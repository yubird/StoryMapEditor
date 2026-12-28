/**
 * @file 作品の操作差分と保存位置を管理し、履歴の変更を順に同期する。
 * @see [作品の編集差分と履歴](../../../docs/specs/L3/model.work-history.md)
 */
import type { DraftPlacement, DraftTarget } from '../draft-images/model.ts';
import type { PaletteReferenceChange } from '../palette/history-references.ts';
import { amendPosition, difference, type Delta } from './history.ts';
import type { Floorplan } from '../floorplan/model.ts';

export type HistoryDirection = 'undo' | 'redo';
export type TravelReference = {
  regionId: string;
  routeId: string;
  modeId: string;
  rail?: { index: number; route: import('../routing/rail-persistence.ts').SavedRailRoute };
};
export type WorkPosition =
  | { kind: 'world'; palette?: true; travelReferences?: TravelReference[] }
  | { kind: 'presets' }
  | { kind: 'draft'; diagram: DraftTarget }
  | { kind: 'region'; regionId: string; palette?: true; floor?: { facilityId: string; level: Floorplan['level'] } };
export type WorkEdit = {
  position: WorkPosition;
  delta: Delta;
  paletteReferences?: PaletteReferenceChange[];
  revision: number;
  bytes: number;
};

const MAX_HISTORY = 40;
const MAX_HISTORY_BYTES = 16 * 1024 * 1024;
const encoder = new TextEncoder();

/** 作品内の編集順と、明示保存した履歴位置を管理する。 */
export class WorkHistory {
  private edits: WorkEdit[] = [];
  private cursor = 0;
  private revision = 0;
  /** 保存だけでは進めない作品内の編集通番。 */
  editSequence = 0;
  private bytes = 0;
  private baseRevision = 0;
  private saved: number | undefined;
  private otherChanges = false;
  private version = 0;
  private syncedVersion = 0;
  private pending?: Promise<void>;
  private timer?: ReturnType<typeof setTimeout>;
  private disposed = false;
  private readonly write?: (content: string) => Promise<void>;
  private readonly maxBytes: number;
  private readonly onDiscard?: () => void;

  /**
   * ファイルを読み込んだ場合は開始位置を保存済みとする。
   * @param saved 保存済み作品か
   * @param write 一時領域の書き込み口
   * @param maxBytes 保持する差分の目安容量
   * @param onDiscard 履歴を捨てた後の整理処理
   * @returns なし
   */
  constructor(
    saved: boolean,
    write?: (content: string) => Promise<void>,
    maxBytes = MAX_HISTORY_BYTES,
    onDiscard?: () => void,
  ) {
    this.write = write;
    this.maxBytes = maxBytes;
    this.onDiscard = onDiscard;
    if (saved) {
      this.saved = 0;
    }
  }

  /**
   * 一操作の差分を記録し、Redo側を破棄する。
   * @param position 編集位置
   * @param before 編集前
   * @param after 編集後
   * @param paletteReferences 他の図面も含む色参照差分
   * @returns 履歴を追加したか
   */
  record(
    position: WorkPosition,
    before: unknown,
    after: unknown,
    paletteReferences?: PaletteReferenceChange[],
  ): boolean {
    // 下書きの参照先は履歴外の再指定・削除でも更新するため、図面1件を両側に保持する。
    const change = difference(before, after);
    if (!change) {
      return false;
    }
    const delta = position.kind === 'draft' ? structuredClone({ before, after }) : change;
    const future = this.edits.splice(this.cursor);
    for (const discarded of future) {
      this.bytes -= discarded.bytes;
    }
    const bytes = encoder.encode(JSON.stringify({ position, delta, paletteReferences })).byteLength;
    this.edits.push({ position, delta, paletteReferences, revision: ++this.revision, bytes });
    this.bytes += bytes;
    this.cursor = this.edits.length;
    const trimmed = this.trim();
    this.editSequence++;
    this.changed();
    if (trimmed || future.length) {
      this.onDiscard?.();
    }
    return true;
  }

  /**
   * 再指定・削除後に古い画像への参照を復元しない。
   * @param id 旧ID
   * @param replacement 再指定先。削除時は省略
   * @returns なし
   */
  replaceDraftId(id: string, replacement?: string): void {
    for (let i = this.edits.length - 1; i >= 0; i--) {
      const edit = this.edits[i];
      const delta = edit.delta;
      if (edit.position.kind !== 'draft' || !('before' in delta)) {
        continue;
      }
      for (const side of ['before', 'after'] as const) {
        const placement = delta[side] as DraftPlacement | undefined;
        if (placement?.imageId !== id) {
          continue;
        }
        if (replacement) {
          placement.imageId = replacement;
        } else {
          delta[side] = undefined;
        }
      }
      if (!delta.before && !delta.after) {
        this.edits.splice(i, 1);
        this.bytes -= edit.bytes;
        if (i < this.cursor) {
          this.cursor--;
        }
      }
    }
    this.markOtherChange();
  }

  /**
   * 件数と差分容量の上限を適用する。
   * @param なし
   * @returns 古い履歴を外したか
   */
  private trim(): boolean {
    let trimmed = false;
    while (
      this.edits.length > 1 &&
      this.cursor > 0 &&
      (this.edits.length > MAX_HISTORY || this.bytes > this.maxBytes)
    ) {
      const oldest = this.edits.shift()!;
      trimmed = true;
      this.cursor--;
      this.baseRevision = oldest.revision;
      this.bytes -= oldest.bytes;
    }
    return trimmed;
  }

  /** 建具プリセットの確定は間取りの状態を変えないため、範囲算出では図面の履歴位置だけを使う。 */
  readonly regionHistory = { peek: this.peekRegion.bind(this), amend: this.amend.bind(this) };

  /**
   * 共有プリセットの変更を挟んだ前後の図面編集を得る。
   * @param direction 復元方向
   * @returns 隣接する図面編集
   */
  private peekRegion(direction: HistoryDirection): WorkEdit | undefined {
    const step = direction === 'undo' ? -1 : 1;
    let index = this.cursor + (step < 0 ? -1 : 0);
    while (this.edits[index]?.position.kind === 'presets' || this.edits[index]?.position.kind === 'draft') {
      index += step;
    }
    const edit = this.edits[index];
    return edit?.position.kind === 'region' ? edit : undefined;
  }

  /**
   * 算出結果を既存の履歴位置へ反映し、編集通番・保存位置・Redoを維持する。
   * @param current 現在の地域
   * @param next 算出済みの地域
   * @returns なし
   */
  amend(current: unknown, next: unknown): void {
    const previous = this.peekRegion('undo');
    const following = this.peekRegion('redo');
    amendPosition(current, next, previous, following);
    for (const edit of [previous, following]) {
      if (!edit) {
        continue;
      }
      const { position, delta, paletteReferences } = edit;
      const bytes = encoder.encode(JSON.stringify({ position, delta, paletteReferences })).byteLength;
      this.bytes += bytes - edit.bytes;
      edit.bytes = bytes;
    }
    if (this.trim()) {
      this.onDiscard?.();
    }
    this.changed();
  }

  /**
   * 適用前に対象を取得する。
   * @param direction 操作方向
   * @returns 対象の編集
   */
  peek(direction: HistoryDirection): WorkEdit | undefined {
    return this.edits[this.cursor - (direction === 'undo' ? 1 : 0)];
  }

  /**
   * Undo・Redoのどちらからも参照されなくなった保存元IDを得る。
   * @param candidates 整理対象のID
   * @returns 解放できるID
   */
  unreferenced(candidates: Set<string>): Set<string> {
    if (!candidates.size) {
      return candidates;
    }
    /**
     * 差分で使用されているIDを整理対象から除く。
     * @param value 履歴の値
     * @returns なし
     */
    function visit(value: unknown): void {
      if (typeof value === 'string') {
        candidates.delete(value);
      } else if (value && typeof value === 'object') {
        for (const [key, item] of Object.entries(value)) {
          candidates.delete(key);
          visit(item);
        }
      }
    }
    for (const edit of this.edits) {
      visit(edit.position);
      visit(edit.delta);
      visit(edit.paletteReferences);
      if (!candidates.size) {
        break;
      }
    }
    return candidates;
  }

  /**
   * 適用に成功した履歴位置へ移す。
   * @param direction 操作方向
   * @returns なし
   */
  move(direction: HistoryDirection): void {
    if (!this.peek(direction)) {
      return;
    }
    this.editSequence++;
    this.cursor += direction === 'undo' ? -1 : 1;
    this.changed();
  }

  /**
   * 現在の履歴位置を保存済みとする。
   * @param なし
   * @returns なし
   */
  markSaved(): void {
    this.saved = this.currentRevision();
    this.otherChanges = false;
    this.changed();
  }

  /**
   * コメントの並べ替えなど履歴外の変更を記録する。
   * @param なし
   * @returns なし
   */
  markOtherChange(): void {
    this.editSequence++;
    this.otherChanges = true;
    this.changed();
  }

  /**
   * 保存時点から編集が変わったか確認する。
   * @param なし
   * @returns 変更があればtrue
   */
  unsaved(): boolean {
    return this.otherChanges || this.saved !== this.currentRevision();
  }

  /**
   * 連続操作の書き込みを集約し、区切りでは呼び出し元から確定を待てるようにする。
   * @param なし
   * @returns なし
   */
  private changed(): void {
    this.version++;
    if (!this.write || this.timer || this.disposed) {
      return;
    }
    this.timer = setTimeout(this.syncInBackground.bind(this), 150);
  }

  /**
   * 操作が止まった時点の履歴を退避する。
   * @param なし
   * @returns なし
   */
  private syncInBackground(): void {
    this.timer = undefined;
    void this.sync().catch(
      /**
       * 境界での再試行まで同期の失敗を記録する。
       * @param error 書き込みエラー
       * @returns なし
       */
      error => console.error('履歴の退避に失敗しました。', error),
    );
  }

  /**
   * 進行中の同期を待ち、最新の確定履歴まで一時領域へ反映する。
   * @param なし
   * @returns 完了
   */
  async sync(): Promise<void> {
    if (!this.write || this.disposed) {
      return;
    }
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
    while (!this.disposed && this.syncedVersion !== this.version) {
      if (this.pending) {
        await this.pending;
        continue;
      }
      const version = this.version;
      const content = JSON.stringify({
        cursor: this.cursor,
        edits: this.edits,
        revision: this.revision,
        baseRevision: this.baseRevision,
        savedRevision: this.saved ?? null,
        otherChanges: this.otherChanges,
      });
      const pending = this.write(content);
      this.pending = pending;
      try {
        await pending;
        this.syncedVersion = version;
      } finally {
        this.pending = undefined;
      }
    }
  }

  /**
   * 遅延書き込みを停止し、作業領域を消す前に進行中の要求を待つ。
   * @param なし
   * @returns 完了
   */
  async dispose(): Promise<void> {
    this.disposed = true;
    if (this.timer) {
      clearTimeout(this.timer);
    }
    await this.pending?.catch(
      /**
       * 破棄するセッションの失敗済み要求を終了する。
       * @param なし
       * @returns なし
       */
      () => undefined,
    );
  }

  /**
   * 現在の履歴位置を識別する。
   * @param なし
   * @returns リビジョン番号
   */
  private currentRevision(): number {
    return this.edits[this.cursor - 1]?.revision ?? this.baseRevision;
  }
}
