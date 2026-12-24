import type { Field } from '../../components/dialog.ts';
import { subtitleField } from './subtitle.ts';
import { writingField } from './writing.ts';

/**
 * 名称設定の対応項目を共通の順で返す。
 * @param name 名称
 * @param options 補足・方向・サイズと入力候補
 * @returns 入力項目
 */
export function nameSettingsFields(
  name: string,
  options: {
    nameRequired?: boolean;
    subtitle?: string;
    writing?: Parameters<typeof writingField>[0];
    size?: { value: number; minimum: number };
    suggestions?: string[];
    section?: string;
    display?: Field[];
  } = {},
): Field[] {
  const fields: Field[] = [
    { id: 'name', label: '名称', value: name, required: options.nameRequired, suggestions: options.suggestions },
  ];
  if (options.subtitle !== undefined) {
    fields.push(subtitleField(options.subtitle));
  }
  if (options.size) {
    fields.push({
      id: 'size',
      label: `フォントサイズ（${options.size.minimum}〜72）`,
      type: 'number',
      value: String(options.size.value),
      min: options.size.minimum,
      max: 72,
    });
  }
  if (options.section && ('writing' in options || options.display?.length)) {
    fields.push({ id: 'display-heading', label: options.section, value: '', type: 'heading' });
  }
  if ('writing' in options) {
    fields.push(writingField(options.writing));
  }
  if (options.display) {
    fields.push(...options.display);
  }
  return fields;
}

const labelSides = { top: '上', bottom: '下', left: '左', right: '右' } as const;

/**
 * 表示位置と間隔の項目を作る。現行の入力範囲外の保存値は未編集時に保持する。
 * @param side 現在の位置
 * @param gap 保存された間隔
 * @returns 入力項目
 */
export function pointPositionFields(side?: keyof typeof labelSides, gap = 0): Field[] {
  const editable = Number.isInteger(gap) && gap >= 0 && gap <= 10;
  return [
    {
      id: 'labelSide',
      label: '表示位置',
      value: labelSides[side ?? 'right'],
      type: 'select',
      options: Object.values(labelSides),
    },
    {
      id: 'labelGap',
      label: 'オフセット量',
      type: 'number',
      value: editable ? String(gap) : '',
      placeholder: String(gap),
      required: editable,
      min: 0,
      max: 10,
    },
  ];
}

/**
 * 入力された表示名を位置に変換する。
 * @param value 選択肢の表示名
 * @returns 表示位置
 */
export function selectedLabelSide(value: string): keyof typeof labelSides {
  return value === '上' ? 'top' : value === '下' ? 'bottom' : value === '左' ? 'left' : 'right';
}
