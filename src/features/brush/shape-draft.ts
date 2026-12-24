import type { Cell, CellKey } from '../../models/map.ts';
import { cell, key } from '../../utils/grid.ts';
import { enclosedFill } from './fill.ts';

interface Stroke {
  added: Set<CellKey>;
  removed: Set<CellKey>;
}

/** 作品の形状に触れず、下書きの1操作ごとの差分を管理する。 */
export class ShapeDraft {
  private readonly original: ReadonlySet<CellKey>;
  readonly cells: Set<CellKey>;
  private readonly gridOrigin: Cell;
  readonly offset: Cell;
  private undo: Stroke[] = [];
  private redo: Stroke[] = [];
  private stroke: Stroke | null = null;
  private outline: CellKey[] | null = null;

  /**
   * 形状をペンとブラシが使う整数の図面格子へ移す。
   * @param values 元の形状セル
   * @param origin 元の座標原点
   * @returns 下書き
   */
  constructor(values: CellKey[], origin: Cell) {
    this.gridOrigin = { x: Math.floor(origin.x), y: Math.floor(origin.y) };
    this.offset = { x: origin.x - this.gridOrigin.x, y: origin.y - this.gridOrigin.y };
    const original = new Set<CellKey>();
    for (const value of values) {
      const at = cell(value);
      original.add(key(at.x + this.gridOrigin.x, at.y + this.gridOrigin.y));
    }
    this.original = original;
    this.cells = new Set(original);
  }

  /**
   * 現在の外周描画に使うセル配列を返す。
   * @param なし
   * @returns 図面格子のセル
   */
  outlineCells(): CellKey[] {
    return (this.outline ??= [...this.cells]);
  }

  /**
   * 確定する形状を元の座標系で返す。
   * @param なし
   * @returns 形状セル
   */
  result(): CellKey[] {
    const result: CellKey[] = [];
    for (const value of this.cells) {
      const at = cell(value);
      result.push(key(at.x - this.gridOrigin.x, at.y - this.gridOrigin.y));
    }
    return result;
  }

  /**
   * 現在の形状と編集前の形状を比較する。
   * @param なし
   * @returns 形状が変わったか
   */
  changed(): boolean {
    if (this.cells.size !== this.original.size) {
      return true;
    }
    for (const value of this.cells) {
      if (!this.original.has(value)) {
        return true;
      }
    }
    return false;
  }

  /**
   * ブラシの1操作を開始する。
   * @param なし
   * @returns なし
   */
  begin(): void {
    this.stroke = { added: new Set(), removed: new Set() };
  }

  /**
   * 操作セルを現在の下書きに適用する。
   * @param values 操作セル
   * @param erase 消去するか
   * @returns なし
   */
  apply(values: Iterable<CellKey>, erase = false): void {
    const stroke = this.stroke!;
    for (const value of values) {
      if (erase) {
        if (this.cells.delete(value)) {
          if (!stroke.added.delete(value)) {
            stroke.removed.add(value);
          }
          this.outline = null;
        }
      } else if (!this.cells.has(value)) {
        this.cells.add(value);
        if (!stroke.removed.delete(value)) {
          stroke.added.add(value);
        }
        this.outline = null;
      }
    }
  }

  /**
   * 閉じた下書きの内側を求める。
   * @param at 起点
   * @param cols 編集列数
   * @param rows 編集行数
   * @returns 内側のセル、未閉塞ならnull
   */
  fill(at: Cell, cols: number, rows: number): CellKey[] | null {
    return enclosedFill(at, cols, rows, this.cells.has.bind(this.cells));
  }

  /**
   * 今回の操作を履歴に入れる。
   * @param なし
   * @returns なし
   */
  end(): void {
    const stroke = this.stroke;
    this.stroke = null;
    if (!stroke || (!stroke.added.size && !stroke.removed.size)) {
      return;
    }
    this.undo.push(stroke);
    this.redo.length = 0;
  }

  /**
   * 未完了のストロークを戻す。
   * @param なし
   * @returns ストロークがあったか
   */
  cancelStroke(): boolean {
    if (!this.stroke) {
      return false;
    }
    this.applyStroke(this.stroke, 'undo');
    this.stroke = null;
    return true;
  }

  /**
   * 下書きの履歴を操作できるか返す。
   * @param direction 履歴の方向
   * @returns 操作できるか
   */
  canReplay(direction: 'undo' | 'redo'): boolean {
    return this[direction].length > 0;
  }

  /**
   * 下書きでのみ1操作を戻す、またはやり直す。
   * @param direction 履歴の方向
   * @returns なし
   */
  replay(direction: 'undo' | 'redo'): void {
    this.cancelStroke();
    const stroke = this[direction].pop();
    if (!stroke) {
      return;
    }
    this.applyStroke(stroke, direction);
    this[direction === 'undo' ? 'redo' : 'undo'].push(stroke);
  }

  /**
   * ストロークの差分を適用する。
   * @param stroke 操作差分
   * @param direction 履歴の方向
   * @returns なし
   */
  private applyStroke(stroke: Stroke, direction: 'undo' | 'redo'): void {
    const [add, remove] = direction === 'undo' ? [stroke.removed, stroke.added] : [stroke.added, stroke.removed];
    for (const value of remove) {
      this.cells.delete(value);
    }
    for (const value of add) {
      this.cells.add(value);
    }
    if (add.size || remove.size) {
      this.outline = null;
    }
  }
}
