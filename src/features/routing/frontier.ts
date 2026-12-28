/**
 * @file 道路と線路の経路探索で推定総距離の小さい候補から取り出す。
 * @see [ルート探索](../../../docs/specs/L5/editor.route-search.md)
 */
/**
 * 推定総距離順の二分ヒープへ候補を追加する。
 * @param heap 候補一覧
 * @param entry 新しい候補
 * @returns なし
 */
export function push<T extends { estimate: number }>(heap: T[], entry: T): void {
  let i = heap.length;
  heap.push(entry);
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (heap[parent].estimate <= entry.estimate) {
      break;
    }
    heap[i] = heap[parent];
    i = parent;
  }
  heap[i] = entry;
}
/**
 * 推定総距離の最小候補を取り出す。
 * @param heap 空でない候補一覧
 * @returns 最小候補
 */
export function pop<T extends { estimate: number }>(heap: T[]): T {
  const first = heap[0];
  const last = heap.pop()!;
  if (heap.length) {
    let i = 0;
    while (i * 2 + 1 < heap.length) {
      let child = i * 2 + 1;
      if (child + 1 < heap.length && heap[child + 1].estimate < heap[child].estimate) {
        child++;
      }
      if (heap[child].estimate >= last.estimate) {
        break;
      }
      heap[i] = heap[child];
      i = child;
    }
    heap[i] = last;
  }
  return first;
}
