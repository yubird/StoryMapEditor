/**
 * @file ワールドの型と作成時の寸法・縮尺の条件を定義する。
 * @see [ワールドと地域の操作](../../../docs/specs/L5/editor.world.md)
 */
import { WORLD_MAX, WORLD_MIN, WORLD_SCALES, WORLD_STANDARD_MAX } from './limits.ts';

export interface WorldDocument {
  name: string;
  cols: number;
  rows: number;
  cellKilometers: (typeof WORLD_SCALES)[number];
  wideWorldApproved: boolean;
  north: 'top' | 'right' | 'bottom' | 'left';
}
export { WORLD_MAX, WORLD_MIN, WORLD_STANDARD_MAX };

/**
 * ワールド作成時の入力を検証する。
 * @param name 作品名
 * @param cols 列数
 * @param rows 行数
 * @param kilometers 縮尺
 * @param wide 広域承認
 * @returns 問題、なければ空文字
 */
export function worldCreationError(
  name: string,
  cols: number,
  rows: number,
  kilometers: number,
  wide: boolean,
): string {
  if (!name.trim()) {
    return '作品名を入力してください。';
  }
  if (!(WORLD_SCALES as readonly number[]).includes(kilometers)) {
    return '縮尺を選択してください。';
  }
  const max = wide ? WORLD_MAX : WORLD_STANDARD_MAX;
  if (
    ![cols, rows].every(
      /**
       * 各辺が許容範囲の整数か調べる。
       * @param size セル数
       * @returns 許容される場合true
       */
      size => Number.isInteger(size) && size >= WORLD_MIN && size <= max,
    ) ||
    cols * rows > WORLD_MAX ** 2
  ) {
    return `縦横はそれぞれ${WORLD_MIN}〜${max}の整数で入力してください。`;
  }
  return '';
}
