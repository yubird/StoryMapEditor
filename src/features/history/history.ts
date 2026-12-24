import { cloneDrawing, tileLayer } from '../../models/tile-layer.ts';
import type { MapDocument } from '../../models/map.ts';

type Value = unknown;
export type Delta = { before: Value; after: Value } | { children: Record<string, Delta> };
/**
 * 値の変更箇所だけ保存する。配列の長さ変更は一括交換する。
 * @param before 編集前
 * @param after 編集後
 * @returns 差分、同じなら未定義
 */
export function difference(before: Value, after: Value): Delta | undefined {
  if (Object.is(before, after)) {
    return undefined;
  }
  const a = tileLayer(before);
  const b = tileLayer(after);
  if (a && b) {
    const left = a.data;
    const right = b.data;
    const aligned =
      left.tiles.length === right.tiles.length &&
      left.tiles.every(
        /**
         * 矩形の対応を照合する。
         * @param t 変更前
         * @param i 位置
         * @returns 一致するか
         */
        (t, i) => {
          const u = right.tiles[i];
          return t.x === u.x && t.y === u.y && t.width === u.width && t.height === u.height;
        },
      );
    if (aligned && left.palette && right.palette) {
      const children: Record<string, Delta> = {};
      let changed = false;
      for (let i = 0; i < left.tiles.length; i++) {
        const t = left.tiles[i];
        const u = right.tiles[i];
        for (let j = 0; j < t.pixels.length; j++) {
          const old = left.palette[t.pixels[j]];
          const next = right.palette[u.pixels[j]];
          if (old === next) {
            continue;
          }
          changed = true;
          children[t.x + (j % t.width) + ',' + (t.y + Math.floor(j / t.width))] = {
            before: old ?? undefined,
            after: next ?? undefined,
          };
        }
      }
      return changed ? { children } : undefined;
    }
    if (
      aligned &&
      left.order &&
      left.order.length === right.order?.length &&
      left.order.every(
        /**
         * マスクの列挙順も照合する。
         * @param offset 位置
         * @param i 順序
         * @returns 同じ位置か
         */
        (offset, i) => offset === right.order![i],
      )
    ) {
      return;
    }
    if (left.palette && right.palette) {
      const children: Record<string, Delta> = {};
      a.visit(
        /**
         * 変更と削除を記録する。
         * @param x 列
         * @param y 行
         * @param id 変更前素材
         * @returns なし
         */
        (x, y, id) => {
          const next = b.get(x, y);
          if (id !== next) {
            children[x + ',' + y] = { before: id, after: next };
          }
        },
      );
      b.visit(
        /**
         * 新規画素を記録する。
         * @param x 列
         * @param y 行
         * @param id 変更後素材
         * @returns なし
         */
        (x, y, id) => {
          if (!a.get(x, y)) {
            children[x + ',' + y] = { before: undefined, after: id };
          }
        },
      );
      return Object.keys(children).length ? { children } : undefined;
    }
  }
  if (Array.isArray(before) && Array.isArray(after) && (a || b)) {
    if (
      before.length === after.length &&
      before.every(
        /**
         * マスクの並びを照合する。
         * @param key 座標
         * @param i 位置
         * @returns 一致するか
         */
        (key, i) => key === after[i],
      )
    ) {
      return;
    }
    return { before: cloneDrawing(before), after: cloneDrawing(after) };
  }
  if (
    before &&
    after &&
    typeof before === 'object' &&
    typeof after === 'object' &&
    Array.isArray(before) === Array.isArray(after) &&
    (!Array.isArray(before) || before.length === (after as unknown[]).length)
  ) {
    const left = before as Record<string, Value>;
    const right = after as Record<string, Value>;
    const children: Record<string, Delta> = {};
    for (const name in left) {
      const change = difference(left[name], right[name]);
      if (change) {
        children[name] = change;
      }
    }
    for (const name in right) {
      if (!Object.hasOwn(left, name)) {
        children[name] = { before: undefined, after: cloneDrawing(right[name]) };
      }
    }
    return Object.keys(children).length ? { children } : undefined;
  }
  return { before: cloneDrawing(before), after: cloneDrawing(after) };
}
/**
 * 変更がある枝だけ複製して履歴を適用する。
 * @param value 現在値
 * @param delta 差分
 * @param side 復元側
 * @returns 復元値
 */
export function restore(value: Value, delta: Delta, side: 'before' | 'after'): Value {
  if (!('children' in delta)) {
    return cloneDrawing(delta[side]);
  }
  const numeric = tileLayer(value);
  const result = numeric?.data.palette
    ? cloneDrawing(value)
    : Array.isArray(value)
      ? value.slice()
      : { ...(value as object) };
  const target = result as Record<string, Value>;
  for (const [name, change] of Object.entries(delta.children)) {
    const next = restore(target[name], change, side);
    if (next === undefined) {
      delete target[name];
    } else {
      target[name] = next;
    }
  }
  tileLayer(result)?.prune();
  return result;
}

export interface HistoryEntry {
  delta: Delta;
}

/**
 * 派生値を反映した位置を挟む差分だけを更新し、前後の編集結果を維持する。
 * @param current 自動反映前
 * @param next 自動反映後
 * @param previous 直前の編集
 * @param following やり直し対象
 * @returns なし
 */
export function amendPosition(
  current: unknown,
  next: unknown,
  previous?: HistoryEntry,
  following?: HistoryEntry,
): void {
  const left = previous && restore(current, previous.delta, 'before');
  const right = following && restore(current, following.delta, 'after');
  if (previous) {
    previous.delta = difference(left, next) ?? { children: {} };
  }
  if (following) {
    following.delta = difference(next, right) ?? { children: {} };
  }
}

export class History<T = MapDocument> {
  private past: HistoryEntry[] = [];
  private future: HistoryEntry[] = [];
  /**
   * 現在位置に隣接する編集を取得する。
   * @param direction 復元方向
   * @returns 対象の編集
   */
  peek(direction: 'undo' | 'redo'): HistoryEntry | undefined {
    return (direction === 'undo' ? this.past : this.future).at(-1);
  }
  /**
   * 編集を追加せず現在位置の派生値を確定する。
   * @param current 反映前
   * @param next 反映後
   * @returns なし
   */
  amend(current: T, next: T): void {
    amendPosition(current, next, this.peek('undo'), this.peek('redo'));
  }

  /**
   * 編集前後の差分を履歴に積む。
   * @param before 編集前文書
   * @param after 編集後文書
   * @returns 変更を記録したか
   */
  record(before: T, after: T): boolean {
    const delta = difference(before, after);
    if (!delta) {
      return false;
    }
    this.past.push({ delta });
    if (this.past.length > 40) {
      this.past.shift();
    }
    this.future = [];
    return true;
  }
  /**
   * 一つ前の状態へ戻す。
   * @param doc 現在文書
   * @returns 復元文書
   */
  undo(doc: T): T {
    const previous = this.past.pop();
    if (!previous) {
      return doc;
    }
    this.future.push(previous);
    return restore(doc, previous.delta, 'before') as T;
  }
  /**
   * 取り消した編集を戻す。
   * @param doc 現在文書
   * @returns 復元文書
   */
  redo(doc: T): T {
    const next = this.future.pop();
    if (!next) {
      return doc;
    }
    this.past.push(next);
    return restore(doc, next.delta, 'after') as T;
  }
  /**
   * 履歴を初期化する。
   * @param なし
   * @returns なし
   */
  clear(): void {
    this.past = [];
    this.future = [];
  }
  /**
   * Undoが可能かを返す。
   * @param なし
   * @returns 可否
   */
  canUndo(): boolean {
    return this.past.length > 0;
  }
  /**
   * Redoが可能かを返す。
   * @param なし
   * @returns 可否
   */
  canRedo(): boolean {
    return this.future.length > 0;
  }
}
