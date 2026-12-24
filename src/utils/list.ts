/**
 * IDが一致する項目を同じ位置で更新し、新しい項目は末尾に加える。
 * @param entries 元の一覧
 * @param item 確定する項目
 * @returns 更新した一覧
 */
export function upsertById<T extends { id: string }>(entries: readonly T[], item: T): T[] {
  const next = [...entries];
  const index = next.findIndex(
    /**
     * 項目を照合する。
     * @param entry 既存項目
     * @returns IDが一致するか
     */
    entry => entry.id === item.id,
  );
  if (index < 0) {
    next.push(item);
  } else {
    next[index] = item;
  }
  return next;
}

/**
 * 先頭の固定項目を保ち、ユーザー項目を隣の行へ移す。
 * @param entries 変更する一覧
 * @param index 移動元
 * @param direction 行の移動方向
 * @param fixed 先頭に固定する件数
 * @returns 移動したか
 */
export function movePresetRow<T>(entries: T[], index: number, direction: -1 | 1, fixed: 0 | 1 = 1): boolean {
  const next = index + direction;
  if (
    (direction !== -1 && direction !== 1) ||
    index < fixed ||
    index >= entries.length ||
    next < fixed ||
    next >= entries.length
  ) {
    return false;
  }
  [entries[index], entries[next]] = [entries[next], entries[index]];
  return true;
}
