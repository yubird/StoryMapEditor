import { PRESET_LIMIT } from '../../models/presets.ts';
import { focusRendered } from '../../utils/element.ts';
import { presetSummary } from '../../components/inspector-details.ts';
import { movePresetRow, upsertById } from '../../utils/list.ts';
import { WaInput } from '../../components/themed-input.ts';
import { PanelActions } from '../../components/panel-actions.ts';
import type { MountPanel } from '../../app/extension-panels.ts';
import { InputDialog } from '../../components/dialog.ts';
import { pressButton, tabButton, themedButton } from '../../components/themed-button.ts';
import { paletteList } from './list.ts';
import { readPalettes, type PaletteColor, type PaletteScope, type Palettes } from './palette.ts';
import { validateWorldPalette } from '../world/palette.ts';

type EditorScope = PaletteScope | 'world';
type PaletteAddButton = HTMLButtonElement | ReturnType<typeof themedButton>;
export interface PaletteEditResult {
  palettes: Palettes;
  world?: PaletteColor[];
}
export interface WorldPaletteOptions {
  entries: PaletteColor[];
  usages?: (id: string) => string[];
  confirm?: (names: string[]) => Promise<boolean>;
  deletionIssue?: () => string | null;
  sharedUsages?: (scope: PaletteScope, id: string) => Promise<string[]>;
}

/**
 * 色の使用箇所を件数に応じて簡潔に示す。
 * @param names 使用箇所
 * @returns 確認文
 */
export function paletteUsageDescription(names: readonly string[]): string {
  return names.length >= 5
    ? `複数の箇所（${names.length}件）で使用されています。標準色へ置き換えます。`
    : `以下の使用箇所を標準色へ置き換えます。\n${names.join('\n')}`;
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
  private worldOptions?: WorldPaletteOptions;
  private busy = false;
  private confirmation = new InputDialog();
  private copiedColor: string | null = null;
  private colorMenu = document.createElement('div');
  private status = document.createElement('p');
  private selected = '';
  private draft: PaletteColor | null = null;
  /**
   * 表示中の一覧を取得する。
   * @param なし
   * @returns 色一覧
   */
  private get entries(): PaletteColor[] {
    return this.palettes[this.scope];
  }
  /**
   * 表示中の一覧を更新する。
   * @param values 色一覧
   * @returns なし
   */
  private set entries(values: PaletteColor[]) {
    this.palettes[this.scope] = values;
  }
  private maximum: 20 | typeof PRESET_LIMIT = PRESET_LIMIT;
  private resolver: ((entries: PaletteEditResult | null) => void) | null = null;
  /**
   * 編集画面を準備する。
   * @param なし
   * @returns 編集画面
   */
  constructor() {
    this.colorMenu.className = 'palette-color-menu';
    this.colorMenu.setAttribute('popover', 'manual');
    document.addEventListener('pointerdown', this.dismissColorMenu.bind(this), true);
    this.colorMenu.setAttribute('role', 'menu');
    this.dialog.addEventListener('contextmenu', this.openColorMenu.bind(this));
    this.dialog.className = 'palette-editor';
    this.dialog.addEventListener('click', this.remove.bind(this));
    this.dialog.addEventListener('click', this.move.bind(this));
    this.dialog.addEventListener('cancel', this.cancel.bind(this));
    this.dialog.addEventListener('keydown', this.keyboard.bind(this));
    this.dialog.setAttribute('aria-labelledby', 'palette-editor-title');
    document.body.append(this.dialog);
  }
  /**
   * パレットを開き、編集の確定時だけ変更を返す。
   * @param palettes 地域・間取りの色定義
   * @param scope 現在のモード
   * @param maximum 標準色を含む上限
   * @param world ワールドの色と削除処理
   * @param mount 埋め込み先
   * @param apply パネルの確定処理
   * @returns 編集結果、参照または取消時はnull
   */
  open(
    palettes: Palettes,
    scope: EditorScope,
    maximum: 20 | typeof PRESET_LIMIT = PRESET_LIMIT,
    world?: WorldPaletteOptions,
    mount?: MountPanel,
    apply?: (result: PaletteEditResult) => boolean | Promise<boolean>,
  ): Promise<PaletteEditResult | null> {
    if (this.dialog.open) {
      this.dialog.focus();
      return Promise.resolve(null);
    }
    this.maximum = maximum;
    const themed = (this.embedded = !!mount);
    this.apply = apply;
    this.actions = undefined;
    this.dialog.classList.toggle('themed-palette', themed);
    this.worldOptions = world;
    this.palettes = { ...structuredClone(palettes), world: structuredClone(world?.entries ?? []) };
    this.initial = structuredClone(this.palettes);
    this.scope = scope;
    this.activeScope = scope;
    this.selected = this.entries[0].id;
    this.draft = null;
    this.status.textContent = '';
    this.dialog.replaceChildren();
    const heading = document.createElement('h2');
    heading.textContent = 'カラーパレット';
    heading.id = 'palette-editor-title';
    const tabs = document.createElement('div');
    tabs.className = 'palette-tabs';
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', 'パレットのモード');
    const modes: [EditorScope, string][] = world
      ? [
          ['world', 'ワールド'],
          ['map', '地域'],
          ['floorplan', '間取り'],
        ]
      : [
          ['map', '地域'],
          ['floorplan', '間取り'],
        ];
    for (const [mode, label] of modes) {
      const tab = themedButton(label, this.switchScope.bind(this, mode));
      tab.dataset.paletteScope = mode;
      tabButton(tab, mode === scope);
      tabs.append(tab);
    }
    const form = document.createElement('form');
    const group = document.createElement('div');
    group.className = 'panel-list-group';
    const add = themedButton('追加する', this.add.bind(this));
    add.dataset.paletteAdd = '';
    const list = document.createElement('div');
    list.className = 'palette-list';
    group.append(list, add);
    const note = document.createElement('p');
    note.dataset.paletteNote = '';
    note.textContent = '閲覧専用';
    const detail = document.createElement('section');
    detail.className = 'fixture-preset-detail';
    form.append(heading, tabs, group, note, detail);
    const footer = document.createElement('div');
    footer.className = 'dialog-actions';
    if (!themed) {
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.textContent = 'キャンセル';
      cancel.addEventListener(
        'click',
        /**
         * 個別編集は一覧に戻り、一覧では閉じる。
         * @param なし
         * @returns なし
         */
        () => (this.draft ? this.resetDraft() : this.cancel()),
      );
      footer.append(cancel);
    }
    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.textContent = '確定';
    if (themed) {
      submit.hidden = true;
      this.actions = new PanelActions(form.requestSubmit.bind(form), this.resetDraft.bind(this));
      footer.append(this.actions.element);
    }
    footer.append(submit);
    form.append(footer);
    form.addEventListener('input', this.syncActions.bind(this));
    form.addEventListener('submit', this.submit.bind(this));
    this.status.setAttribute('role', 'status');
    form.append(this.status);
    this.dialog.append(form, this.colorMenu);
    this.renderList();
    this.show(mount);
    return new Promise(this.capture.bind(this));
  }
  /**
   * 編集画面を表示する。
   * @param mount 埋め込み先
   * @returns なし
   */
  private show(mount?: MountPanel): void {
    mount?.({
      element: this.dialog,
      dirty: this.hasDraft.bind(this),
      discard: this.cancel.bind(this),
      busy: this.isBusy.bind(this),
    });
    this.dialog.show();
  }
  /**
   * 表示中のタブの入力と他タブの仮変更を比較する。
   * @param なし
   * @returns 未確定の編集があるか
   */
  private hasDraft(): boolean {
    return this.itemDirty() || this.snapshot(this.palettes) !== this.snapshot(this.initial);
  }
  /**
   * 色の個別編集の差分を確認する。
   * @param なし
   * @returns 変更の有無
   */
  private itemDirty(): boolean {
    if (!this.draft) {
      return false;
    }
    const value = this.entries.find(
      /**
       * 元の色を探す。
       * @param entry 色
       * @returns 同一IDか
       */
      entry => entry.id === this.draft!.id,
    );
    return !value || value.name !== this.draft.name.trim() || value.color !== this.draft.color;
  }
  /**
   * 色ID・名称・色を比較用にそろえる。
   * @param palettes モード別パレット
   * @returns 比較用の文字列
   */
  private snapshot(palettes: Palettes & { world: PaletteColor[] }): string {
    return JSON.stringify(
      [palettes.world, palettes.map, palettes.floorplan].map(
        /**
         * 各色の入力形式をそろえる。
         * @param entries 色一覧
         * @returns 比較用の色一覧
         */
        entries =>
          entries.map(
            /**
             * 項目順と色表記をそろえる。
             * @param entry 色
             * @returns 色ID・名称・色
             */
            entry => [entry.id, entry.name.trim(), entry.color.toLowerCase()],
          ),
      ),
    );
  }
  /**
   * 変更の反映や置換調査中か返す。
   * @param なし
   * @returns 処理中か
   */
  private isBusy(): boolean {
    return this.busy;
  }
  /**
   * メニュー外への次の押下で閉じ、開いた右クリックの解放では閉じない。
   * @param event ポインター押下
   * @returns なし
   */
  private dismissColorMenu(event: PointerEvent): void {
    if (this.colorMenu.matches(':popover-open') && !this.colorMenu.contains(event.target as Node)) {
      this.colorMenu.hidePopover();
    }
  }
  /**
   * 色の行にコピーと許可された貼り付けのメニューを表示する。
   * @param event 右クリック入力
   * @returns なし
   */
  private openColorMenu(event: MouseEvent): void {
    const row = (event.target as HTMLElement).closest<HTMLElement>('.palette-row, [data-color-editor]');
    if (!row || this.busy) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.colorMenu.hidePopover();
    this.colorMenu.replaceChildren();
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.textContent = '色をコピー';
    copy.setAttribute('role', 'menuitem');
    copy.addEventListener('click', this.copyColor.bind(this, row));
    this.colorMenu.append(copy);
    if (row.hasAttribute('data-color-editor') && this.draft?.id !== this.entries[0].id) {
      const paste = document.createElement('button');
      paste.type = 'button';
      paste.textContent = '色をペースト';
      paste.setAttribute('role', 'menuitem');
      paste.disabled = this.copiedColor === null;
      paste.addEventListener('click', this.pasteColor.bind(this, row));
      this.colorMenu.append(paste);
    }
    this.colorMenu.showPopover();
    this.colorMenu.style.left = `${Math.max(0, Math.min(event.clientX, window.innerWidth - this.colorMenu.offsetWidth))}px`;
    this.colorMenu.style.top = `${Math.max(0, Math.min(event.clientY, window.innerHeight - this.colorMenu.offsetHeight))}px`;
    copy.focus();
  }
  /**
   * 行の現在の色値をパレット内のコピーとして保持する。
   * @param row コピー元の行
   * @returns なし
   */
  private copyColor(row: HTMLElement): void {
    this.copiedColor =
      row.querySelector<HTMLInputElement>('[name=color]')?.value ??
      this.entries.find(
        /**
         * 対象行を探す。
         * @param entry 色
         * @returns 一致するか
         */
        entry => entry.id === row.dataset.paletteId,
      )!.color;
    this.colorMenu.hidePopover();
    this.status.textContent = '色をコピーしました。';
  }
  /**
   * 編集可能な追加色へ色値だけを貼り付ける。
   * @param row 貼り付け先の行
   * @returns なし
   */
  private pasteColor(row: HTMLElement): void {
    if (
      this.busy ||
      !this.draft ||
      !this.copiedColor ||
      this.scope !== this.activeScope ||
      row.dataset.paletteId === this.entries[0].id ||
      !row.isConnected
    ) {
      return;
    }
    const color = row.querySelector<HTMLInputElement>('[name=color]')!;
    color.value = this.draft.color = this.copiedColor;
    this.colorMenu.hidePopover();
    color.focus();
    this.syncActions();
    this.status.textContent = '色をペーストしました。';
  }
  /**
   * 表示するモードを切り替え、操作画面と異なるモードは参照専用にする。
   * @param scope 表示するモード
   * @returns なし
   */
  private switchScope(scope: EditorScope): void {
    if (this.busy || this.draft || scope === this.scope) {
      return;
    }
    if (!this.dialog.querySelector<HTMLFormElement>('form')!.reportValidity()) {
      return;
    }
    if (this.colorMenu.matches(':popover-open')) {
      this.colorMenu.hidePopover();
    }
    this.scope = scope;
    this.selected = this.entries[0].id;
    this.renderList();
  }
  /**
   * 表示モードの一覧と編集可否を更新する。
   * @param なし
   * @returns なし
   */
  private renderList(): void {
    const editable = this.scope === this.activeScope;
    const list = paletteList(this.entries, this.draft?.id ?? this.selected, 'edit');
    this.dialog.querySelector('.palette-list')!.replaceWith(list);
    for (const tab of this.dialog.querySelectorAll<ReturnType<typeof themedButton>>('[data-palette-scope]')) {
      tabButton(tab, tab.dataset.paletteScope === this.scope);
      tab.disabled = !!this.draft;
    }
    for (const row of list.querySelectorAll<HTMLElement>('.palette-row')) {
      const select = row.querySelector<ReturnType<typeof themedButton>>('.fixture-preset-name')!;
      select.disabled = !!this.draft;
      select.addEventListener('click', this.select.bind(this, row.dataset.paletteId!));
      for (const action of row.querySelectorAll<ReturnType<typeof themedButton>>(
        '[data-palette-move], [data-palette-remove]',
      )) {
        action.disabled ||= !editable || !!this.draft;
      }
    }
    const add = this.dialog.querySelector<PaletteAddButton>('[data-palette-add]')!;
    add.disabled =
      !editable || !!this.draft || (this.apply ? this.initial[this.scope] : this.entries).length >= this.maximum;
    this.renderDetail();
    this.syncActions();
    this.dialog.querySelector<HTMLElement>('[data-palette-note]')!.hidden = editable;
  }
  /**
   * 選択中の色見本または個別編集欄を表示する。
   * @param なし
   * @returns なし
   */
  private renderDetail(): void {
    const detail = this.dialog.querySelector<HTMLElement>('.fixture-preset-detail')!;
    detail.replaceChildren();
    detail.removeAttribute('data-color-editor');
    delete detail.dataset.paletteId;
    if (this.draft) {
      const current = this.draft;
      detail.dataset.colorEditor = '';
      detail.dataset.paletteId = current.id;
      const name = new WaInput();
      name.name = 'name';
      name.label = '名称';
      name.value = current.name;
      name.required = true;
      name.maxlength = 300;
      name.readonly = current.id === this.entries[0].id;
      name.addEventListener(
        'input',
        /**
         * 名称の下書きを更新する。
         * @param なし
         * @returns なし
         */
        () => {
          current.name = name.value ?? '';
        },
      );
      const label = document.createElement('label');
      label.textContent = '色';
      const color = document.createElement('input');
      color.type = 'color';
      color.name = 'color';
      color.value = current.color;
      color.addEventListener(
        'input',
        /**
         * 色の下書きを更新する。
         * @param なし
         * @returns なし
         */
        () => {
          current.color = color.value;
        },
      );
      label.append(color);
      detail.append(name, label);
    } else {
      const current =
        this.entries.find(
          /**
           * 選択中の色を探す。
           * @param entry 色
           * @returns 選択中か
           */
          entry => entry.id === this.selected,
        ) ?? this.entries[0];
      const preview = document.createElement('span');
      preview.className = 'palette-color-preview';
      preview.style.backgroundColor = current.color;
      preview.setAttribute('role', 'img');
      preview.setAttribute('aria-label', current.name + 'の色見本');
      detail.append(
        presetSummary([
          ['名称', current.name],
          ['色', preview],
        ]),
      );
      if (this.scope === this.activeScope) {
        const edit = themedButton('編集', this.startEdit.bind(this, current));
        edit.disabled = current === this.entries[0] && this.maximum === PRESET_LIMIT;
        detail.append(edit);
      }
    }
  }
  /**
   * 選択した色の詳細を表示する。
   * @param id 色ID
   * @returns なし
   */
  private select(id: string): void {
    if (this.busy || this.draft) {
      return;
    }
    this.selected = id;
    for (const button of this.dialog.querySelectorAll<ReturnType<typeof themedButton>>('.fixture-preset-name')) {
      pressButton(button, button.closest<HTMLElement>('.palette-row')!.dataset.paletteId === id);
    }
    this.renderDetail();
  }
  /**
   * 一件分の編集を開始する。
   * @param entry 編集する色
   * @returns なし
   */
  private startEdit(entry: PaletteColor): void {
    if (this.busy || this.draft) {
      return;
    }
    this.draft = { ...entry };
    this.renderList();
    void focusRendered(this.dialog.querySelector<WaInput>('wa-input[name=name]'));
  }
  /**
   * ツール内のキーを図面へ渡さず、Escapeで内側のメニューまたはパネルを閉じる。
   * @param event キー入力
   * @returns なし
   */
  private keyboard(event: KeyboardEvent): void {
    event.stopPropagation();
    if (event.key !== 'Escape') {
      return;
    }
    event.preventDefault();
    if (this.colorMenu.matches(':popover-open')) {
      this.colorMenu.hidePopover();
    } else if (!this.embedded) {
      this.cancel();
    }
  }
  /**
   * 確定済みの色に戻し、パネルは表示を続ける。
   * @param なし
   * @returns なし
   */
  private resetDraft(): void {
    if (this.busy) {
      return;
    }
    if (this.draft) {
      this.draft = null;
    } else {
      this.palettes = structuredClone(this.initial);
      this.selected = this.entries[0].id;
    }
    this.renderList();
    this.status.textContent = '';
    this.dialog.querySelector<HTMLButtonElement>('[data-tab-selected=true]')?.focus();
  }
  /**
   * 確定・キャンセルの可否を編集状態から更新する。
   * @param なし
   * @returns なし
   */
  private syncActions(): void {
    this.actions?.update(this.draft ? this.itemDirty() : this.hasDraft(), this.busy, !!this.draft);
    this.dialog.querySelector('form')!.inert = this.busy;
  }
  /**
   * 結果の受け手を保存する。
   * @param resolve 結果の受け手
   * @returns なし
   */
  private capture(resolve: (entries: PaletteEditResult | null) => void): void {
    this.resolver = resolve;
  }
  /**
   * 新しい色の個別編集を開始する。
   * @param なし
   * @returns なし
   */
  private add(): void {
    this.startEdit({ id: crypto.randomUUID(), name: `色${this.entries.length + 1}`, color: '#86ab70' });
  }
  /**
   * 入力中の値を保持して指定色を一覧から削除する。標準色は残す。
   * @param event 削除ボタン
   * @returns なし
   */
  private async remove(event: MouseEvent): Promise<void> {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-palette-remove]');
    if (!button || button.disabled || this.busy || this.scope !== this.activeScope) {
      return;
    }
    if (button.dataset.paletteRemove === this.entries[0].id) {
      return;
    }
    if (this.scope === 'world' && this.worldOptions) {
      const issue = this.worldOptions.deletionIssue?.();
      if (issue) {
        this.status.textContent = issue;
        return;
      }
      const names = this.worldOptions.usages?.(button.dataset.paletteRemove!) ?? [];
      this.busy = true;
      this.syncActions();
      try {
        if (names.length && !(await this.worldOptions.confirm?.(names))) {
          return;
        }
        const changed = this.worldOptions.deletionIssue?.();
        if (changed) {
          this.status.textContent = changed;
          return;
        }
      } finally {
        this.busy = false;
        this.syncActions();
      }
    }
    if (this.scope !== 'world' && this.worldOptions?.sharedUsages) {
      this.busy = true;
      this.syncActions();
      this.status.textContent = '影響する箇所を調査しています…';
      await new Promise<void>(
        /**
         * 調査開始の表示を描画する。
         * @param resolve 完了通知
         * @returns なし
         */
        resolve =>
          requestAnimationFrame(
            /**
             * 次の描画を待つ。
             * @param なし
             * @returns なし
             */
            () =>
              requestAnimationFrame(
                /**
                 * 描画後に調査を始める。
                 * @param なし
                 * @returns なし
                 */
                () => resolve(),
              ),
          ),
      );
      try {
        const names = await this.worldOptions.sharedUsages(this.scope, button.dataset.paletteRemove!);
        if (
          names.length &&
          !(await this.confirmation.open('使用中の色を削除', [], paletteUsageDescription(names), undefined, '削除'))
        ) {
          return;
        }
      } catch (error) {
        this.status.textContent = (error as Error).message;
        return;
      } finally {
        this.busy = false;
        if (this.status.textContent === '影響する箇所を調査しています…') {
          this.status.textContent = '';
        }
        this.syncActions();
      }
    }
    const remaining: PaletteColor[] = [];
    for (const entry of this.entries) {
      if (entry.id !== button.dataset.paletteRemove) {
        remaining.push(entry);
      }
    }
    this.entries = remaining;
    if (this.selected === button.dataset.paletteRemove) {
      this.selected = this.entries[0].id;
    }
    this.renderList();
  }
  /**
   * 標準色を固定し、入力値とIDを保ったまま隣の行と入れ替える。
   * @param event 移動ボタン
   * @returns なし
   */
  private move(event: MouseEvent): void {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-palette-move]');
    if (!button || button.disabled || this.busy || this.scope !== this.activeScope) {
      return;
    }
    const row = button.closest<HTMLElement>('.palette-row')!;
    const list = row.parentElement!;
    const rows = [...list.children];
    const index = rows.indexOf(row);
    const up = button.dataset.paletteMove === 'up';
    if (!movePresetRow(this.entries, index, up ? -1 : 1)) {
      return;
    }
    this.renderList();
    void focusRendered(
      this.dialog.querySelector<ReturnType<typeof themedButton>>(
        `[data-palette-id="${CSS.escape(row.dataset.paletteId!)}"] [data-palette-move]:not([disabled])`,
      ),
    );
  }
  /**
   * 入力を検証して確定する。
   * @param event 送信
   * @returns なし
   */
  private async submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (this.busy || (this.embedded && !(this.draft ? this.itemDirty() : this.hasDraft()))) {
      return;
    }
    const form = event.target as HTMLFormElement;
    for (const input of form.querySelectorAll<WaInput>('wa-input[name=name]')) {
      input.setCustomValidity(input.value?.trim() ? '' : '色の名称を入力してください。');
      if (!input.reportValidity()) {
        input.setCustomValidity('');
        return;
      }
    }
    const item = this.draft && { ...this.draft, name: this.draft.name.trim() };
    const candidate =
      item && this.apply
        ? { ...this.initial, [this.scope]: upsertById(this.initial[this.scope], item) }
        : { ...this.palettes };
    if (item && !this.apply) {
      candidate[this.scope] = upsertById(this.entries, item);
    }
    try {
      const palettes = readPalettes(candidate, this.maximum);
      const world = this.worldOptions ? validateWorldPalette(candidate.world) : undefined;
      this.colorMenu.hidePopover();
      if (this.apply) {
        this.busy = true;
        this.syncActions();
        if (await this.apply({ palettes, world })) {
          this.initial = { ...palettes, world: world ?? [] };
          if (item) {
            this.entries = upsertById(this.entries, item);
            this.selected = item.id;
            this.draft = null;
          } else {
            this.palettes = structuredClone(this.initial);
          }
          this.renderList();
          this.status.textContent = 'カラーパレットを反映しました。';
          this.dialog.querySelector<HTMLButtonElement>('[data-tab-selected=true]')?.focus();
        }
        return;
      }
      if (item) {
        this.palettes = { ...palettes, world: world ?? [] };
        this.selected = item.id;
        this.draft = null;
        this.renderList();
        return;
      }
      this.dialog.close();
      this.resolver?.({ palettes, world });
      this.resolver = null;
    } catch (error) {
      this.status.textContent = (error as Error).message;
    } finally {
      this.busy = false;
      this.syncActions();
    }
  }
  /**
   * 変更を適用せずに閉じる。
   * @param event 取消イベント、省略可能
   * @returns なし
   */
  private cancel(event?: Event): void {
    event?.preventDefault();
    if (this.busy) {
      return;
    }
    if (this.colorMenu.matches(':popover-open')) {
      this.colorMenu.hidePopover();
    }
    this.dialog.close();
    this.resolver?.(null);
    this.resolver = null;
  }
}
