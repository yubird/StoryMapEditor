/** IDが一致する項目を同じ位置で更新し、新しい項目は末尾に加える。@param entries 元の一覧 @param item 確定する項目 @returns 更新した一覧 */
export function upsertById<T extends { id: string }>(entries: readonly T[], item: T): T[] {
  const next = [...entries];
  const index = next.findIndex(/** 項目を照合する。@param entry 既存項目 @returns IDが一致するか */ entry => entry.id === item.id);
  if (index < 0) next.push(item);
  else next[index] = item;
  return next;
}
