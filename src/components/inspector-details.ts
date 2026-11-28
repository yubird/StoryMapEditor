import { selectionLabel } from './selection-label.ts';

/** 項目名と値を右ペインの縦並びで表示する。@param list 定義リスト @param rows 表示項目 @returns なし */
export function inspectorDetails(list: HTMLElement, rows: readonly (readonly [string, string])[]): void {
  list.replaceChildren();
  for (const [name, value] of rows) {
    const item = document.createElement('div');
    const term = document.createElement('dt'), detail = document.createElement('dd');
    term.textContent = name;
    detail.textContent = value;
    item.append(term, detail);
    list.append(item);
  }
}

/** 図面のサイズを共通の項目で表示する。@param list 定義リスト @param cols 列数 @param rows 行数 @param cell 基準セルの一辺 @param unit 単位 @returns なし */
export function inspectorSize(list: HTMLElement, cols: number, rows: number, cell: number, unit: 'm' | 'km'): void {
  inspectorDetails(list, [['セル', `${cols} × ${rows}`], ['基準セル', `${cell} ${unit}`], ['広さ', `${cols * cell} ${unit} × ${rows * cell} ${unit}`]]);
}

/** 補足項目を値のあるときだけ表示する。@param detail 項目の値 @param value 表示する値 @returns なし */
export function inspectorDetail(detail: HTMLElement, value: string): void {
  detail.textContent = value;
  detail.parentElement!.hidden = !value;
}

/** 選択対象名と別欄の詳細を設定する。@param field 選択欄 @param kind 対象の種別 @param name 名称 @param subtitle 補足 @param details 詳細 @returns なし */
export function inspectorSelection(field: HTMLElement, kind: string, name?: string, subtitle?: string, details = ''): void {
  field.textContent = selectionLabel(kind, name, subtitle);
  const detail = field.closest('dl')?.querySelector<HTMLElement>('[data-selection-details]');
  if (detail) inspectorDetail(detail, details);
}
