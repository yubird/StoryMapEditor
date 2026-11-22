import type { CommentData, ScenarioLayer } from './model.ts';
import { compareCommentOrder } from './editing.ts';
import { ToolTooltip } from '../../components/tool-tooltip.ts';
import jumpIcon from '../../assets/tabler/arrow-forward-up.svg?raw';
export interface CommentListState { layers: ScenarioLayer[]; data: CommentData; locked: string[]; readOnly: boolean }
export type CommentListAction = { kind: 'jump'; id: string } | { kind: 'reorder'; id: string; target: string; placement: 'before' | 'after' };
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
  const tooltip = new ToolTooltip(), channel = new BroadcastChannel(key), tree = document.querySelector<HTMLElement>('[role=tree]')!, status = document.querySelector<HTMLElement>('[role=status]')!;
  const expanded = new Set<string>(), collapsed = new Set<string>();
  const gap = document.createElement('div'); gap.className = 'comment-list-drop-gap'; gap.setAttribute('aria-hidden', 'true');
  let drag: { entry: HTMLElement; row: HTMLElement; wasOpen: boolean } | null = null;
  let candidate: { entry: HTMLElement; placement: 'before' | 'after' } | null = null;
  let pendingState: CommentListState | undefined;

  /** 現在の挿入プレビューを外す。@param なし @returns なし */
  function clearCandidate(): void { candidate = null; gap.remove(); }

  /** 項目またはコメントを並べ替える。@param event ドロップ @returns なし */
  function drop(event: DragEvent): void {
    if (!drag || !candidate) return;
    event.preventDefault();
    const action: CommentListAction = { kind: 'reorder', id: drag.entry.dataset.id!, target: candidate.entry.dataset.id!, placement: candidate.placement };
    channel.postMessage({ action });
    dragEnd();
  }
  /** 同じ階層の差し込み位置に、ドラッグ行と同じ高さの隙間を開ける。@param event 操作 @returns なし */
  function dragOver(event: DragEvent): void {
    if (!drag) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target !== gap) {
      let entry = target.closest<HTMLElement>('[data-list-entry]');
      while (entry && entry.parentElement !== drag.entry.parentElement) entry = entry.parentElement?.closest<HTMLElement>('[data-list-entry]') ?? null;
      if (!entry || entry === drag.entry || entry.tagName !== drag.entry.tagName) { clearCandidate(); return; }
      const bounds = entry.getBoundingClientRect();
      const placement = event.clientY < bounds.top + bounds.height / 2 ? 'before' : 'after';
      if (candidate?.entry !== entry || candidate.placement !== placement) {
        candidate = { entry, placement };
        if (placement === 'before') entry.before(gap); else entry.after(gap);
      }
    }
    if (!candidate) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  }
  /** 一覧の外に移動したときにプレビューを外す。@param event 操作 @returns なし */
  function dragLeave(event: DragEvent): void {
    if (event.relatedTarget instanceof Node && !tree.contains(event.relatedTarget)) clearCandidate();
  }
  /** ドラッグする行を保持する。@param event 操作 @returns なし */
  function dragStart(event: DragEvent): void {
    if (!(event.target instanceof Element)) return;
    const row = event.target.closest<HTMLElement>('[draggable=true][data-id]'), entry = row?.closest<HTMLElement>('[data-list-entry]');
    if (!row || !entry) return;
    const wasOpen = entry instanceof HTMLDetailsElement && entry.open;
    drag = { entry, row, wasOpen };
    gap.style.minHeight = `${row.getBoundingClientRect().height}px`;
    if (event.dataTransfer) { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', entry.dataset.id!); }
    row.classList.add('comment-list-drag-source');
    if (entry instanceof HTMLDetailsElement) entry.open = false;
  }
  /** ドラッグ前の展開表示へ戻し、保留していた最新状態を反映する。@param なし @returns なし */
  function dragEnd(): void {
    clearCandidate();
    if (!drag) return;
    drag.row.classList.remove('comment-list-drag-source');
    if (drag.entry instanceof HTMLDetailsElement) drag.entry.open = drag.wasOpen;
    drag = null;
    if (pendingState) { const state = pendingState; pendingState = undefined; render(state); }
  }
  tree.addEventListener('dragstart', dragStart); tree.addEventListener('dragend', dragEnd); tree.addEventListener('dragover', dragOver); tree.addEventListener('dragleave', dragLeave); tree.addEventListener('drop', drop);
  /** 最新状態を受け取り、ドラッグ中は表示更新を保留する。@param event 通信メッセージ @returns なし */
  function receive(event: MessageEvent): void {
    if (event.data?.error) { status.textContent = String(event.data.error); return; }
    const state = event.data?.state as CommentListState | undefined;
    if (state) { if (drag) pendingState = state; else render(state); }
  }
  /** 状態を階層表示へ反映する。@param state 最新状態 @returns なし */
  function render(state: CommentListState): void {
    tree.replaceChildren(); status.textContent = state.data.comments.length ? '' : 'コメントはありません。';
    /** 親配下の項目とコメントを表示する。@param parent 親ID @param container 表示先 @param depth 深さ @returns なし */
    function branch(parent: string | null, container: HTMLElement, depth: number): void {
      for (const item of state.data.scenarioItems.filter(/** 子項目を選ぶ。@param item 項目 @returns 子か */ item => item.parentId === parent).sort(compareCommentOrder)) {
        const group = document.createElement('details'), heading = document.createElement('summary');
        group.open = !collapsed.has(item.id); group.dataset.id = item.id; group.dataset.listEntry = '';
        heading.draggable = !state.readOnly; heading.dataset.id = item.id; heading.textContent = `${state.layers[depth]?.name ?? ''}：${item.value}`;
        /** 開閉操作を次回の一覧更新へ引き継ぐ。@param なし @returns なし */
        function rememberDisclosure(): void { if (group.open) collapsed.add(item.id); else collapsed.delete(item.id); }
        heading.addEventListener('click', rememberDisclosure); group.append(heading); container.append(group);
        for (const comment of state.data.comments.filter(/** 項目のコメントを選ぶ。@param comment コメント @returns 所属か */ comment => comment.scenarioItemId === item.id).sort(compareCommentOrder)) {
          const row = document.createElement('div'), memo = document.createElement('button'), text = document.createElement('span'), jump = document.createElement('button'); row.className = 'comment-list-row'; row.dataset.id = comment.commentId; row.dataset.listEntry = ''; row.draggable = !state.readOnly; memo.type = 'button'; memo.className = 'comment-list-memo'; text.className = 'comment-list-text'; memo.append(text);
          const tags = comment.tags?.length ? document.createElement('span') : null;
          if (tags) {
            tags.className = 'comment-list-tags';
            for (const value of comment.tags!) { const tag = document.createElement('span'); tag.className = 'comment-list-tag'; tag.textContent = value; tag.title = value; tags.append(tag); }
            memo.append(tags);
          }
          /** 表示状態をコメントの内容へ反映する。@param なし @returns なし */
          function updateMemo(): void { const open = expanded.has(comment.commentId), content = comment.memo || '（メモなし）'; memo.setAttribute('aria-expanded', String(open)); text.textContent = open ? content : content.split('\n')[0]; text.classList.toggle('comment-list-preview', !open); if (tags) tags.hidden = !open; }
          /** メモ全文の表示を切り替える。@param なし @returns なし */
          function toggle(): void { if (expanded.has(comment.commentId)) expanded.delete(comment.commentId); else expanded.add(comment.commentId); updateMemo(); }
          updateMemo(); memo.addEventListener('click', toggle); jump.type = 'button'; jump.className = 'icon-tool comment-list-jump'; jump.dataset.icon = 'arrow-forward-up'; jump.dataset.tooltip = '位置に移動'; jump.setAttribute('aria-label', '位置に移動'); jump.innerHTML = jumpIcon; jump.disabled = state.locked.includes(comment.commentId); if (jump.disabled) jump.title = '対象の検証が完了していません。'; else tooltip.attach(jump);
          /** 配置先への移動を要求する。@param なし @returns なし */
          function navigate(): void { channel.postMessage({ action: { kind: 'jump', id: comment.commentId } }); }
          jump.addEventListener('click', navigate); row.append(memo, jump); group.append(row);
        }
        branch(item.id, group, depth + 1);
      }
    }
    branch(null, tree, 0);
  }
  channel.onmessage = receive; channel.postMessage({ request: true });
}
export { reorderCommentList } from './editing.ts';
