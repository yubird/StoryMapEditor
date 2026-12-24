import { attachSuggestions } from './input-suggestions.ts';
import { mountDropdown, syncDropdown } from './themed-dropdown.ts';
import { labelInput, numberStepperIcons, WaInput, WaNumberInput, WaTextarea } from './themed-input.ts';
import type { MountPanel } from '../app/extension-panels.ts';
import { paletteList } from '../features/palette/list.ts';
import { pressButton, themedButton } from './themed-button.ts';
import { PanelActions } from './panel-actions.ts';
import { themedSwitch } from './themed-switch.ts';
import WaSwitch from '@awesome.me/webawesome/dist/components/switch/switch.js';
export interface Field {
  labelAction?: HTMLElement;
  placeholder?: string;
  required?: boolean;
  inlineWithPrevious?: boolean;
  id: string;
  label: string;
  value: string;
  type?: 'text' | 'textarea' | 'number' | 'select' | 'switch' | 'color' | 'palette' | 'heading' | 'hidden';
  palette?: import('../features/palette/palette.ts').PaletteColor[];
  paletteNameTarget?: string;
  options?: string[];
  disabledOptions?: string[];
  suggestions?: string[];
  colors?: string[];
  min?: number;
  max?: number;
  step?: number;
  rows?: number;
  showWhen?: { id: string; value: string };
}

type LiveNote = (values: Record<string, string>, form: HTMLFormElement) => string | HTMLElement;

export class InputDialog {
  private element = document.createElement('dialog');
  private resolver: ((result: Record<string, string> | null) => void) | null = null;
  private noteGenerator: LiveNote | null = null;
  private initialValues = '';
  private closeConfirmation?: InputDialog;
  /**
   * 入力ダイアログを初期化する。
   * @param confirmDiscard 変更された入力の破棄を確認するか
   * @returns ダイアログ
   */
  constructor(private readonly confirmDiscard = false) {
    document.body.append(this.element);
    this.element.addEventListener('cancel', this.cancel.bind(this));
  }
  /**
   * 入力項目を表示する。
   * @param title 見出し
   * @param fields 項目
   * @param note 補足
   * @param liveNote 入力に応じた補足の文字列または表示要素
   * @param submitLabel 主操作の表示文または主操作と別の処置の表示文
   * @param extraFields 機能固有の入力欄の生成処理
   * @param mount 埋め込み先、省略時はモーダル
   * @param apply パネルの確定処理
   * @returns 確定値、キャンセルならnull
   */
  async open(
    title: string,
    fields: Field[],
    note = '',
    liveNote?: LiveNote,
    submitLabel: string | { submit: string | null; secondary: string } = '確定',
    extraFields?: () => HTMLElement,
    mount?: MountPanel,
    apply?: (values: Record<string, string>) => boolean,
  ): Promise<Record<string, string> | null> {
    this.noteGenerator = liveNote ?? null;
    this.element.setAttribute('aria-label', title);
    this.element.replaceChildren();
    const form = document.createElement('form');
    const heading = document.createElement('h2');
    heading.textContent = title;
    form.append(heading);
    for (const field of fields) {
      if (field.type === 'hidden') {
        const state = document.createElement('input');
        state.type = 'hidden';
        state.name = field.id;
        state.value = field.value;
        form.append(state);
        continue;
      }
      if (field.type === 'heading') {
        const section = document.createElement('h3');
        section.className = 'section-heading';
        section.textContent = field.label;
        form.append(section);
        continue;
      }
      const label = document.createElement(
        field.type === 'switch' || !field.type || ['text', 'number', 'textarea'].includes(field.type) ? 'div' : 'label',
      );
      if (field.showWhen) {
        label.dataset.showField = field.showWhen.id;
        label.dataset.showValue = field.showWhen.value;
      }
      if (field.type === 'switch') {
        const control = themedSwitch(field.label, field.value === 'true');
        control.setAttribute('name', field.id);
        label.className = 'dialog-switch-field';
        label.append(control);
        const previous = form.lastElementChild;
        if (field.inlineWithPrevious && previous?.matches('label, .dialog-input-field')) {
          const row = document.createElement('div');
          row.className = 'dialog-field-row';
          previous.before(row);
          row.append(previous, label);
        } else {
          form.append(label);
        }
        continue;
      }
      if (!field.type || field.type === 'text' || field.type === 'number' || field.type === 'textarea') {
        const input =
          field.type === 'number' ? new WaNumberInput() : field.type === 'textarea' ? new WaTextarea() : new WaInput();
        if (input instanceof WaNumberInput) {
          numberStepperIcons(input);
        }
        input.setAttribute('name', field.id);
        input.label = field.label;
        labelInput(input, field.label);
        input.value = field.value;
        input.required = field.required ?? true;
        if (input instanceof WaNumberInput) {
          if (field.placeholder !== undefined) {
            input.placeholder = field.placeholder;
          }
          if (field.min !== undefined) {
            input.min = field.min;
          }
          if (field.max !== undefined) {
            input.max = field.max;
          }
          input.step = field.step ?? 1;
        } else if (input instanceof WaTextarea) {
          input.rows = field.rows ?? 3;
        } else {
          input.maxlength = 300;
        }
        label.className = 'dialog-input-field';
        label.append(input);
        if (field.labelAction) {
          label.append(field.labelAction);
        }
        form.append(label);
        if (input instanceof WaInput && field.suggestions?.length) {
          void attachSuggestions(input, field.suggestions);
        }
        continue;
      }
      label.textContent = field.label;
      if (field.type === 'palette' && !field.label) {
        label.hidden = true;
      }
      const input = field.type === 'select' ? document.createElement('select') : document.createElement('input');
      input.name = field.id;
      input.setAttribute('aria-label', field.label);
      input.required = field.required ?? true;
      if (input instanceof HTMLSelectElement) {
        for (const value of field.options ?? []) {
          const option = document.createElement('option');
          option.value = value;
          option.textContent = value;
          option.disabled = field.disabledOptions?.includes(value) ?? false;
          input.append(option);
        }
      } else if (input instanceof HTMLInputElement) {
        input.type = field.type === 'palette' ? 'hidden' : (field.type ?? 'text');
        if (input.type === 'text') {
          input.maxLength = 300;
        }
        if (field.min !== undefined) {
          input.min = String(field.min);
        }
        if (field.max !== undefined) {
          input.max = String(field.max);
        }
        input.step = String(field.step ?? 1);
      }
      input.value = field.value;
      label.append(input);
      form.append(label);
      if (field.inlineWithPrevious) {
        const previous = label.previousElementSibling;
        if (previous instanceof HTMLLabelElement) {
          const row = document.createElement('div');
          row.className = 'dialog-field-row';
          previous.before(row);
          row.append(previous, label);
        }
      }
      if (input instanceof HTMLSelectElement) {
        mountDropdown(input, field.label);
      }
      if (field.type === 'palette') {
        const palette = paletteList(field.palette ?? [], field.value);
        for (const button of palette.querySelectorAll<ReturnType<typeof themedButton>>('wa-button')) {
          button.dataset.field = field.id;
          button.dataset.value = button.dataset.paletteId;
          if (field.paletteNameTarget) {
            button.dataset.paletteNameTarget = field.paletteNameTarget;
          }
          button.addEventListener('click', this.pickPalette.bind(this));
        }
        form.append(palette);
      }
      if (input instanceof HTMLInputElement && field.colors) {
        const palette = document.createElement('div');
        palette.className = 'color-history';
        palette.setAttribute('aria-label', '履歴パレット');
        for (const color of field.colors) {
          const button = document.createElement('button');
          button.type = 'button';
          button.style.backgroundColor = color;
          button.setAttribute('aria-label', `色 ${color}`);
          button.dataset.field = field.id;
          button.dataset.value = color;
          button.addEventListener('click', this.pickHistory.bind(this));
          palette.append(button);
        }
        form.append(palette);
      }
    }
    if (extraFields) {
      form.append(extraFields());
    }
    const help = document.createElement(liveNote ? 'div' : 'p');
    help.className = 'dialog-note';
    help.textContent = note;
    form.append(help);
    const footer = document.createElement('div');
    footer.className = 'dialog-actions';
    const labels = typeof submitLabel === 'string' ? { submit: submitLabel, secondary: undefined } : submitLabel;
    const cancel = themedButton('キャンセル');
    cancel.addEventListener('click', this.cancel.bind(this));
    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.className = 'primary';
    submit.textContent = labels.submit;
    if (mount) {
      submit.hidden = true;
      const actions = new PanelActions(form.requestSubmit.bind(form), this.resetPanel.bind(this, form, fields));
      footer.append(actions.element, submit);
      form.append(footer);
      /**
       * 現在の値を確定済みの値と比較する。
       * @param なし
       * @returns 編集があるか
       */
      const dirty = (): boolean => this.initialValues !== JSON.stringify(this.values(form));
      form.addEventListener(
        'input',
        /**
         * ボタンの状態を更新する。
         * @param なし
         * @returns なし
         */
        () => {
          this.updateNote();
          actions.update(dirty());
        },
      );
      form.addEventListener(
        'submit',
        /**
         * 入力を検証してパネルに反映する。
         * @param event 送信
         * @returns なし
         */
        event => {
          event.preventDefault();
          if (!dirty() || !form.reportValidity() || !apply?.(this.values(form))) {
            return;
          }
          this.initialValues = JSON.stringify(this.values(form));
          actions.update(false);
        },
      );
    } else {
      submit.hidden = true;
      submit.disabled = !labels.submit;
      if (labels.secondary) {
        const secondary = themedButton(
          labels.secondary,
          /**
           * 主操作とは別の処置を返す。
           * @param なし
           * @returns なし
           */
          () => this.finish({ secondary: 'true' }),
        );
        secondary.classList.add('dialog-secondary');
        footer.append(secondary);
      }
      footer.append(cancel);
      if (labels.submit) {
        footer.append(themedButton(labels.submit, form.requestSubmit.bind(form), true));
      }
      footer.append(submit);
      form.append(footer);
      form.addEventListener('submit', this.submit.bind(this, !labels.submit));
      form.addEventListener('input', this.updateNote.bind(this));
    }
    form.addEventListener(
      'change',
      /**
       * スイッチの変更をフォームの更新処理へ渡す。
       * @param event 変更
       * @returns なし
       */
      event => {
        if (event.target instanceof HTMLElement && event.target.matches('wa-switch')) {
          form.dispatchEvent(new Event('input'));
        }
      },
    );
    this.element.append(form);
    this.updateNote();
    if (this.confirmDiscard) {
      form
        .querySelector(
          'input:not([type=hidden]), wa-input, wa-number-input, wa-textarea, wa-switch, textarea, .editor-dropdown wa-button',
        )
        ?.setAttribute('autofocus', '');
      this.initialValues = JSON.stringify(this.values(form));
    }

    if (mount) {
      this.initialValues = JSON.stringify(this.values(form));
      mount({
        element: this.element,
        dirty:
          /**
           * 初期値と比較する。
           * @param なし
           * @returns 変更があるか
           */
          () => JSON.stringify(this.values(form)) !== this.initialValues,
        discard: this.finish.bind(this, null),
      });
      this.element.show();
    } else {
      const firstField = form.querySelector<HTMLElement>(
        ':is(wa-input, wa-number-input, wa-textarea, wa-switch, .editor-dropdown > wa-button, .palette-list > wa-button, input:not([type=hidden]), textarea):not([disabled], [hidden], [hidden] *)',
      );
      const focusTarget = firstField ?? cancel;
      if (focusTarget && 'updateComplete' in focusTarget) {
        await focusTarget.updateComplete;
      }
      this.element.showModal();
      focusTarget?.focus();
    }
    return new Promise(this.capture.bind(this));
  }
  /**
   * パネルの入力を確定済みの初期値に戻す。
   * @param form パネル内のフォーム
   * @param fields 初期値付きの項目
   * @returns なし
   */
  private resetPanel(form: HTMLFormElement, fields: Field[]): void {
    const initial = JSON.parse(this.initialValues) as Record<string, string>;
    for (const field of fields) {
      const input =
        form.querySelector<WaSwitch | WaInput | WaNumberInput | WaTextarea>(
          `:is(wa-switch, wa-input, wa-number-input, wa-textarea)[name="${CSS.escape(field.id)}"]`,
        ) ?? form.elements.namedItem(field.id);
      const value = initial[field.id] ?? field.value;
      if (input instanceof HTMLElement && input.matches('wa-switch')) {
        (input as WaSwitch).checked = value === 'true';
      } else if (
        input instanceof HTMLInputElement ||
        input instanceof HTMLSelectElement ||
        input instanceof HTMLTextAreaElement ||
        input instanceof WaInput ||
        input instanceof WaNumberInput ||
        input instanceof WaTextarea
      ) {
        input.value = value;
      }
      if (input instanceof HTMLSelectElement) {
        syncDropdown(input);
      }
    }
    form.dispatchEvent(new Event('input'));
    form
      .querySelector<HTMLElement>(
        'wa-input:not([disabled]), wa-number-input:not([disabled]), input:not([type=hidden]):not(:disabled), textarea:not(:disabled)',
      )
      ?.focus();
  }
  /**
   * パレットの参照を選び、選択枠を更新する。
   * @param event 色ボタン
   * @returns なし
   */
  private pickPalette(event: MouseEvent): void {
    this.pickHistory(event);
    const button = event.currentTarget as HTMLButtonElement;
    const name = button.dataset.paletteNameTarget
      ? this.element.querySelector<HTMLFormElement>('form')!.elements.namedItem(button.dataset.paletteNameTarget)
      : null;
    if ((name instanceof HTMLInputElement || name instanceof WaInput) && !name.value?.trim()) {
      name.value = button.title;
      name.dispatchEvent(new Event('input', { bubbles: true }));
    }
    for (const option of button.parentElement!.querySelectorAll<ReturnType<typeof themedButton>>('wa-button')) {
      pressButton(option, option === event.currentTarget);
    }
  }
  /**
   * 名称タグ・履歴色を対応する入力へ反映する。
   * @param event 履歴のクリック
   * @returns なし
   */
  private pickHistory(event: MouseEvent): void {
    const button = event.currentTarget as HTMLButtonElement;
    const input = this.element.querySelector<HTMLInputElement>(`[name="${button.dataset.field}"]`)!;
    input.value = button.dataset.value!;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
  }
  /**
   * 入力に合わせて説明を更新する。
   * @param なし
   * @returns なし
   */
  private updateNote(): void {
    const form = this.element.querySelector('form')!;
    for (const label of form.querySelectorAll<HTMLElement>('[data-show-field]')) {
      const id = label.dataset.showField!;
      const control = (form.querySelector<WaSwitch>(`wa-switch[name="${CSS.escape(id)}"]`) ??
        form.elements.namedItem(id)) as HTMLInputElement | HTMLSelectElement | WaSwitch;
      const shown =
        (control.matches('wa-switch') ? String((control as WaSwitch).checked) : control.value) ===
        label.dataset.showValue;
      label.hidden = !shown;
      const dependent = label.querySelector<
        | HTMLInputElement
        | HTMLSelectElement
        | HTMLTextAreaElement
        | ReturnType<typeof themedButton>
        | WaSwitch
        | WaInput
        | WaNumberInput
        | WaTextarea
      >('input, select, textarea, wa-switch, wa-input, wa-number-input, wa-textarea')!;
      dependent.disabled = !shown;
      if (dependent instanceof HTMLSelectElement) {
        syncDropdown(dependent);
      }
    }
    if (!this.noteGenerator) {
      return;
    }
    const note = form.querySelector('.dialog-note')!;
    const content = this.noteGenerator(this.values(form), form);
    if (typeof content === 'string') {
      note.textContent = content;
    } else if (note.firstChild !== content) {
      note.replaceChildren(content);
    }
  }
  /**
   * オフのスイッチも含めて入力値を読む。
   * @param form 入力フォーム
   * @returns 入力値
   */
  private values(form: HTMLFormElement): Record<string, string> {
    const controls = form.querySelectorAll<WaSwitch | WaInput | WaNumberInput | WaTextarea>(
      ':is(wa-switch, wa-input, wa-number-input, wa-textarea)[name]',
    );
    const names = new Set(
      Array.from(
        controls,
        /**
         * フォームの項目名を取得する。
         * @param input 部品
         * @returns 項目名
         */
        input => input.name,
      ),
    );
    const values: Record<string, string> = {};
    for (const [key, value] of new FormData(form)) {
      if (!names.has(key)) {
        values[key] = String(value);
      }
    }
    for (const input of controls) {
      if (!input.disabled || input instanceof WaSwitch) {
        values[input.name!] = input instanceof WaSwitch ? String(input.checked) : (input.value ?? '');
      }
    }
    return values;
  }
  /**
   * Promiseの解決処理を保持する。
   * @param resolve 結果コールバック
   * @returns なし
   */
  private capture(resolve: (result: Record<string, string> | null) => void): void {
    this.resolver = resolve;
  }
  /**
   * 編集モードで入力値を返して閉じる。
   * @param blocked 主操作が無効か
   * @param event フォームイベント
   * @returns なし
   */
  private submit(blocked: boolean, event: SubmitEvent): void {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    if (blocked || !form.reportValidity()) {
      return;
    }
    const values = this.values(form);
    this.finish(values);
  }
  /**
   * 入力を取り消す。
   * @param event キャンセルイベント
   * @returns なし
   */
  private cancel(event: Event): void {
    event.preventDefault();
    if (this.confirmDiscard) {
      void this.requestClose();
    } else {
      this.finish(null);
    }
  }
  /**
   * 入力を変更していたら破棄を確認して閉じる。
   * @param なし
   * @returns 破棄確認の完了
   */
  private async requestClose(): Promise<void> {
    const form = this.element.querySelector('form')!;
    if (JSON.stringify(this.values(form)) !== this.initialValues) {
      this.closeConfirmation ??= new InputDialog();
      if (!(await this.closeConfirmation.open('未確定の編集を破棄しますか？', [], '', undefined, '破棄'))) {
        return;
      }
    }
    this.finish(null);
  }
  /**
   * 入力を終了して結果を返す。
   * @param result 入力値、取消時はnull
   * @returns なし
   */
  private finish(result: Record<string, string> | null): void {
    this.element.close();
    this.resolver?.(result);
    this.resolver = null;
  }
}
