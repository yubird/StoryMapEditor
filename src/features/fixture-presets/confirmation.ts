import { themedButton } from '../../components/themed-button.ts';
import type WaSwitch from '@awesome.me/webawesome/dist/components/switch/switch.js';
import { themedSwitch } from '../../components/themed-switch.ts';
import { fixturePresetButton, fixturePreview } from './preview.ts';
import { canMountHandle, presetDimensions, type Configuration, type FixtureKind, type Preset } from './model.ts';

/** 確認対象の建具に固有の設定。 */
export interface FixtureConfirmationItem {
  ceilingHeightCm?: number | null;
  configuration: Configuration;
  widthMeters: number;
  shutters?: boolean;
}
/** 確認画面で変更された項目。省略された項目は元の値を保持する。 */
export interface FixtureConfirmationResult {
  preset?: Preset;
  shutters?: boolean;
  openPresets?: boolean;
}

/** 配置済み建具とプリセットを確認し、適用内容を選ぶモーダル。 */
export class FixtureConfirmation {
  private readonly dialog = document.createElement('dialog');
  private kind: FixtureKind = 'door';
  private fixtures: FixtureConfirmationItem[] = [];
  private presets: Preset[] = [];
  private selectedId: string | null = null;
  private appliedPreset?: Preset;
  private shutters?: boolean;
  private presetOnly = false;
  private resolver: ((result: FixtureConfirmationResult | null) => void) | null = null;

  /**
   * モーダルを用意する。
   * @param なし
   * @returns なし
   */
  constructor() {
    this.dialog.className = 'fixture-confirmation';
    this.dialog.setAttribute('aria-label', '建具を設定');
    this.dialog.addEventListener('cancel', this.cancel.bind(this));
    document.body.append(this.dialog);
  }

  /**
   * 選択中の建具を確認し、確定された変更を返す。
   * @param kind 建具種類
   * @param fixtures 確認する建具
   * @param presets 同種のプリセット一覧
   * @param presetOnly 寸法修正のためプリセット変更に限定するか
   * @returns 変更内容、キャンセルならnull
   */
  open(
    kind: FixtureKind,
    fixtures: FixtureConfirmationItem[],
    presets: Preset[],
    presetOnly = false,
  ): Promise<FixtureConfirmationResult | null> {
    if (this.dialog.open || !fixtures.length) {
      return Promise.resolve(null);
    }
    this.presetOnly = presetOnly;
    this.kind = kind;
    this.fixtures = structuredClone(fixtures);
    this.presets = structuredClone(presets);
    this.selectedId = null;
    this.appliedPreset = undefined;
    this.shutters = undefined;
    this.render();
    this.dialog.showModal();
    return new Promise(this.capture.bind(this));
  }

  /**
   * ボタンを生成する。
   * @param label 表示名
   * @param action 操作
   * @param disabled 無効か
   * @returns ボタン
   */
  private button(
    label: string,
    action: (event: MouseEvent) => void,
    disabled = false,
  ): ReturnType<typeof themedButton> {
    const button = themedButton(label);
    button.addEventListener('click', action);
    button.disabled = disabled;
    return button;
  }
  /**
   * 画面の一覧・プレビュー・雨戸を表示する。
   * @param なし
   * @returns なし
   */
  private render(): void {
    const title = document.createElement('h2');
    title.textContent = '建具を設定';
    const layout = document.createElement('div');
    layout.className = 'fixture-confirmation-layout';
    const list = document.createElement('section');
    list.className = 'fixture-confirmation-list';
    list.setAttribute('aria-label', 'プリセット一覧');
    const listTitle = document.createElement('h3');
    listTitle.textContent = 'プリセット';
    list.append(listTitle);
    if (this.presetOnly) {
      list.append(this.button('建具設定を開く', this.openPresets.bind(this)));
    }
    for (const preset of this.presets) {
      list.append(fixturePresetButton(preset, preset.id === this.selectedId, this.select.bind(this, preset.id)));
    }
    const detail = document.createElement('section');
    detail.className = 'fixture-confirmation-detail';
    const previews = document.createElement('div');
    previews.className = 'fixture-confirmation-previews';
    const current = document.createElement('div');
    current.className = 'fixture-confirmation-preview';
    const currentTitle = document.createElement('h3');
    currentTitle.textContent = this.appliedPreset
      ? '変更後の建具'
      : this.fixtures.length === 1
        ? '現在の建具'
        : `複数の${this.kind === 'door' ? '戸' : '窓'}`;
    current.append(currentTitle);
    const ceiling = this.fixtures[0].ceilingHeightCm ?? 220;
    const currentConfiguration = this.appliedPreset
      ? presetDimensions(this.kind, this.appliedPreset.configuration, ceiling)
      : this.fixtures.length === 1
        ? this.fixtures[0].configuration
        : undefined;
    if (currentConfiguration) {
      current.append(fixturePreview(this.kind, currentConfiguration, { ceiling, comparison: true }));
      const details = document.createElement('p');
      details.textContent = `${this.fixtures.length === 1 ? `幅 ${this.fixtures[0].widthMeters}m・` : ''}開口下端 ${currentConfiguration.sillHeightCm}cm・高さ ${currentConfiguration.openingHeightCm}cm`;
      current.append(details);
    } else {
      const note = document.createElement('p');
      note.textContent = 'プリセットを選んで適用できます。';
      current.append(note);
    }
    previews.append(current);
    const selected = this.presets.find(
      /**
       * 選択中のプリセットを探す。
       * @param preset プリセット
       * @returns 選択中か
       */
      preset => preset.id === this.selectedId,
    );
    let exceeds = false;
    let unsupported = false;
    if (selected) {
      const actual = presetDimensions(this.kind, selected.configuration, ceiling);
      exceeds = this.fixtures.some(
        /**
         * 実寸が各設置先に収まるか確認する。
         * @param item 建具
         * @returns 超過か
         */
        item =>
          selected.configuration.fitToCeiling === false &&
          actual.sillHeightCm + actual.openingHeightCm >
            (item.ceilingHeightCm === null ? 300 : (item.ceilingHeightCm ?? 220)),
      );
      unsupported = this.fixtures.some(
        /**
         * 各天井高で取っ手の下地を調べる。
         * @param item 対象
         * @returns 下地がないか
         */
        item => {
          const config = presetDimensions(this.kind, selected.configuration, item.ceilingHeightCm ?? 220);
          return !!config.handle && !canMountHandle(config, config.handle.id);
        },
      );
      const candidate = document.createElement('div');
      candidate.className = 'fixture-confirmation-preview';
      const candidateTitle = document.createElement('h3');
      candidateTitle.textContent = '選択したプリセット';
      const details = document.createElement('p');
      details.textContent = `${this.fixtures.length === 1 ? `幅 ${this.fixtures[0].widthMeters}m・` : ''}開口下端 ${actual.sillHeightCm}cm・高さ ${actual.openingHeightCm}cm`;
      candidate.append(candidateTitle, fixturePreview(this.kind, actual, { ceiling, comparison: true }), details);
      previews.append(candidate);
      if (exceeds) {
        candidate.append('設置先の天井高を超えています。');
      }
    }
    if (unsupported) {
      previews.append('設置先で取っ手が開放部分に重なります。');
    }
    detail.append(previews);
    if (this.kind === 'window' && !this.presetOnly) {
      const first = this.fixtures[0].shutters === true;
      const control = themedSwitch('雨戸機構あり', this.shutters ?? first);
      if (
        this.shutters === undefined &&
        this.fixtures.some(
          /**
           * 雨戸の有無が先頭の窓と異なるか調べる。
           * @param item 窓
           * @returns 異なるか
           */
          item => (item.shutters === true) !== first,
        )
      ) {
        control.hint = '混在';
      }
      control.addEventListener('change', this.changeShutters.bind(this));
      detail.append(control);
    }
    detail.append(this.button('プリセットを適用', this.apply.bind(this), !selected || exceeds || unsupported));
    layout.append(list);
    layout.append(detail);
    const footer = document.createElement('div');
    footer.className = 'dialog-actions';
    footer.append(
      this.button('キャンセル', this.cancel.bind(this)),
      this.button('確定', this.confirm.bind(this), this.presetOnly && !this.appliedPreset),
    );
    this.dialog.replaceChildren(title, layout, footer);
  }
  /**
   * 配置寸法は未変更のまま作品共通のプリセット編集に移る。
   * @param なし
   * @returns なし
   */
  private openPresets(): void {
    this.dialog.close();
    this.resolver?.({ openPresets: true });
    this.resolver = null;
  }
  /**
   * 一覧で選んだプリセットをプレビューする。
   * @param id プリセットID
   * @returns なし
   */
  private select(id: string): void {
    this.selectedId = id;
    this.render();
  }
  /**
   * 雨戸の有無を変更候補として記録する。
   * @param event チェック操作
   * @returns なし
   */
  private changeShutters(event: Event): void {
    const control = event.currentTarget as WaSwitch;
    this.shutters = control.checked;
    control.hint = '';
  }
  /**
   * 選択した設定を変更候補にコピーする。
   * @param なし
   * @returns なし
   */
  private apply(): void {
    const preset = this.presets.find(
      /**
       * 選択したプリセットを探す。
       * @param item プリセット
       * @returns 一致するか
       */
      item => item.id === this.selectedId,
    );
    if (!preset) {
      return;
    }
    this.appliedPreset = preset;
    this.render();
  }
  /**
   * Promiseの受け手を保持する。
   * @param resolve 完了時の受け手
   * @returns なし
   */
  private capture(resolve: (result: FixtureConfirmationResult | null) => void): void {
    this.resolver = resolve;
  }
  /**
   * 変更候補を返して閉じる。
   * @param なし
   * @returns なし
   */
  private confirm(): void {
    const result: FixtureConfirmationResult = {};
    if (this.appliedPreset) {
      result.preset = structuredClone(this.appliedPreset);
    }
    if (this.shutters !== undefined) {
      result.shutters = this.shutters;
    }
    this.dialog.close();
    this.resolver?.(result);
    this.resolver = null;
  }
  /**
   * 変更を破棄して閉じる。
   * @param event 取消イベント
   * @returns なし
   */
  private cancel(event: Event): void {
    event.preventDefault();
    this.dialog.close();
    this.resolver?.(null);
    this.resolver = null;
  }
}
