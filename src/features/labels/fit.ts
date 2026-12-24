import type { Bounds } from '../../models/map.ts';
import { CANVAS_METRICS } from '../canvas/metrics.ts';
import type { Writing } from './writing.ts';

/**
 * 名称を書字方向に沿って配置できる長さを求める。
 * @param area 要素の外接範囲
 * @param step 分割セルの画素数
 * @param writing 書字方向
 * @returns 使用可能な画素数
 */
export function labelLength(area: Bounds, step: number, writing?: Writing): number {
  return Math.max(0, (writing === 'vertical' ? area.height : area.width) * step - CANVAS_METRICS.text.paddingPx);
}

/**
 * 一行の表示文字と使用寸法を求める。
 * @param ctx フォント設定済みの計測先
 * @param name 元の名称
 * @param available 書字方向の表示長
 * @param size 文字の画素数
 * @param writing 書字方向
 * @returns 表示文字とその幅・高さ
 */
export function fitLabelLine(
  ctx: CanvasRenderingContext2D | null,
  name: string,
  available: number,
  size: number,
  writing?: Writing,
) {
  const vertical = writing === 'vertical';
  /**
   * 書字方向に沿った文字列長を得る。
   * @param value 表示候補
   * @returns 長さ（画素）
   */
  function length(value: string): number {
    return !vertical && ctx ? ctx.measureText(value).width : Array.from(value).length * size;
  }
  const full = length(name);
  let text = name;
  let extent = full;
  if (full > available) {
    const chars = Array.from(name);
    if (length('…') > available) {
      text = '';
      extent = 0;
    } else {
      let count = Math.max(0, Math.floor(available / size) - 1);
      if (!vertical && ctx) {
        let low = 0;
        let high = chars.length - 1;
        while (low < high) {
          const mid = Math.ceil((low + high) / 2);
          if (length(chars.slice(0, mid).join('') + '…') <= available) {
            low = mid;
          } else {
            high = mid - 1;
          }
        }
        count = low;
      }
      text = chars.slice(0, count).join('') + '…';
      extent = length(text);
    }
  }
  return { text, width: vertical ? size : extent, height: vertical ? extent : size };
}
