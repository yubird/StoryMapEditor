import type { Field } from '../../components/dialog.ts';
import type { MapDocument, NameRange } from '../../models/map.ts';
import { validObjectColor } from '../placed-assets/objects.ts';
import { cell } from '../../utils/grid.ts';
import { outline } from '../canvas/render.ts';

export type RangeAppearance = Pick<NameRange, 'showRange' | 'fillColor' | 'translucent'>;
/** 名称範囲の表示・色・半透明の入力欄を作る。@param label 現在の範囲 @param colors 家具と共通の色履歴 @returns 入力欄 */
export function rangeAppearanceFields(label: RangeAppearance | undefined, colors: string[]): Field[] {
  return [
    { id: 'showRange', label: '範囲を常に表示', type: 'checkbox', value: String(label?.showRange ?? false) },
    { id: 'fillColor', label: '色（自由選択）', type: 'color', value: label?.fillColor ?? '#86ab70', colors },
    { id: 'translucent', label: '半透明', type: 'checkbox', value: String(label?.translucent ?? true) },
  ];
}
/** ダイアログから範囲の表示設定を取得する。@param values 入力値 @returns 表示設定 */
export function rangeAppearanceValues(values: Record<string, string>): RangeAppearance {
  if (!validObjectColor(values.fillColor)) throw new Error('名称範囲の色が不正です。');
  return { showRange: values.showRange === 'true', fillColor: values.fillColor, translucent: values.translucent === 'true' };
}
/** 表示設定を保存データから検証する。省略時は従来表示を保つ。@param raw 保存属性 @returns 保存済みの表示設定 */
export function readRangeAppearance(raw: Record<string, unknown>): RangeAppearance {
  const result: RangeAppearance = {};
  for (const field of ['showRange', 'translucent'] as const) if (raw[field] !== undefined) {
    if (typeof raw[field] !== 'boolean') throw new Error('名称範囲の表示設定が不正です。'); result[field] = raw[field];
  }
  if (raw.fillColor !== undefined) { if (!validObjectColor(raw.fillColor)) throw new Error('名称範囲の色が不正です。'); result.fillColor = raw.fillColor; }
  return result;
}
/** 家具と共通の色履歴へ名称範囲の色を追加する。@param doc 文書 @param color 確定色 @returns なし */
export function rememberRangeColor(doc: MapDocument, color: string | undefined): void {
  if (!color) return;
  const colors = [color]; for (const existing of doc.objectColors) if (existing !== color) colors.push(existing); doc.objectColors = colors.slice(0, 32);
}
/** 常時表示する名称範囲を、施設と文字の下へ描く。@param ctx 描画先 @param labels 名称一覧 @param division 分割数 @param scale 基準セル画素 @param ox 横原点 @param oy 縦原点 @returns なし */
export function drawNameRanges(ctx: CanvasRenderingContext2D, labels: NameRange[], division: number, scale: number, ox: number, oy: number): void {
  const step = scale / division;
  for (const label of labels) {
    if (!label.showRange) continue;
    ctx.save(); ctx.fillStyle = label.fillColor ?? '#86ab70'; ctx.globalAlpha = label.translucent === false ? 1 : .35; ctx.beginPath();
    for (const value of label.cells) { const at = cell(value); ctx.rect(ox + at.x * step, oy + at.y * step, step, step); }
    ctx.fill(); ctx.globalAlpha = 1; outline(ctx, label.cells, step, ox, oy, label.fillColor ?? '#86ab70'); ctx.restore();
  }
}
