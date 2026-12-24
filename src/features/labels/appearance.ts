import { subtitleField, readSubtitle } from './subtitle.ts';
import { paletteField, paletteColor, type PaletteScope } from '../palette/palette.ts';
import type { Field } from '../../components/dialog.ts';
import type { MapDocument, NameRange } from '../../models/map.ts';
import { validObjectColor } from '../placed-assets/objects.ts';
import { shapePaths } from '../canvas/shape-paths.ts';
import { outline } from '../canvas/render.ts';

export type RangeAppearance = Pick<NameRange, 'paletteId' | 'showRange' | 'fillColor' | 'translucent' | 'subtitle'>;
/**
 * 名称範囲の表示と名前付き色を選択する。
 * @param label 現在の範囲
 * @param doc 文書
 * @param scope モード
 * @param nameField 空欄時にパレット名を補う名称欄
 * @returns 入力欄
 */
export function rangeAppearanceFields(
  label: RangeAppearance | undefined,
  doc: Pick<MapDocument, 'palettes'>,
  scope: PaletteScope,
  nameField = 'name',
): Field[] {
  return [
    subtitleField(label?.subtitle),
    {
      id: 'showRange',
      label: '名称範囲を常に表示',
      type: 'switch',
      value: String(label ? (label.showRange ?? false) : true),
    },
    { ...paletteField(doc, scope, label?.paletteId), paletteNameTarget: nameField },
    { id: 'translucent', label: '半透明', type: 'switch', value: String(label ? (label.translucent ?? true) : false) },
  ];
}
/**
 * 選択パレットから範囲の表示設定を取得する。
 * @param values 入力値
 * @param doc 文書
 * @param scope モード
 * @returns 表示設定
 */
export function rangeAppearanceValues(
  values: Record<string, string>,
  doc: Pick<MapDocument, 'palettes'>,
  scope: PaletteScope,
): RangeAppearance {
  const entry = paletteColor(doc, scope, values.paletteId);
  return {
    subtitle: values.subtitle?.trim() ?? '',
    paletteId: entry.id,
    showRange: values.showRange === 'true',
    fillColor: entry.color,
    translucent: values.translucent === 'true',
  };
}
/**
 * 表示設定を保存データから検証する。省略時は従来表示を保つ。
 * @param raw 保存属性
 * @returns 保存済みの表示設定
 */
export function readRangeAppearance(raw: Record<string, unknown>): RangeAppearance {
  const result: RangeAppearance = readSubtitle(raw.subtitle);
  if (raw.paletteId !== undefined) {
    if (typeof raw.paletteId !== 'string' || !raw.paletteId) {
      throw new Error('パレット参照が不正です。');
    }
    result.paletteId = raw.paletteId;
  }
  for (const field of ['showRange', 'translucent'] as const) {
    if (raw[field] !== undefined) {
      if (typeof raw[field] !== 'boolean') {
        throw new Error('名称範囲の表示設定が不正です。');
      }
      result[field] = raw[field];
    }
  }
  if (raw.fillColor !== undefined) {
    if (!validObjectColor(raw.fillColor)) {
      throw new Error('名称範囲の色が不正です。');
    }
    result.fillColor = raw.fillColor;
  }
  return result;
}
/**
 * 常時表示する名称範囲を、施設と文字の下へ描く。
 * @param ctx 描画先
 * @param labels 名称一覧
 * @param division 分割数
 * @param scale 基準セル画素
 * @param ox 横原点
 * @param oy 縦原点
 * @returns なし
 */
export function drawNameRanges(
  ctx: CanvasRenderingContext2D,
  labels: NameRange[],
  division: number,
  scale: number,
  ox: number,
  oy: number,
): void {
  const step = scale / division;
  for (const label of labels) {
    if (!label.showRange) {
      continue;
    }
    ctx.save();
    ctx.fillStyle = label.fillColor ?? '#86ab70';
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha *= label.translucent === false ? 1 : 0.35;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(step, step);
    ctx.fill(shapePaths(label.cells).fill);
    ctx.restore();
    ctx.globalAlpha = alpha;
    outline(ctx, label.cells, step, ox, oy, label.fillColor ?? '#86ab70');
    ctx.restore();
  }
}
