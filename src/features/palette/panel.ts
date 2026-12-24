import { themedButton } from '../../components/themed-button.ts';
import type { ColoredItem } from './palette.ts';

/**
 * 色付きの選択対象を変更する操作を表示する。
 * @param host パレット領域
 * @param selected 色付き選択対象
 * @returns なし
 */
export function renderPalette(host: HTMLElement, selected?: ColoredItem): void {
  host.replaceChildren();
  if (!selected) {
    return;
  }
  const choose = themedButton('色を選択');
  choose.type = 'button';
  choose.dataset.action = 'palette-select';
  host.append(choose);
}
