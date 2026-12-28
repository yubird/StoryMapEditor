import { themedButton } from '../../components/themed-button.ts';
import type { ColoredItem } from './palette.ts';
import type { Facility, NameRange } from '../../models/map.ts';
import type { PlanObject } from '../placed-assets/objects.ts';

/**
 * 地域・間取りともに駅は標準色で表示し、パレットの編集対象から外す。
 * @param item 選択中の配置物
 * @returns 色を選択できるか
 */
export function canChooseColor(item: Facility | NameRange | PlanObject): boolean {
  return !('kind' in item && item.kind === 'station');
}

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
