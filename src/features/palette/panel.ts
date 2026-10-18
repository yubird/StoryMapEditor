import type { MapDocument } from '../../models/map.ts';
import { paletteColor, type ColoredItem, type PaletteScope } from './palette.ts';

/** 右ペインにモード別パレットを描き、選択対象の色名を表示する。@param host パレット領域 @param doc 文書 @param scope 編集モード @param selected 色付き選択対象 @returns なし */
export function renderPalette(host: HTMLElement, doc: MapDocument, scope: PaletteScope, selected?: ColoredItem): void {
  host.replaceChildren(); const heading = document.createElement('h3'); heading.textContent = `${scope === 'map' ? '地域' : '間取り'}のカラーパレット`; host.append(heading);
  const name = document.createElement('p'); name.id = 'palette-selection'; name.className = 'hint'; name.textContent = selected?.paletteId ? `選択中の色：${paletteColor(doc, scope, selected.paletteId).name}` : selected ? 'パレットから色を選択' : '現在のモードのパレットを表示'; host.append(name);
  const open = document.createElement('button'); open.dataset.action = 'palette'; open.textContent = 'カラーパレットを表示'; host.append(open);
  if (selected) { const choose = document.createElement('button'); choose.dataset.action = 'palette-select'; choose.textContent = 'パレットから色を選択'; host.append(choose); }
}
