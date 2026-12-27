/**
 * @file 建具の設定画面で、プリセットと雨戸の変更候補を確定まで保持する。
 * @see [建具の確認と適用](../../../docs/specs/L5/editor.fixtures.md)
 */
import WaRadio from '@awesome.me/webawesome/dist/components/radio/radio.js';
import WaRadioGroup from '@awesome.me/webawesome/dist/components/radio-group/radio-group.js';
import { themedButton } from '../../components/themed-button.ts';
import type WaSwitch from '@awesome.me/webawesome/dist/components/switch/switch.js';
import { themedSwitch } from '../../components/themed-switch.ts';
import { fixturePresetButton, fixturePreview } from './preview.ts';
import {
  canMountHandle,
  placementDimensions,
  type FixtureSite,
  type Configuration,
  type FixtureKind,
  type Preset,
} from './model.ts';

/** 確認対象の建具に固有の設定。 */
export interface FixtureConfirmationItem extends FixtureSite {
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
    const first = this.fixtures[0];
    const sites = [first];
    const other = this.fixtures.find(
      /**
       * 壁と塀が混在するときは両方の仕上がりを表示する。
       * @param item 確認する建具
       * @returns 最初の建具と親の種類が異なるか
       */
      item => !!item.fence !== !!first.fence,
    );
    if (other) {
      sites.push(other);
    }
    if (this.appliedPreset || this.fixtures.length === 1) {
      this.appendPreviews(current, sites, this.appliedPreset);
    } else {
      const note = document.createElement('p');
      note.textContent = this.fixtures.length + '件';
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
      const actual = placementDimensions(this.kind, selected, first);
      exceeds = this.fixtures.some(
        /**
         * 実寸が各設置先に収まるか確認する。
         * @param item 建具
         * @returns 超過か
         */
        item =>
          !item.fence &&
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
          const config = placementDimensions(this.kind, selected, item);
          return !!config.handle && !canMountHandle(config, config.handle.id);
        },
      );
      const candidate = document.createElement('div');
      candidate.className = 'fixture-confirmation-preview';
      const candidateTitle = document.createElement('h3');
      candidateTitle.textContent = '選択したプリセット';
      candidate.append(candidateTitle);
      this.appendPreviews(candidate, sites, selected);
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
      detail.append(this.shutterControl());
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
   * 現在の実寸または適用後の実寸を、親ごとの正面図で示す。
   * @param parent 表示先
   * @param sites 代表する設置先
   * @param preset 適用候補
   * @returns なし
   */
  private appendPreviews(parent: HTMLElement, sites: FixtureConfirmationItem[], preset?: Preset): void {
    const row = document.createElement('div');
    row.className = 'fixture-sites';
    for (const site of sites) {
      const config = preset ? placementDimensions(this.kind, preset, site) : site.configuration;
      const figure = document.createElement('div');
      const details = document.createElement('p');
      const width = this.fixtures.length === 1 ? `幅 ${site.widthMeters}m・` : '';
      const label = site.fence ? '塀・上部開放' : sites.length > 1 ? '壁' : '';
      details.textContent =
        (label ? label + '・' : '') + width + `開口下端 ${config.sillHeightCm}cm・高さ ${config.openingHeightCm}cm`;
      figure.append(
        fixturePreview(this.kind, config, {
          ceiling: site.ceilingHeightCm ?? 220,
          comparison: true,
          fence: site.fence,
        }),
        details,
      );
      row.append(figure);
    }
    parent.append(row);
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
   * 開いたときに雨戸が混在していた場合は、一括変更を取り消せる三択を保つ。
   * @param なし
   * @returns 雨戸の設定欄
   */
  private shutterControl(): WaSwitch | WaRadioGroup {
    const first = this.fixtures[0].shutters === true;
    const mixed = this.fixtures.some(
      /**
       * 雨戸の有無を先頭の窓と比較する。
       * @param item 窓
       * @returns 異なるか
       */
      item => (item.shutters === true) !== first,
    );
    if (!mixed) {
      const control = themedSwitch('雨戸機構あり', this.shutters ?? first);
      control.addEventListener('change', this.changeShutters.bind(this));
      return control;
    }
    const group = new WaRadioGroup();
    group.label = '雨戸機構';
    group.orientation = 'horizontal';
    for (const [value, label] of [
      ['keep', '混在（変更なし）'],
      ['on', 'あり'],
      ['off', 'なし'],
    ]) {
      const radio = new WaRadio();
      radio.value = value;
      radio.textContent = label;
      group.append(radio);
    }
    group.value = this.shutters === undefined ? 'keep' : this.shutters ? 'on' : 'off';
    group.addEventListener('change', this.changeShutters.bind(this));
    return group;
  }

  /**
   * 「変更なし」では確定結果から雨戸を省き、各窓の設定を維持する。
   * @param event 雨戸の設定変更
   * @returns なし
   */
  private changeShutters(event: Event): void {
    const control = event.currentTarget as WaSwitch | WaRadioGroup;
    if (control instanceof WaRadioGroup) {
      this.shutters = control.value === 'keep' ? undefined : control.value === 'on';
    } else {
      this.shutters = control.checked;
    }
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
