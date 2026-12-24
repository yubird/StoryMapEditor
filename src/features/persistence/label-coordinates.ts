import type { Cell, CellKey } from '../../models/map.ts';
import { bounds, center, point, position } from '../../utils/grid.ts';

type Drawing = Record<string, unknown>;

/**
 * ワイヤ形式・編集用形式の間で名称中心を変換する。
 * @param drawing セル復元済み図面
 * @param division 分割数
 * @param saving 保存用の相対座標にするか
 * @returns なし
 */
export function convertLabelCoordinates(drawing: Drawing, division: number, saving: boolean): void {
  for (const group of ['landmarks', 'regionPoints', 'directions']) {
    const markers = drawing[group];
    if (!Array.isArray(markers)) {
      continue;
    }
    for (const marker of markers) {
      if (saving) {
        marker.labelGap ??= 0;
      }
      if (!Number.isFinite(marker.labelGap) || marker.labelGap < 0) {
        throw new Error('名称の間隔が不正です。');
      }
    }
  }
  for (const group of ['labels', 'facilities', 'stations', 'objects', 'rooms', 'buildings']) {
    const items = drawing[group];
    if (!Array.isArray(items)) {
      continue;
    }
    for (const item of items) {
      if (group === 'objects' && 'labelSpace' in item) {
        throw new Error('設置物の座標形式が不正です。');
      }
      let origin: Cell;
      if (group === 'objects') {
        origin = { x: 0, y: 0 };
      } else if (group === 'buildings') {
        origin = item.anchor;
      } else if (group === 'facilities' || group === 'stations') {
        origin = position(item.origin, division);
      } else {
        origin = bounds(item.cells);
      }
      if (saving) {
        const label =
          group === 'buildings'
            ? (item.label as Cell)
            : position(item.label ?? center(item.cells as CellKey[], division), division);
        item.label = { x: label.x - origin.x, y: label.y - origin.y };
      } else {
        const offset = item.label;
        if (!offset || !Number.isFinite(offset.x) || !Number.isFinite(offset.y) || Object.keys(offset).length !== 2) {
          throw new Error('名称の相対座標が不正です。');
        }
        const x = origin.x + offset.x;
        const y = origin.y + offset.y;
        item.label = group === 'buildings' ? { x, y } : point(x, y, division);
      }
    }
  }
}
