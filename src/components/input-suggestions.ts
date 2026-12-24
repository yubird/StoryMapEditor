import type { WaInput } from './themed-input.ts';

/**
 * 自由入力を保ったまま、編集中の名称候補を入力欄から選べるようにする。
 * @param field 入力部品
 * @param names 使用中の候補
 * @returns 設定の完了
 */
export async function attachSuggestions(field: WaInput, names: readonly string[]): Promise<void> {
  await field.updateComplete;
  const input = field.input;
  const list = document.createElement('div');
  list.className = 'input-suggestions';
  list.id = 'suggestions-' + crypto.randomUUID();
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', '名称候補');
  list.hidden = true;
  field.after(list);
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'false');
  input.ariaControlsElements = [list];
  let active = -1;

  /**
   * 選択状態をクリアして候補を閉じる。
   * @param なし
   * @returns なし
   */
  function close(): void {
    list.hidden = true;
    active = -1;
    input.ariaActiveDescendantElement = null;
    input.setAttribute('aria-expanded', 'false');
  }

  /**
   * 入力値に一致する候補を表示する。
   * @param なし
   * @returns なし
   */
  function show(): void {
    close();
    list.replaceChildren();
    const query = input.value.toLocaleLowerCase();
    for (const name of names) {
      if (!name.toLocaleLowerCase().includes(query)) {
        continue;
      }
      const option = document.createElement('div');
      option.id = list.id + '-' + list.childElementCount;
      option.setAttribute('role', 'option');
      option.textContent = name;
      list.append(option);
    }
    list.hidden = !list.childElementCount;
    input.setAttribute('aria-expanded', String(!list.hidden));
  }

  /**
   * 選んだ名称を入力欄へ反映する。
   * @param option 選択候補
   * @returns なし
   */
  function choose(option: Element): void {
    field.value = option.textContent;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    close();
  }

  input.addEventListener('input', show);
  input.addEventListener('click', show);
  input.addEventListener('blur', close);
  list.addEventListener(
    'mousedown',
    /**
     * 入力欄のフォーカスを保つ。
     * @param event 押下
     * @returns なし
     */
    event => event.preventDefault(),
  );
  list.addEventListener(
    'click',
    /**
     * クリックされた候補を選ぶ。
     * @param event クリック
     * @returns なし
     */
    event => {
      if (event.target instanceof Element && event.target.parentElement === list) {
        choose(event.target);
      }
    },
  );
  input.addEventListener(
    'keydown',
    /**
     * 候補の移動、確定、取消を処理する。
     * @param event キー入力
     * @returns なし
     */
    event => {
      if (event.isComposing || event.keyCode === 229) {
        return;
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        if (list.hidden) {
          show();
        }
        if (list.hidden) {
          return;
        }
        list.children[active]?.removeAttribute('aria-selected');
        const last = list.childElementCount - 1;
        active = event.key === 'ArrowDown' ? Math.min(active + 1, last) : active < 0 ? last : Math.max(0, active - 1);
        const option = list.children[active];
        option.setAttribute('aria-selected', 'true');
        input.ariaActiveDescendantElement = option;
        option.scrollIntoView({ block: 'nearest' });
      } else if (!list.hidden && event.key === 'Enter' && active >= 0) {
        choose(list.children[active]);
      } else if (!list.hidden && event.key === 'Escape') {
        close();
      } else {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
    },
  );
}
