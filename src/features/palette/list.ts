import '@awesome.me/webawesome/dist/components/button-group/button-group.js';
import { labelButton, pressButton, themedButton } from '../../components/themed-button.ts';
import { labelInput, WaInput } from '../../components/themed-input.ts';
import type { PaletteColor } from './palette.ts';

/** 色と名称を併記する共通一覧を作る。@param entries 色定義 @param selected 選択中のID @param mode 一覧で提供する操作 @returns 一覧 */
export function paletteList(entries: PaletteColor[], selected?: string, mode: 'select' | 'edit' = 'select'): HTMLElement {
  const list = mode === 'select' ? document.createElement('wa-button-group') : document.createElement('div');
  list.className = 'palette-list';
  if (mode === 'select') list.setAttribute('orientation', 'vertical'); list.setAttribute('aria-label', 'カラーパレット一覧');
  for (const entry of entries) {
    const row = mode === 'select' ? themedButton('') : document.createElement('div'); row.className = 'palette-row'; row.dataset.paletteId = entry.id;
    if (row.matches('wa-button')) { row.title = entry.name; const button = row as ReturnType<typeof themedButton>; labelButton(button, entry.name); pressButton(button, entry.id === selected); }
    if (mode === 'edit') {
      const color = document.createElement('input'); color.type = 'color'; color.value = entry.color; color.name = 'color'; color.setAttribute('aria-label', `色 ${entry.name}`);
      const name = new WaInput(); name.setAttribute('name', 'name'); name.value = entry.name; name.required = true; name.readonly = entry.id === entries[0].id; name.maxlength = 300; labelInput(name, `名称 ${entry.name}`); row.append(color, name);
      if (entry.id !== entries[0].id) {
        for (const [direction, symbol] of [['up', '↑'], ['down', '↓']]) {
          const move = themedButton(symbol); move.dataset.paletteMove = direction; move.title = `${entry.name}を${direction === 'up' ? '上' : '下'}へ移動`; labelButton(move, move.title); move.disabled = direction === 'up' ? entry.id === entries[1].id : entry.id === entries[entries.length - 1].id; row.append(move);
        }
        const remove = themedButton('×'); remove.dataset.paletteRemove = entry.id; remove.title = `${entry.name}を削除`; labelButton(remove, remove.title); row.append(remove); }
    } else {
      const swatch = document.createElement('span'); swatch.className = 'palette-swatch'; swatch.style.backgroundColor = entry.color;
      const name = document.createElement('span'); name.textContent = entry.name; const color = document.createElement('small'); color.textContent = entry.color; row.append(swatch, name, color);
    }
    list.append(row);
  }
  return list;
}
