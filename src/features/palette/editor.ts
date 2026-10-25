import { InputDialog } from '../../components/dialog.ts';
import { download } from '../persistence/files.ts';
import { decodePaletteSet, encodePaletteSet, PALETTE_EXTENSION } from './file.ts';
import { paletteList } from './list.ts';
import { readPalettes, type PaletteColor, type PaletteScope, type Palettes } from './palette.ts';

export interface PaletteEditResult { palettes: Palettes; imported: boolean }

/** 現在のモードのパレット一覧を編集するダイアログ。 */
export class PaletteEditor {
  private dialog = document.createElement('dialog');
  private drag: { x: number; y: number; left: number; top: number } | null = null;
  private palettes!: Palettes;
  private scope: PaletteScope = 'map';
  private imported = false;
  private busy = false;
  private confirmation = new InputDialog();
  private input = document.createElement('input');
  private status = document.createElement('p');
  private entries: PaletteColor[] = [];
  private resolver: ((entries: PaletteEditResult | null) => void) | null = null;
  /** 編集画面を準備する。@param なし @returns 編集画面 */
  constructor() { this.input.type = 'file'; this.input.accept = `.${PALETTE_EXTENSION}`; this.input.hidden = true; this.input.dataset.paletteFile = ''; this.input.addEventListener('change', this.importFile.bind(this)); this.dialog.className = 'palette-editor'; this.dialog.addEventListener('click', this.remove.bind(this)); this.dialog.addEventListener('click', this.move.bind(this)); this.dialog.addEventListener('cancel', this.cancel.bind(this)); this.dialog.addEventListener('keydown', this.keyboard.bind(this)); this.dialog.setAttribute('aria-labelledby', 'palette-editor-title'); document.body.append(this.dialog); }
  /** コピーしたパレットを編集し、確定時だけ返す。@param palettes 両モードの色定義 @param scope 現在のモード @returns 編集結果、取消時はnull */
  open(palettes: Palettes, scope: PaletteScope): Promise<PaletteEditResult | null> {
    if (this.dialog.open) { this.dialog.focus(); return Promise.resolve(null); }
    this.palettes = structuredClone(palettes); this.scope = scope; this.imported = false; this.entries = this.palettes[scope]; this.status.textContent = ''; this.dialog.replaceChildren();
    const heading = document.createElement('h2'); heading.textContent = `カラーパレット — ${scope === 'map' ? '地域' : '間取り'}`;
    heading.id = 'palette-editor-title';
    const header = document.createElement('div'); header.className = 'palette-window-header';
    const close = document.createElement('button'); close.type = 'button'; close.textContent = '×'; close.setAttribute('aria-label', 'カラーパレットを閉じる'); close.addEventListener('click', this.cancel.bind(this));
    header.append(heading, close); header.addEventListener('pointerdown', this.startDrag.bind(this)); header.addEventListener('pointermove', this.moveDrag.bind(this)); header.addEventListener('pointerup', this.endDrag.bind(this)); header.addEventListener('pointercancel', this.endDrag.bind(this));
    const form = document.createElement('form'); form.append(header, paletteList(this.entries, undefined, true));
    const note = document.createElement('p'); note.textContent = '標準色の名称は固定です。その他の名称と各色を編集できます。変更はこのモードで使用中の要素すべてに反映されます。標準色の位置は固定です。追加した色は↑↓で並べ替え、×で削除でき、使用箇所は標準色へ戻ります。最大20色。'; form.append(note);
    const add = document.createElement('button'); add.type = 'button'; add.dataset.paletteAdd = ''; add.textContent = '色を追加'; add.disabled = this.entries.length >= 20; add.addEventListener('click', this.add.bind(this)); form.append(add);
    const footer = document.createElement('div'); footer.className = 'dialog-actions palette-file-actions';
    const load = document.createElement('button'); load.type = 'button'; load.textContent = 'インポート'; load.addEventListener('click', this.chooseImport.bind(this));
    const save = document.createElement('button'); save.type = 'button'; save.textContent = 'エクスポート'; save.addEventListener('click', this.exportFile.bind(this));
    const spacer = document.createElement('span'); spacer.className = 'palette-file-spacer'; footer.append(load, save, spacer);
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'キャンセル'; cancel.addEventListener('click', this.cancel.bind(this));
    const submit = document.createElement('button'); submit.type = 'submit'; submit.textContent = '確定'; footer.append(cancel, submit); form.append(footer); form.addEventListener('submit', this.submit.bind(this));
    this.status.setAttribute('role', 'status'); form.append(this.status, this.input);
    this.dialog.append(form); this.dialog.show(); return new Promise(this.capture.bind(this));
  }
  /** ツール内のキーをマップへ渡さず、Escapeで変更を破棄する。@param event キー入力 @returns なし */
  private keyboard(event: KeyboardEvent): void { event.stopPropagation(); if (event.key === 'Escape') this.cancel(event); }
  /** 見出しからウィンドウ移動を開始する。@param event 押下位置 @returns なし */
  private startDrag(event: PointerEvent): void {
    if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
    const box = this.dialog.getBoundingClientRect(); this.drag = { x: event.clientX, y: event.clientY, left: box.left, top: box.top };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId); event.preventDefault();
  }
  /** ウィンドウを画面内で移動する。@param event 移動位置 @returns なし */
  private moveDrag(event: PointerEvent): void {
    if (!this.drag) return;
    const left = Math.max(0, Math.min(window.innerWidth - this.dialog.offsetWidth, this.drag.left + event.clientX - this.drag.x));
    const top = Math.max(0, Math.min(window.innerHeight - this.dialog.offsetHeight, this.drag.top + event.clientY - this.drag.y));
    this.dialog.style.left = `${left}px`; this.dialog.style.top = `${top}px`; this.dialog.style.right = 'auto';
  }
  /** 移動操作を終了する。@param event 終了入力 @returns なし */
  private endDrag(event: PointerEvent): void { this.drag = null; const header = event.currentTarget as HTMLElement; if (header.hasPointerCapture(event.pointerId)) header.releasePointerCapture(event.pointerId); }
  /** 結果の受け手を保存する。@param resolve 結果の受け手 @returns なし */
  private capture(resolve: (entries: PaletteEditResult | null) => void): void { this.resolver = resolve; }
  /** 一覧の入力値を取得する。@param なし @returns 色一覧 */
  private values(): PaletteColor[] {
    const entries: PaletteColor[] = [];
    for (const row of this.dialog.querySelectorAll<HTMLElement>('.palette-row')) entries.push({ id: row.dataset.paletteId!, name: row.querySelector<HTMLInputElement>('[name=name]')!.value.trim(), color: row.querySelector<HTMLInputElement>('[name=color]')!.value });
    return entries;
  }
  /** 入力中の値を保って色を追加する。@param なし @returns なし */
  private add(): void {
    this.entries = this.values(); if (this.entries.length >= 20) return;
    this.entries.push({ id: crypto.randomUUID(), name: `色${this.entries.length + 1}`, color: '#86ab70' });
    this.dialog.querySelector('.palette-list')!.replaceWith(paletteList(this.entries, undefined, true));
    this.dialog.querySelector<HTMLButtonElement>('[data-palette-add]')!.disabled = this.entries.length >= 20;
    this.dialog.querySelector<HTMLInputElement>('.palette-row:last-child [name=name]')!.focus();
  }
  /** 入力中の値を保持して指定色を一覧から削除する。標準色は残す。@param event 削除ボタン @returns なし */
  private remove(event: MouseEvent): void {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-palette-remove]'); if (!button) return;
    this.entries = this.values(); if (button.dataset.paletteRemove === this.entries[0].id) return;
    const remaining: PaletteColor[] = []; for (const entry of this.entries) if (entry.id !== button.dataset.paletteRemove) remaining.push(entry); this.entries = remaining;
    this.dialog.querySelector('.palette-list')!.replaceWith(paletteList(this.entries, undefined, true));
    this.dialog.querySelector<HTMLButtonElement>('[data-palette-add]')!.disabled = this.entries.length >= 20;
  }
  /** 標準色を固定し、入力値とIDを保ったまま隣の行と入れ替える。@param event 移動ボタン @returns なし */
  private move(event: MouseEvent): void {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-palette-move]'); if (!button || button.disabled || this.busy) return;
    const row = button.closest<HTMLElement>('.palette-row')!, list = row.parentElement!, rows = [...list.children], index = rows.indexOf(row), up = button.dataset.paletteMove === 'up', next = index + (up ? -1 : 1);
    if (index < 1 || next < 1 || next >= rows.length) return;
    if (up) list.insertBefore(row, rows[next]); else list.insertBefore(rows[next], row);
    this.entries = this.values();
    const reordered = [...list.children];
    for (let i = 1; i < reordered.length; i++) {
      reordered[i].querySelector<HTMLButtonElement>('[data-palette-move=up]')!.disabled = i === 1;
      reordered[i].querySelector<HTMLButtonElement>('[data-palette-move=down]')!.disabled = i === reordered.length - 1;
    }
    if (button.disabled) row.querySelector<HTMLButtonElement>(up ? '[data-palette-move=down]' : '[data-palette-move=up]')!.focus();
  }
  /** インポートの影響を警告し、続行時にファイル選択を開く。@param なし @returns 操作完了 */
  private async chooseImport(): Promise<void> {
    if (this.busy) return;
    const choice = await this.confirmation.open('パレットをインポートしますか？', [], '地域用・間取り用の両パレットは破棄され、ファイルの内容に置き換わります。同じIDの色への割り当ては維持され、取り込み後の定義にない色だけ標準色へ戻ります。取り込み後も、この編集画面の「確定」までは反映されません。「キャンセル」で取り込み前に戻せます。', undefined, 'ファイルを選んで取り込む');
    if (!choice) return; this.input.value = ''; this.input.click();
  }
  /** 選んだファイルを検証し、両モードの仮変更として保持する。@param なし @returns 読込完了 */
  private async importFile(): Promise<void> {
    const file = this.input.files?.[0]; if (!file || this.busy) return;
    this.busy = true;
    try {
      const palettes = await decodePaletteSet(file); this.palettes = palettes; this.entries = palettes[this.scope]; this.imported = true;
      this.dialog.querySelector('.palette-list')!.replaceWith(paletteList(this.entries, undefined, true));
      this.dialog.querySelector<HTMLButtonElement>('[data-palette-add]')!.disabled = this.entries.length >= 20;
      this.status.textContent = `${file.name}を取り込みました。地域用・間取り用の両方を「確定」で反映します。`;
    } catch (error) { this.status.textContent = (error as Error).message; }
    finally { this.busy = false; }
  }
  /** 現在の仮変更を含む両モードのパレットを書き出す。@param なし @returns 保存完了 */
  private async exportFile(): Promise<void> {
    if (this.busy || !this.dialog.querySelector<HTMLFormElement>('form')!.reportValidity()) return;
    this.busy = true;
    try {
      const palettes = { ...this.palettes, [this.scope]: this.values() };
      const saved = await download(encodePaletteSet(palettes), `カラーパレット.${PALETTE_EXTENSION}`);
      this.status.textContent = saved ? '地域用・間取り用のパレットをエクスポートしました。' : 'エクスポートをキャンセルしました。';
    } catch (error) { this.status.textContent = (error as Error).message; }
    finally { this.busy = false; }
  }
  /** 入力を検証して確定する。@param event 送信 @returns なし */
  private submit(event: SubmitEvent): void {
    event.preventDefault(); const form = event.target as HTMLFormElement;
    for (const input of form.querySelectorAll<HTMLInputElement>('[name=name]')) { input.setCustomValidity(input.value.trim() ? '' : '色の名称を入力してください。'); if (!input.reportValidity()) { input.setCustomValidity(''); return; } }
    if (this.busy) return;
    this.palettes[this.scope] = this.values(); const palettes = readPalettes(this.palettes); this.dialog.close(); this.resolver?.({ palettes, imported: this.imported }); this.resolver = null;
  }
  /** 変更を適用せずに閉じる。@param event 取消イベント、省略可能 @returns なし */
  private cancel(event?: Event): void { event?.preventDefault(); if (this.busy) return; this.dialog.close(); this.resolver?.(null); this.resolver = null; }
}
