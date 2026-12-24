/** 作品の各一覧で、固定の標準1件を含めて登録できる件数。 */
export const PRESET_LIMIT = 40;

/**
 * 標準を保存しない一覧について追加分の件数を検証する。
 * @param count ユーザー作成分の件数
 * @param name 一覧の名称
 * @returns なし
 */
export function validateUserPresetCount(count: number, name: string): void {
  if (count + 1 > PRESET_LIMIT) {
    throw new Error(`${name}は標準を含めて${PRESET_LIMIT}件まで登録できます。`);
  }
}
