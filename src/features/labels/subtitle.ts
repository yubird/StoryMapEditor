import type { Field } from '../../components/dialog.ts';
/**
 * 任意の補足入力欄を作る。
 * @param subtitle 現在の補足
 * @returns 入力欄
 */
export function subtitleField(subtitle?: string): Field {
  return { id: 'subtitle', label: '補足', required: false, value: subtitle ?? '' };
}
/**
 * 保存された補足を検証する。
 * @param value 保存値
 * @returns 補足属性、未設定なら空
 */
export function readSubtitle(value: unknown): { subtitle?: string } {
  if (value === undefined) {
    return {};
  }
  if (typeof value !== 'string' || value.length > 300) {
    throw new Error('補足が不正です。');
  }
  return { subtitle: value };
}
