import type { WaSelectEvent } from '@awesome.me/webawesome/dist/events/select.js';
import { allFloors, floorNumber } from '../../features/floorplan/floors.ts';
import type { Floorplan } from '../../features/floorplan/model.ts';
import WaDropdownItem from '@awesome.me/webawesome/dist/components/dropdown-item/dropdown-item.js';
import { themedDropdown } from '../../components/themed-dropdown.ts';

/**
 * 現在の階を表示し、複数階がある場合は一覧を表示する。
 * @param root 施設の間取り
 * @param level 表示中の階
 * @param change 階を切り替える処理
 * @returns パンくずの階表示
 */
export function levelBreadcrumb(root: Floorplan, level: string, change: (action: string) => void): HTMLElement {
  const floors = allFloors(root).sort(
    /**
     * 高い階を先に表示する。
     * @param left 左の階
     * @param right 右の階
     * @returns 表示順
     */
    (left, right) => floorNumber(right) - floorNumber(left),
  );
  const crumb = document.createElement('wa-breadcrumb-item');
  crumb.className = 'level-breadcrumb';
  if (floors.length === 1) {
    const label = document.createElement('span');
    label.slot = 'start';
    label.textContent = level;
    crumb.append(label);
    return crumb;
  }
  const { dropdown } = themedDropdown(level, `${level}の階一覧`);
  dropdown.id = 'floor-levels';
  for (const floor of floors) {
    const item = new WaDropdownItem();
    item.setAttribute('value', `plan-level-${floorNumber(floor) || 'b1'}`);
    item.textContent = floor.level;
    if (floor.level === level) {
      item.setAttribute('aria-current', 'true');
    }
    dropdown.append(item);
  }
  dropdown.addEventListener(
    'wa-select',
    /**
     * 選んだ階へ移動する。
     * @param event 階の選択
     * @returns なし
     */
    event => change(((event as WaSelectEvent).detail.item as WaDropdownItem).value),
  );
  crumb.append(dropdown);
  return crumb;
}
