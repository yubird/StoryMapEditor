/**
 * @file 光源と移動手段のプリセット一覧と名称入力を構成する。
 * @see [拡張パネル](../../docs/specs/L4/ui.application-menu.md)
 */
import { PRESET_LIMIT } from '../models/presets.ts';
import { focusRendered } from '../utils/element.ts';
import { movePresetRow } from '../utils/list.ts';
import { labelButton, pressButton, themedButton } from './themed-button.ts';
import { WaInput } from './themed-input.ts';

interface PresetListOptions {
  form: HTMLFormElement;
  draft: { id: string; name: string }[];
  selectedIndex: number;
  item: { id: string } | null;
  savedCount: number;
  showRow: (index: number) => void;
  add: () => void;
  remove: (index: number) => void;
}

/**
 * 標準の先頭行を固定し、個別編集中は一覧操作を止める。
 * @param options 表示中の下書き、選択位置、確定済みの件数と各パネルの操作
 * @returns 一覧と追加ボタン
 */
export function presetList(options: PresetListOptions): HTMLElement {
  const { form, draft, selectedIndex, item, savedCount, showRow, add, remove } = options;
  /**
   * 行の選択後に再描画されたボタンへフォーカスを戻す。
   * @param index 選択する行
   * @returns なし
   */
  function select(index: number): void {
    showRow(index);
    void focusRendered(form.querySelector<ReturnType<typeof themedButton>>('.fixture-preset-name[aria-pressed=true]'));
  }
  /**
   * 移動対象とは別の行を選択している場合も、同じ項目を選び続ける。
   * @param index 移動する行
   * @param delta 上下の移動量
   * @returns なし
   */
  function move(index: number, delta: -1 | 1): void {
    const selected = draft[selectedIndex];
    if (movePresetRow(draft, index, delta)) {
      showRow(draft.indexOf(selected));
    }
  }
  const list = document.createElement('div');
  list.className = 'fixture-preset-list';

  for (const [i, preset] of draft.entries()) {
    const button = themedButton(preset.name, select.bind(null, i));
    button.className = 'fixture-preset-name';
    button.disabled = !!item;
    pressButton(button, i === selectedIndex && (!item || item.id === preset.id));
    const row = document.createElement('div');
    row.className = 'fixture-preset-row';
    row.append(button);
    if (i) {
      const up = themedButton('↑', move.bind(null, i, -1));
      const down = themedButton('↓', move.bind(null, i, 1));
      const del = themedButton('×', remove.bind(null, i));
      labelButton(up, preset.name + 'を上へ');
      labelButton(down, preset.name + 'を下へ');
      labelButton(del, preset.name + 'を削除');
      up.disabled = !!item || i === 1;
      down.disabled = !!item || i === draft.length - 1;
      del.disabled = !!item;
      row.append(up, down, del);
    }
    list.append(row);
  }
  const group = document.createElement('div');
  group.className = 'panel-list-group';
  group.append(list);
  const plus = themedButton('追加する', add);
  plus.disabled = !!item || savedCount >= PRESET_LIMIT;
  group.append(plus);
  return group;
}

/**
 * プリセット名の入力を下書きへ反映し、空白だけの名称を拒否する。
 * @param current 個別編集中の下書き
 * @param refresh 確定・取消ボタンの更新
 * @returns 名称欄
 */
export function presetNameInput(current: { name: string }, refresh: () => void): WaInput {
  const name = new WaInput();
  name.label = 'プリセット名';
  name.value = current.name;
  name.required = true;
  name.maxlength = 300;
  name.addEventListener(
    'input',
    /**
     * 名称の下書きを更新する。
     * @param なし
     * @returns なし
     */
    () => {
      current.name = name.value ?? '';
      name.setCustomValidity(current.name.trim() ? '' : '名称を入力してください。');
      refresh();
    },
  );
  return name;
}
