import type { Field } from '../../components/dialog.ts';
import type { Cell } from '../../models/map.ts';
export type Writing = 'horizontal' | 'vertical';
/**
 * 文字方向の選択項目を作る。
 * @param writing 現在の方向（省略時は横書き）
 * @returns ダイアログ項目
 */
export function writingField(writing?: Writing): Field {
  return {
    id: 'writing',
    label: '文字方向',
    type: 'select',
    value: writing === 'vertical' ? '縦書き' : '横書き',
    options: ['横書き', '縦書き'],
  };
}
/**
 * 選択された文字方向を読む。
 * @param value 選択値
 * @returns 文字方向
 */
export function selectedWriting(value: string): Writing {
  return value === '縦書き' ? 'vertical' : 'horizontal';
}
/**
 * 保存された任意の文字方向を検証する。
 * @param value 保存値
 * @returns 方向属性（未設定なら空）
 */
export function readWriting(value: unknown): { writing?: Writing } {
  if (value === undefined) {
    return {};
  }
  if (value !== 'horizontal' && value !== 'vertical') {
    throw new Error('文字方向が不正です。');
  }
  return { writing: value };
}
/**
 * 縦書きでは本文の左、横書きでは本文の下に補足を置く。
 * @param center 本文の中心
 * @param size 本文の文字高
 * @param writing 文字方向
 * @returns 補足の中心
 */
export function subtitlePosition(center: Cell, size: number, writing?: Writing): Cell {
  return writing === 'vertical' ? { x: center.x - size, y: center.y } : { x: center.x, y: center.y + size };
}
/**
 * 文字の角を丸く縁取って本文を重ねる。
 * @param ctx 描画先
 * @param text 表示する文字列
 * @param x 描画位置の横座標
 * @param y 描画位置の縦座標
 * @returns なし
 */
export function drawOutlinedText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number): void {
  const previousJoin = ctx.lineJoin;
  ctx.lineJoin = 'round';
  ctx.strokeText(text, x, y);
  ctx.lineJoin = previousJoin;
  ctx.fillText(text, x, y);
}
/**
 * 中央を基準に名称を描く。縦書きの長音・括弧類を回転する。
 * @param ctx 描画先
 * @param name 表示名
 * @param x 中心横
 * @param y 中心縦
 * @param size 文字高
 * @param writing 方向
 * @returns なし
 */
export function drawNameText(
  ctx: CanvasRenderingContext2D,
  name: string,
  x: number,
  y: number,
  size: number,
  writing?: Writing,
): void {
  if (writing !== 'vertical') {
    drawOutlinedText(ctx, name, x, y);
    return;
  }
  const chars = Array.from(name);
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i];
    ctx.save();
    ctx.translate(x, y + (i - (chars.length - 1) / 2) * size);
    if ('ー―…（）()［］[]「」『』【】〈〉《》'.includes(char)) {
      ctx.rotate(Math.PI / 2);
    }
    if ('、。'.includes(char)) {
      ctx.translate(size * 0.3, -size * 0.3);
    }
    drawOutlinedText(ctx, char, 0, 0);
    ctx.restore();
  }
}
