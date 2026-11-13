import { editComment, type CommentData, type WorkComment } from './model.ts';
import type { CommentListAction } from './list.ts';

/** 指定したScenarioへの経路を返す。@param data コメントデータ @param id 項目ID @returns 上位からの値 */
export function scenarioPath(data: CommentData, id: string): (string | number)[] {
  const path: (string | number)[] = [], seen = new Set<string>();
  let item = data.scenarioItems.find(/** 項目を探す。@param entry 項目 @returns 一致か */ entry => entry.id === id);
  while (item) { if (seen.has(item.id)) throw new Error('Scenarioの参照が循環しています。'); seen.add(item.id); path.unshift(item.value); const parent = item.parentId; item = data.scenarioItems.find(/** 親を探す。@param entry 項目 @returns 一致か */ entry => entry.id === parent); }
  return path;
}
/** 入力した所属と内容をコメント一覧へ反映する。@param data 編集データ @param input 入力結果 @param target 配置先 @param original 編集対象 @returns 更新コメント */
export function applyComment(data: CommentData, input: { path: (string | number)[]; memo: string; fileName: string }, target: Pick<WorkComment, 'commentTarget' | 'regionId' | 'floorplanId' | 'floorId' | 'position'>, original?: WorkComment): WorkComment {
  let parent: string | null = null;
  for (const value of input.path) {
    let item = data.scenarioItems.find(/** 同じ所属を探す。@param entry 項目 @returns 一致か */ entry => entry.parentId === parent && entry.value === value);
    if (!item) { item = { id: crypto.randomUUID(), parentId: parent, value, order: data.scenarioItems.filter(/** 兄弟を数える。@param entry 項目 @returns 同じ親か */ entry => entry.parentId === parent).length }; data.scenarioItems.push(item); }
    parent = item.id;
  }
  if (!parent) throw new Error('Scenarioを設定してください。');
  const timestamp = new Date().toISOString();
  if (original) { Object.assign(original, editComment(original, parent, input.memo, input.fileName, timestamp)); return original; }
  const result: WorkComment = { ...target, commentId: crypto.randomUUID(), scenarioItemId: parent, memo: input.memo, fileName: input.fileName, order: data.comments.filter(/** 同じ所属を数える。@param entry コメント @returns 一致か */ entry => entry.scenarioItemId === parent).length, createdTimestamp: timestamp, updatedTimestamp: timestamp };
  data.comments.push(result); return result;
}
/** 層数を超える未使用項目を取り除く。@param data コメントデータ @param depth 最大層数 @returns なし */
export function trimScenarioItems(data: CommentData, depth: number): void { data.scenarioItems = data.scenarioItems.filter(/** 残る階層の項目を選ぶ。@param item 項目 @returns 残すか */ item => scenarioPath(data, item.id).length <= depth); }
/** 履歴復元時も一覧で変更した順序を保持する。@param previous 復元前 @param restored 復元後 @returns なし */
export function retainCommentOrder(previous: CommentData | undefined, restored: CommentData | undefined): void {
  if (!previous || !restored) return;
  for (const item of restored.scenarioItems) { const old = previous.scenarioItems.find(/** 同じ項目を探す。@param entry 項目 @returns 一致か */ entry => entry.id === item.id); if (old) item.order = old.order; }
  for (const item of restored.comments) { const old = previous.comments.find(/** 同じコメントを探す。@param entry コメント @returns 一致か */ entry => entry.commentId === item.commentId); if (old) item.order = old.order; }
}
/** 右ペインのコメントメモを最大2行・各行1行省略で表示する要素を返す。@param memo メモ本文 @returns 表示要素、空ならnull */
export function commentPreviewElement(memo: string): HTMLSpanElement | null {
  const trimmed = memo.trim();
  if (!trimmed) return null;
  const preview = document.createElement('span');
  preview.className = 'world-comment-preview';
  for (const line of trimmed.split(/\r?\n/).slice(0, 2)) {
    const row = document.createElement('span');
    row.className = 'world-comment-preview-line';
    row.textContent = line;
    preview.append(row);
  }
  return preview;
}

/** 同じ親の項目またはコメントを並べ替える。@param data コメント一覧 @param action 操作 @returns 変更したか */
export function reorderCommentList(data: CommentData, action: CommentListAction): boolean {
  const item = data.scenarioItems.find(/** 移動対象を探す。@param item 項目 @returns 一致か */ item => item.id === action.id), target = data.scenarioItems.find(/** 移動先を探す。@param item 項目 @returns 一致か */ item => item.id === action.target);
  const comment = data.comments.find(/** 移動対象を探す。@param item コメント @returns 一致か */ item => item.commentId === action.id), destination = data.comments.find(/** 移動先を探す。@param item コメント @returns 一致か */ item => item.commentId === action.target);
  const entries: ({ order: number; id?: string; commentId?: string })[] | null = item && target && item.parentId === target.parentId ? data.scenarioItems.filter(/** 兄弟を選ぶ。@param entry 項目 @returns 兄弟か */ entry => entry.parentId === item.parentId) : comment && destination && comment.scenarioItemId === destination.scenarioItemId ? data.comments.filter(/** 同じ項目を選ぶ。@param entry コメント @returns 同じか */ entry => entry.scenarioItemId === comment.scenarioItemId) : null;
  if (!entries || action.id === action.target) return false; entries.sort(/** 順番を取る。@param a 項目 @param b 項目 @returns 順序 */ (a,b) => a.order-b.order);
  const from = entries.findIndex(/** 移動元を探す。@param entry 項目 @returns 一致か */ entry => ('id' in entry ? entry.id : entry.commentId) === action.id), to = entries.findIndex(/** 移動先を探す。@param entry 項目 @returns 一致か */ entry => ('id' in entry ? entry.id : entry.commentId) === action.target);
  entries.splice(to,0,entries.splice(from,1)[0]); entries.forEach(/** 順番を確定する。@param entry 項目 @param index 順番 @returns なし */ (entry,index) => { entry.order=index; }); return true;
}
