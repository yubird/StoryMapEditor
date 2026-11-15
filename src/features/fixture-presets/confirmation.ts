import { fixturePreview } from './preview.ts';
import { presetDisplayName, type Configuration, type FixtureKind, type Preset } from './model.ts';

/** 確認対象の建具に固有の設定。 */
export interface FixtureConfirmationItem { configuration: Configuration; widthMeters: number; shutters?: boolean }
/** 確認画面で変更された項目。省略された項目は元の値を保持する。 */
export interface FixtureConfirmationResult { configuration?: Configuration; shutters?: boolean }

/** 配置済み建具とプリセットを確認し、適用内容を選ぶモーダル。 */
export class FixtureConfirmation {
  private readonly dialog = document.createElement('dialog');
  private kind: FixtureKind = 'door';
  private fixtures: FixtureConfirmationItem[] = [];
  private presets: Preset[] = [];
  private selectedId: string | null = null;
  private configuration?: Configuration;
  private shutters?: boolean;
  private readOnly = false;
  private resolver: ((result: FixtureConfirmationResult | null) => void) | null = null;

  /** モーダルを用意する。@param なし @returns なし */
  constructor() {
    this.dialog.className = 'fixture-confirmation'; this.dialog.setAttribute('aria-label', '建具を確認');
    this.dialog.addEventListener('cancel', this.cancel.bind(this)); document.body.append(this.dialog);
  }

  /** 選択中の建具を確認し、確定された変更を返す。@param kind 建具種類 @param fixtures 確認する建具 @param presets 同種のプリセット一覧 @param readOnly 閲覧専用か @returns 変更内容、キャンセルならnull */
  open(kind: FixtureKind, fixtures: FixtureConfirmationItem[], presets: Preset[], readOnly = false): Promise<FixtureConfirmationResult | null> {
    if (this.dialog.open || !fixtures.length) return Promise.resolve(null);
    this.kind = kind; this.fixtures = structuredClone(fixtures); this.presets = structuredClone(presets); this.selectedId = null; this.configuration = undefined; this.shutters = undefined; this.readOnly = readOnly; this.dialog.classList.toggle('fixture-confirmation-readonly', readOnly);
    this.render(); this.dialog.showModal(); return new Promise(this.capture.bind(this));
  }

  /** ボタンを生成する。@param label 表示名 @param action 操作 @param disabled 無効か @returns ボタン */
  private button(label: string, action: (event: MouseEvent) => void, disabled = false): HTMLButtonElement {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = label; button.disabled = disabled; button.addEventListener('click', action); return button;
  }
  /** 画面の一覧・プレビュー・雨戸を表示する。@param なし @returns なし */
  private render(): void {
    const title = document.createElement('h2'); title.textContent = '建具を確認';
    const layout = document.createElement('div'); layout.className = 'fixture-confirmation-layout';
    const list = document.createElement('section'); list.className = 'fixture-confirmation-list'; list.setAttribute('aria-label', 'プリセット一覧');
    const listTitle = document.createElement('h3'); listTitle.textContent = 'プリセット'; list.append(listTitle);
    for (const preset of this.presets) {
      const displayName = presetDisplayName(preset), button = this.button(displayName, this.select.bind(this, preset.id)); button.className = 'fixture-preset-name'; button.title = displayName; button.setAttribute('aria-pressed', String(preset.id === this.selectedId)); list.append(button);
    }
    const detail = document.createElement('section'); detail.className = 'fixture-confirmation-detail';
    const previews = document.createElement('div'); previews.className = 'fixture-confirmation-previews';
    const current = document.createElement('div'); current.className = 'fixture-confirmation-preview';
    const currentTitle = document.createElement('h3'); currentTitle.textContent = this.configuration ? '変更後の建具' : this.fixtures.length === 1 ? '現在の建具' : `複数の${this.kind === 'door' ? '戸' : '窓'}`; current.append(currentTitle);
    const currentConfiguration = this.configuration ?? (this.fixtures.length === 1 ? this.fixtures[0].configuration : undefined);
    if (currentConfiguration) {
      current.append(fixturePreview(this.kind, currentConfiguration));
      const details = document.createElement('p'); details.textContent = `${this.fixtures.length === 1 ? `幅 ${this.fixtures[0].widthMeters}m・` : ''}開口下端 ${currentConfiguration.sillHeightCm}cm・高さ ${currentConfiguration.openingHeightCm}cm`; current.append(details);
    }
    else { const note = document.createElement('p'); note.textContent = 'プリセットを選んで適用できます。'; current.append(note); }
    previews.append(current);
    const selected = this.presets.find(/** 選択中のプリセットを探す。@param preset プリセット @returns 選択中か */ preset => preset.id === this.selectedId);
    if (selected) {
      const candidate = document.createElement('div'); candidate.className = 'fixture-confirmation-preview'; const candidateTitle = document.createElement('h3'); candidateTitle.textContent = '選択したプリセット';
      const details = document.createElement('p'); details.textContent = `${this.fixtures.length === 1 ? `幅 ${this.fixtures[0].widthMeters}m・` : ''}開口下端 ${selected.configuration.sillHeightCm}cm・高さ ${selected.configuration.openingHeightCm}cm`;
      candidate.append(candidateTitle, fixturePreview(this.kind, selected.configuration), details); previews.append(candidate);
    }
    detail.append(previews);
    if (this.kind === 'window' && this.readOnly) { const note = document.createElement('p'); note.textContent = this.fixtures[0].shutters ? '雨戸機構あり' : '雨戸機構なし'; detail.append(note); }
    else if (this.kind === 'window') {
      const label = document.createElement('label'), checkbox = document.createElement('input'), first = this.fixtures[0].shutters === true;
      label.className = 'checkbox-field'; label.textContent = '雨戸機構あり';
      checkbox.type = 'checkbox'; checkbox.setAttribute('aria-label', '雨戸機構あり'); checkbox.checked = this.shutters ?? first;
      checkbox.indeterminate = this.shutters === undefined && this.fixtures.some(/** 雨戸の有無が異なるか調べる。@param item 窓 @returns 異なるか */ item => (item.shutters === true) !== first);
      checkbox.addEventListener('change', this.changeShutters.bind(this)); label.append(checkbox); detail.append(label);
    }
    if (!this.readOnly) { detail.append(this.button('プリセットを適用', this.apply.bind(this), !selected)); layout.append(list); } layout.append(detail);
    const footer = document.createElement('div'); footer.className = 'dialog-actions'; if (this.readOnly) footer.append(this.button('閉じる', this.cancel.bind(this))); else footer.append(this.button('キャンセル', this.cancel.bind(this)), this.button('確定', this.confirm.bind(this)));
    this.dialog.replaceChildren(title, layout, footer);
  }
  /** 一覧で選んだプリセットをプレビューする。@param id プリセットID @returns なし */
  private select(id: string): void { this.selectedId = id; this.render(); }
  /** 雨戸の有無を変更候補として記録する。@param event チェック操作 @returns なし */
  private changeShutters(event: Event): void { this.shutters = (event.currentTarget as HTMLInputElement).checked; }
  /** 選択した設定を変更候補にコピーする。@param なし @returns なし */
  private apply(): void {
    const preset = this.presets.find(/** 選択したプリセットを探す。@param item プリセット @returns 一致するか */ item => item.id === this.selectedId);
    if (!preset) return; this.configuration = structuredClone(preset.configuration); this.render();
  }
  /** Promiseの受け手を保持する。@param resolve 完了時の受け手 @returns なし */
  private capture(resolve: (result: FixtureConfirmationResult | null) => void): void { this.resolver = resolve; }
  /** 変更候補を返して閉じる。@param なし @returns なし */
  private confirm(): void {
    const result: FixtureConfirmationResult = {};
    if (this.configuration) result.configuration = structuredClone(this.configuration);
    if (this.shutters !== undefined) result.shutters = this.shutters;
    this.dialog.close(); this.resolver?.(result); this.resolver = null;
  }
  /** 変更を破棄して閉じる。@param event 取消イベント @returns なし */
  private cancel(event: Event): void { event.preventDefault(); this.dialog.close(); this.resolver?.(null); this.resolver = null; }
}
