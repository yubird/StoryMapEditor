/**
 * @file 行・列の選択範囲を更新し、選択状態と表示文を求める。
 * @see [行列の編集](../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import { columnName } from '../../utils/grid.ts';
import type { Cell } from '../../models/map.ts';

export interface LineSelection {
  kind: 'line';
  axis: 'x' | 'y';
  index: number;
  anchor: number;
}

/**
 * 見出しクリックで単独選択または基点からの連続選択を作る。
 * @param previous 直前の行列選択
 * @param axis 選択軸
 * @param index クリック位置
 * @param extend Shiftで範囲を延長するか
 * @param preserve 範囲内の右クリックで選択を維持するか
 * @returns 新選択。
 */
export function selectLine(
  previous: LineSelection | null,
  axis: 'x' | 'y',
  index: number,
  extend: boolean,
  preserve = false,
): LineSelection {
  if (previous?.axis === axis) {
    const { start, end } = lineRange(previous);
    if (preserve && !extend && index >= start && index <= end) {
      return previous;
    }
    if (extend) {
      return { kind: 'line', axis, index, anchor: previous.anchor };
    }
  }
  return { kind: 'line', axis, index, anchor: index };
}

/**
 * 選択の順方向の範囲を取得する。
 * @param selection 行列選択
 * @returns 始点・終点・基準セル数。
 */
export function lineRange(selection: LineSelection): { start: number; end: number; count: number } {
  const start = Math.min(selection.anchor, selection.index);
  const end = Math.max(selection.anchor, selection.index);
  return { start, end, count: end - start + 1 };
}

/**
 * キャンバス上の位置が選択した行列帯に入るかを調べる。
 * @param selection 行列選択
 * @param at 分割セル位置
 * @param division 分割数
 * @returns 選択帯内か。
 */
export function lineContainsCell(selection: LineSelection, at: Cell, division: number): boolean {
  const { start, end } = lineRange(selection);
  const index = Math.floor(at[selection.axis] / division);
  return index >= start && index <= end;
}

/**
 * 行列選択の範囲を表示する。
 * @param selection 行列選択
 * @param alphabet 列名をアルファベットにするか
 * @returns 説明文。
 */
export function lineSelectionText(selection: LineSelection, alphabet = true): string {
  const { start, end, count } = lineRange(selection);
  const unit = selection.axis === 'x' ? '列' : '行';
  const first = selection.axis === 'x' && alphabet ? columnName(start) : String(start + 1);
  const last = selection.axis === 'x' && alphabet ? columnName(end) : String(end + 1);
  return count === 1 ? `${unit}${first}を選択` : `${unit}${first}〜${last}（${count}${unit}）を選択`;
}
