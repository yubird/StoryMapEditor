const events = new WeakSet<Event>();
/**
 * 直線ブラシが元の操作処理へ渡す内部イベントを作る。
 * @param type イベント種別
 * @param init ポインター属性
 * @returns 識別可能な内部イベント
 */
export function brushPointer(type: string, init: PointerEventInit): PointerEvent {
  const event = new PointerEvent(type, init);
  events.add(event);
  return event;
}
/**
 * 内部イベントをルーラー等の画面操作と区別する。
 * @param event イベント
 * @returns ブラシ再現か
 */
export function isBrushReplay(event: Event): boolean {
  return events.has(event);
}
