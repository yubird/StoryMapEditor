export interface Field { id: string; label: string; value: string; type?: 'text' | 'number' | 'select' | 'checkbox'; options?: string[]; min?: number; max?: number; step?: number; showWhen?: { id: string; value: string } }

export class InputDialog {
  private element = document.createElement('dialog');
  private resolver: ((result: Record<string, string> | null) => void) | null = null;
  private noteGenerator: ((values: Record<string, string>) => string) | null = null;
  /** 入力ダイアログを初期化する。@param なし @returns ダイアログ */
  constructor() { document.body.append(this.element); this.element.addEventListener('cancel', this.cancel.bind(this)); }
  /** 入力項目を表示する。@param title 見出し @param fields 項目 @param note 補足 @param liveNote 入力に応じた説明 @param submitLabel 実行ボタンの表示文 @returns 確定値、キャンセルならnull */
  open(title: string, fields: Field[], note = '', liveNote?: (values: Record<string, string>) => string, submitLabel = '確定'): Promise<Record<string, string> | null> {
    this.noteGenerator = liveNote ?? null;
    this.element.replaceChildren(); const form = document.createElement('form'), heading = document.createElement('h2'); heading.textContent = title; form.append(heading);
    for (const field of fields) {
      const label = document.createElement('label'); label.textContent = field.label; if (field.showWhen) { label.dataset.showField = field.showWhen.id; label.dataset.showValue = field.showWhen.value; }
      const input = field.type === 'select' ? document.createElement('select') : document.createElement('input'); input.name = field.id; input.required = true;
      if (input instanceof HTMLSelectElement) {
        for (const value of field.options ?? []) { const option = document.createElement('option'); option.value = value; option.textContent = value; input.append(option); }
      } else {
        input.type = field.type ?? 'text'; if (input.type === 'text') input.maxLength = 300;
        if (field.min !== undefined) input.min = String(field.min); if (field.max !== undefined) input.max = String(field.max); input.step = String(field.step ?? 1);
      }
      input.value = field.value; if (input instanceof HTMLInputElement && input.type === 'checkbox') { input.checked = field.value === 'true'; input.required = false; input.value = 'true'; label.className = 'checkbox-field'; } label.append(input); form.append(label);
    }
    const help = document.createElement('p'); help.className = 'dialog-note'; help.textContent = note; form.append(help);
    const footer = document.createElement('div'); footer.className = 'dialog-actions';
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'キャンセル'; cancel.addEventListener('click', this.cancel.bind(this));
    const submit = document.createElement('button'); submit.type = 'submit'; submit.className = 'primary'; submit.textContent = submitLabel; footer.append(cancel, submit); form.append(footer);
    form.addEventListener('submit', this.submit.bind(this)); form.addEventListener('input', this.updateNote.bind(this)); this.element.append(form); this.element.showModal(); this.updateNote();
    return new Promise(this.capture.bind(this));
  }
  /** 入力に合わせて説明を更新する。@param なし @returns なし */
  private updateNote(): void {
    const form = this.element.querySelector('form')!;
    for (const label of form.querySelectorAll<HTMLElement>('[data-show-field]')) {
      const control = form.elements.namedItem(label.dataset.showField!) as HTMLInputElement | HTMLSelectElement, shown = control.value === label.dataset.showValue;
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
  /** 入力値を返して閉じる。@param event フォームイベント @returns なし */
  private submit(event: SubmitEvent): void {
    event.preventDefault(); const form = event.target as HTMLFormElement; if (!form.reportValidity()) return;
    const values = this.values(form);
    this.element.close(); this.resolver?.(values); this.resolver = null;
  }
  /** 入力を取り消す。@param event キャンセルイベント @returns なし */
  private cancel(event: Event): void { event.preventDefault(); this.element.close(); this.resolver?.(null); this.resolver = null; }
}
