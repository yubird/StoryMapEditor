import type { Cell, MapDocument, NameRange } from '../../models/map.ts';
import { bounds, cell, key, point, position } from '../../utils/grid.ts';

/**
 * 名称範囲と表示位置を同じ量だけ移動する。
 * @param initial 移動開始時の範囲
 * @param delta サブガイドセル単位の変位
 * @param grid 描画領域
 * @param fine 細かいセル単位か
 * @returns 移動後の範囲
 * @throws 範囲外へ出る場合
 */
export function moveNameRange(
  initial: NameRange,
  delta: Cell,
  grid: Pick<MapDocument, 'cols' | 'rows' | 'division'>,
  fine: boolean,
): NameRange {
  const step = fine ? 1 : grid.division;
  const dx = Math.round(delta.x / step) * step;
  const dy = Math.round(delta.y / step) * step;
  const b = bounds(initial.cells);
  const label = position(initial.label, grid.division);
  const x = label.x + dx;
  const y = label.y + dy;
  if (
    b.x + dx < 0 ||
    b.y + dy < 0 ||
    b.x + b.width + dx > grid.cols * grid.division ||
    b.y + b.height + dy > grid.rows * grid.division ||
    x < 0 ||
    y < 0 ||
    x >= grid.cols * grid.division ||
    y >= grid.rows * grid.division
  ) {
    throw new Error('描画領域の範囲外に出るため、名称範囲の移動を取り消しました。');
  }
  const cells: NameRange['cells'] = [];
  for (const at of initial.cells) {
    const p = cell(at);
    cells.push(key(p.x + dx, p.y + dy));
  }
  return { ...initial, cells, label: point(x, y, grid.division) };
}
