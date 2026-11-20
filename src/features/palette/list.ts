import type { PaletteColor } from './palette.ts';

/** 色と名称を併記する共通一覧を作る。@param entries 色定義 @param selected 選択中のID @param mode 一覧で提供する操作 @returns 一覧 */
export function paletteList(entries: PaletteColor[], selected?: string, mode: 'select' | 'edit' | 'view' = 'select'): HTMLElement {
  const list = document.createElement('div'); list.className = 'palette-list'; list.setAttribute('aria-label', 'カラーパレット一覧');
  for (const entry of entries) {
    const row = document.createElement(mode === 'select' ? 'button' : 'div'); row.className = 'palette-row'; row.dataset.paletteId = entry.id;
    if (row instanceof HTMLButtonElement) { row.type = 'button'; row.title = entry.name; row.setAttribute('aria-label', entry.name); row.setAttribute('aria-pressed', String(entry.id === selected)); }
    if (mode === 'edit') {
      const color = document.createElement('input'); color.type = 'color'; color.value = entry.color; color.name = 'color'; color.setAttribute('aria-label', `色 ${entry.name}`);
      const name = document.createElement('input'); name.name = 'name'; name.value = entry.name; name.required = true; name.readOnly = entry.id === entries[0].id; name.maxLength = 300; name.setAttribute('aria-label', `名称 ${entry.name}`); row.append(color, name);
      if (entry.id !== entries[0].id) {
        for (const [direction, symbol] of [['up', '↑'], ['down', '↓']]) {
          const move = document.createElement('button'); move.type = 'button'; move.textContent = symbol; move.dataset.paletteMove = direction; move.title = `${entry.name}を${direction === 'up' ? '上' : '下'}へ移動`; move.setAttribute('aria-label', move.title); move.disabled = direction === 'up' ? entry.id === entries[1].id : entry.id === entries[entries.length - 1].id; row.append(move);
        }
        const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = '×'; remove.dataset.paletteRemove = entry.id; remove.title = `${entry.name}を削除`; remove.setAttribute('aria-label', `${entry.name}を削除`); row.append(remove); }
    } else {
      const swatch = document.createElement('span'); swatch.className = 'palette-swatch'; swatch.style.backgroundColor = entry.color;
      const name = document.createElement('span'); name.textContent = entry.name; const color = document.createElement('small'); color.textContent = entry.color; row.append(swatch, name, color);
    }
    list.append(row);
  }
  return list;
}
