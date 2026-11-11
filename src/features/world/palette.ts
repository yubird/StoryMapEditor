import type { PaletteColor } from '../palette/palette.ts';
import { paletteList } from '../palette/list.ts';
/** ワールド用パレットの初期値を作る。@param なし @returns 標準色のみ */
export function defaultWorldPalette(): PaletteColor[] { return [{ id: 'standard', name: '標準色', color: '#86ab70' }]; }
/** 標準色の固定と40色上限を検証する。@param entries パレット @returns 検証済みコピー @throws 不正な場合 */
export function validateWorldPalette(entries: readonly PaletteColor[]): PaletteColor[] {
  if (entries.length < 1 || entries.length > 40) throw new Error('パレットは標準色を含め1〜40色で設定してください。');
  const first = entries[0]; if (first.id !== 'standard' || first.name !== '標準色' || first.color.toLowerCase() !== '#86ab70') throw new Error('標準色の名称・色は変更できません。');
  const ids = new Set<string>();
  return entries.map(/** 色を検証する。@param item 色 @returns 検証済みの色 */ item => {
    if (!item.id || ids.has(item.id) || !item.name.trim() || item.name.length > 300 || !/^#[0-9a-f]{6}$/i.test(item.color)) throw new Error('パレットの名前・色・IDが不正です。');
    ids.add(item.id); return { id: item.id, name: item.name.trim(), color: item.color.toLowerCase() };
  });
}
/** 共通一覧でワールド用パレットを編集する。@param source 元の色 @param usages 使用先を調べる処理 @param confirm 削除確認 @returns 確定した色、取消時はnull */
export function editWorldPalette(source: readonly PaletteColor[], usages: (id: string) => string[], confirm: (names: string[]) => Promise<boolean>): Promise<PaletteColor[] | null> {
  const dialog = document.createElement('dialog'); dialog.className = 'world-palette';
  dialog.innerHTML = '<form><h2>カラーパレット — ワールド</h2><div class="world-palette-list"></div><p class="dialog-note">標準色の名称・色は固定です。標準色を含め最大40色。変更はワールド内の使用箇所に反映します。</p><button type="button" data-add>色を追加</button><p role="alert"></p><div class="dialog-actions"><button type="button" data-cancel>キャンセル</button><button type="submit" class="primary">確定</button></div></form>';
  let entries = structuredClone([...source]), busy = false;
  const form = dialog.querySelector('form')!;
  /** 入力値を取り込む。@param なし @returns なし */
  function collect(): void { for (const row of form.querySelectorAll<HTMLElement>('.palette-row')) { const item = entries.find(/** IDに対応する色を探す。@param color 色 @returns 一致するか */ color => color.id === row.dataset.paletteId)!; item.name = row.querySelector<HTMLInputElement>('[name=name]')!.value; item.color = row.querySelector<HTMLInputElement>('[name=color]')!.value; } }
  /** 共通の編集一覧を更新する。@param なし @returns なし */
  function render(): void { const list = paletteList(entries, undefined, true); list.querySelector<HTMLInputElement>('[name=color]')!.disabled = true; form.querySelector('.world-palette-list')!.replaceChildren(list); form.querySelector<HTMLButtonElement>('[data-add]')!.disabled = entries.length >= 40; }
  document.body.append(dialog); render(); dialog.showModal();
  return new Promise(/** 結果の受け取りを準備する。@param resolve 完了通知 @returns なし */ resolve => {
    /** 結果を返し画面を閉じる。@param result 確定値 @returns なし */
    function finish(result: PaletteColor[] | null): void { dialog.close(); dialog.remove(); resolve(result); }
    form.addEventListener('click', /** 色の追加・削除・順序変更を処理する。@param event クリック @returns 完了 */ async event => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button'); if (!button || busy) return;
      if (button.hasAttribute('data-cancel')) { finish(null); return; } collect();
      if (button.hasAttribute('data-add') && entries.length < 40) { entries.push({ id: crypto.randomUUID(), name: `色${entries.length}`, color: '#86ab70' }); render(); return; }
      const row = button.closest<HTMLElement>('.palette-row'), index = entries.findIndex(/** 対象色を探す。@param item 色 @returns 一致するか */ item => item.id === row?.dataset.paletteId);
      if (index <= 0) return;
      if (button.hasAttribute('data-palette-remove')) { const names = usages(entries[index].id); busy = true; try { if (names.length && !await confirm(names)) return; entries.splice(index, 1); render(); } finally { busy = false; } }
      else if (button.dataset.paletteMove) { const next = index + (button.dataset.paletteMove === 'up' ? -1 : 1); if (next > 0 && next < entries.length) { [entries[index], entries[next]] = [entries[next], entries[index]]; render(); } }
    });
    form.addEventListener('submit', /** 入力を検証して確定する。@param event 送信 @returns なし */ event => { event.preventDefault(); if (busy) return; collect(); try { finish(validateWorldPalette(entries)); } catch (error) { form.querySelector('[role=alert]')!.textContent = (error as Error).message; } });
    dialog.addEventListener('cancel', /** Escapeで仮変更を破棄する。@param event 取消 @returns なし */ event => { event.preventDefault(); if (!busy) finish(null); });
  });
}
