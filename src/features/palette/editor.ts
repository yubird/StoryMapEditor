import { WaInput } from '../../components/themed-input.ts';
import { PanelActions } from '../../components/panel-actions.ts';
import type { MountPanel } from '../../app/extension-panels.ts';
import { InputDialog } from '../../components/dialog.ts';
import { tabButton, themedButton } from '../../components/themed-button.ts';
import { paletteList } from './list.ts';
import { readPalettes, type PaletteColor, type PaletteScope, type Palettes } from './palette.ts';
import { validateWorldPalette } from '../world/palette.ts';

type EditorScope = PaletteScope | 'world';
type PaletteAddButton = HTMLButtonElement | ReturnType<typeof themedButton>;
export interface PaletteEditResult { palettes: Palettes; world?: PaletteColor[] }
export interface WorldPaletteOptions { entries: PaletteColor[]; usages?: (id: string) => string[]; confirm?: (names: string[]) => Promise<boolean>; deletionIssue?: () => string | null; sharedUsages?: (scope: PaletteScope, id: string) => Promise<string[]> }

/** 色の使用箇所を件数に応じて簡潔に示す。@param names 使用箇所 @returns 確認文 */
export function paletteUsageDescription(names: readonly string[]): string {
  return names.length >= 5 ? `複数の箇所（${names.length}件）で使用されています。標準色へ置き換えます。` : `以下の使用箇所を標準色へ置き換えます。\n${names.join('\n')}`;
}

/** 両モードを確認し、現在のモードのパレットを編集するダイアログ。 */
export class PaletteEditor {
  private dialog = document.createElement('dialog');
  private palettes!: Palettes & { world: PaletteColor[] };
  private initial!: Palettes & { world: PaletteColor[] };
  private actions?: PanelActions;
  private apply?: (result: PaletteEditResult) => boolean | Promise<boolean>;
  private embedded = false;
  private scope: EditorScope = 'map';
  private activeScope: EditorScope = 'map';
  private readOnly = false;
  private worldOptions?: WorldPaletteOptions;
  private busy = false;
  private confirmation = new InputDialog();
  private copiedColor: string | null = null;
  private colorMenu = document.createElement('div');
  private status = document.createElement('p');
  private entries: PaletteColor[] = [];
  private maximum: 20 | 40 = 20;
  private resolver: ((entries: PaletteEditResult | null) => void) | null = null;
  /** 編集画面を準備する。@param なし @returns 編集画面 */
  constructor() { this.colorMenu.className = 'palette-color-menu'; this.colorMenu.setAttribute('popover', 'manual'); document.addEventListener('pointerdown', this.dismissColorMenu.bind(this), true); this.colorMenu.setAttribute('role', 'menu'); this.dialog.addEventListener('contextmenu', this.openColorMenu.bind(this)); this.dialog.className = 'palette-editor'; this.dialog.addEventListener('click', this.remove.bind(this)); this.dialog.addEventListener('click', this.move.bind(this)); this.dialog.addEventListener('cancel', this.cancel.bind(this)); this.dialog.addEventListener('keydown', this.keyboard.bind(this)); this.dialog.setAttribute('aria-labelledby', 'palette-editor-title'); document.body.append(this.dialog); }
  /** パレットを開き、編集の確定時だけ変更を返す。@param palettes 地域・間取りの色定義 @param scope 現在のモード @param maximum 標準色を含む上限 @param world ワールドの色と削除処理 @param readOnly すべてのタブを参照専用にするか @param mount 埋め込み先 @param apply パネルの確定処理 @returns 編集結果、参照または取消時はnull */
  open(palettes: Palettes, scope: EditorScope, maximum: 20 | 40 = 20, world?: WorldPaletteOptions, readOnly = false, mount?: MountPanel, apply?: (result: PaletteEditResult) => boolean | Promise<boolean>): Promise<PaletteEditResult | null> {
    if (this.dialog.open) { this.dialog.focus(); return Promise.resolve(null); }
    this.maximum = maximum; this.readOnly = readOnly;
    const themed = this.embedded = !!mount;
    this.apply = apply; this.actions = undefined;
    this.dialog.classList.toggle('themed-palette', themed);
    this.dialog.toggleAttribute('data-read-only', readOnly);
    this.worldOptions = world; this.palettes = { ...structuredClone(palettes), world: structuredClone(world?.entries ?? []) }; this.initial = structuredClone(this.palettes); this.scope = scope; this.activeScope = scope; this.entries = this.palettes[scope]; this.status.textContent = ''; this.dialog.replaceChildren();
    const heading = document.createElement('h2'); heading.textContent = 'カラーパレット';
    heading.id = 'palette-editor-title';
    const header = document.createElement('div'); header.className = 'palette-window-header';
    header.append(heading);
    const tabs = document.createElement('div'); tabs.className = 'palette-tabs'; tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'パレットのモード');
    const modes: [EditorScope, string][] = world ? [['world', 'ワールド'], ['map', '地域'], ['floorplan', '間取り']] : [['map', '地域'], ['floorplan', '間取り']];
    for (const [mode, label] of modes) {
      const tab = themedButton(label, this.switchScope.bind(this, mode)); tab.dataset.paletteScope = mode; tabButton(tab, mode === scope); tabs.append(tab);
    }
    const form = document.createElement('form');
    const group = document.createElement('div'); group.className = 'panel-list-group';
    const add = themedButton('追加する', this.add.bind(this)); add.dataset.paletteAdd = '';
    group.append(paletteList(this.entries, undefined, 'edit'), add);
    const note = document.createElement('p'); note.dataset.paletteNote = ''; note.textContent = '閲覧専用';
    form.append(header, tabs, group, note);
    const footer = document.createElement('div'); footer.className = 'dialog-actions';
    if (!themed) {
      const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = readOnly ? '閉じる' : 'キャンセル'; cancel.addEventListener('click', this.cancel.bind(this));
      footer.append(cancel);
    }
    const submit = document.createElement('button'); submit.type = 'submit'; submit.textContent = '確定'; submit.disabled = readOnly;
    if (themed) {
      submit.hidden = true;
      if (!readOnly) {
        this.actions = new PanelActions(form.requestSubmit.bind(form), this.resetDraft.bind(this));
        footer.append(this.actions.element);
      }
    }
    if (!themed || !readOnly) { footer.append(submit); form.append(footer); }
    form.addEventListener('input', this.syncActions.bind(this));
    form.addEventListener('submit', this.submit.bind(this));
    this.status.setAttribute('role', 'status'); form.append(this.status);
    this.dialog.append(form, this.colorMenu); this.renderList(); this.show(mount); return new Promise(this.capture.bind(this));
  }
  /** 編集画面を表示する。@param mount 埋め込み先 @returns なし */
  private show(mount?: MountPanel): void {
    mount?.({ element: this.dialog, dirty: this.hasDraft.bind(this), discard: this.cancel.bind(this), busy: this.isBusy.bind(this) });
    if (!mount && this.readOnly) this.dialog.showModal(); else this.dialog.show();
  }
  /** 表示中のタブの入力と他タブの仮変更を比較する。@param なし @returns 未確定の編集があるか */
  private hasDraft(): boolean {
    return !this.readOnly && this.snapshot({ ...this.palettes, [this.scope]: this.values() }) !== this.snapshot(this.initial);
  }
  /** 色ID・名称・色を比較用にそろえる。@param palettes モード別パレット @returns 比較用の文字列 */
  private snapshot(palettes: Palettes & { world: PaletteColor[] }): string {
    return JSON.stringify([palettes.world, palettes.map, palettes.floorplan].map(
      /** 各色の入力形式をそろえる。@param entries 色一覧 @returns 比較用の色一覧 */
      entries => entries.map(/** 項目順と色表記をそろえる。@param entry 色 @returns 色ID・名称・色 */ entry => [entry.id, entry.name.trim(), entry.color.toLowerCase()])
    ));
  }
  /** 変更の反映や置換調査中か返す。@param なし @returns 処理中か */
  private isBusy(): boolean { return this.busy; }
  /** メニュー外への次の押下で閉じ、開いた右クリックの解放では閉じない。@param event ポインター押下 @returns なし */
  private dismissColorMenu(event: PointerEvent): void {
    if (this.colorMenu.matches(':popover-open') && !this.colorMenu.contains(event.target as Node)) this.colorMenu.hidePopover();
  }
  /** 色の行にコピーと許可された貼り付けのメニューを表示する。@param event 右クリック入力 @returns なし */
  private openColorMenu(event: MouseEvent): void {
    const row = (event.target as HTMLElement).closest<HTMLElement>('.palette-row');
    if (!row || this.busy || this.readOnly) return;
    event.preventDefault(); event.stopPropagation(); this.colorMenu.hidePopover(); this.colorMenu.replaceChildren();
    const copy = document.createElement('button'); copy.type = 'button'; copy.textContent = '色をコピー'; copy.setAttribute('role', 'menuitem'); copy.addEventListener('click', this.copyColor.bind(this, row)); this.colorMenu.append(copy);
    if (this.scope === this.activeScope && row.dataset.paletteId !== this.entries[0].id) {
      const paste = document.createElement('button'); paste.type = 'button'; paste.textContent = '色をペースト'; paste.setAttribute('role', 'menuitem'); paste.disabled = this.copiedColor === null; paste.addEventListener('click', this.pasteColor.bind(this, row)); this.colorMenu.append(paste);
    }
    this.colorMenu.showPopover();
    this.colorMenu.style.left = `${Math.max(0, Math.min(event.clientX, window.innerWidth - this.colorMenu.offsetWidth))}px`;
    this.colorMenu.style.top = `${Math.max(0, Math.min(event.clientY, window.innerHeight - this.colorMenu.offsetHeight))}px`;
    copy.focus();
  }
  /** 行の現在の色値をパレット内のコピーとして保持する。@param row コピー元の行 @returns なし */
  private copyColor(row: HTMLElement): void {
    this.copiedColor = row.querySelector<HTMLInputElement>('[name=color]')!.value; this.colorMenu.hidePopover(); this.status.textContent = `色 ${this.copiedColor} をコピーしました。`;
  }
  /** 編集可能な追加色へ色値だけを貼り付ける。@param row 貼り付け先の行 @returns なし */
  private pasteColor(row: HTMLElement): void {
    if (this.busy || !this.copiedColor || this.scope !== this.activeScope || row.dataset.paletteId === this.entries[0].id || !row.isConnected) return;
    const color = row.querySelector<HTMLInputElement>('[name=color]')!; color.value = this.copiedColor; this.colorMenu.hidePopover(); color.focus(); this.syncActions(); this.status.textContent = `色 ${this.copiedColor} をペーストしました。`;
  }
  /** 表示するモードを切り替え、操作画面と異なるモードは参照専用にする。@param scope 表示するモード @returns なし */
  private switchScope(scope: EditorScope): void {
    if (this.busy || scope === this.scope) return;
    if (!this.dialog.querySelector<HTMLFormElement>('form')!.reportValidity()) return;
    if (this.colorMenu.matches(':popover-open')) this.colorMenu.hidePopover();
    if (!this.readOnly) this.palettes[this.scope] = this.values();
    this.scope = scope; this.entries = this.palettes[scope]; this.renderList();
  }
  /** 表示モードの一覧と編集可否を更新する。@param なし @returns なし */
  private renderList(): void {
    const editable = !this.readOnly && this.scope === this.activeScope;
    const list = paletteList(this.entries, undefined, 'edit');
    this.dialog.querySelector('.palette-list')!.replaceWith(list);
    for (const tab of this.dialog.querySelectorAll<ReturnType<typeof themedButton>>('[data-palette-scope]')) tabButton(tab, tab.dataset.paletteScope === this.scope);
    if (this.maximum === 40) list.querySelector<HTMLInputElement>('[name=color]')!.disabled = true;
    if (!editable) for (const input of list.querySelectorAll<HTMLInputElement | ReturnType<typeof themedButton> | WaInput>('input, wa-button, wa-input')) input.disabled = true;
    this.dialog.querySelector<PaletteAddButton>('[data-palette-add]')!.disabled = !editable || this.entries.length >= this.maximum;
    this.syncActions();
    const note = this.dialog.querySelector<HTMLElement>('[data-palette-note]')!;
    note.hidden = editable;
  }
  /** ツール内のキーを図面へ渡さず、Escapeで内側のメニューまたはパネルを閉じる。@param event キー入力 @returns なし */
  private keyboard(event: KeyboardEvent): void {
    event.stopPropagation();
    if (event.key !== 'Escape') return;
    event.preventDefault();
    if (this.colorMenu.matches(':popover-open')) this.colorMenu.hidePopover();
    else if (!this.embedded) this.cancel();
  }
  /** 確定済みの色に戻し、パネルは表示を続ける。@param なし @returns なし */
  private resetDraft(): void {
    if (this.busy) return;
    this.palettes = structuredClone(this.initial);
    this.entries = this.palettes[this.scope];
    this.renderList();
    this.status.textContent = '';
    this.dialog.querySelector<HTMLButtonElement>('[data-tab-selected=true]')?.focus();
  }
  /** 確定・キャンセルの可否を編集状態から更新する。@param なし @returns なし */
  private syncActions(): void { this.actions?.update(this.hasDraft(), this.busy); }
  /** 結果の受け手を保存する。@param resolve 結果の受け手 @returns なし */
  private capture(resolve: (entries: PaletteEditResult | null) => void): void { this.resolver = resolve; }
  /** 一覧の入力値を取得する。@param なし @returns 色一覧 */
  private values(): PaletteColor[] {
    const entries: PaletteColor[] = [];
    for (const row of this.dialog.querySelectorAll<HTMLElement>('.palette-row')) entries.push({ id: row.dataset.paletteId!, name: (row.querySelector<WaInput>('[name=name]')!.value ?? '').trim(), color: row.querySelector<HTMLInputElement>('[name=color]')!.value });
    return entries;
  }
  /** 入力中の値を保って色を追加する。@param なし @returns なし */
  private add(): void {
    if (this.readOnly || this.busy || this.scope !== this.activeScope) return;
    this.entries = this.values(); if (this.entries.length >= this.maximum) return;
    this.entries.push({ id: crypto.randomUUID(), name: `色${this.entries.length + 1}`, color: '#86ab70' });
    this.renderList();
    this.dialog.querySelector<PaletteAddButton>('[data-palette-add]')!.disabled = this.entries.length >= this.maximum;
    const name = this.dialog.querySelector<WaInput>('.palette-row:last-child [name=name]')!;
    void name.updateComplete.then(/** 新しい色の名前欄へ移動する。@param なし @returns なし */ () => name.focus());
  }
  /** 入力中の値を保持して指定色を一覧から削除する。標準色は残す。@param event 削除ボタン @returns なし */
  private async remove(event: MouseEvent): Promise<void> {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-palette-remove]'); if (!button || button.disabled || this.readOnly || this.busy || this.scope !== this.activeScope) return;
    this.entries = this.values(); if (button.dataset.paletteRemove === this.entries[0].id) return;
    if (this.scope === 'world' && this.worldOptions) {
      const issue = this.worldOptions.deletionIssue?.(); if (issue) { this.status.textContent = issue; return; }
      const names = this.worldOptions.usages?.(button.dataset.paletteRemove!) ?? [];
      this.busy = true;
      try { if (names.length && !await this.worldOptions.confirm?.(names)) return; const changed = this.worldOptions.deletionIssue?.(); if (changed) { this.status.textContent = changed; return; } }
      finally { this.busy = false; }
    }
    if (this.scope !== 'world' && this.worldOptions?.sharedUsages) {
      this.busy = true;
      this.status.textContent = '影響する箇所を調査しています…';
      await new Promise<void>(/** 調査開始の表示を描画する。@param resolve 完了通知 @returns なし */ (resolve) => requestAnimationFrame(/** 次の描画を待つ。@param なし @returns なし */ () => requestAnimationFrame(/** 描画後に調査を始める。@param なし @returns なし */ () => resolve())));
      try {
        const names = await this.worldOptions.sharedUsages(this.scope, button.dataset.paletteRemove!);
        if (names.length && !await this.confirmation.open('使用中の色を削除', [], paletteUsageDescription(names), undefined, '削除')) return;
      } catch (error) { this.status.textContent = (error as Error).message; return; }
      finally {
      this.busy = false;
      if (this.status.textContent === '影響する箇所を調査しています…') this.status.textContent = '';
      this.syncActions();
    }
    }
    const remaining: PaletteColor[] = []; for (const entry of this.entries) if (entry.id !== button.dataset.paletteRemove) remaining.push(entry); this.entries = remaining;
    this.renderList();
    this.dialog.querySelector<PaletteAddButton>('[data-palette-add]')!.disabled = this.entries.length >= this.maximum;
  }
  /** 標準色を固定し、入力値とIDを保ったまま隣の行と入れ替える。@param event 移動ボタン @returns なし */
  private move(event: MouseEvent): void {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-palette-move]'); if (!button || button.disabled || this.readOnly || this.busy || this.scope !== this.activeScope) return;
    const row = button.closest<HTMLElement>('.palette-row')!, list = row.parentElement!, rows = [...list.children], index = rows.indexOf(row), up = button.dataset.paletteMove === 'up', next = index + (up ? -1 : 1);
    if (index < 1 || next < 1 || next >= rows.length) return;
    if (up) list.insertBefore(row, rows[next]); else list.insertBefore(rows[next], row);
    this.entries = this.values();
    const reordered = [...list.children];
    for (let i = 1; i < reordered.length; i++) {
      reordered[i].querySelector<HTMLButtonElement>('[data-palette-move=up]')!.disabled = i === 1;
      reordered[i].querySelector<HTMLButtonElement>('[data-palette-move=down]')!.disabled = i === reordered.length - 1;
    }
    this.syncActions();
    if (button.disabled) row.querySelector<HTMLButtonElement>(up ? '[data-palette-move=down]' : '[data-palette-move=up]')!.focus();
  }
  /** 入力を検証して確定する。@param event 送信 @returns なし */
  private async submit(event: SubmitEvent): Promise<void> {
    event.preventDefault(); if (this.readOnly || this.busy || this.embedded && !this.hasDraft()) return;
    const form = event.target as HTMLFormElement;
    for (const input of form.querySelectorAll<WaInput>('wa-input[name=name]')) { input.setCustomValidity(input.value?.trim() ? '' : '色の名称を入力してください。'); if (!input.reportValidity()) { input.setCustomValidity(''); return; } }
    this.palettes[this.scope] = this.values();
    try {
      const palettes = readPalettes(this.palettes, this.maximum), world = this.worldOptions ? validateWorldPalette(this.palettes.world) : undefined;
      this.colorMenu.hidePopover();
      if (this.apply) {
        this.busy = true;
        this.syncActions();
        if (await this.apply({ palettes, world })) {
          this.palettes = { ...palettes, world: world ?? [] };
          this.initial = structuredClone(this.palettes);
          this.entries = this.palettes[this.scope];
          this.renderList();
          this.status.textContent = 'カラーパレットを反映しました。';
          this.dialog.querySelector<HTMLButtonElement>('[data-tab-selected=true]')?.focus();
        }
        return;
      }
      this.dialog.close(); this.resolver?.({ palettes, world }); this.resolver = null;
    } catch (error) { this.status.textContent = (error as Error).message; }
    finally { this.busy = false; this.syncActions(); }
  }
  /** 変更を適用せずに閉じる。@param event 取消イベント、省略可能 @returns なし */
  private cancel(event?: Event): void { event?.preventDefault(); if (this.busy) return; if (this.colorMenu.matches(':popover-open')) this.colorMenu.hidePopover(); this.dialog.close(); this.resolver?.(null); this.resolver = null; }
}
