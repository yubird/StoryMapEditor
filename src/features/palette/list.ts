import '@awesome.me/webawesome/dist/components/button-group/button-group.js';
import { labelButton, pressButton, themedButton } from '../../components/themed-button.ts';
import type { PaletteColor } from './palette.ts';

/**
 * 色と名称を併記する共通一覧を作る。
 * @param entries 色定義
 * @param selected 選択中のID
 * @param mode 一覧で提供する操作
 * @returns 一覧
 */
export function paletteList(
  entries: PaletteColor[],
  selected?: string,
  mode: 'select' | 'edit' = 'select',
): HTMLElement {
  const list = mode === 'select' ? document.createElement('wa-button-group') : document.createElement('div');
  list.className = mode === 'edit' ? 'palette-list fixture-preset-list' : 'palette-list';
  if (mode === 'select') {
    list.setAttribute('orientation', 'vertical');
  }
  list.setAttribute('aria-label', 'カラーパレット一覧');
  for (const entry of entries) {
    const row = mode === 'select' ? themedButton('') : document.createElement('div');
    row.className = mode === 'edit' ? 'palette-row fixture-preset-row' : 'palette-row';
    row.dataset.paletteId = entry.id;
    const button = mode === 'edit' ? themedButton('') : (row as ReturnType<typeof themedButton>);
    button.title = entry.name;
    labelButton(button, entry.name);
    pressButton(button, entry.id === selected);
    const swatch = document.createElement('span');
    swatch.className = 'palette-swatch';
    swatch.style.backgroundColor = entry.color;
    const name = document.createElement('span');
    name.textContent = entry.name;
    button.append(swatch, name);
    if (mode === 'edit') {
      button.className = 'fixture-preset-name';
      row.append(button);
      if (entry.id !== entries[0].id) {
        for (const [direction, symbol] of [
          ['up', '↑'],
          ['down', '↓'],
        ]) {
          const move = themedButton(symbol);
          move.dataset.paletteMove = direction;
          move.title = `${entry.name}を${direction === 'up' ? '上' : '下'}へ移動`;
          labelButton(move, move.title);
          move.disabled = direction === 'up' ? entry.id === entries[1].id : entry.id === entries[entries.length - 1].id;
          row.append(move);
        }
        const remove = themedButton('×');
        remove.dataset.paletteRemove = entry.id;
        remove.title = `${entry.name}を削除`;
        labelButton(remove, remove.title);
        row.append(remove);
      }
    }
    list.append(row);
  }
  return list;
}
