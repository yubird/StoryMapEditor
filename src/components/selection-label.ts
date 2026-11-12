/** 選択対象の種別・名称・任意の補足を表示用にまとめる。@param kind 対象の種別 @param name 名称 @param subtitle 任意の補足 @returns 選択対象の表示文 */
export function selectionLabel(kind: string, name?: string, subtitle?: string): string {
  return `${kind}${name?.trim() ? `：${name}` : ''}${subtitle?.trim() ? `（${subtitle}）` : ''}`;
}
