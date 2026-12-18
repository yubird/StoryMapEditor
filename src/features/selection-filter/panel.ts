import { PanelActions } from '../../components/panel-actions.ts';
import { themedButton } from '../../components/themed-button.ts';
import { ToolTooltip } from '../../components/tool-tooltip.ts';
import WaCheckbox from '@awesome.me/webawesome/dist/components/checkbox/checkbox.js';
import { selectionFilterGroups } from '../../components/tool-groups.ts';
import { renderToolIcon } from '../../components/tool-icons.ts';
import type { FilterState } from './model.ts';
import './panel.css';

const modeNames = { world:'ワールド', region:'地域', floorplan:'間取り' };
const labels: Record<string,string> = {
  site:'敷地', wall:'壁', fence:'塀', door:'戸', window:'窓', 'level-stairs':'階段', ladder:'梯子', room:'部屋', track:'線路', station:'駅', tunnel:'トンネル', 'set-route':'設定ルート', 'name-place':'名称範囲' };

/** 選択フィルターの独立ウィンドウを構築する。@param なし @returns なし */
export function mountFilterPanel(): void {
  document.title = '選択フィルター';
  const root = document.getElementById('app')!;
  root.className = 'filter-panel';
  root.innerHTML = '<main></main><footer></footer><div class="filter-lock" role="status" hidden><strong>編集作業中</strong></div>';
  if (new URLSearchParams(location.search).get('titleBarStyle') === 'hidden') {
    const header = document.createElement('header');
    header.textContent = document.title;
    root.prepend(header);
  }
  const main = root.querySelector('main')!, footer = root.querySelector('footer')!, lock = root.querySelector<HTMLElement>('.filter-lock')!;
  const checks = new Map<WaCheckbox,string[]>();
  let committed: FilterState | undefined;
  let draft = new Set<string>();
  let pending = false;
  const reset = themedButton('リセット', resetAll);
  const actions = new PanelActions(apply, cancel);
  footer.append(reset, actions.element);
  for (const button of footer.querySelectorAll('wa-button')) button.size = 'small';

  /** 確定値と下書きが異なるか調べる。@param なし @returns 未確定の変更があるか */
  function dirty(): boolean {
    if (!committed) return false;
    if (committed.off.length !== draft.size) return true;
    for (const id of committed.off) if (!draft.has(id)) return true;
    return false;
  }
  /** 選択対象外の全項目を一度に確定する。@param off 対象外の項目 @returns なし */
  function submit(off: string[]): void {
    if (!committed || committed.locked || pending) return;
    pending = true;
    render();
    window.filterPanel!.change(off, committed.session);
  }
  /** 下書きの変更を本体に反映する。@param なし @returns なし */
  function apply(): void { submit([...draft]); }
  /** 下書きを確定値に戻す。@param なし @returns なし */
  function cancel(): void {
    draft = new Set(committed?.off);
    render();
  }
  /** 全オンを即時確定する。既に全オンなら下書きだけを戻す。@param なし @returns なし */
  function resetAll(): void {
    if (committed?.off.length) submit([]);
    else cancel();
  }
  /** 一括・個別操作を下書きに反映する。@param name 表示名 @param ids 対象 @param tool 個別項目のアイコンに使うツールID @returns チェックボックス */
  function checkbox(name:string, ids:string[], tool?:string): WaCheckbox {
    const box = new WaCheckbox();
    box.size = 'small';
    if (tool) {
      const icon = document.createElement('span');
      icon.className = 'filter-icon';
      icon.setAttribute('aria-hidden', 'true');
      renderToolIcon(icon, tool);
      box.append(icon);
    }
    box.append(name);
    checks.set(box, ids);
    box.addEventListener('change', /** 対象項目と見出しを連動させる。@param なし @returns なし */ () => {
      for (const id of ids) {
        if (box.checked) draft.delete(id);
        else draft.add(id);
      }
      render();
    });
    return box;
  }
  for (const [title, entries] of selectionFilterGroups()) {
    const section = document.createElement('section'), heading = document.createElement('h2'), ids: string[] = [];
    for (const item of entries) ids.push(item.id);
    heading.append(checkbox(title,ids));
    section.append(heading);
    for (const item of entries) {
      const box = checkbox(labels[item.id] ?? item.label,[item.id],item.id);
      const names = item.modes.map(/** 適用先を日本語にする。@param mode 図面 @returns 表示名 */ mode => modeNames[mode]);
      box.dataset.tooltip = names.join('・') + 'に適用されます';
      ToolTooltip.shared().attach(box);
      section.append(box);
    }
    main.append(section);
  }
  /** 下書きに合わせて見出し・項目・操作ボタンを更新する。@param なし @returns なし */
  function render(): void {
    const locked = committed?.locked ?? true;
    const busy = locked || pending;
    main.inert = footer.inert = busy;
    reset.disabled = busy;
    actions.update(dirty(), busy);
    lock.hidden = !locked;
    if (locked) ToolTooltip.shared().hide();
    for (const [box, ids] of checks) {
      let off = 0;
      for (const id of ids) if (draft.has(id)) off++;
      box.checked = off === 0;
      box.indeterminate = off > 0 && off < ids.length;
      box.disabled = busy;
    }
  }
  /** 作品の切り替え・確定・一覧からの移動を同期し、ロック中は下書きを保つ。@param state 本体の確定値と編集状態 @returns なし */
  function sync(state: FilterState): void {
    const previous = committed;
    if (previous?.session !== state.session) {
      draft = new Set(state.off);
      pending = false;
    } else {
      // 一覧からの移動ではコメントだけが変わる。ほかの未確定のチェックを保つ。
      const changed = previous.off.length !== state.off.length ||
        state.off.some(/** 新たな対象外を探す。@param id 項目 @returns 追加されたか */ id => !previous.off.includes(id));
      if (pending && changed) {
        draft = new Set(state.off);
        pending = false;
      } else if (previous.off.includes('comment') && !state.off.includes('comment')) {
        draft.delete('comment');
      }
    }
    if (state.locked) pending = false;
    committed = state;
    render();
  }
  window.addEventListener('beforeunload', /** 未確定で閉じる場合は本体に破棄確認を求める。@param event 閉じる操作 @returns なし */ event => {
    if (dirty()) { event.preventDefault(); event.returnValue = ''; }
  });
  render();
  window.filterPanel!.listen(sync);
}
