import { PanelActions } from '../../components/panel-actions.ts';
import { themedButton } from '../../components/themed-button.ts';
import { ToolTooltip } from '../../components/tool-tooltip.ts';
import { mountFilterChecks } from './checks.ts';
import type { FilterState } from './model.ts';
import './panel.css';

/**
 * 選択フィルターの独立ウィンドウを構築する。
 * @param なし
 * @returns なし
 */
export function mountFilterPanel(): void {
  document.title = '選択フィルター';
  const root = document.getElementById('app')!;
  root.className = 'filter-panel';
  root.innerHTML =
    '<main></main><footer></footer><div class="filter-lock" role="status" hidden><strong>編集作業中</strong></div>';
  if (new URLSearchParams(location.search).get('titleBarStyle') === 'hidden') {
    const header = document.createElement('header');
    header.textContent = document.title;
    root.prepend(header);
  }
  const main = root.querySelector('main')!;
  const footer = root.querySelector('footer')!;
  const lock = root.querySelector<HTMLElement>('.filter-lock')!;
  let committed: FilterState | undefined;
  const draft = new Set<string>();
  const renderChecks = mountFilterChecks(main, 'h2', draft, render);
  let pending = false;
  const reset = themedButton('リセット', resetAll);
  const actions = new PanelActions(apply, cancel);
  footer.append(reset, actions.element);
  for (const button of footer.querySelectorAll('wa-button')) {
    button.size = 'small';
  }

  /**
   * 確定値と下書きが異なるか調べる。
   * @param なし
   * @returns 未確定の変更があるか
   */
  function dirty(): boolean {
    if (!committed) {
      return false;
    }
    if (committed.off.length !== draft.size) {
      return true;
    }
    for (const id of committed.off) {
      if (!draft.has(id)) {
        return true;
      }
    }
    return false;
  }
  /**
   * 選択対象外の全項目を一度に確定する。
   * @param off 対象外の項目
   * @returns なし
   */
  function submit(off: string[]): void {
    if (!committed || committed.locked || pending) {
      return;
    }
    pending = true;
    render();
    window.filterPanel!.change(off, committed.session);
  }
  /**
   * 下書きの変更を本体に反映する。
   * @param なし
   * @returns なし
   */
  function apply(): void {
    submit([...draft]);
  }
  /**
   * 画面と共有している集合の中身を置き換える。
   * @param off 確定した対象外項目
   * @returns なし
   */
  function resetDraft(off: string[]): void {
    draft.clear();
    for (const id of off) {
      draft.add(id);
    }
  }
  /**
   * 下書きを確定値に戻す。
   * @param なし
   * @returns なし
   */
  function cancel(): void {
    resetDraft(committed?.off ?? []);
    render();
  }
  /**
   * 全オンを即時確定する。既に全オンなら下書きだけを戻す。
   * @param なし
   * @returns なし
   */
  function resetAll(): void {
    if (committed?.off.length) {
      submit([]);
    } else {
      cancel();
    }
  }
  /**
   * 下書きに合わせて見出し・項目・操作ボタンを更新する。
   * @param なし
   * @returns なし
   */
  function render(): void {
    const locked = committed?.locked ?? true;
    const busy = locked || pending;
    main.inert = footer.inert = busy;
    reset.disabled = busy;
    actions.update(dirty(), busy);
    lock.hidden = !locked;
    if (locked) {
      ToolTooltip.shared().hide();
    }
    renderChecks(busy);
  }
  /**
   * 作品の切り替え・確定・一覧からの移動を同期し、ロック中は下書きを保つ。
   * @param state 本体の確定値と編集状態
   * @returns なし
   */
  function sync(state: FilterState): void {
    const previous = committed;
    if (previous?.session !== state.session) {
      resetDraft(state.off);
      pending = false;
    } else {
      // 一覧からの移動ではコメントだけが変わる。ほかの未確定のチェックを保つ。
      const changed =
        previous.off.length !== state.off.length ||
        state.off.some(
          /**
           * 新たな対象外を探す。
           * @param id 項目
           * @returns 追加されたか
           */
          id => !previous.off.includes(id),
        );
      if (pending && changed) {
        resetDraft(state.off);
        pending = false;
      } else if (previous.off.includes('comment') && !state.off.includes('comment')) {
        draft.delete('comment');
      }
    }
    if (state.locked) {
      pending = false;
    }
    committed = state;
    render();
  }
  window.addEventListener(
    'beforeunload',
    /**
     * 未確定で閉じる場合は本体に破棄確認を求める。
     * @param event 閉じる操作
     * @returns なし
     */
    event => {
      if (dirty()) {
        event.preventDefault();
        event.returnValue = '';
      }
    },
  );
  render();
  window.filterPanel!.listen(sync);
}
