/** 作品を表示するレンダラーごとに保持する。作品データ・出力設定とは共有しない。 */
export const excluded = new Set<string>();
export const filteredOpacity = .2;
export interface FilterState { off: string[]; locked: boolean; session: number }

/** 地域の施設・駅と対応するパレット項目を照合する。@param item 配置物 @returns 選択できるか */
export function selectableFacility(item: {kind?: string}): boolean {
  return !excluded.has(item.kind === 'station' ? 'station' : 'facility');
}

let lastLock: boolean | undefined;
export let filterSession = 0;

/** 作品の入れ替えをモード移動と区別し、以前の確定要求を無効にする。@param なし @returns なし */
export function resetSelectionFilter(): void {
  excluded.clear();
  filterSession++;
  lastLock = undefined;
}

/** 図面ごとの操作ロックと共通の選択状態を変化時に送る。@param locked 編集中か @param force 項目変更・画面初期化か @returns なし */
export function publishFilter(locked: boolean, force = false): void {
  if (!force && lastLock === locked) return;
  lastLock = locked;
  window.desktop?.filterState?.({off:[...excluded], locked, session:filterSession});
}
