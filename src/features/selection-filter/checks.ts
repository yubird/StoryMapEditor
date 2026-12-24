import { ToolTooltip } from '../../components/tool-tooltip.ts';
import WaCheckbox from '@awesome.me/webawesome/dist/components/checkbox/checkbox.js';
import { selectionFilterGroups } from '../../components/tool-groups.ts';
import { renderToolIcon } from '../../components/tool-icons.ts';

const modeNames = { world: 'ワールド', region: '地域', floorplan: '間取り' };

/**
 * 通常の選択画面と下書き画像の調整欄に共通のチェック項目を作る。
 * @param container 一覧の挿入先
 * @param headingTag グループ見出しの階層
 * @param excluded この一覧でオフにした項目
 * @param change 操作後に画面を更新する処理
 * @returns チェックと操作可否を同期する処理
 */
export function mountFilterChecks(
  container: HTMLElement,
  headingTag: 'h2' | 'h4',
  excluded: Set<string>,
  change: () => void,
): (busy?: boolean) => void {
  container.classList.add('filter-checks');
  const checks = new Map<WaCheckbox, string[]>();
  /**
   * 一括・個別操作を一覧の状態に反映する。
   * @param name 表示名
   * @param ids 対象
   * @param tool 個別項目のアイコンに使うツールID
   * @returns チェックボックス
   */
  function checkbox(name: string, ids: string[], tool?: string): WaCheckbox {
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
    box.addEventListener(
      'change',
      /**
       * 対象項目と見出しを連動させる。
       * @param なし
       * @returns なし
       */
      () => {
        for (const id of ids) {
          if (box.checked) {
            excluded.delete(id);
          } else {
            excluded.add(id);
          }
        }
        change();
      },
    );
    return box;
  }
  for (const [title, entries] of selectionFilterGroups()) {
    const section = document.createElement('section');
    const heading = document.createElement(headingTag);
    const ids: string[] = [];
    for (const item of entries) {
      ids.push(item.id);
    }
    heading.append(checkbox(title, ids));
    section.append(heading);
    for (const item of entries) {
      const box = checkbox(item.label, [item.id], item.id);
      const names = item.modes.map(
        /**
         * 適用先を日本語にする。
         * @param mode 図面
         * @returns 表示名
         */
        mode => modeNames[mode],
      );
      box.dataset.tooltip = names.join('・') + 'に適用されます';
      ToolTooltip.shared().attach(box);
      section.append(box);
    }
    container.append(section);
  }
  /**
   * 見出しの一部選択と各項目のチェックを更新する。
   * @param busy 操作をロックするか
   * @returns なし
   */
  function render(busy = false): void {
    for (const [box, ids] of checks) {
      let off = 0;
      for (const id of ids) {
        if (excluded.has(id)) {
          off++;
        }
      }
      box.checked = off === 0;
      box.indeterminate = off > 0 && off < ids.length;
      box.disabled = busy;
    }
  }
  return render;
}
