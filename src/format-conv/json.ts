/** JSONオブジェクトを要求する。@param value 入力値 @returns オブジェクト */
export function jsonObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('JSONオブジェクトが必要です。');
  return value as Record<string, unknown>;
}
/** エラーを利用者向けの文字列にする。@param error 発生したエラー @returns エラー内容 */
export function errorMessage(error: unknown): string { return error instanceof Error ? error.message : '処理を完了できませんでした。'; }

/** パッケージ内の全階に処理を適用する。@param value 全階を含む保存間取り @param visit 各階の処理 @returns なし */
export function visitSavedFloors(value: unknown, visit: (floor: Record<string, unknown>) => void): void {
  const floor = jsonObject(value); visit(floor);
  if (floor.basement !== undefined) visitSavedFloors(floor.basement, visit);
  if (floor.upperFloors !== undefined) {
    if (!Array.isArray(floor.upperFloors)) throw new Error('上層階の一覧が不正です。');
    for (const upper of floor.upperFloors) visitSavedFloors(upper, visit);
  }
}
