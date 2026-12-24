import { PRESET_LIMIT } from '../../models/presets.ts';
import { focusRendered } from '../../utils/element.ts';
import { presetSummary } from '../../components/inspector-details.ts';
import { movePresetRow, upsertById } from '../../utils/list.ts';
import type { MountPanel } from '../../app/extension-panels.ts';
import { PanelActions } from '../../components/panel-actions.ts';
import { labelButton, pressButton, themedButton } from '../../components/themed-button.ts';
import { mountDropdown } from '../../components/themed-dropdown.ts';
import { WaInput, WaNumberInput, numberStepperIcons } from '../../components/themed-input.ts';
import { ledBrightnessLabel, standard, surfaces, watts, type Preset, type Surface } from './model.ts';

/**
 * 一覧から選ぶ入力欄を作る。
 * @param name ラベル
 * @param values 候補
 * @param value 選択値
 * @param labels 候補の表示名
 * @returns ラベルと入力
 */
function choice(name: string, values: string[], value: string, labels = values) {
  const label = document.createElement('label');
  const select = document.createElement('select');
  label.textContent = name;
  for (const [index, option] of values.entries()) {
    select.add(new Option(labels[index], option));
  }
  select.value = value;
  select.setAttribute('aria-label', name);
  label.append(select);
  mountDropdown(select, name);
  return { label, select };
}

/**
 * 光源プリセットの下書きを既存の拡張パネルに表示する。
 * @param presets 作品内の一覧
 * @param save 確定する処理
 * @param mount パネルの取り付け先
 * @returns 閉じるまでの処理
 */
export async function openLightPresets(
  presets: Preset[],
  save: (next: Preset[]) => void,
  mount: MountPanel,
): Promise<void> {
  const dialog = document.createElement('dialog');
  const form = document.createElement('form');
  dialog.className = 'fixture-preset-editor';
  dialog.setAttribute('aria-label', '光源プリセット');
  dialog.append(form);
  let draft = structuredClone(presets);
  let index = 0;
  let item: Preset | null = null;
  const actions = new PanelActions(apply, reset);
  /**
   * 個別編集に未確定の変更があるか確認する。
   * @param なし
   * @returns 差分があるか
   */
  function itemDirty() {
    return !!item && JSON.stringify(item) !== JSON.stringify(draft[index]);
  }
  /**
   * 一覧と個別編集の変更を確認する。
   * @param なし
   * @returns 差分があるか
   */
  function dirty() {
    return itemDirty() || JSON.stringify(draft) !== JSON.stringify(presets);
  }
  /**
   * 現在のモードの確定・取消を更新する。
   * @param なし
   * @returns なし
   */
  function refresh() {
    actions.update(item ? itemDirty() : dirty(), false, !!item);
  }
  /**
   * 個別編集または一覧の変更を保存する。
   * @param なし
   * @returns なし
   */
  function apply() {
    if (!form.reportValidity()) {
      return;
    }
    if (item) {
      const value = { ...item, name: item.name.trim() };
      const next = upsertById(presets, value);
      save(next);
      presets = next;
      draft = upsertById(draft, value);
      index = draft.indexOf(value);
      item = null;
    } else {
      const next = structuredClone(draft);
      save(next);
      presets = next;
    }
    render();
  }
  /**
   * 表示中のモードの変更だけを取り消す。
   * @param なし
   * @returns なし
   */
  function reset() {
    if (item) {
      item = null;
    } else {
      draft = structuredClone(presets);
      index = 0;
    }
    render();
  }
  /**
   * 現在行を選択する。
   * @param i 行番号
   * @returns なし
   */
  function select(i: number) {
    index = i;
    render();
    void focusRendered(form.querySelector<ReturnType<typeof themedButton>>('.fixture-preset-name[aria-pressed=true]'));
  }
  /**
   * 選択した光源の編集を開始する。
   * @param なし
   * @returns なし
   */
  function edit() {
    item = structuredClone(draft[index]);
    render();
  }
  /**
   * 一覧へ追加する光源の編集を開始する。
   * @param なし
   * @returns なし
   */
  function add() {
    item = { ...standard, id: crypto.randomUUID(), name: '新しい光源', height: 150 };
    render();
  }
  /**
   * 選択したユーザー定義を削除する。
   * @param i 削除する行
   * @returns なし
   */
  function remove(i: number) {
    draft.splice(i, 1);
    index = index === i ? 0 : index - Number(i < index);
    render();
  }
  /**
   * 行の順序を変更して選択を維持する。
   * @param i 元の行
   * @param delta 移動量
   * @returns なし
   */
  function move(i: number, delta: -1 | 1) {
    const selected = draft[index];
    if (!movePresetRow(draft, i, delta)) {
      return;
    }
    index = draft.indexOf(selected);
    render();
  }
  /**
   * 一覧と選択中のフォームを表示する。
   * @param なし
   * @returns なし
   */
  function render() {
    const heading = document.createElement('h2');
    heading.textContent = '光源プリセット';
    const list = document.createElement('div');
    list.className = 'fixture-preset-list';

    for (const [i, preset] of draft.entries()) {
      const button = themedButton(preset.name, select.bind(null, i));
      button.className = 'fixture-preset-name';
      button.disabled = !!item;
      pressButton(button, i === index && (!item || item.id === preset.id));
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
    const current = item ?? draft[index];
    const group = document.createElement('div');
    group.className = 'panel-list-group';
    group.append(list);
    const plus = themedButton('追加する', add);
    plus.disabled = !!item || presets.length >= PRESET_LIMIT;
    group.append(plus);
    const detail = document.createElement('section');
    detail.className = 'fixture-preset-detail light-preset-fields';
    if (item) {
      detail.append(...fields(item));
    } else {
      detail.append(
        presetSummary([
          ['名称', current.name],
          ['設置面', current.surface],
          ['高さ', current.surface === '天井' ? '設置先の天井高' : current.height + ' cm'],
          ['明るさの目安', ledBrightnessLabel(current.watts)],
        ]),
      );
      const button = themedButton('編集', edit);
      button.disabled = index === 0;
      detail.append(button);
    }
    form.replaceChildren(heading, group, detail);
    form.append(actions.element);
    refresh();
  }
  /**
   * 個別編集用の入力欄を作る。
   * @param current 編集中の光源
   * @returns 入力欄
   */
  function fields(current: Preset): HTMLElement[] {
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
    const surface = choice('設置面', [...surfaces], current.surface);
    const power = choice('明るさの目安', watts.map(String), String(current.watts), watts.map(ledBrightnessLabel));
    const height = new WaNumberInput();
    height.label = '高さ（cm）';
    height.value = String(current.height ?? 150);
    height.min = 10;
    height.max = current.surface === '壁・塀' ? 180 : 1000;
    height.step = 10;
    height.required = true;
    numberStepperIcons(height);
    height.addEventListener(
      'input',
      /**
       * 設置高を更新する。
       * @param なし
       * @returns なし
       */
      () => {
        current.height = Number(height.value);
        refresh();
      },
    );
    surface.select.addEventListener(
      'change',
      /**
       * 設置面に合わせて入力欄を切り替える。
       * @param なし
       * @returns なし
       */
      () => {
        current.surface = surface.select.value as Surface;
        if (current.surface === '天井') {
          current.height = 220;
        } else {
          current.height = Math.min(current.height ?? 150, current.surface === '壁・塀' ? 180 : 1000);
        }
        render();
      },
    );
    power.select.addEventListener(
      'change',
      /**
       * 明るさの目安を更新する。
       * @param なし
       * @returns なし
       */
      () => {
        current.watts = Number(power.select.value);
        refresh();
      },
    );
    return current.surface === '天井' ? [name, surface.label, power.label] : [name, surface.label, height, power.label];
  }
  render();
  await new Promise<void>(
    /**
     * パネルの終了を待つ。
     * @param resolve 終了処理
     * @returns なし
     */
    resolve => {
      mount({ element: dialog, dirty, discard: resolve });
      dialog.show();
    },
  );
}
