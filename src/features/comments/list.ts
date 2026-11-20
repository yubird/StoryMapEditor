import type { CommentData, ScenarioLayer, WorkComment } from './model.ts';
import { ToolTooltip } from '../../components/tool-tooltip.ts';
import jumpIcon from '../../assets/tabler/arrow-forward-up.svg?raw';
export interface CommentListState { layers: ScenarioLayer[]; data: CommentData; locked: string[]; readOnly: boolean }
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
  document.title = 'コメント一覧'; document.body.innerHTML = '<main class="comment-list"><p role="status">作品を読み込んでいます…</p><div role="tree"></div></main>';
  const tooltip = new ToolTooltip(), channel = new BroadcastChannel(key), tree = document.querySelector<HTMLElement>('[role=tree]')!, status = document.querySelector<HTMLElement>('[role=status]')!, expanded = new Set<string>(); let dragged = '';
  /** 項目またはコメントを並べ替える。@param event ドロップ @returns なし */
  function drop(event: DragEvent): void { if (!dragged) return; event.preventDefault(); const row = (event.target as HTMLElement).closest<HTMLElement>('[data-id]'); if (row) channel.postMessage({ action: { kind: 'reorder', id: dragged, target: row.dataset.id } }); }
  /** ドラッグを許可する。@param event 操作 @returns なし */
  function dragOver(event: DragEvent): void { if (dragged) event.preventDefault(); }
  /** ドラッグする行を保持する。@param event 操作 @returns なし */
  function dragStart(event: DragEvent): void {
    dragged = (event.target as HTMLElement).closest<HTMLElement>('[draggable=true][data-id]')?.dataset.id ?? '';
    if (dragged) event.dataTransfer?.setData('text/plain', dragged);
  }
  /** 終了したドラッグの対象を破棄する。@param なし @returns なし */
  function dragEnd(): void { dragged = ''; }
  tree.addEventListener('dragstart', dragStart); tree.addEventListener('dragend', dragEnd); tree.addEventListener('dragover', dragOver); tree.addEventListener('drop', drop);
  /** 状態を階層表示へ反映する。@param event 最新状態 @returns なし */
  function render(event: MessageEvent): void {
    if (event.data?.error) { status.textContent = String(event.data.error); return; }
    const state = event.data?.state as CommentListState | undefined; if (!state) return; dragged = ''; tree.replaceChildren(); status.textContent = state.data.comments.length ? '' : 'コメントはありません。';
    /** 親配下の項目とコメントを表示する。@param parent 親ID @param container 表示先 @param depth 深さ @returns なし */
    function branch(parent: string | null, container: HTMLElement, depth: number): void {
      for (const item of state!.data.scenarioItems.filter(/** 子項目を選ぶ。@param item 項目 @returns 子か */ item => item.parentId === parent).sort(/** 表示順にする。@param a 項目 @param b 項目 @returns 順序 */ (a,b) => a.order-b.order)) {
        const group = document.createElement('details'), heading = document.createElement('summary'); group.open = true; group.dataset.id = item.id; heading.draggable = !state!.readOnly; heading.dataset.id = item.id; heading.textContent = `${state!.layers[depth]?.name ?? ''}：${item.value}`; group.append(heading); container.append(group);
        for (const comment of state!.data.comments.filter(/** 項目のコメントを選ぶ。@param comment コメント @returns 所属か */ comment => comment.scenarioItemId === item.id).sort(/** 表示順にする。@param a コメント @param b コメント @returns 順序 */ (a,b) => a.order-b.order)) {
          const row = document.createElement('div'), memo = document.createElement('button'), text = document.createElement('span'), jump = document.createElement('button'); row.className = 'comment-list-row'; row.dataset.id = comment.commentId; row.draggable = !state!.readOnly; memo.type = 'button'; memo.className = 'comment-list-memo'; text.className = 'comment-list-text'; memo.append(text);
          const file = comment.fileName ? document.createElement('span') : null; if (file) { file.className = 'comment-list-file'; file.textContent = comment.fileName!; memo.append(file); }
          /** 表示状態をコメントの内容へ反映する。@param なし @returns なし */
          function updateMemo(): void { const open = expanded.has(comment.commentId), content = comment.memo || '（メモなし）'; memo.setAttribute('aria-expanded', String(open)); text.textContent = open ? content : content.split('\n')[0]; text.classList.toggle('comment-list-preview', !open); if (file) file.hidden = !open; }
          /** メモ全文の表示を切り替える。@param なし @returns なし */
          function toggle(): void { if (expanded.has(comment.commentId)) expanded.delete(comment.commentId); else expanded.add(comment.commentId); updateMemo(); }
          updateMemo(); memo.addEventListener('click', toggle); jump.type = 'button'; jump.className = 'icon-tool comment-list-jump'; jump.dataset.icon = 'arrow-forward-up'; jump.dataset.tooltip = '位置に移動'; jump.setAttribute('aria-label', '位置に移動'); jump.innerHTML = jumpIcon; jump.disabled = state!.locked.includes(comment.commentId); if (jump.disabled) jump.title = '対象の検証が完了していません。'; else tooltip.attach(jump);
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
export { reorderCommentList } from './editing.ts';
