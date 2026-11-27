import type { MountPanel } from '../app/extension-panels.ts';
import { paletteList } from '../features/palette/list.ts';
import { themedButton, themedCloseButton } from './themed-button.ts';
export interface Field { required?: boolean; inlineWithPrevious?: boolean; id: string; label: string; value: string; type?: 'text' | 'textarea' | 'number' | 'select' | 'checkbox' | 'color' | 'palette'; palette?: import('../features/palette/palette.ts').PaletteColor[]; paletteNameTarget?: string; options?: string[]; disabledOptions?: string[]; suggestions?: string[]; colors?: string[]; min?: number; max?: number; step?: number; rows?: number; showWhen?: { id: string; value: string } }

export class InputDialog {
  private element = document.createElement('dialog');
  private resolver: ((result: Record<string, string> | null) => void) | null = null;
  private noteGenerator: ((values: Record<string, string>) => string) | null = null;
  private initialValues = '';
  private closeConfirmation?: InputDialog;
  /** 入力ダイアログを初期化する。@param themed 共通テーマの確認版を使うか @returns ダイアログ */
  constructor(private readonly themed = false) {
    if (themed) this.element.classList.add('themed-editor-dialog');
    document.body.append(this.element);
    this.element.addEventListener('cancel', this.cancel.bind(this));
  }
  /** 入力項目を表示する。@param title 見出し @param fields 項目 @param note 補足 @param liveNote 入力に応じた説明 @param submitLabel 実行ボタンの表示文 @param extraFields 機能固有の入力欄の生成処理 @param mount 埋め込み先、省略時はモーダル @param readOnly 入力を閲覧専用にするか @returns 確定値、キャンセルまたは閲覧専用ならnull */
  open(title: string, fields: Field[], note = '', liveNote?: (values: Record<string, string>) => string, submitLabel = '確定', extraFields?: () => HTMLElement, mount?: MountPanel, readOnly = false): Promise<Record<string, string> | null> {
    this.noteGenerator = liveNote ?? null;
    if (mount) this.element.setAttribute('aria-label', title);
    this.element.toggleAttribute('data-read-only', readOnly);
    this.element.replaceChildren(); const form = document.createElement('form'), heading = document.createElement('h2'); heading.textContent = title;
    if (this.themed) {
      this.element.setAttribute('aria-label', title);
      const header = document.createElement('div');
      header.className = 'themed-dialog-header';
      header.append(heading, themedCloseButton(this.requestClose.bind(this)));
      form.append(header);
    } else form.append(heading);
    for (const field of fields) {
      const label = document.createElement('label'); label.textContent = field.label; if (field.showWhen) { label.dataset.showField = field.showWhen.id; label.dataset.showValue = field.showWhen.value; }
      const input = field.type === 'select' ? document.createElement('select') : field.type === 'textarea' ? document.createElement('textarea') : document.createElement('input'); input.name = field.id; input.setAttribute('aria-label', field.label); input.required = field.required ?? true;
      if (input instanceof HTMLSelectElement) {
        for (const value of field.options ?? []) { const option = document.createElement('option'); option.value = value; option.textContent = value; option.disabled = field.disabledOptions?.includes(value) ?? false; input.append(option); }
      } else if (input instanceof HTMLInputElement) {
        input.type = field.type === 'palette' ? 'hidden' : field.type ?? 'text'; if (input.type === 'text') input.maxLength = 300;
        if (field.min !== undefined) input.min = String(field.min); if (field.max !== undefined) input.max = String(field.max); input.step = String(field.step ?? 1);
      }
      if (input instanceof HTMLTextAreaElement && field.rows !== undefined) input.rows = field.rows;
      input.value = field.value; if (input instanceof HTMLInputElement && input.type === 'checkbox') { input.checked = field.value === 'true'; input.required = false; input.value = 'true'; label.className = 'checkbox-field'; } label.append(input); form.append(label);
      if (field.inlineWithPrevious) { const previous = label.previousElementSibling; if (previous instanceof HTMLLabelElement) { const row = document.createElement('div'); row.className = 'dialog-field-row'; previous.before(row); row.append(previous, label); } }
      if (input instanceof HTMLInputElement && field.suggestions) {
        const list = document.createElement('datalist'); list.id = `dialog-suggestions-${field.id}`; input.setAttribute('list', list.id);
        const tags = document.createElement('div'); tags.className = 'name-history'; tags.setAttribute('aria-label', '使用済み名称');
        for (const name of field.suggestions) { const option = document.createElement('option'); option.value = name; list.append(option); const tag = document.createElement('button'); tag.type = 'button'; tag.textContent = name; tag.dataset.field = field.id; tag.dataset.value = name; tag.addEventListener('click', this.pickHistory.bind(this)); tags.append(tag); }
        form.append(list, tags);
      }
      if (field.type === 'palette') {
        const palette = paletteList(field.palette ?? [], field.value);
        for (const button of palette.querySelectorAll<HTMLButtonElement>('button')) { button.dataset.field = field.id; button.dataset.value = button.dataset.paletteId; if (field.paletteNameTarget) button.dataset.paletteNameTarget = field.paletteNameTarget; button.addEventListener('click', this.pickPalette.bind(this)); }
        form.append(palette);
      }
      if (input instanceof HTMLInputElement && field.colors) {
        const palette = document.createElement('div'); palette.className = 'color-history'; palette.setAttribute('aria-label', '履歴パレット');
        for (const color of field.colors) { const button = document.createElement('button'); button.type = 'button'; button.style.backgroundColor = color; button.setAttribute('aria-label', `色 ${color}`); button.dataset.field = field.id; button.dataset.value = color; button.addEventListener('click', this.pickHistory.bind(this)); palette.append(button); }
        form.append(palette);
      }
    }
    if (extraFields) form.append(extraFields());
    const help = document.createElement('p'); help.className = 'dialog-note'; help.textContent = note; form.append(help);
    const footer = document.createElement('div'); footer.className = 'dialog-actions';
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = readOnly ? '閉じる' : 'キャンセル'; cancel.addEventListener('click', this.cancel.bind(this));
    const submit = document.createElement('button'); submit.type = 'submit'; submit.className = 'primary'; submit.textContent = submitLabel;
    if (this.themed) {
      submit.hidden = true;
      submit.disabled = readOnly;
      if (!readOnly) footer.append(themedButton(submitLabel, form.requestSubmit.bind(form), true));
    } else footer.append(cancel);
    footer.append(submit); form.append(footer);
    form.addEventListener('submit', this.submit.bind(this, readOnly));
    if (!readOnly) form.addEventListener('input', this.updateNote.bind(this));
    this.element.append(form); this.updateNote();
    if (this.themed) {
      form.querySelector('input:not([type=hidden]), select, textarea')?.setAttribute('autofocus', '');
      this.initialValues = JSON.stringify(this.values(form));
    }
    if (readOnly) {
      for (const control of form.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLSelectElement | HTMLTextAreaElement>('input, button, select, textarea')) {
        control.disabled = control !== cancel;
      }
    }
    if (mount) {
      const initial = JSON.stringify(this.values(form));
      mount({ element: this.element, dirty: /** 初期値と比較する。@param なし @returns 変更があるか */ () => !readOnly && JSON.stringify(this.values(form)) !== initial, discard: this.finish.bind(this, null) });
      this.element.show();
    } else {
      this.element.showModal();
    }
    return new Promise(this.capture.bind(this));
  }
  /** パレットの参照を選び、選択枠を更新する。@param event 色ボタン @returns なし */
  private pickPalette(event: MouseEvent): void {
    this.pickHistory(event); const button = event.currentTarget as HTMLButtonElement;
    const name = button.dataset.paletteNameTarget ? this.element.querySelector<HTMLFormElement>('form')!.elements.namedItem(button.dataset.paletteNameTarget) : null;
    if (name instanceof HTMLInputElement && !name.value.trim()) { name.value = button.title; name.dispatchEvent(new Event('input', { bubbles: true })); }
    for (const option of button.parentElement!.querySelectorAll('button')) option.setAttribute('aria-pressed', String(option === button));
  }
  /** 名称タグ・履歴色を対応する入力へ反映する。@param event 履歴のクリック @returns なし */
  private pickHistory(event: MouseEvent): void { const button = event.currentTarget as HTMLButtonElement, input = this.element.querySelector<HTMLInputElement>(`[name="${button.dataset.field}"]`)!; input.value = button.dataset.value!; input.dispatchEvent(new Event('input', { bubbles: true })); input.focus(); }
  /** 入力に合わせて説明を更新する。@param なし @returns なし */
  private updateNote(): void {
    const form = this.element.querySelector('form')!;
    for (const label of form.querySelectorAll<HTMLElement>('[data-show-field]')) {
      const control = form.elements.namedItem(label.dataset.showField!) as HTMLInputElement | HTMLSelectElement, shown = (control instanceof HTMLInputElement && control.type === 'checkbox' ? String(control.checked) : control.value) === label.dataset.showValue;
      label.style.display = shown ? '' : 'none'; (label.querySelector('input,select') as HTMLInputElement).disabled = !shown;
    }
    if (!this.noteGenerator) return; const values = this.values(form);
    form.querySelector('.dialog-note')!.textContent = this.noteGenerator(values);
  }
  /** 未選択のチェックも含めて入力値を読む。@param form 入力フォーム @returns 入力値 */
  private values(form: HTMLFormElement): Record<string, string> {
    const values: Record<string, string> = {}; for (const [key, value] of new FormData(form)) values[key] = String(value);
    for (const input of form.querySelectorAll<HTMLInputElement>('input[type=checkbox]')) values[input.name] = String(input.checked);
    return values;
  }
  /** Promiseの解決処理を保持する。@param resolve 結果コールバック @returns なし */
  private capture(resolve: (result: Record<string, string> | null) => void): void { this.resolver = resolve; }
  /** 編集モードで入力値を返して閉じる。@param readOnly 閲覧専用か @param event フォームイベント @returns なし */
  private submit(readOnly: boolean, event: SubmitEvent): void {
    event.preventDefault(); const form = event.target as HTMLFormElement; if (readOnly || !form.reportValidity()) return;
    const values = this.values(form);
    this.finish(values);
  }
  /** 入力を取り消す。@param event キャンセルイベント @returns なし */
  private cancel(event: Event): void { event.preventDefault(); if (this.themed) void this.requestClose(); else this.finish(null); }
  /** 入力を変更していたら破棄を確認して閉じる。@param なし @returns 破棄確認の完了 */
  private async requestClose(): Promise<void> {
    const form = this.element.querySelector('form')!;
    if (JSON.stringify(this.values(form)) !== this.initialValues) {
      this.closeConfirmation ??= new InputDialog();
      if (!await this.closeConfirmation.open('未確定の編集を破棄しますか？', [], '', undefined, '破棄')) return;
    }
    this.finish(null);
  }
  /** 入力を終了して結果を返す。@param result 入力値、取消時はnull @returns なし */
  private finish(result: Record<string, string> | null): void { this.element.close(); this.resolver?.(result); this.resolver = null; }
}
