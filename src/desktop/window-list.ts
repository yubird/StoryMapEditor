export interface DocumentWindow { id: number; name: string | null; readOnly: boolean }
export interface DocumentWindowTitle { id: number; title: string }

/** 作成順のマップ名に同名連番と閲覧状態を付ける。@param windows 作成順のマップウィンドウ @returns 一覧・タイトルに表示する名称 */
export function documentWindowTitles(windows: readonly DocumentWindow[]): DocumentWindowTitle[] {
  const totals = new Map<string, number>(), numbers = new Map<string, number>();
  for (const window of windows) { const name = window.name ?? 'マップ未作成'; totals.set(name, (totals.get(name) ?? 0) + 1); }
  return windows.map(/** 同名ウィンドウを作成順に区別する。@param window マップウィンドウ @returns 表示タイトル */ (window) => {
    const name = window.name ?? 'マップ未作成', number = (numbers.get(name) ?? 0) + 1;
    numbers.set(name, number);
    return { id: window.id, title: `${name}${totals.get(name)! > 1 ? `（${number}）` : ''}${window.readOnly ? '（閲覧）' : ''}` };
  });
}
