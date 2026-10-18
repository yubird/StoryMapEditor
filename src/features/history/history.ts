import type { MapDocument } from '../../models/map.ts';

type Value = unknown;
type Delta = { before: Value; after: Value } | { children: Record<string, Delta> };
/** 値の変更箇所だけ保存する。配列の長さ変更は一括交換する。@param before 編集前 @param after 編集後 @returns 差分、同じなら未定義 */
function difference(before: Value, after: Value): Delta | undefined {
  if (Object.is(before, after)) return undefined;
  if (before && after && typeof before === 'object' && typeof after === 'object' && Array.isArray(before) === Array.isArray(after) && (!Array.isArray(before) || before.length === (after as unknown[]).length)) {
    const left = before as Record<string, Value>, right = after as Record<string, Value>, children: Record<string, Delta> = {};
    for (const name in left) { const change = difference(left[name], right[name]); if (change) children[name] = change; }
    for (const name in right) if (!Object.hasOwn(left, name)) children[name] = { before: undefined, after: structuredClone(right[name]) };
    return Object.keys(children).length ? { children } : undefined;
  }
  return { before: structuredClone(before), after: structuredClone(after) };
}
/** 変更がある枝だけ複製して履歴を適用する。@param value 現在値 @param delta 差分 @param side 復元側 @returns 復元値 */
function restore(value: Value, delta: Delta, side: 'before' | 'after'): Value {
  if ('before' in delta) return structuredClone(delta[side]);
  const result = Array.isArray(value) ? value.slice() : { ...(value as object) };
  const target = result as Record<string, Value>;
  for (const [name, change] of Object.entries(delta.children)) {
    const next = restore(target[name], change, side); if (next === undefined) delete target[name]; else target[name] = next;
  }
  return result;
}

export class History {
  private past: Delta[] = [];
  private future: Delta[] = [];
  /** 編集前後の差分を履歴に積む。@param before 編集前文書 @param after 編集後文書 @returns 変更を記録したか */
  record(before: MapDocument, after: MapDocument): boolean {
    const delta = difference(before, after); if (!delta) return false;
    this.past.push(delta); if (this.past.length > 40) this.past.shift(); this.future = []; return true;
  }
  /** 一つ前の状態へ戻す。@param doc 現在文書 @returns 復元文書 */
  undo(doc: MapDocument): MapDocument { const previous = this.past.pop(); if (!previous) return doc; this.future.push(previous); return restore(doc, previous, 'before') as MapDocument; }
  /** 取り消した編集を戻す。@param doc 現在文書 @returns 復元文書 */
  redo(doc: MapDocument): MapDocument { const next = this.future.pop(); if (!next) return doc; this.past.push(next); return restore(doc, next, 'after') as MapDocument; }
  /** 履歴を初期化する。@param なし @returns なし */
  clear(): void { this.past = []; this.future = []; }
  /** Undoが可能かを返す。@param なし @returns 可否 */
  canUndo(): boolean { return this.past.length > 0; }
  /** Redoが可能かを返す。@param なし @returns 可否 */
  canRedo(): boolean { return this.future.length > 0; }
}
