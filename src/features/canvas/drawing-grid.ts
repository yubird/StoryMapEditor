import type { Edge } from '../../models/map.ts';

type Axis = 'x' | 'y';
type LineId = number | string;
export type DrawingGrid = Readonly<Partial<Record<Axis, readonly LineId[]>>>;
interface GridDrawing {
  cols: number;
  rows: number;
  editGrid?: DrawingGrid;
}
export type PixelMapping = Readonly<Partial<Record<Axis, Int32Array>>>;

/**
 * 操作前の基準行・列の識別子を取得する。
 * @param grid 編集中の座標の対応
 * @param axis 軸
 * @param size 行・列数
 * @returns 識別子の列
 */
function lines(grid: DrawingGrid | undefined, axis: Axis, size: number): readonly LineId[] {
  return (
    grid?.[axis] ??
    Array.from(
      { length: size },
      /**
       * 初回読み込み時の識別子を得る。
       * @param _ 未使用
       * @param index 元の位置
       * @returns 識別子
       */
      (_, index) => index,
    )
  );
}

/**
 * 行・列の編集を記録する。履歴と共有するため既存の識別子配列はコピーする。
 * @param drawing 編集する図面
 * @param axis 軸
 * @param start 開始位置
 * @param removed 削除数
 * @param added 追加数
 * @returns なし
 */
export function editDrawingGrid(drawing: GridDrawing, axis: Axis, start: number, removed: number, added = 0): void {
  if (!drawing.editGrid) {
    return;
  }
  const current = lines(drawing.editGrid, axis, axis === 'x' ? drawing.cols : drawing.rows);
  const prefix = added ? crypto.randomUUID() + '/' : '';
  const inserted = Array.from(
    { length: added },
    /**
     * 新しい行・列を識別する。
     * @param _ 未使用
     * @param index 追加順
     * @returns 識別子
     */
    (_, index) => prefix + index,
  );
  drawing.editGrid = {
    ...drawing.editGrid,
    [axis]: [...current.slice(0, start), ...inserted, ...current.slice(start + removed)],
  };
}

/**
 * 四辺への追加を記録する。
 * @param drawing 編集する図面
 * @param edge 追加する端
 * @param count 追加数
 * @returns なし
 */
export function extendDrawingGrid(drawing: GridDrawing, edge: Edge, count: number): void {
  const axis = edge === 'left' || edge === 'right' ? 'x' : 'y';
  const start = edge === 'right' ? drawing.cols : edge === 'bottom' ? drawing.rows : 0;
  editDrawingGrid(drawing, axis, start, 0, count);
}

/**
 * 元の図面の基準セルを現在の位置へ対応付ける。
 * @param source 保存元の編集座標
 * @param target 現在の編集座標
 * @param original 元のピクセル寸法
 * @param current 現在のピクセル寸法
 * @param division 基準セルの分割数
 * @returns 各軸の位置対応。削除済みは-1
 */
export function mapDrawingGrid(
  source: DrawingGrid | undefined,
  target: DrawingGrid | undefined,
  original: { width: number; height: number },
  current: { width: number; height: number },
  division: number,
): PixelMapping {
  const result: Partial<Record<Axis, Int32Array>> = {};
  for (const axis of ['x', 'y'] as const) {
    if (source?.[axis] === target?.[axis]) {
      continue;
    }
    const field = axis === 'x' ? 'width' : 'height';
    const oldSize = original[field] / division;
    const newSize = current[field] / division;
    if ((source?.[axis] && source[axis].length !== oldSize) || (target?.[axis] && target[axis].length !== newSize)) {
      continue;
    }
    const positions = new Map<LineId, number>();
    for (const [index, id] of lines(target, axis, newSize).entries()) {
      positions.set(id, index);
    }
    const mapped = new Int32Array(oldSize);
    for (const [index, id] of lines(source, axis, oldSize).entries()) {
      mapped[index] = positions.get(id) ?? -1;
    }
    result[axis] = mapped;
  }
  return result;
}
