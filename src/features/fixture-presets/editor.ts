import { PRESET_LIMIT } from '../../models/presets.ts';
import { focusRendered } from '../../utils/element.ts';
import { presetSummary } from '../../components/inspector-details.ts';
import { themedSwitch } from '../../components/themed-switch.ts';
import { numberStepperIcons, WaInput, WaNumberInput } from '../../components/themed-input.ts';
import { mountDropdown } from '../../components/themed-dropdown.ts';
import type { MountPanel } from '../../app/extension-panels.ts';
import { pressButton, labelButton, tabButton, themedButton } from '../../components/themed-button.ts';
import { PanelActions } from '../../components/panel-actions.ts';
import { deletePreset, movePreset, savePreset } from './collection.ts';
import { moveSegment, removeSegment, resizeBoundary, resizeOpening, splitSegment } from './editing.ts';
import { materialImage, handleImage } from './material-renderer.ts';
import {
  HANDLES,
  WOOD_COLORS,
  allowsMaterial,
  handleBlockingMaterial,
  canMountHandle,
  type Handle,
  ceilingHeight,
  presetDimensions,
  validatePresetConfiguration,
  FIXTURE_CEILING_HEIGHT_CM,
  MIN_CEILING_CM,
  MAX_CEILING_CM,
  MATERIALS,
  presetDisplayName,
  type Configuration,
  type FixtureKind,
  type MaterialId,
  type Preset,
  type PresetCollection,
} from './model.ts';
import { fixturePresetButton, fixturePreview } from './preview.ts';
import doorIcon from '../../assets/tabler/door.svg?raw';
import windowIcon from '../../assets/tabler/window.svg?raw';

const woodCategories = WOOD_COLORS.map(
  /**
   * 素材の色名を分類名に合わせる。
   * @param color 木部の色
   * @returns 色別の分類名
   */
  color => `木材（${color}）` as const,
);
const categories = [
  'すべて',
  '木材（すべて）',
  ...woodCategories,
  '障子',
  '襖紙',
  'ガラス',
  '格子・通風',
  '金属・塗り',
  '開放・光線',
] as const;
type MaterialCategory = (typeof categories)[number];

/** 作品全体への保存を伴う建具プリセット編集画面。 */
export class FixturePresetEditor {
  private readonly dialog = document.createElement('dialog');
  private collection!: PresetCollection;
  private committed!: PresetCollection;
  private embedded = false;
  private actions?: PanelActions;
  private finish?: () => void;
  private kind: FixtureKind = 'door';
  private selected = 0;
  private draft: Preset | null = null;
  private initialCeiling?: number;
  private trialCeiling?: number;
  private fence = false;
  private fitting?: Handle;
  private fresh = false;
  private category: MaterialCategory = 'すべて';
  private readonly categoryScroll = new Map<MaterialCategory, number>();
  private busy = false;
  private pendingScroll?: { panel: number; list: number; materials: number; fittings: number };
  private message = '';
  private save!: (collection: PresetCollection) => Promise<boolean>;
  private drag: {
    type: 'top' | 'bottom' | 'boundary' | 'segment';
    index: number;
    startY: number;
    config: Configuration;
  } | null = null;
  private draggedMaterial: MaterialId | null = null;

  /**
   * モーダルを準備する。
   * @param なし
   * @returns なし
   */
  constructor() {
    this.dialog.className = 'fixture-preset-editor';
    this.dialog.setAttribute('aria-label', '建具設定');
    this.dialog.addEventListener('cancel', this.cancel.bind(this));
    document.body.append(this.dialog);
  }

  /**
   * 一覧を開く。確定後の保存に失敗した場合は画面と変更内容を保持する。
   * @param collection 現在の一覧
   * @param save 作品全体を保存する処理
   * @param mount 埋め込み先
   * @param target 建具確認中の種類と設置先天井高
   * @returns 編集完了
   */
  async open(
    collection: PresetCollection,
    save: (collection: PresetCollection) => Promise<boolean>,
    mount?: MountPanel,
    target?: { kind: FixtureKind; ceilingCm: number },
  ): Promise<void> {
    if (this.dialog.open) {
      return;
    }
    this.initialCeiling = target?.ceilingCm;
    this.embedded = !!mount;
    this.collection = structuredClone(collection);
    this.committed = this.collection;
    this.kind = target?.kind ?? 'door';
    this.selected = 0;
    this.draft = null;
    this.fresh = false;
    this.message = '';
    this.save = save;
    this.render();
    mount?.({
      element: this.dialog,
      dirty: this.hasDraft.bind(this),
      discard: this.close.bind(this),
      busy: this.isBusy.bind(this),
    });
    if (mount) {
      this.dialog.show();
    } else {
      this.dialog.showModal();
    }
    return new Promise(this.capture.bind(this));
  }

  /**
   * 新規入力、既存プリセットの仮編集、一覧の差分を調べる。
   * @param なし
   * @returns 未確定の編集があるか
   */
  private hasDraft(): boolean {
    return this.hasPresetDraft() || JSON.stringify(this.collection) !== JSON.stringify(this.committed);
  }
  /**
   * 個別編集で入力に差分があるか調べる。
   * @param なし
   * @returns 個別の変更があるか
   */
  private hasPresetDraft(): boolean {
    return (
      this.fresh ||
      (!!this.draft && JSON.stringify(this.withFitting(this.draft)) !== JSON.stringify(this.list()[this.selected]))
    );
  }
  /**
   * 作品への書き込み中か返す。
   * @param なし
   * @returns 処理中か
   */
  private isBusy(): boolean {
    return this.busy;
  }
  /**
   * 画面を閉じたときの通知を保持する。
   * @param resolve 完了通知
   * @returns なし
   */
  private capture(resolve: () => void): void {
    this.finish = resolve;
  }

  /**
   * 表示中の種類の一覧を得る。
   * @param collection 判定する一覧。省略時は編集中の一覧
   * @returns プリセット一覧
   */
  private list(collection = this.collection): Preset[] {
    return this.kind === 'door' ? collection.doors : collection.windows;
  }
  /**
   * 共通のボタンを作る。
   * @param label 表示名
   * @param action クリック時処理
   * @param disabled 無効か
   * @returns ボタン
   */
  private button(label: string, action: () => void, disabled = false): ReturnType<typeof themedButton> {
    const button = themedButton(label, action);
    button.disabled = disabled || this.busy;
    return button;
  }
  /**
   * ユーザー操作の例外を画面へ表示する。
   * @param action 操作
   * @returns なし
   */
  private run(action: () => void): void {
    try {
      action();
      this.message = '';
    } catch (error) {
      this.message = error instanceof Error ? error.message : '操作できません。';
    }
    this.render();
  }
  /**
   * 操作エラーまたは取っ手の設置状態を返す。引数なし
   * @returns 表示メッセージ
   */
  private editorStatus(): string {
    if (this.message) {
      return this.message;
    }
    if (!this.draft || !this.fitting) {
      return '';
    }
    const config = this.draft.configuration;
    const blockedBy = handleBlockingMaterial(config);
    if (blockedBy) {
      return `${MATERIALS[blockedBy].name}を含む建具には取っ手を設置できません。`;
    }
    return canMountHandle(config, this.fitting.id) ? '' : '取っ手の位置に取り付け可能な素材がありません。';
  }
  /**
   * 編集画面全体を再描画する。
   * @param position 一覧位置の維持、種類切替時の初期化、移動行の表示
   * @returns なし
   */
  private render(position: 'keep' | 'reset' | 'reorder' = 'keep'): void {
    if (!this.draft) {
      this.category = 'すべて';
      this.categoryScroll.clear();
    }
    const panel = this.dialog.closest('.extension-panel') ?? this.dialog;
    // 保存開始と完了が同じフレームに重なっても、復元前の位置で上書きしない。
    const scroll = (this.pendingScroll =
      !this.dialog.open || position === 'reset'
        ? undefined
        : (this.pendingScroll ?? {
            panel: panel.scrollTop,
            list: this.dialog.querySelector('.fixture-preset-list')?.scrollTop ?? 0,
            materials: this.dialog.querySelector('.fixture-preset-materials')?.scrollTop ?? 0,
            fittings: this.dialog.querySelector('.fixture-fittings')?.scrollTop ?? 0,
          }));
    const heading = document.createElement('h2');
    heading.textContent = '建具設定';
    const tabs = document.createElement('div');
    tabs.className = 'fixture-preset-tabs';
    tabs.setAttribute('role', 'tablist');
    for (const [kind, label] of [
      ['door', '戸'],
      ['window', '窓'],
    ] as const) {
      const tab = this.button(label, this.switchKind.bind(this, kind), !!this.draft);
      tabButton(tab, this.kind === kind);
      tabs.append(tab);
      tab.insertAdjacentHTML('afterbegin', kind === 'door' ? doorIcon : windowIcon);
      tab.querySelector('svg')?.setAttribute('aria-hidden', 'true');
    }
    const layout = document.createElement('div');
    layout.className = 'fixture-preset-layout';
    const list = document.createElement('div');
    list.className = 'fixture-preset-list';
    list.setAttribute('aria-label', 'プリセット一覧');
    this.list().forEach(
      /**
       * 一覧の一行を作る。
       * @param item プリセット
       * @param index 表示位置
       * @returns なし
       */
      (item, index) => {
        const row = document.createElement('div');
        row.className = 'fixture-preset-row';
        const select = fixturePresetButton(item, index === this.selected && !this.fresh, this.select.bind(this, index));
        select.disabled = !!this.draft || this.busy;
        row.append(select);
        if (index > 0) {
          const up = this.button('↑', this.reorder.bind(this, item.id, -1), !!this.draft || index === 1);
          labelButton(up, `${item.name}を上へ`);
          const down = this.button(
            '↓',
            this.reorder.bind(this, item.id, 1),
            !!this.draft || index === this.list().length - 1,
          );
          labelButton(down, `${item.name}を下へ`);
          const remove = this.button('×', this.remove.bind(this, item.id), !!this.draft);
          labelButton(remove, `${item.name}を削除`);
          row.append(up, down, remove);
        }
        list.append(row);
      },
    );
    const group = document.createElement('div');
    group.className = 'panel-list-group';
    group.append(list);
    const add = themedButton('追加する', this.add.bind(this));
    add.disabled = !!this.draft || this.busy || this.list(this.committed).length >= PRESET_LIMIT;
    group.append(add);
    const detail = document.createElement('section');
    detail.className = 'fixture-preset-detail';
    const current = this.draft ?? this.list()[this.selected];
    if (!this.draft) {
      this.trialCeiling = this.initialCeiling;
      this.fence = false;
    }
    const actual = this.dimensions(current.configuration);
    if (this.draft && this.fitting) {
      actual.handle = this.fitting;
    }
    const preview = fixturePreview(this.kind, actual, { ceiling: this.previewCeiling, fence: this.fence });
    if (this.draft) {
      preview.addEventListener('dragover', this.dragOver.bind(this));
      preview.addEventListener('dragleave', this.dragLeave.bind(this));
      preview.addEventListener('drop', this.dropMaterial.bind(this));
      preview.addEventListener('pointermove', this.moveHandle.bind(this));
      preview.addEventListener('pointerup', this.endHandle.bind(this));
      preview.addEventListener('pointercancel', this.cancelHandle.bind(this));
      this.addHandles(preview, actual);
      const picker = document.createElement('div');
      picker.className = 'fixture-picker';
      picker.append(this.previewControls(preview, actual));
      this.appendMaterials(picker);
      const name = new WaInput();
      name.label = 'プリセット名';
      name.value = presetDisplayName(current);
      name.disabled = this.busy;
      name.addEventListener('input', this.nameChanged.bind(this));
      detail.append(name);
      const config = this.draft.configuration;
      this.renderControls(detail, config);
      detail.append(picker);
      const note = document.createElement('div');
      note.className = 'fixture-estimate';
      this.updateEstimate(note, actual, detail);
      if (this.kind === 'door') {
        detail.querySelector('.fixture-trial')!.after(note);
      } else {
        detail.append(note);
      }
      if (config.treatment === 'materials') {
        this.appendSegments(detail, config);
        this.appendFittings(detail, config);
      }
    } else {
      const rows: [string, string][] = [
        ['名称', presetDisplayName(current)],
        ['天井高に合わせる', actual.fitToCeiling === false ? 'OFF' : 'ON'],
      ];
      if (this.kind === 'window') {
        rows.push(['開口下端', actual.sillHeightCm + ' cm']);
      } else if (actual.fitToCeiling !== false) {
        rows.push(['基準天井高', this.reference + ' cm']);
        if (actual.openingHeightCm !== current.configuration.openingHeightCm) {
          rows.push(['入力した高さ', current.configuration.openingHeightCm + ' cm']);
        }
      }
      rows.push(
        ['開口高さ', actual.openingHeightCm + ' cm'],
        [
          '素材',
          actual.treatment === 'opening'
            ? '開口部のまま'
            : actual.segments
                .map(
                  /**
                   * 素材と寸法を示す。
                   * @param segment 素材
                   * @returns 表示値
                   */
                  segment => MATERIALS[segment.materialId].name + ' ' + segment.heightCm + ' cm',
                )
                .join('／'),
        ],
      );
      if (actual.handle) {
        rows.push(['取っ手', HANDLES[actual.handle.id].name + '・' + (actual.handle.side === 'left' ? '左' : '右')]);
      }
      detail.append(presetSummary(rows), preview);
      detail.append(this.button('編集', this.edit.bind(this), this.selected === 0));
    }
    layout.append(group, detail);
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.textContent = this.editorStatus();
    const footer = document.createElement('div');
    footer.className = 'dialog-actions';
    this.actions = undefined;
    if (this.embedded) {
      const draft = !!this.draft;
      this.actions = new PanelActions(
        draft ? this.commitDraft.bind(this) : this.commitAll.bind(this),
        draft ? this.cancelDraft.bind(this) : this.resetCollection.bind(this),
      );
      footer.append(this.actions.element);
      this.syncActions();
    } else {
      const apply = this.draft ? this.commitDraft : this.commitAll;
      const primary = themedButton('確定', apply.bind(this), true);
      primary.disabled = this.busy;
      footer.append(
        this.button('キャンセル', this.draft ? this.cancelDraft.bind(this) : this.close.bind(this)),
        primary,
      );
    }
    layout.inert = this.busy;
    footer.inert = this.busy;
    this.dialog.replaceChildren(heading, tabs, layout, status, footer);
    // Web Awesome の描画前は一覧の高さが足りず、scrollTop が 0 に丸められる。
    if (scroll) {
      requestAnimationFrame(
        /**
         * 各欄の表示位置を描画後に戻す。引数なし
         * @returns なし
         */
        () => {
          if (layout.parentElement !== this.dialog || !this.dialog.open) {
            return;
          }
          this.pendingScroll = undefined;
          list.scrollTop = scroll.list;
          if (position === 'reorder') {
            const row = list.children[this.selected].getBoundingClientRect();
            const bounds = list.getBoundingClientRect();
            if (row.top < bounds.top) {
              list.scrollTop += row.top - bounds.top;
            } else if (row.bottom > bounds.bottom) {
              list.scrollTop += row.bottom - bounds.bottom;
            }
          }
          const palette = detail.querySelector('.fixture-preset-materials');
          if (palette) {
            palette.scrollTop = scroll.materials;
          }
          const fittings = detail.querySelector('.fixture-fittings');
          if (fittings) {
            fittings.scrollTop = scroll.fittings;
          }
          panel.scrollTop = scroll.panel;
        },
      );
    }
  }
  /**
   * 建具種類を切り替える。
   * @param kind 切り替え先
   * @returns なし
   */
  private switchKind(kind: FixtureKind): void {
    this.kind = kind;
    this.selected = 0;
    this.message = '';
    this.render('reset');
    void this.focusSelection('.fixture-preset-tabs [data-tab-selected=true]');
  }
  /**
   * 一覧の選択を変更する。
   * @param index 選択位置
   * @returns なし
   */
  private select(index: number): void {
    this.selected = index;
    this.message = '';
    this.render();
    void this.focusSelection('.fixture-preset-name[aria-pressed=true]');
  }
  /**
   * 再描画した選択ボタンの準備が整ったらキーボードフォーカスを戻す。
   * @param selector 選択中ボタンのセレクター
   * @returns フォーカス更新完了
   */
  private async focusSelection(selector: string): Promise<void> {
    const button = this.dialog.querySelector<ReturnType<typeof themedButton>>(selector);
    await focusRendered(button);
  }

  /**
   * 初期寸法の開口部で新規編集を始める。
   * @param なし
   * @returns なし
   */
  private add(): void {
    this.fitting = undefined;
    this.fresh = true;
    this.draft = {
      id: crypto.randomUUID(),
      name: '',
      configuration: {
        fitToCeiling: true,
        sillHeightCm: this.kind === 'door' ? 0 : 80,
        openingHeightCm: this.kind === 'door' ? 180 : 60,
        treatment: 'opening',
      },
    };
    this.message = '';
    this.render();
  }
  /**
   * 選択中の追加プリセットの編集を始める。
   * @param なし
   * @returns なし
   */
  private edit(): void {
    if (this.selected === 0) {
      return;
    }
    this.fresh = false;
    this.draft = structuredClone(this.list()[this.selected]);
    this.fitting = this.draft.configuration.handle;
    delete this.draft.configuration.handle;
    this.render();
  }
  /**
   * 入力中の名前を保持する。
   * @param event 入力イベント
   * @returns なし
   */
  private nameChanged(event: Event): void {
    if (this.draft) {
      this.draft.name = (event.currentTarget as WaInput).value ?? '';
    }
    this.syncActions();
  }
  /**
   * 設定画面共通の区切り見出しを作る。
   * @param title 見出し名
   * @returns 見出し
   */
  private sectionHeading(title: string): HTMLElement {
    const heading = document.createElement('h3');
    heading.className = 'section-heading';
    heading.textContent = title;
    return heading;
  }

  /**
   * 省略時は従来の基準高を使う。
   * @param なし
   * @returns 入力実寸の基準高
   */
  private get reference(): number {
    const preset = this.draft ?? this.list()[this.selected];
    return preset.referenceCeilingHeightCm ?? FIXTURE_CEILING_HEIGHT_CM;
  }

  /**
   * 基準に連動する試算と、天井高を選んだ試算を区別する。
   * @param なし
   * @returns 正面図で床を置くY座標
   */
  private get previewCeiling(): number {
    return this.trialCeiling ?? this.reference;
  }

  /**
   * 戸の入力実寸を保って基準高を変更する。
   * @param value 基準天井高
   * @returns なし
   */
  private changeReference(value: number): void {
    this.run(
      /**
       * 不正な値を下書きに残さない。
       * @param なし
       * @returns なし
       */
      () => {
        this.draft!.referenceCeilingHeightCm = ceilingHeight(value);
      },
    );
  }

  /**
   * 壁と塀を切り替えても、壁で選んだ天井高を維持する。
   * @param fence 塀で試算するか
   * @returns なし
   */
  private chooseSite(fence: boolean): void {
    this.fence = fence;
    this.render();
    void this.focusSelection('.fixture-trial [aria-pressed=true]');
  }

  /**
   * 戸の試算条件と仕上がりを表示する。試算条件は画面内だけに保持する。
   * @param parent 開口寸法の表示先
   * @param fit 天井高に合わせるか
   * @returns なし
   */
  private appendTrial(parent: HTMLElement, fit: boolean): void {
    const heading = document.createElement('div');
    heading.className = 'fixture-trial-heading';
    const result = document.createElement('span');
    result.className = 'fixture-result';
    heading.append(this.sectionHeading('設置先の試算'), result);
    const row = document.createElement('div');
    row.className = 'fixture-trial';
    const wall = this.button('壁', this.chooseSite.bind(this, false));
    const fence = this.button('塀', this.chooseSite.bind(this, true));
    pressButton(wall, !this.fence);
    pressButton(fence, this.fence);
    row.append(wall, fence);
    if (this.fence) {
      const label = document.createElement('span');
      label.textContent = '上部開放';
      row.append(label);
    } else {
      const select = document.createElement('select');
      select.setAttribute('aria-label', '試算用天井高');
      if (fit) {
        select.add(new Option('基準 ' + this.reference + ' cm', 'base'));
      }
      for (let height = MIN_CEILING_CM; height <= MAX_CEILING_CM; height += 10) {
        select.add(new Option('天井 ' + height + ' cm', String(height)));
      }
      select.value = fit && this.trialCeiling === undefined ? 'base' : String(this.previewCeiling);
      select.addEventListener(
        'change',
        /**
         * 試算だけを切り替える。
         * @param なし
         * @returns なし
         */
        () => {
          this.trialCeiling = select.value === 'base' ? undefined : ceilingHeight(Number(select.value));
          this.render();
          void this.focusSelection('.fixture-trial .dropdown-trigger');
        },
      );
      row.append(select);
      mountDropdown(select, '試算用天井高');
    }
    parent.append(heading, row);
  }

  /**
   * 開口寸法と素材の選択欄を作る。
   * @param parent 表示先
   * @param config 編集中の設定
   * @returns なし
   */
  private renderControls(parent: HTMLElement, config: Configuration): void {
    parent.append(this.sectionHeading('開口寸法'));
    const dimensions = document.createElement('div');
    dimensions.className = 'fixture-preset-dimensions';
    const fit = themedSwitch('天井高に合わせる', config.fitToCeiling !== false);
    fit.className = 'fixture-ceiling-toggle';
    /**
     * 天井高への追従を切り替える。
     * @param なし
     * @returns なし
     */
    const onFitChange = () =>
      this.run(
        /**
         * 切り替え後の寸法を検証して下書きに反映する。
         * @param なし
         * @returns なし
         */
        () => {
          const next = { ...config, fitToCeiling: fit.checked };
          validatePresetConfiguration(this.kind, next);
          if (this.kind === 'door' && !fit.checked && this.trialCeiling === undefined) {
            this.trialCeiling = this.reference;
          }
          this.draft!.configuration = next;
        },
      );
    fit.addEventListener('change', onFitChange);
    parent.append(fit);
    const height = this.numberField('開口高さ（cm）', config.openingHeightCm, this.resize.bind(this, 'height'));
    if (this.kind === 'window') {
      const caption = document.createElement('span');
      caption.textContent = config.fitToCeiling === false ? '実寸' : '基準天井高220cmでの寸法';
      caption.className = 'fixture-dimension-caption';
      parent.append(caption);
      const ceiling = this.numberField(
        '設置先天井高（cm）',
        this.previewCeiling,
        /**
         * 試算する天井高を変更する。
         * @param value 高さ
         * @returns なし
         */
        value =>
          this.run(
            /**
             * 数値を検証する。
             * @param なし
             * @returns なし
             */
            () => {
              this.trialCeiling = ceilingHeight(value);
            },
          ),
      );
      ceiling.min = MIN_CEILING_CM;
      ceiling.max = MAX_CEILING_CM;
      dimensions.append(
        this.numberField('開口下端（cm）', config.sillHeightCm, this.resize.bind(this, 'sill')),
        height,
        ceiling,
      );
      parent.append(dimensions);
    } else {
      height.min = 60;
      height.max = MAX_CEILING_CM;
      dimensions.append(height);
      if (fit.checked) {
        const reference = this.numberField('基準天井高（cm）', this.reference, this.changeReference.bind(this));
        reference.min = MIN_CEILING_CM;
        reference.max = MAX_CEILING_CM;
        dimensions.append(reference);
      }
      parent.append(dimensions);
      this.appendTrial(parent, fit.checked);
    }
    parent.append(this.sectionHeading('素材と取っ手'));
    const filter = document.createElement('select');
    filter.setAttribute('aria-label', '素材の分類');
    for (const category of categories) {
      filter.add(new Option(category, category));
    }
    filter.value = this.category;
    filter.addEventListener(
      'change',
      /**
       * 編集内容とフォーカスを保ち、候補だけを更新する。
       * @param なし
       * @returns なし
       */
      () => {
        const section = parent.querySelector<HTMLElement>('.fixture-preset-materials')!;
        this.categoryScroll.set(this.category, section.scrollTop);
        this.category = categories[filter.selectedIndex];
        this.fillMaterials(section);
        const top = this.categoryScroll.get(this.category) ?? 0;
        if (this.pendingScroll) {
          this.pendingScroll.materials = top;
        }
        requestAnimationFrame(
          /**
           * 見本の描画後に分類別の位置へ戻す。
           * @param なし
           * @returns なし
           */
          () => {
            section.scrollTop = top;
          },
        );
      },
    );
    parent.append(filter);
    mountDropdown(filter, '素材の分類');
  }

  /**
   * 段ごとに素材名、高さと並べ替えを揃える。
   * @param parent 表示先
   * @param config 素材構成
   * @returns なし
   */
  private appendSegments(parent: HTMLElement, config: Extract<Configuration, { treatment: 'materials' }>): void {
    const list = document.createElement('div');
    list.className = 'fixture-preset-segments';
    for (const [index, segment] of config.segments.entries()) {
      const row = document.createElement('div');
      const name = document.createElement('span');
      name.textContent = MATERIALS[segment.materialId].name;
      row.append(name);
      if (config.segments.length > 1) {
        const height = document.createElement('div');
        height.className = 'fixture-segment-height';
        height.textContent = segment.heightCm + ' cm';
        const up = this.button('↑', this.moveMaterial.bind(this, index, index - 1), index === 0);
        const down = this.button(
          '↓',
          this.moveMaterial.bind(this, index, index + 1),
          index === config.segments.length - 1,
        );
        labelButton(up, `${name.textContent}を上へ`);
        labelButton(down, `${name.textContent}を下へ`);
        row.append(height, up, down);
      }
      list.append(row);
    }
    parent.append(list);
  }
  /**
   * 未確定の取っ手を設定に戻す。
   * @param draft 編集データ
   * @returns 確定候補
   */
  private withFitting(draft: Preset): Preset {
    const result = { ...draft };
    if (draft.configuration.fitToCeiling === false) {
      delete result.referenceCeilingHeightCm;
    }
    if (this.fitting) {
      result.configuration = { ...draft.configuration, handle: this.fitting };
    }
    return result;
  }

  /**
   * 建具の右余白に各段の削除ボタンを並べる。
   * @param svg 正面図
   * @param config 実寸
   * @returns 編集用正面図
   */
  private previewControls(svg: SVGSVGElement, config: Configuration): HTMLElement {
    const wrapper = document.createElement('div');
    wrapper.className = 'fixture-preview-edit';
    wrapper.append(svg);
    if (config.treatment !== 'materials') {
      return wrapper;
    }
    wrapper.style.setProperty('--opening-right', svg.style.getPropertyValue('--opening-right'));
    const box = svg.viewBox.baseVal;
    let y = this.previewCeiling - config.sillHeightCm - config.openingHeightCm - box.y;
    let previous = '';
    for (const [index, segment] of config.segments.entries()) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'fixture-remove';
      // 円と対角線の中心を同じ原点に固定し、配置や表示倍率による個別の丸めを避ける。
      button.innerHTML = `<svg aria-hidden="true" viewBox="-11.5 -11.5 23 23">
        <circle cx="0" cy="0" r="11"/>
        <path d="M-3.5 -3.5L3.5 3.5M-3.5 3.5L3.5 -3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
      </svg>`;
      button.title = MATERIALS[segment.materialId].name + 'を削除';
      button.setAttribute('aria-label', button.title);
      const fraction = y / box.height;
      // 低い段が続いてもボタンの領域を確保する。
      const rest = config.segments.length - index;
      const top = previous ? `max(${100 * fraction}%, calc(${previous} + 25px))` : `${100 * fraction}%`;
      previous = `min(${top}, calc(100% - ${rest * 25}px))`;
      button.style.top = previous;
      button.addEventListener('click', this.removeMaterial.bind(this, index));
      wrapper.append(button);

      y += segment.heightCm;
    }
    return wrapper;
  }

  /**
   * 見本と名称を同じボタンに表示する。
   * @param button 項目
   * @param url 画像URL
   * @returns なし
   */
  private thumbnail(button: ReturnType<typeof themedButton>, url: string): void {
    const img = document.createElement('img');
    img.alt = '';
    img.draggable = false;
    img.slot = 'start';
    if (url) {
      img.src = url;
    }
    button.prepend(img);
  }

  /**
   * 取っ手を有効にしたときだけ種類と位置を表示する。
   * @param parent 編集欄
   * @param config 設定
   * @returns なし
   */
  private appendFittings(parent: HTMLElement, config: Configuration): void {
    const enabled = themedSwitch('取っ手', !!this.fitting);
    enabled.disabled = !this.fitting && !canMountHandle(config, 'round');
    enabled.addEventListener(
      'change',
      /**
       * 取っ手を切り替える。引数なし
       * @returns なし
       */
      () => {
        this.fitting = enabled.checked ? { id: 'round', side: 'right' } : undefined;
        this.message = '';
        this.render();
      },
    );
    const controls = document.createElement('div');
    controls.className = 'fixture-fitting-controls';
    controls.append(enabled);
    parent.append(controls);
    if (!this.fitting) {
      return;
    }
    const buttons = new Map<ReturnType<typeof themedButton>, Handle['side'] | Handle['id']>();
    /**
     * 一覧とフォーカスを維持して取っ手を切り替える。
     * @param change 変更する種類または左右
     * @returns なし
     */
    const select = (change: Partial<Handle>): void => {
      if (!this.fitting) {
        return;
      }
      this.fitting = { ...this.fitting, ...change };
      for (const [button, value] of buttons) {
        pressButton(button, value === this.fitting.id || value === this.fitting.side);
      }
      const svg = parent.querySelector<SVGSVGElement>('svg.fixture-preset-preview')!;
      const actual = this.dimensions(config);
      actual.handle = this.fitting;
      this.updatePreview(svg, actual);
      this.message = '';
      this.dialog.querySelector<HTMLElement>('[role=status]')!.textContent = this.editorStatus();
      this.syncActions();
    };
    const sides = document.createElement('div');
    sides.className = 'fixture-sides';
    for (const side of ['left', 'right'] as const) {
      const button = this.button(side === 'left' ? '左' : '右', select.bind(null, { side }));
      buttons.set(button, side);
      pressButton(button, this.fitting.side === side);
      sides.append(button);
    }
    const choices = document.createElement('div');
    choices.className = 'fixture-options fixture-fittings';
    for (const id of Object.keys(HANDLES) as Handle['id'][]) {
      const button = this.button(HANDLES[id].name, select.bind(null, { id }), !canMountHandle(config, id));
      buttons.set(button, id);
      this.thumbnail(button, handleImage(id));
      pressButton(button, this.fitting.id === id);
      choices.append(button);
    }
    controls.append(sides);
    parent.append(choices);
  }

  /**
   * 設置先での寸法を表示する。
   * @param note 表示先
   * @param actual 換算後の構成
   * @param parent 仕上がりを表示する領域
   * @returns なし
   */
  private updateEstimate(note: HTMLElement, actual: Configuration, parent: HTMLElement = this.dialog): void {
    const excess = this.fence ? 0 : actual.sillHeightCm + actual.openingHeightCm - this.previewCeiling;
    if (this.kind === 'door') {
      const result = parent.querySelector<HTMLElement>('.fixture-result')!;
      result.textContent = '仕上がり ' + actual.openingHeightCm + ' cm';
      result.classList.toggle('excess', excess > 0);
      const adjusted =
        !this.fence && actual.fitToCeiling !== false && this.draft!.configuration.openingHeightCm > this.reference;
      note.textContent = excess > 0 ? `天井を${excess}cm超過・設置不可` : adjusted ? '天井までに調整' : '';
      note.hidden = !note.textContent;
      note.classList.toggle('excess', excess > 0);
      return;
    }
    note.hidden = excess <= 0 && (actual.fitToCeiling === false || this.previewCeiling === 220);
    if (note.hidden) {
      return;
    }
    const layers =
      actual.treatment === 'materials' && actual.segments.length > 1
        ? actual.segments
            .map(
              /**
               * 換算後の高さを表示する。
               * @param segment 素材
               * @returns 寸法
               */
              segment => MATERIALS[segment.materialId].name + ' ' + segment.heightCm + 'cm',
            )
            .join('／')
        : '';
    const sill = this.kind === 'window' ? `開口下端 ${actual.sillHeightCm}cm・` : '';
    note.textContent =
      excess > 0
        ? `天井を${excess}cm超過`
        : `設置時　${sill}高さ ${actual.openingHeightCm}cm` + (layers ? '（' + layers + '）' : '');
  }

  /**
   * 正面図のイベントを保ったまま描画と操作領域を更新する。
   * @param svg 正面図
   * @param actual 設置時の設定
   * @returns なし
   */
  private updatePreview(svg: SVGSVGElement, actual: Configuration): void {
    const updated = fixturePreview(this.kind, actual, { ceiling: this.previewCeiling, fence: this.fence });
    svg.replaceChildren(...updated.childNodes);
    this.addHandles(svg, actual);
  }

  /**
   * 数値の変更欄を作る。
   * @param label 項目名
   * @param value 現在値
   * @param change 変更処理
   * @returns ラベル
   */
  private numberField(label: string, value: number, change: (value: number) => void): WaNumberInput {
    const input = new WaNumberInput();
    input.label = label;
    input.step = 10;
    input.value = String(value);
    numberStepperIcons(input);
    input.addEventListener(
      'change',
      /**
       * 数値を変更する。
       * @param なし
       * @returns なし
       */
      () => change(Number(input.value)),
    );
    return input;
  }
  /**
   * 開口寸法を変更する。
   * @param field 変更対象
   * @param value 新しい寸法
   * @returns なし
   */
  private resize(field: 'sill' | 'height', value: number): void {
    this.run(
      /**
       * 寸法を設定する。
       * @param なし
       * @returns なし
       */
      () => {
        const config = this.draft!.configuration;
        this.draft!.configuration = resizeOpening(
          this.kind,
          config,
          field === 'sill' ? value : config.sillHeightCm,
          field === 'height' ? value : config.openingHeightCm,
        );
      },
    );
  }
  /**
   * 正面図の境界を上下キーで移動し、再描画した境界へフォーカスを戻す。
   * @param index 上側の段
   * @param event キー入力
   * @returns なし
   */
  private moveBoundary(index: number, event: KeyboardEvent): void {
    const config = this.draft?.configuration;
    if (this.drag || config?.treatment !== 'materials' || !['ArrowUp', 'ArrowDown'].includes(event.key)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const height = config.segments[index].heightCm + (event.key === 'ArrowDown' ? 10 : -10);
    this.run(
      /**
       * 上下2段で高さを配分する。
       * @param なし
       * @returns なし
       */
      () => {
        this.draft!.configuration = resizeBoundary(this.kind, config, index, height);
      },
    );
    this.dialog
      .querySelector<SVGElement>(`[data-handle="boundary"][data-index="${index}"]`)
      ?.focus({ preventScroll: true });
  }
  /**
   * 素材の上下順を変更する。
   * @param from 移動元
   * @param to 移動先
   * @returns なし
   */
  private moveMaterial(from: number, to: number): void {
    this.run(
      /**
       * 素材を移動する。
       * @param なし
       * @returns なし
       */
      () => {
        this.draft!.configuration = moveSegment(this.kind, this.draft!.configuration, from, to);
      },
    );
  }
  /**
   * 最後の段を外したら取っ手も外し、寸法を保った開口部に戻す。
   * @param index 外す段
   * @returns なし
   */
  private removeMaterial(index: number): void {
    this.run(
      /**
       * 段の削除結果を編集中の設定に適用する。
       * @param なし
       * @returns なし
       */
      () => {
        const draft = this.draft!;
        draft.configuration = removeSegment(this.kind, draft.configuration, index);
        if (draft.configuration.treatment === 'opening') {
          this.fitting = undefined;
        }
      },
    );
  }
  /**
   * 試算中の設置先での実寸を返す。
   * @param config 基準寸法
   * @returns プレビュー寸法
   */
  private dimensions(config: Configuration): Configuration {
    return presetDimensions(this.kind, config, this.fence ? null : this.previewCeiling, this.reference);
  }
  /**
   * 正面図に開口・境界・素材位置のドラッグ領域を重ねる。
   * @param svg 正面図
   * @param config 設定
   * @returns なし
   */
  private addHandles(svg: SVGSVGElement, config: Configuration): void {
    const ns = 'http://www.w3.org/2000/svg';
    const top = this.previewCeiling - config.sillHeightCm - config.openingHeightCm;
    /**
     * 操作用の透明な領域を作る。
     * @param type 操作の種類
     * @param index 素材位置
     * @param x 横位置
     * @param y 縦位置
     * @param width 幅
     * @param height 高さ
     * @returns なし
     */
    const handle = (
      type: 'top' | 'bottom' | 'boundary' | 'segment',
      index: number,
      x: number,
      y: number,
      width: number,
      height: number,
    ): void => {
      const rect = document.createElementNS(ns, 'rect');
      for (const [key, value] of Object.entries({ x, y, width, height })) {
        rect.setAttribute(key, String(value));
      }
      rect.setAttribute('fill', 'transparent');
      rect.setAttribute('data-handle', type);
      rect.setAttribute('data-index', String(index));
      rect.style.cursor = type === 'segment' ? 'grab' : 'ns-resize';
      const base = this.draft?.configuration;
      if (type === 'boundary' && base?.treatment === 'materials') {
        svg.setAttribute('role', 'group');
        const upper = base.segments[index];
        const lower = base.segments[index + 1];
        rect.setAttribute('tabindex', '0');
        rect.setAttribute('role', 'slider');
        rect.setAttribute('aria-label', `${index + 1}段目と${index + 2}段目の境界`);
        rect.setAttribute('aria-orientation', 'vertical');
        rect.setAttribute('aria-valuemin', '10');
        rect.setAttribute('aria-valuemax', String(upper.heightCm + lower.heightCm - 10));
        rect.setAttribute('aria-valuenow', String(lower.heightCm));
        rect.setAttribute('aria-valuetext', `上段 ${upper.heightCm} cm、下段 ${lower.heightCm} cm`);
        rect.addEventListener('keydown', this.moveBoundary.bind(this, index));
      }
      rect.addEventListener('pointerdown', this.startHandle.bind(this, type, index));
      svg.append(rect);
    };
    if (config.treatment === 'materials') {
      let y = top;
      for (const [index, segment] of config.segments.entries()) {
        handle('segment', index, 46, y + 5, 108, Math.max(0, segment.heightCm - 10));
        y += segment.heightCm;
        if (index < config.segments.length - 1) {
          handle('boundary', index, 40, y - 4, 120, 8);
        }
      }
    }
    handle('top', 0, 35, top - 4, 130, 8);
    if (this.kind === 'window') {
      handle('bottom', 0, 35, top + config.openingHeightCm - 4, 130, 8);
    }
  }
  /**
   * 画面座標を正面図の縦座標へ変換する。
   * @param svg 正面図
   * @param clientY ポインターY
   * @returns 正面図上のY
   */
  private previewY(svg: SVGSVGElement, clientY: number): number {
    const transform = svg.getScreenCTM()!;
    return (clientY - transform.f) / transform.d;
  }
  /**
   * 正面図のドラッグを開始する。
   * @param type 操作種類
   * @param index 要素の位置
   * @param event ポインター入力
   * @returns なし
   */
  private startHandle(type: 'top' | 'bottom' | 'boundary' | 'segment', index: number, event: PointerEvent): void {
    if (event.button !== 0 || !this.draft) {
      return;
    }
    const svg = (event.currentTarget as SVGElement).ownerSVGElement!;
    this.drag = {
      type,
      index,
      startY: this.previewY(svg, event.clientY),
      config: structuredClone(this.draft.configuration),
    };
    svg.setPointerCapture(event.pointerId);
    event.preventDefault();
  }
  /**
   * ドラッグ中の寸法を10cm刻みで仮適用する。
   * @param event ポインター移動
   * @returns なし
   */
  private moveHandle(event: PointerEvent): void {
    if (!this.drag || !this.draft || this.drag.type === 'segment') {
      return;
    }
    const svg = event.currentTarget as SVGSVGElement;
    const delta =
      Math.round(
        ((this.previewY(svg, event.clientY) - this.drag.startY) *
          (this.fence || this.drag.config.fitToCeiling === false ? 1 : this.reference / this.previewCeiling)) /
          10,
      ) * 10;
    const original = this.drag.config;
    try {
      if (this.drag.type === 'top') {
        this.draft.configuration = resizeOpening(
          this.kind,
          original,
          original.sillHeightCm,
          original.openingHeightCm - delta,
        );
      } else if (this.drag.type === 'bottom') {
        this.draft.configuration = resizeOpening(
          this.kind,
          original,
          original.sillHeightCm - delta,
          original.openingHeightCm + delta,
        );
      } else if (original.treatment === 'materials') {
        this.draft.configuration = resizeBoundary(
          this.kind,
          original,
          this.drag.index,
          original.segments[this.drag.index].heightCm + delta,
        );
      }
      this.message = '';
    } catch {
      this.message = '寸法または分割の制約を超えています。';
    }
    const actual = this.dimensions(this.draft.configuration);
    if (this.fitting) {
      actual.handle = this.fitting;
    }
    this.updatePreview(svg, actual);
    this.updateEstimate(this.dialog.querySelector<HTMLElement>('.fixture-estimate')!, actual);
    const base = this.draft.configuration;
    if (base.treatment === 'materials') {
      const labels = this.dialog.querySelectorAll('.fixture-segment-height');
      for (const [index, label] of labels.entries()) {
        label.textContent = base.segments[index].heightCm + ' cm';
      }
    }
    const status = this.dialog.querySelector<HTMLElement>('[role=status]');
    if (status) {
      status.textContent = this.message;
    }
  }
  /**
   * ドラッグを確定し、素材中央の移動は移動先と入れ替える。
   * @param event ポインター解放
   * @returns なし
   */
  private endHandle(event: PointerEvent): void {
    if (!this.drag || !this.draft) {
      return;
    }
    const drag = this.drag;
    const svg = event.currentTarget as SVGSVGElement;
    this.drag = null;
    if (svg.hasPointerCapture(event.pointerId)) {
      svg.releasePointerCapture(event.pointerId);
    }
    if (drag.type === 'segment' && drag.config.treatment === 'materials') {
      const y = this.previewY(svg, event.clientY);
      const config = this.dimensions(drag.config);
      if (config.treatment !== 'materials') {
        return;
      }
      let top = this.previewCeiling - config.sillHeightCm - config.openingHeightCm;
      const target = config.segments.findIndex(
        /**
         * 移動先を調べる。
         * @param segment 素材
         * @returns 対象か
         */
        segment => {
          const inside = y >= top && y <= top + segment.heightCm;
          top += segment.heightCm;
          return inside;
        },
      );
      if (target >= 0 && target !== drag.index) {
        this.draft.configuration = moveSegment(this.kind, drag.config, drag.index, target);
      }
    }
    this.render();
  }
  /**
   * ドラッグ取り消し時に操作前の設定を戻す。
   * @param event ポインター取消
   * @returns なし
   */
  private cancelHandle(event: PointerEvent): void {
    if (!this.drag || !this.draft) {
      return;
    }
    this.draft.configuration = this.drag.config;
    this.drag = null;
    const svg = event.currentTarget as SVGSVGElement;
    if (svg.hasPointerCapture(event.pointerId)) {
      svg.releasePointerCapture(event.pointerId);
    }
    this.render();
  }
  /**
   * 使用可能な素材一覧を指定先に表示する。
   * @param parent 表示先
   * @returns なし
   */
  private appendMaterials(parent: HTMLElement): void {
    const section = document.createElement('div');
    section.className = 'fixture-options fixture-preset-materials';
    section.setAttribute('aria-label', '素材一覧');
    this.fillMaterials(section);
    parent.append(section);
  }
  /**
   * 建具種別と分類に合う見本を並べる。
   * @param section 素材一覧
   * @returns なし
   */
  private fillMaterials(section: HTMLElement): void {
    section.replaceChildren();
    // 押下後に一覧やパネルがスクロールすると、dragstart が隣の見本から発火することがある。
    let pressed: HTMLElement | undefined;
    /**
     * 押した見本をドラッグ元にする。
     * @param event ドラッグ開始
     * @returns なし
     */
    const startDrag = (event: DragEvent): void => {
      const source = pressed ?? (event.currentTarget as HTMLElement);
      pressed = undefined;
      const id = source.dataset.materialId;
      if (!event.dataTransfer || !id || !allowsMaterial(this.kind, id)) {
        return;
      }
      if (source !== event.currentTarget) {
        event.dataTransfer.setDragImage(source, source.offsetWidth / 2, source.offsetHeight / 2);
      }
      this.draggedMaterial = id;
      event.dataTransfer.setData('text/plain', id);
      event.dataTransfer.effectAllowed = 'copy';
    };
    for (const [id, item] of Object.entries(MATERIALS)) {
      const matches =
        item.category === '木材'
          ? this.category === '木材（すべて）' || this.category === `木材（${item.color}）`
          : item.category === this.category;
      if (!allowsMaterial(this.kind, id) || (this.category !== 'すべて' && !matches)) {
        continue;
      }
      const button = this.button(item.name, this.addMaterial.bind(this, id));
      button.title = item.description;
      this.thumbnail(button, materialImage(id, 120));
      section.append(button);
      button.draggable = true;
      button.dataset.materialId = id;
      button.addEventListener(
        'pointerdown',
        /**
         * ドラッグ前の見本を記録する。
         * @param なし
         * @returns なし
         */
        () => {
          pressed = button;
        },
      );
      button.addEventListener('dragstart', startDrag);
      button.addEventListener('dragend', this.endMaterialDrag.bind(this));
    }
  }
  /**
   * 最初の素材を開口全面に配置する。
   * @param id 素材ID
   * @returns なし
   */
  private addMaterial(id: MaterialId): void {
    this.run(
      /**
       * 素材を配置する。
       * @param なし
       * @returns なし
       */
      () => {
        const config = this.draft!.configuration;
        if (config.treatment === 'opening') {
          this.draft!.configuration = {
            fitToCeiling: config.fitToCeiling ?? true,
            sillHeightCm: config.sillHeightCm,
            openingHeightCm: config.openingHeightCm,
            treatment: 'materials',
            segments: [{ materialId: id, heightCm: config.openingHeightCm }],
          };
        } else {
          const index = config.segments.length - 1;
          const height = Math.floor(config.segments[index].heightCm / 20) * 10;
          this.draft!.configuration = splitSegment(this.kind, config, index, id, height, false);
        }
      },
    );
  }
  /**
   * ドラッグ終了時にガイドを消す。
   * @param なし
   * @returns なし
   */
  private endMaterialDrag(): void {
    this.draggedMaterial = null;
    this.dialog.querySelector('[data-drop-guide]')?.remove();
  }
  /**
   * ドラッグが正面図を離れた際にガイドを消す。
   * @param event ドラッグ入力
   * @returns なし
   */
  private dragLeave(event: DragEvent): void {
    if (!(event.currentTarget as SVGElement).contains(event.relatedTarget as Node | null)) {
      this.dialog.querySelector('[data-drop-guide]')?.remove();
    }
  }
  /**
   * 開口全体または分割先にドロップ可能な位置を示す。
   * @param event ドラッグ中
   * @returns なし
   */
  private dragOver(event: DragEvent): void {
    event.preventDefault();
    if (!this.draft || !this.draggedMaterial) {
      return;
    }
    const svg = event.currentTarget as SVGSVGElement;
    const config = this.dimensions(this.draft.configuration);
    const y = this.previewY(svg, event.clientY);
    const top = this.previewCeiling - config.sillHeightCm - config.openingHeightCm;
    let guideTop = top;
    let guideHeight = config.openingHeightCm;
    let allowed = y >= top && y <= top + config.openingHeightCm;
    if (config.treatment === 'materials' && allowed) {
      let start = top;
      const index = config.segments.findIndex(
        /**
         * ポインター直下の素材を探す。
         * @param segment 素材
         * @returns 位置が含まれるか
         */
        segment => {
          const found = y >= start && y <= start + segment.heightCm;
          if (!found) {
            start += segment.heightCm;
          }
          return found;
        },
      );
      if (index < 0) {
        allowed = false;
      } else {
        const segment = config.segments[index];
        const height = Math.floor(segment.heightCm / 20) * 10;
        const before = y < start + segment.heightCm / 2;
        try {
          const base = this.draft.configuration;
          if (base.treatment !== 'materials') {
            return;
          }
          splitSegment(
            this.kind,
            base,
            index,
            this.draggedMaterial,
            Math.floor(base.segments[index].heightCm / 20) * 10,
            before,
          );
          guideTop = before ? start : start + segment.heightCm - height;
          guideHeight = height;
        } catch {
          allowed = false;
        }
      }
    }
    svg.querySelector('[data-drop-guide]')?.remove();
    const guide = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    guide.setAttribute('data-drop-guide', '');
    guide.setAttribute('x', '40');
    guide.setAttribute('y', String(allowed ? guideTop : top));
    guide.setAttribute('width', '120');
    guide.setAttribute('height', String(allowed ? guideHeight : config.openingHeightCm));
    guide.setAttribute('fill', allowed ? '#51af7b66' : '#777777aa');
    guide.setAttribute('pointer-events', 'none');
    svg.append(guide);
    const status = this.dialog.querySelector<HTMLElement>('[role=status]');
    if (status) {
      status.textContent = allowed ? '開口部へドロップできます。' : 'この位置には分割配置できません。';
    }
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = allowed ? 'copy' : 'none';
    }
  }
  /**
   * ドロップ位置の素材を分け、選択した素材を挿入する。
   * @param event ドロップ入力
   * @returns なし
   */
  private dropMaterial(event: DragEvent): void {
    event.preventDefault();
    this.dialog.querySelector('[data-drop-guide]')?.remove();
    const id = event.dataTransfer?.getData('text/plain');
    if (!id || !allowsMaterial(this.kind, id) || !this.draft) {
      return;
    }
    const config = this.dimensions(this.draft.configuration);
    const y = this.previewY(event.currentTarget as SVGSVGElement, event.clientY);
    const openingTop = this.previewCeiling - config.sillHeightCm - config.openingHeightCm;
    if (y < openingTop || y > openingTop + config.openingHeightCm) {
      this.message = '開口部へ素材をドロップしてください。';
      this.render();
      return;
    }
    if (config.treatment === 'opening') {
      this.addMaterial(id);
      return;
    }
    let top = this.previewCeiling - config.sillHeightCm - config.openingHeightCm;
    const index = config.segments.findIndex(
      /**
       * ドロップ位置の要素を探す。
       * @param segment 素材
       * @returns 位置が含まれるか
       */
      segment => {
        const inside = y >= top && y <= top + segment.heightCm;
        top += segment.heightCm;
        return inside;
      },
    );
    if (index < 0) {
      this.message = '開口部へ素材をドロップしてください。';
      this.render();
      return;
    }
    const segment = config.segments[index];
    const before = y < top - segment.heightCm / 2;
    this.run(
      /**
       * 対象素材を分割する。
       * @param なし
       * @returns なし
       */
      () => {
        const base = this.draft!.configuration;
        if (base.treatment !== 'materials') {
          return;
        }
        this.draft!.configuration = splitSegment(
          this.kind,
          base,
          index,
          id,
          Math.floor(base.segments[index].heightCm / 20) * 10,
          before,
        );
      },
    );
  }
  /**
   * 未確定のプリセット編集を破棄する。
   * @param なし
   * @returns なし
   */
  private cancelDraft(): void {
    this.draft = null;
    this.fresh = false;
    this.message = '';
    this.render();
  }
  /**
   * 個別の追加・変更だけを作品へ確定し、一覧の未確定操作を保つ。
   * @param なし
   * @returns 書き込み完了
   */
  private async commitDraft(): Promise<void> {
    const draft = this.draft && this.withFitting(this.draft);
    if (!draft || this.busy) {
      return;
    }
    try {
      const next = savePreset(this.committed, this.kind, draft);
      const listDraft = this.collection === this.committed ? next : savePreset(this.collection, this.kind, draft);
      if (await this.persist(next)) {
        this.collection = listDraft;
        this.selected = this.list().findIndex(
          /**
           * 確定した行を選ぶ。
           * @param item プリセット
           * @returns 対象の行か
           */
          item => item.id === draft.id,
        );
        this.draft = null;
        this.fresh = false;
      }
    } catch (error) {
      this.message = error instanceof Error ? error.message : '保存できません。';
    }
    this.render();
  }
  /**
   * 作業中の一覧を並べ替える。
   * @param id 対象ID
   * @param direction 方向
   * @returns なし
   */
  private reorder(id: string, direction: -1 | 1): void {
    try {
      this.collection = movePreset(this.collection, this.kind, id, direction);
      this.selected = this.list().findIndex(
        /**
         * 移動したIDを探す。
         * @param item プリセット
         * @returns 一致するか
         */
        item => item.id === id,
      );
      this.message = '';
    } catch (error) {
      this.message = error instanceof Error ? error.message : '並べ替えできません。';
    }
    this.render('reorder');
  }
  /**
   * 作業中の一覧から削除する。
   * @param id 対象ID
   * @returns なし
   */
  private remove(id: string): void {
    try {
      const selectedId = this.list()[this.selected].id;
      this.collection = deletePreset(this.collection, this.kind, id);
      this.selected =
        selectedId === id
          ? 0
          : this.list().findIndex(
              /**
               * 選択を維持する。
               * @param item プリセット
               * @returns 一致するか
               */
              item => item.id === selectedId,
            );
      this.message = '';
    } catch (error) {
      this.message = error instanceof Error ? error.message : '削除できません。';
    }
    this.render();
  }
  /**
   * 確定・取消を未確定の編集に合わせて更新する。
   * @param なし
   * @returns なし
   */
  private syncActions(): void {
    this.actions?.update(this.draft ? this.hasPresetDraft() : this.hasDraft(), this.busy, !!this.draft);
  }
  /**
   * 確定済みの一覧に戻す。
   * @param なし
   * @returns なし
   */
  private resetCollection(): void {
    this.collection = this.committed;
    this.selected = 0;
    this.message = '';
    this.render();
  }
  /**
   * 作業中の一覧を作品全体に保存する。
   * @param なし
   * @returns 保存処理
   */
  private async commitAll(): Promise<void> {
    if (this.embedded && !this.hasDraft()) {
      return;
    }
    if (await this.persist(this.collection)) {
      if (!this.embedded) {
        this.close();
        return;
      }
      this.message = '建具設定を反映しました。';
    }
    this.render();
  }
  /**
   * 作業中の一覧を作品全体に保存する。
   * @param next 更新候補
   * @returns 保存できたか
   */
  private async persist(next: PresetCollection): Promise<boolean> {
    if (this.busy) {
      return false;
    }
    this.busy = true;
    this.render();
    try {
      if (!(await this.save(structuredClone(next)))) {
        this.message = '保存できませんでした。';
        return false;
      }
      this.committed = next;
      this.message = '';
      return true;
    } catch (error) {
      this.message = error instanceof Error ? error.message : '保存できませんでした。';
      return false;
    } finally {
      this.busy = false;
    }
  }
  /**
   * Escapeでは編集中の変更だけを破棄する。
   * @param event キャンセルイベント
   * @returns なし
   */
  private cancel(event: Event): void {
    event.preventDefault();
    if (this.busy) {
      return;
    }
    if (this.draft) {
      this.cancelDraft();
    } else {
      this.close();
    }
  }
  /**
   * 編集画面を閉じる。
   * @param なし
   * @returns なし
   */
  private close(): void {
    if (!this.busy) {
      this.dialog.close();
      this.finish?.();
      this.finish = undefined;
    }
  }
}
