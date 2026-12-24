import '@awesome.me/webawesome/dist/components/tree/tree.js';
import WaTreeItem from '@awesome.me/webawesome/dist/components/tree-item/tree-item.js';
import { labelButton, themedButton } from '../../components/themed-button.ts';
import type { MountPanel } from '../../app/extension-panels.ts';
import type { CommentData, ScenarioLayer } from './model.ts';
import { compareCommentOrder } from './editing.ts';
import { ToolTooltip } from '../../components/tool-tooltip.ts';
import jumpIcon from '../../assets/tabler/arrow-forward-up.svg?raw';
export interface CommentListState {
  layers: ScenarioLayer[];
  data: CommentData;
  locked: string[];
}
export type CommentListAction =
  { kind: 'jump'; id: string } | { kind: 'reorder'; id: string; target: string; placement: 'before' | 'after' };
const commentListMarkup =
  '<h2>コメント一覧</h2><p role="status"></p><wa-tree selection="leaf" aria-label="コメント一覧"></wa-tree>';

/** 作品のコメントを拡張パネルに表示し、図面上の操作に接続する。 */
export class CommentList {
  private readonly element = document.createElement('section');
  private readonly render: (state: CommentListState) => void;
  private lastState = '';
  private finish: (() => void) | null = null;

  /**
   * 一覧と操作を接続する。
   * @param state 最新状態
   * @param action 操作の受け手
   * @returns 一覧
   */
  constructor(
    private state: () => CommentListState,
    private action: (action: CommentListAction) => Promise<void>,
  ) {
    this.element.className = 'comment-list';
    this.element.innerHTML = commentListMarkup;
    this.render = createCommentTree(this.element, this.dispatch.bind(this));
  }

  /**
   * 一覧を右のパネルへ表示する。
   * @param mount 埋め込み先
   * @returns 表示終了
   */
  open(mount: MountPanel): Promise<void> {
    return new Promise(
      /**
       * 一覧を取り付けて閉じる操作に接続する。
       * @param resolve 完了通知
       * @returns なし
       */
      resolve => {
        this.finish = resolve;
        mount({ element: this.element, dirty: Boolean.bind(null, false), discard: this.close.bind(this) });
        this.update();
      },
    );
  }

  /**
   * 表示中の一覧へ最新状態を反映する。
   * @param なし
   * @returns なし
   */
  update(): void {
    if (!this.finish) {
      return;
    }
    const state = this.state();
    const next = JSON.stringify(state);
    if (next === this.lastState) {
      return;
    }
    this.lastState = next;
    this.render(state);
  }

  /**
   * 一覧の表示を終了する。
   * @param なし
   * @returns なし
   */
  private close(): void {
    const finish = this.finish;
    this.finish = null;
    finish?.();
  }

  /**
   * 一覧で選んだ操作を実行し、結果を反映する。
   * @param action 一覧の操作
   * @returns 完了
   */
  private async dispatch(action: CommentListAction): Promise<void> {
    try {
      await this.action(action);
    } catch (error) {
      this.element.querySelector('[role=status]')!.textContent =
        error instanceof Error ? error.message : '操作できませんでした。';
    } finally {
      this.update();
    }
  }
}

/**
 * コメントの階層表示とドラッグ操作を準備する。
 * @param element 一覧の表示先
 * @param dispatch 図面側の操作
 * @returns 状態更新処理
 */
function createCommentTree(
  element: HTMLElement,
  dispatch: (action: CommentListAction) => Promise<void>,
): (state: CommentListState) => void {
  const tooltip = ToolTooltip.shared();
  const tree = element.querySelector<HTMLElement>('wa-tree')!;
  const status = element.querySelector<HTMLElement>('[role=status]')!;
  const expanded = new Set<string>();
  const collapsed = new Set<string>();
  let gap: WaTreeItem | undefined;
  let drag: { entry: HTMLElement; row: HTMLElement; wasOpen: boolean } | null = null;
  let candidate: { entry: HTMLElement; placement: 'before' | 'after' } | null = null;
  let pendingState: CommentListState | undefined;

  /**
   * 現在の挿入プレビューを外す。
   * @param なし
   * @returns なし
   */
  function clearCandidate(): void {
    candidate = null;
    gap?.remove();
    gap = undefined;
  }

  /**
   * 項目またはコメントを並べ替える。
   * @param event ドロップ
   * @returns なし
   */
  function drop(event: DragEvent): void {
    if (!drag || !candidate) {
      return;
    }
    event.preventDefault();
    const action: CommentListAction = {
      kind: 'reorder',
      id: drag.entry.dataset.id!,
      target: candidate.entry.dataset.id!,
      placement: candidate.placement,
    };
    dragEnd();
    void dispatch(action);
  }
  /**
   * 同じ階層の差し込み位置に、ドラッグ行と同じ高さの隙間を開ける。
   * @param event 操作
   * @returns なし
   */
  function dragOver(event: DragEvent): void {
    if (!drag) {
      return;
    }
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }
    if (target !== gap) {
      let entry = target.closest<HTMLElement>('[data-list-entry]');
      while (entry && entry.parentElement !== drag.entry.parentElement) {
        entry = entry.parentElement?.closest<HTMLElement>('[data-list-entry]') ?? null;
      }
      if (!entry || entry === drag.entry || entry.dataset.entryType !== drag.entry.dataset.entryType) {
        clearCandidate();
        return;
      }
      const row = entry.querySelector(':scope > .comment-list-branch, :scope > .comment-list-row') ?? entry;
      const bounds = row.getBoundingClientRect();
      const placement = event.clientY < bounds.top + bounds.height / 2 ? 'before' : 'after';
      if (candidate?.entry !== entry || candidate.placement !== placement) {
        gap?.remove();
        candidate = { entry, placement };
        gap = new WaTreeItem();
        gap.className = 'comment-list-drop-gap';
        gap.setAttribute('aria-hidden', 'true');
        gap.style.minHeight = `${drag.row.getBoundingClientRect().height}px`;
        if (placement === 'before') {
          entry.before(gap);
        } else {
          entry.after(gap);
        }
      }
    }
    if (!candidate) {
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
  }
  /**
   * 一覧の外に移動したときにプレビューを外す。
   * @param event 操作
   * @returns なし
   */
  function dragLeave(event: DragEvent): void {
    if (event.relatedTarget instanceof Node && !tree.contains(event.relatedTarget)) {
      clearCandidate();
    }
  }
  /**
   * ドラッグする行を保持する。
   * @param event 操作
   * @returns なし
   */
  function dragStart(event: DragEvent): void {
    if (!(event.target instanceof Element)) {
      return;
    }
    const row = event.target.closest<HTMLElement>('[draggable=true][data-id]');
    const entry = row?.closest<HTMLElement>('[data-list-entry]');
    if (!row || !entry) {
      return;
    }
    const wasOpen = entry instanceof WaTreeItem && entry.expanded;
    drag = { entry, row, wasOpen };
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', entry.dataset.id!);
    }
    row.classList.add('comment-list-drag-source');
    if (entry instanceof WaTreeItem) {
      entry.expanded = false;
    }
  }
  /**
   * ドラッグ前の展開表示へ戻し、保留していた最新状態を反映する。
   * @param なし
   * @returns なし
   */
  function dragEnd(): void {
    clearCandidate();
    if (!drag) {
      return;
    }
    drag.row.classList.remove('comment-list-drag-source');
    if (drag.entry instanceof WaTreeItem) {
      drag.entry.expanded = drag.wasOpen;
    }
    drag = null;
    if (pendingState) {
      const state = pendingState;
      pendingState = undefined;
      render(state);
    }
  }
  tree.addEventListener('dragstart', dragStart);
  tree.addEventListener('dragend', dragEnd);
  tree.addEventListener('dragover', dragOver);
  tree.addEventListener('dragleave', dragLeave);
  tree.addEventListener('drop', drop);
  /**
   * ドラッグ中は最新状態の描画を保留する。
   * @param state 最新状態
   * @returns なし
   */
  function update(state: CommentListState): void {
    if (drag) {
      pendingState = state;
    } else {
      render(state);
    }
  }
  /**
   * 状態を階層表示へ反映する。
   * @param state 最新状態
   * @returns なし
   */
  function render(state: CommentListState): void {
    tree.replaceChildren();
    status.textContent = state.data.comments.length ? '' : 'コメントはありません。';
    /**
     * 親配下の項目とコメントを表示する。
     * @param parent 親ID
     * @param container 表示先
     * @param depth 深さ
     * @returns なし
     */
    function branch(parent: string | null, container: HTMLElement, depth: number): void {
      for (const item of state.data.scenarioItems
        .filter(
          /**
           * 子項目を選ぶ。
           * @param item 項目
           * @returns 子か
           */
          item => item.parentId === parent,
        )
        .sort(compareCommentOrder)) {
        const group = new WaTreeItem();
        const heading = document.createElement('span');
        group.expanded = !collapsed.has(item.id);
        group.dataset.id = item.id;
        group.dataset.listEntry = '';
        group.dataset.entryType = 'branch';
        heading.className = 'comment-list-branch';
        heading.draggable = true;
        heading.dataset.id = item.id;
        heading.textContent = `${state.layers[depth]?.name ?? ''}：${item.value}`;
        /**
         * 展開状態を取り外し後も保持する。
         * @param event 開閉イベント
         * @returns なし
         */
        function rememberDisclosure(event: Event): void {
          if (event.target !== group || drag) {
            return;
          }
          if (group.expanded) {
            collapsed.delete(item.id);
          } else {
            collapsed.add(item.id);
          }
        }
        group.addEventListener('wa-expand', rememberDisclosure);
        group.addEventListener('wa-collapse', rememberDisclosure);
        group.append(heading);
        container.append(group);
        for (const comment of state.data.comments
          .filter(
            /**
             * 項目のコメントを選ぶ。
             * @param comment コメント
             * @returns 所属か
             */
            comment => comment.scenarioItemId === item.id,
          )
          .sort(compareCommentOrder)) {
          const entry = new WaTreeItem();
          const row = document.createElement('div');
          const memo = themedButton('');
          const text = document.createElement('span');
          const jump = themedButton('位置に移動');
          entry.dataset.id = comment.commentId;
          entry.dataset.listEntry = '';
          entry.dataset.entryType = 'comment';
          row.className = 'comment-list-row';
          row.dataset.id = comment.commentId;
          row.draggable = true;
          memo.classList.add('comment-list-memo');
          text.className = 'comment-list-text';
          memo.append(text);
          const tags = comment.tags?.length ? document.createElement('span') : null;
          if (tags) {
            tags.className = 'comment-list-tags';
            for (const value of comment.tags!) {
              const tag = document.createElement('span');
              tag.className = 'comment-list-tag';
              tag.textContent = value;
              tag.title = value;
              tags.append(tag);
            }
            memo.append(tags);
          }
          /**
           * 表示状態をコメントの内容へ反映する。
           * @param なし
           * @returns なし
           */
          function updateMemo(): void {
            const open = expanded.has(comment.commentId);
            const content = comment.memo || '（メモなし）';
            memo.setAttribute('aria-expanded', String(open));
            text.textContent = open ? content : content.split('\n')[0];
            text.classList.toggle('comment-list-preview', !open);
            if (tags) {
              tags.hidden = !open;
            }
          }
          /**
           * メモ全文の表示を切り替える。
           * @param event クリック
           * @returns なし
           */
          function toggle(event: Event): void {
            event.stopPropagation();
            if (expanded.has(comment.commentId)) {
              expanded.delete(comment.commentId);
            } else {
              expanded.add(comment.commentId);
            }
            updateMemo();
          }
          updateMemo();
          memo.addEventListener('click', toggle);
          jump.type = 'button';
          jump.className = 'icon-tool comment-list-jump';
          jump.dataset.icon = 'arrow-forward-up';
          jump.dataset.tooltip = '位置に移動';
          labelButton(jump, '位置に移動');
          jump.innerHTML = jumpIcon;
          jump.disabled = state.locked.includes(comment.commentId);
          if (jump.disabled) {
            jump.title = '対象の検証が完了していません。';
          } else {
            tooltip.attach(jump);
          }
          /**
           * 配置先への移動を要求する。
           * @param event クリック
           * @returns なし
           */
          function navigate(event: Event): void {
            event.stopPropagation();
            void dispatch({ kind: 'jump', id: comment.commentId });
          }
          jump.addEventListener('click', navigate);
          row.append(memo, jump);
          entry.append(row);
          group.append(entry);
        }
        branch(item.id, group, depth + 1);
      }
    }
    branch(null, tree, 0);
  }
  return update;
}
export { reorderCommentList } from './editing.ts';
