import { PRESET_LIMIT } from '../../models/presets.ts';
import type { PaletteColor } from '../palette/palette.ts';
/**
 * ワールド用パレットの初期値を作る。
 * @param なし
 * @returns 標準色のみ
 */
export function defaultWorldPalette(): PaletteColor[] {
  return [{ id: 'standard', name: '標準色', color: '#86ab70' }];
}
/**
 * 標準色の固定と40色上限を検証する。
 * @param entries パレット
 * @returns 検証済みコピー
 * @throws 不正な場合
 */
export function validateWorldPalette(entries: readonly PaletteColor[]): PaletteColor[] {
  if (entries.length < 1 || entries.length > PRESET_LIMIT) {
    throw new Error(`パレットは標準色を含め1〜${PRESET_LIMIT}色で設定してください。`);
  }
  const first = entries[0];
  if (first.id !== 'standard' || first.name !== '標準色' || first.color.toLowerCase() !== '#86ab70') {
    throw new Error('標準色の名称・色は変更できません。');
  }
  const ids = new Set<string>();
  return entries.map(
    /**
     * 色を検証する。
     * @param item 色
     * @returns 検証済みの色
     */
    item => {
      if (
        !item.id ||
        ids.has(item.id) ||
        !item.name.trim() ||
        item.name.length > 300 ||
        !/^#[0-9a-f]{6}$/i.test(item.color)
      ) {
        throw new Error('パレットの名前・色・IDが不正です。');
      }
      ids.add(item.id);
      return { id: item.id, name: item.name.trim(), color: item.color.toLowerCase() };
    },
  );
}
