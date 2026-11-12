import { readPalettes, coloredItems, syncPaletteColors, type Palettes } from './palette.ts';
import type { MapDocument } from '../../models/map.ts';

export const PALETTE_EXTENSION = 'smepalette';
export const PALETTE_MIME = 'application/x-storymap-palette';
export const PALETTE_MAX_BYTES = 128 * 1024;

/** 地域・間取りのパレットを単独ファイルへ変換する。@param palettes 両モードの定義 @param maximum 標準色を含む上限 @returns 保存用Blob */
export function encodePaletteSet(palettes: Palettes, maximum: 20 | 40 = 20): Blob {
  return new Blob([JSON.stringify({ format: 'StoryMapEditorPalette', version: 1, palettes: readPalettes(palettes, maximum) }, null, 2)], { type: PALETTE_MIME });
}
/** パレットファイルを検証し、色IDを維持して読み込む。@param file 読み込むファイル @param maximum 標準色を含む上限 @returns 両モードの定義 */
export async function decodePaletteSet(file: Blob, maximum: 20 | 40 = 20): Promise<Palettes> {
  if (file.size > PALETTE_MAX_BYTES) throw new Error('パレットファイルが大きすぎます。');
  let raw: unknown; try { raw = JSON.parse(await file.text()); } catch { throw new Error('パレットファイルを読み込めません。JSON形式を確認してください。'); }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('パレットファイルの形式が不正です。');
  const data = raw as Record<string, unknown>;
  if (data.format !== 'StoryMapEditorPalette' || data.version !== 1) throw new Error('対応していないパレットファイルです。');
  return readPalettes(data.palettes, maximum);
}
/** 両モードの定義を置き換え、同じIDへの割り当てを維持し、不在のIDだけ標準色へ戻す。@param doc 文書 @param palettes 取り込む定義 @param maximum 色数上限 @returns なし */
export function importPaletteSet(doc: MapDocument, palettes: Palettes, maximum: 20 | 40 = 20): void {
  const validated = readPalettes(palettes, maximum); doc.palettes = validated;
  const ids = { map: new Set<string>(), floorplan: new Set<string>() };
  for (const scope of ['map', 'floorplan'] as const) for (const entry of validated[scope]) ids[scope].add(entry.id);
  for (const { scope, item } of coloredItems(doc)) if (item.paletteId && !ids[scope].has(item.paletteId)) item.paletteId = validated[scope][0].id;
  syncPaletteColors(doc);
}
