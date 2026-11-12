import { editComment, type CommentData, type WorkComment } from './model.ts';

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
