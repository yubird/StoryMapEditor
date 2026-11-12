import type { CommentData, ScenarioLayer, WorkComment } from './model.ts';
export interface CommentListState { layers: ScenarioLayer[]; data: CommentData; locked: string[] }
export interface CommentListAction { kind: 'jump' | 'reorder'; id: string; target?: string }
/** 作品に属するコメント一覧子ウィンドウと通信する。 */
export class CommentList {
  private key = crypto.randomUUID();
  private channel = new BroadcastChannel(this.key);
  private popup: Window | null = null;
  private state: () => CommentListState;
  private action: (action: CommentListAction) => Promise<void>;
  /** 一覧と操作を接続する。@param state 最新状態 @param action 操作の受け手 @returns インスタンス */
  constructor(state: () => CommentListState, action: (action: CommentListAction) => Promise<void>) { this.state = state; this.action = action; this.channel.onmessage = this.receive.bind(this); }
  /** 子ウィンドウを表示する。@param なし @returns なし */
  open(): void { if (window.desktop) window.desktop.openComments?.(this.key); else { if (!this.popup || this.popup.closed) this.popup = window.open(`${location.pathname}?comments=${this.key}`, `comments-${this.key}`, 'width=520,height=700'); else this.popup.focus(); } }
  /** 最新の一覧を反映する。@param なし @returns なし */
  update(): void { this.channel.postMessage({ state: this.state() }); }
  /** 子からの操作を処理する。@param event メッセージ @returns 完了 */
  private async receive(event: MessageEvent): Promise<void> { if (event.data?.request) { this.update(); return; } const action = event.data?.action; if (!action || !['jump', 'reorder'].includes(action.kind) || typeof action.id !== 'string') return; try { await this.action(action); } catch (error) { this.channel.postMessage({ error: error instanceof Error ? error.message : '操作できませんでした。' }); } finally { this.update(); } }
}
/** 子ウィンドウに階層一覧を表示する。@param key 通信キー @returns なし */
export function mountCommentList(key: string): void {
  document.title = 'コメント一覧'; document.body.innerHTML = '<main class="comment-list"><h1>コメント一覧</h1><p role="status">作品を読み込んでいます…</p><div role="tree"></div></main>';
  const channel = new BroadcastChannel(key), tree = document.querySelector<HTMLElement>('[role=tree]')!, status = document.querySelector<HTMLElement>('[role=status]')!, expanded = new Set<string>(); let dragged = '';
  /** 項目またはコメントを並べ替える。@param event ドロップ @returns なし */
  function drop(event: DragEvent): void { event.preventDefault(); const row = (event.target as HTMLElement).closest<HTMLElement>('[data-id]'); if (row && dragged) channel.postMessage({ action: { kind: 'reorder', id: dragged, target: row.dataset.id } }); }
  /** ドラッグを許可する。@param event 操作 @returns なし */
  function dragOver(event: DragEvent): void { event.preventDefault(); }
  /** ドラッグする行を保持する。@param event 操作 @returns なし */
  function dragStart(event: DragEvent): void { dragged = (event.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id ?? ''; event.dataTransfer?.setData('text/plain', dragged); }
  tree.addEventListener('dragstart', dragStart); tree.addEventListener('dragover', dragOver); tree.addEventListener('drop', drop);
  /** 状態を階層表示へ反映する。@param event 最新状態 @returns なし */
  function render(event: MessageEvent): void {
    if (event.data?.error) { status.textContent = String(event.data.error); return; }
    const state = event.data?.state as CommentListState | undefined; if (!state) return; tree.replaceChildren(); status.textContent = state.data.comments.length ? '' : 'コメントはありません。';
    /** 親配下の項目とコメントを表示する。@param parent 親ID @param container 表示先 @param depth 深さ @returns なし */
    function branch(parent: string | null, container: HTMLElement, depth: number): void {
      for (const item of state!.data.scenarioItems.filter(/** 子項目を選ぶ。@param item 項目 @returns 子か */ item => item.parentId === parent).sort(/** 表示順にする。@param a 項目 @param b 項目 @returns 順序 */ (a,b) => a.order-b.order)) {
        const group = document.createElement('details'), heading = document.createElement('summary'); group.open = true; group.dataset.id = item.id; heading.draggable = true; heading.dataset.id = item.id; heading.textContent = `${state!.layers[depth]?.name ?? ''}：${item.value}`; group.append(heading); container.append(group);
        for (const comment of state!.data.comments.filter(/** 項目のコメントを選ぶ。@param comment コメント @returns 所属か */ comment => comment.scenarioItemId === item.id).sort(/** 表示順にする。@param a コメント @param b コメント @returns 順序 */ (a,b) => a.order-b.order)) {
          const row = document.createElement('div'), memo = document.createElement('button'), jump = document.createElement('button'); row.className = 'comment-list-row'; row.dataset.id = comment.commentId; row.draggable = true; memo.textContent = comment.memo.trim() || '（メモなし）'; memo.className = expanded.has(comment.commentId) ? '' : 'world-comment-preview';
          /** メモ全文の表示を切り替える。@param なし @returns なし */
          function toggle(): void { if (expanded.has(comment.commentId)) expanded.delete(comment.commentId); else expanded.add(comment.commentId); memo.classList.toggle('world-comment-preview', !expanded.has(comment.commentId)); }
          memo.addEventListener('click', toggle); jump.textContent = '位置へ移動'; jump.disabled = state!.locked.includes(comment.commentId); jump.title = jump.disabled ? '対象の検証が完了していません。' : '';
          /** 配置先への移動を要求する。@param なし @returns なし */
          function navigate(): void { channel.postMessage({ action: { kind: 'jump', id: comment.commentId } }); }
          jump.addEventListener('click', navigate); row.append(memo, jump); group.append(row);
        }
        branch(item.id, group, depth + 1);
      }
    }
    branch(null, tree, 0);
  }
  channel.onmessage = render; channel.postMessage({ request: true });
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
