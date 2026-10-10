import type { MapDocument } from '../../models/map.ts';

export class History {
  private past: MapDocument[] = [];
  private future: MapDocument[] = [];
  /** 編集前の状態を履歴に積む。@param doc 編集前文書 @returns なし */
  record(doc: MapDocument): void { this.past.push(structuredClone(doc)); if (this.past.length > 40) this.past.shift(); this.future = []; }
  /** 一つ前の状態へ戻す。@param doc 現在文書 @returns 復元文書 */
  undo(doc: MapDocument): MapDocument { const previous = this.past.pop(); if (!previous) return doc; this.future.push(structuredClone(doc)); return previous; }
  /** 取り消した編集を戻す。@param doc 現在文書 @returns 復元文書 */
  redo(doc: MapDocument): MapDocument { const next = this.future.pop(); if (!next) return doc; this.past.push(structuredClone(doc)); return next; }
  /** 履歴を初期化する。@param なし @returns なし */
  clear(): void { this.past = []; this.future = []; }
  /** Undoが可能かを返す。@param なし @returns 可否 */
  canUndo(): boolean { return this.past.length > 0; }
  /** Redoが可能かを返す。@param なし @returns 可否 */
  canRedo(): boolean { return this.future.length > 0; }
}
