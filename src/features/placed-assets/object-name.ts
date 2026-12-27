/**
 * @file 家具・景観の実形状に収まる名称と表示位置を求める。
 * @see [家具・景観・駅と光源](../../../docs/specs/L5/editor.placed-objects.md)
 */
import type { Cell, CellKey } from '../../models/map.ts';
import type { PlanObject } from './objects.ts';
import { cell, key, point, position } from '../../utils/grid.ts';
import { trimmedBounds } from './shape-bounds.ts';
import { shapeMembership } from '../canvas/shape-index.ts';
import { CANVAS_METRICS } from '../canvas/metrics.ts';
import { fitLabelLine } from '../labels/fit.ts';

const objectNamePadding = 0.06;
/**
 * 横書き・縦書きの名称を表示幅へ合わせ、収まらない末尾を省略する。
 * @param name 名称
 * @param available 使用可能な長さ
 * @param ctx 描画先
 * @param vertical 縦書きか
 * @param size 文字高
 * @returns 表示する名称
 */
export function fitObjectName(
  name: string,
  available: number,
  ctx: CanvasRenderingContext2D,
  vertical: boolean,
  size: number,
): string {
  return fitLabelLine(ctx, name, available, size, vertical ? 'vertical' : 'horizontal').text;
}
/**
 * 名称中心の周囲で文字の厚み全体が収まる連続セルを調べ、表示文字を決める。
 * @param ctx フォント設定済みの描画先
 * @param item 設置物
 * @param center 原点相対の名称中心
 * @param step 分割セル画素
 * @param size 文字の画素数
 * @returns 表示文字
 */
export function objectDisplayName(
  ctx: CanvasRenderingContext2D,
  item: PlanObject,
  center: Cell,
  step: number,
  size: number,
): string {
  if (!item.name) {
    return '';
  }
  const vertical = item.writing === 'vertical';
  const along = vertical ? center.y : center.x;
  const across = vertical ? center.x : center.y;
  const length = vertical ? Array.from(item.name).length * size : ctx.measureText(item.name).width;
  const padding = objectNamePadding;
  const thickness = size / step / 2 + padding;
  if (item.rectTrim) {
    const box = trimmedBounds(item.cells, { x: 0, y: 0 }, item.rectTrim);
    const extent = vertical ? box.height : box.width;
    const depth = vertical ? box.width : box.height;
    if (across < thickness || across + thickness > depth) {
      return '';
    }
    const available = 2 * (Math.min(along, extent - along) - padding) * step;
    return length <= available ? item.name : fitObjectName(item.name, available, ctx, vertical, size);
  }
  const radius = length / step / 2 + padding;
  const cells = shapeMembership(item.cells);
  /**
   * 書字方向の一列が文字の厚み全体を覆うか調べる。
   * @param column 書字方向の分割セル位置
   * @returns 全セルが形状に含まれるか
   */
  function covered(column: number): boolean {
    for (let row = Math.floor(across - thickness); row < Math.ceil(across + thickness); row++) {
      const at: CellKey = vertical ? key(row, column) : key(column, row);
      if (!cells.has(at)) {
        return false;
      }
    }
    return true;
  }
  let start = Math.floor(along);
  let end = start;
  while (end < Math.ceil(along + radius) && covered(end)) {
    end++;
  }
  while (start > Math.floor(along - radius) && covered(start - 1)) {
    start--;
  }
  const available = 2 * (Math.min(along - start, end - along) - padding) * step;
  return length <= available ? item.name : fitObjectName(item.name, available, ctx, vertical, size);
}

/**
 * 通常の中央で全文が収まらない場合、文字の厚みが入る連続セルから名称中心を選ぶ。
 * @param ctx 計測先
 * @param item 原点を正規化し通常の中央を設定した設置物
 * @param division 分割数
 * @returns なし
 */
export function fitCenteredObjectName(ctx: CanvasRenderingContext2D, item: PlanObject, division: number): void {
  if (item.rectTrim) {
    return;
  }
  const center = position(item.label, division);
  const step = CANVAS_METRICS.baseCellPx / division;
  ctx.save();
  ctx.font = `${item.fontSize}px sans-serif`;
  const fitsAtCenter = objectDisplayName(ctx, item, center, step, item.fontSize) === item.name;
  const vertical = item.writing === 'vertical';
  const full = (vertical ? Array.from(item.name).length * item.fontSize : ctx.measureText(item.name).width) / step;
  const minimum = Math.min(full, (vertical ? item.fontSize : ctx.measureText('…').width) / step);
  ctx.restore();
  if (fitsAtCenter) {
    return;
  }

  const along = vertical ? center.y : center.x;
  const across = vertical ? center.x : center.y;
  const half = item.fontSize / step / 2 + objectNamePadding;
  const cells = shapeMembership(item.cells);
  const rows = new Map<number, number[]>();
  for (const value of item.cells) {
    const { x, y } = cell(value);
    const row = vertical ? x : y;
    const column = vertical ? y : x;
    const columns = rows.get(row);
    if (columns) {
      columns.push(column);
    } else {
      rows.set(row, [column]);
    }
  }
  let bestLength = 0;
  let bestDistance = Infinity;
  /**
   * 連続区間に収まる長さを優先し、同じ長さなら中央に近い位置を採用する。
   * @param start 区間の左端または上端
   * @param end 区間の右端または下端
   * @param rowCenter 書字方向に直交する座標
   * @returns なし
   */
  function consider(start: number, end: number, rowCenter: number): void {
    const length = Math.min(full, end - start - 2 * objectNamePadding);
    if (length < minimum || length < bestLength) {
      return;
    }
    const inset = length / 2 + objectNamePadding;
    const at = Math.max(start + inset, Math.min(along, end - inset));
    const distance = (along - at) ** 2 + (across - rowCenter) ** 2;
    if (length === bestLength && distance >= bestDistance) {
      return;
    }
    bestLength = length;
    bestDistance = distance;
    item.label = vertical ? point(rowCenter, at, division) : point(at, rowCenter, division);
  }
  for (const [row, columns] of rows) {
    columns.sort(
      /**
       * セルを書字方向に並べる。
       * @param a 前者
       * @param b 後者
       * @returns 差
       */
      (a, b) => a - b,
    );
    // 整数境界を持つ帯の中心は整数か半整数に置ける。
    for (const rowCenter of [row, row + 0.5]) {
      let start = 0;
      let end = 0;
      for (const column of columns) {
        let covered = true;
        for (let r = Math.floor(rowCenter - half); r < Math.ceil(rowCenter + half); r++) {
          if (!cells.has(vertical ? key(r, column) : key(column, r))) {
            covered = false;
            break;
          }
        }
        if (!covered) {
          continue;
        }
        if (column !== end) {
          if (end > start) {
            consider(start, end, rowCenter);
          }
          start = column;
        }
        end = column + 1;
      }
      if (end > start) {
        consider(start, end, rowCenter);
      }
    }
  }
}
