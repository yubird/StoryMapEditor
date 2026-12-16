import { PRESET_LIMIT } from '../../models/presets.ts';
import { focusRendered } from '../../utils/element.ts';
import { presetSummary } from '../../components/inspector-details.ts';
import { themedSwitch } from '../../components/themed-switch.ts';
import { numberStepperIcons, WaInput, WaNumberInput } from '../../components/themed-input.ts';
import { mountDropdown } from '../../components/themed-dropdown.ts';
import type { MountPanel } from '../../app/extension-panels.ts';
import { labelButton, tabButton, themedButton } from '../../components/themed-button.ts';
import { PanelActions } from '../../components/panel-actions.ts';
import { deletePreset, movePreset, savePreset } from './collection.ts';
import { moveSegment, removeSegment, resizeBoundary, resizeOpening, splitSegment } from './editing.ts';
import { ceilingHeight, presetDimensions, validateConfiguration, MIN_CEILING_CM, MAX_CEILING_CM, MATERIALS, presetDisplayName, type Configuration, type FixtureKind, type MaterialId, type Preset, type PresetCollection } from './model.ts';
import { fixturePresetButton, fixturePreview } from './preview.ts';
import doorIcon from '../../assets/tabler/door.svg?raw';
import windowIcon from '../../assets/tabler/window.svg?raw';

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
  private initialCeiling = 220;
  private previewCeiling = 220;
  private fresh = false;
  private pendingMaterial = false;
  private openingDefined = true;
  private busy = false;
  private message = '';
  private save?: (collection: PresetCollection) => Promise<boolean>;
  private drag: { type: 'top' | 'bottom' | 'boundary' | 'segment'; index: number; startY: number; config: Configuration } | null = null;
  private draggedMaterial: MaterialId | null = null;

  /** モーダルを準備する。@param なし @returns なし */
  constructor() {
    this.dialog.className = 'fixture-preset-editor'; this.dialog.setAttribute('aria-label', '建具設定');
    this.dialog.addEventListener('cancel', this.cancel.bind(this)); document.body.append(this.dialog);
  }

  /** 一覧を開く。確定後の保存に失敗した場合は画面と変更内容を保持する。@param collection 現在の一覧 @param save 作品全体を保存する処理、省略時は参照専用 @param mount 埋め込み先 @param target 建具確認中の種類と設置先天井高 @returns 編集完了 */
  async open(collection: PresetCollection, save?: (collection: PresetCollection) => Promise<boolean>, mount?: MountPanel, target?: { kind: FixtureKind; ceilingCm: number }): Promise<void> {
    if (this.dialog.open) return;
    this.initialCeiling = target?.ceilingCm ?? 220;
    this.embedded = !!mount;
    this.collection = structuredClone(collection); this.committed = this.collection; this.kind = target?.kind ?? 'door'; this.selected = 0; this.draft = null; this.fresh = false; this.pendingMaterial = false; this.openingDefined = true; this.message = ''; this.save = save;
    this.render();
    mount?.({ element: this.dialog, dirty: this.hasDraft.bind(this), discard: this.close.bind(this), busy: this.isBusy.bind(this) });
    if (mount) this.dialog.show(); else this.dialog.showModal();
    return new Promise(this.capture.bind(this));
  }

  /** 新規入力、既存プリセットの仮編集、一覧の差分を調べる。@param なし @returns 未確定の編集があるか */
  private hasDraft(): boolean {
    return !!this.save && (this.hasPresetDraft() || JSON.stringify(this.collection) !== JSON.stringify(this.committed));
  }
  /** 個別編集で入力に差分があるか調べる。@param なし @returns 個別の変更があるか */
  private hasPresetDraft(): boolean {
    return this.fresh || this.pendingMaterial || !!this.draft && JSON.stringify(this.draft) !== JSON.stringify(this.list()[this.selected]);
  }
  /** 作品への書き込み中か返す。@param なし @returns 処理中か */
  private isBusy(): boolean { return this.busy; }
  /** 画面を閉じたときの通知を保持する。@param resolve 完了通知 @returns なし */
  private capture(resolve: () => void): void { this.finish = resolve; }

  /** 表示中の種類の一覧を得る。@param collection 判定する一覧。省略時は編集中の一覧 @returns プリセット一覧 */
  private list(collection = this.collection): Preset[] { return this.kind === 'door' ? collection.doors : collection.windows; }
  /** 共通のボタンを作る。@param label 表示名 @param action クリック時処理 @param disabled 無効か @returns ボタン */
  private button(label: string, action: () => void, disabled = false): ReturnType<typeof themedButton> {
    const button = themedButton(label, action); button.disabled = disabled || this.busy; return button;
  }
  /** ユーザー操作の例外を画面へ表示する。@param action 操作 @returns なし */
  private run(action: () => void): void {
    try { action(); this.message = ''; } catch (error) { this.message = error instanceof Error ? error.message : '操作できません。'; }
    this.render();
  }
  /** 編集画面全体を再描画する。@param なし @returns なし */
  private render(): void {
    const heading = document.createElement('h2'); heading.textContent = '建具設定';
    const tabs = document.createElement('div'); tabs.className = 'fixture-preset-tabs'; tabs.setAttribute('role', 'tablist');
    for (const [kind, label] of [['door', '戸'], ['window', '窓']] as const) {
      const tab = this.button(label, this.switchKind.bind(this, kind), !!this.draft); tabButton(tab, this.kind === kind); tabs.append(tab);
      tab.insertAdjacentHTML('afterbegin', kind === 'door' ? doorIcon : windowIcon); tab.querySelector('svg')?.setAttribute('aria-hidden', 'true');
    }
    const layout = document.createElement('div'); layout.className = 'fixture-preset-layout';
    const list = document.createElement('div'); list.className = 'fixture-preset-list'; list.setAttribute('aria-label', 'プリセット一覧');
    this.list().forEach(/** 一覧の一行を作る。@param item プリセット @param index 表示位置 @returns なし */ (item, index) => {
      const row = document.createElement('div'); row.className = 'fixture-preset-row';
      const select = fixturePresetButton(item, index === this.selected && !this.fresh, this.select.bind(this, index));
      select.disabled = !!this.draft || this.busy;
      row.append(select);
      if (this.save && index > 0) {
        const up = this.button('↑', this.reorder.bind(this, item.id, -1), !!this.draft || index === 1); labelButton(up, `${item.name}を上へ`);
        const down = this.button('↓', this.reorder.bind(this, item.id, 1), !!this.draft || index === this.list().length - 1); labelButton(down, `${item.name}を下へ`);
        const remove = this.button('×', this.remove.bind(this, item.id), !!this.draft); labelButton(remove, `${item.name}を削除`); row.append(up, down, remove);
      }
      list.append(row);
    });
    const group = document.createElement('div'); group.className = 'panel-list-group'; group.append(list);
    if (this.save) {
      const add = themedButton('追加する', this.add.bind(this));
      add.disabled = !!this.draft || this.busy || this.list(this.committed).length >= PRESET_LIMIT;
      group.append(add);
    }
    const detail = document.createElement('section'); detail.className = 'fixture-preset-detail';
    const current = this.draft ?? this.list()[this.selected];
    if (!this.draft) this.previewCeiling = this.initialCeiling;
    const actual = this.dimensions(current.configuration);
    const preview = fixturePreview(this.kind, actual, { wallOnly: !!this.draft && !this.openingDefined, ceiling: this.previewCeiling });
    if (this.draft && this.openingDefined) {
      preview.addEventListener('dragover', this.dragOver.bind(this)); preview.addEventListener('dragleave', this.dragLeave.bind(this)); preview.addEventListener('drop', this.dropMaterial.bind(this));
      preview.addEventListener('pointermove', this.moveHandle.bind(this)); preview.addEventListener('pointerup', this.endHandle.bind(this)); preview.addEventListener('pointercancel', this.cancelHandle.bind(this));
      this.addHandles(preview, actual);
    }
    if (this.draft) {
      const ceiling = this.numberField('設置先天井高（cm）', this.previewCeiling, /** 試算する天井高を変更する。@param value 高さ @returns なし */ value => this.run(/** 数値を検証する。@param なし @returns なし */ () => { this.previewCeiling = ceilingHeight(value); }));
      ceiling.min = MIN_CEILING_CM; ceiling.max = MAX_CEILING_CM;
      detail.append(ceiling,preview);
      if (this.openingDefined) {
        const note = document.createElement('p'), excess = actual.sillHeightCm + actual.openingHeightCm - this.previewCeiling;
        const layers = actual.treatment === 'materials' ? actual.segments.map(/** 素材の実寸を表示する。@param segment 素材 @returns 表示寸法 */ segment => MATERIALS[segment.materialId].name+' '+segment.heightCm+'cm').join('／') : '';
        note.textContent = `床 0cm・天井 ${this.previewCeiling}cm・開口下端 ${actual.sillHeightCm}cm・高さ ${actual.openingHeightCm}cm ${layers}` + (excess > 0 ? `（天井を${excess}cm超過）` : '');
        detail.append(note);
      }
      const name = new WaInput(); name.label = 'プリセット名'; name.value = presetDisplayName(current); name.disabled = this.busy;
      name.addEventListener('input', this.nameChanged.bind(this)); detail.append(name);
      if (!this.openingDefined) detail.append(this.button('開口部を設ける', this.defineOpening.bind(this)));
      else this.renderControls(detail, this.draft.configuration);
    } else {
      const rows: [string, string][] = [['名称', presetDisplayName(current)], ['天井高に合わせる', actual.fitToCeiling === false ? 'OFF' : 'ON']];
      if (this.kind === 'window') rows.push(['開口下端', actual.sillHeightCm + ' cm']);
      rows.push(['開口高さ', actual.openingHeightCm + ' cm'], ['素材', actual.treatment === 'opening' ? '開口部のまま' :
        actual.segments.map(/** 素材と寸法を示す。@param segment 素材 @returns 表示値 */ segment => MATERIALS[segment.materialId].name + ' ' + segment.heightCm + ' cm').join('／')]);
      detail.append(presetSummary(rows), preview);
      if (this.save) detail.append(this.button('編集', this.edit.bind(this), this.selected === 0));
    }
    layout.append(group, detail);
    const status = document.createElement('p'); status.setAttribute('role', 'status'); status.textContent = this.message;
    const footer = document.createElement('div'); footer.className = 'dialog-actions';
    this.actions = undefined;
    if (this.embedded && this.save) {
      const draft = !!this.draft;
      this.actions = new PanelActions(draft ? this.commitDraft.bind(this) : this.commitAll.bind(this), draft ? this.cancelDraft.bind(this) : this.resetCollection.bind(this));
      footer.append(this.actions.element);
      this.syncActions();
    } else if (!this.save && !this.embedded) footer.append(this.button('閉じる', this.close.bind(this)));
    else if (this.save) {
      const apply = this.draft ? this.commitDraft : this.commitAll;
      const primary = themedButton('確定', apply.bind(this), true);
      primary.disabled = this.busy;
      footer.append(this.button('キャンセル', this.draft ? this.cancelDraft.bind(this) : this.close.bind(this)), primary);
    }
    layout.inert = this.busy;
    footer.inert = this.busy;
    this.dialog.replaceChildren(heading, tabs, layout, status, footer);
  }
  /** 建具種類を切り替える。@param kind 切り替え先 @returns なし */
  private switchKind(kind: FixtureKind): void { this.kind = kind; this.selected = 0; this.message = ''; this.render(); void this.focusSelection('.fixture-preset-tabs [data-tab-selected=true]'); }
  /** 一覧の選択を変更する。@param index 選択位置 @returns なし */
  private select(index: number): void { this.selected = index; this.message = ''; this.render(); void this.focusSelection('.fixture-preset-name[aria-pressed=true]'); }
  /** 再描画した選択ボタンの準備が整ったらキーボードフォーカスを戻す。@param selector 選択中ボタンのセレクター @returns フォーカス更新完了 */
  private async focusSelection(selector: string): Promise<void> {
    const button = this.dialog.querySelector<ReturnType<typeof themedButton>>(selector);
    await focusRendered(button);
  }

  /** 新しい空の編集対象を作る。@param なし @returns なし */
  private add(): void {
    this.fresh = true; this.openingDefined = false; this.draft = { id: crypto.randomUUID(), name: '', configuration: { fitToCeiling: true, sillHeightCm: this.kind === 'door' ? 0 : 80, openingHeightCm: this.kind === 'door' ? 180 : 60, treatment: 'opening' } }; this.message = ''; this.render();
  }
  /** 選択中の追加プリセットの編集を始める。@param なし @returns なし */
  private edit(): void { if (this.selected === 0) return; this.fresh = false; this.openingDefined = true; this.draft = structuredClone(this.list()[this.selected]); this.render(); }
  /** 新規プリセットに初期寸法の開口部を設ける。@param なし @returns なし */
  private defineOpening(): void { this.openingDefined = true; this.message = ''; this.render(); }
  /** 入力中の名前を保持する。@param event 入力イベント @returns なし */
  private nameChanged(event: Event): void {
    if (this.draft) this.draft.name = (event.currentTarget as WaInput).value ?? '';
    this.syncActions();
  }
  /** 開口と素材の編集コントロールを作る。@param parent 表示先 @param config 編集中の設定 @returns なし */
  private renderControls(parent: HTMLElement, config: Configuration): void {
    const dimensions = document.createElement('div'); dimensions.className = 'fixture-preset-dimensions';
    const fit = themedSwitch('天井高に合わせる', config.fitToCeiling !== false);
    fit.className = 'fixture-ceiling-toggle';
    fit.addEventListener('change', /** 追従を切り替える。@param なし @returns なし */ () => this.run(/** 基準寸法を確認する。@param なし @returns なし */ () => {
      const next = {...config, fitToCeiling:fit.checked}; validateConfiguration(this.kind,next); this.draft!.configuration = next;
    }));
    const caption = document.createElement('span');
    caption.textContent = config.fitToCeiling === false ? '実寸' : '基準天井高220cmでの寸法';
    dimensions.append(caption);
    parent.append(fit);
    if (this.kind === 'window') dimensions.append(this.numberField('開口下端（cm）', config.sillHeightCm, this.resize.bind(this, 'sill')));
    dimensions.append(this.numberField('開口高さ（cm）', config.openingHeightCm, this.resize.bind(this, 'height'))); parent.append(dimensions);
    const treatment = document.createElement('select'); treatment.setAttribute('aria-label', '開口部の処理');
    for (const [value, label] of [['opening', '開口部のまま'], ['materials', '素材を決める']] as const) { const option = document.createElement('option'); option.value = value; option.textContent = label; treatment.append(option); }
    treatment.value = this.pendingMaterial ? 'materials' : config.treatment; treatment.addEventListener('change', this.treatmentChanged.bind(this)); parent.append(treatment); mountDropdown(treatment, '開口部の処理');
    if (config.treatment !== 'materials') { if (this.pendingMaterial) this.appendMaterials(parent); return; }
    const list = document.createElement('div'); list.className = 'fixture-preset-segments';
    for (const [index, segment] of config.segments.entries()) {
      const row = document.createElement('div'); row.textContent = `${MATERIALS[segment.materialId].name} ${segment.heightCm}cm`;
      const up = this.button('↑', this.moveMaterial.bind(this, index, index - 1), index === 0); labelButton(up, `${MATERIALS[segment.materialId].name}を上へ`);
      const down = this.button('↓', this.moveMaterial.bind(this, index, index + 1), index === config.segments.length - 1); labelButton(down, `${MATERIALS[segment.materialId].name}を下へ`);
      const remove = this.button('×', this.removeMaterial.bind(this, index)); labelButton(remove, `${MATERIALS[segment.materialId].name}を削除`); row.append(up, down, remove);
      if (index < config.segments.length - 1) row.append(this.numberField('上の素材の高さ（cm）', segment.heightCm, this.boundary.bind(this, index)));
      list.append(row);
    }
    parent.append(list); this.appendMaterials(parent);
  }
  /** 数値の変更欄を作る。@param label 項目名 @param value 現在値 @param change 変更処理 @returns ラベル */
  private numberField(label: string, value: number, change: (value: number) => void): WaNumberInput {
    const input = new WaNumberInput(); input.label = label; input.step = 10; input.value = String(value);
    numberStepperIcons(input);
    input.addEventListener('change', /** 数値を変更する。@param なし @returns なし */ () => change(Number(input.value)));
    return input;
  }
  /** 開口寸法を変更する。@param field 変更対象 @param value 新しい寸法 @returns なし */
  private resize(field: 'sill' | 'height', value: number): void { this.run(/** 寸法を設定する。@param なし @returns なし */ () => { const config = this.draft!.configuration; this.draft!.configuration = resizeOpening(this.kind, config, field === 'sill' ? value : config.sillHeightCm, field === 'height' ? value : config.openingHeightCm); }); }
  /** 素材の境界を変更する。@param index 上側の要素 @param value 上側の高さ @returns なし */
  private boundary(index: number, value: number): void { this.run(/** 境界を設定する。@param なし @returns なし */ () => { this.draft!.configuration = resizeBoundary(this.kind, this.draft!.configuration, index, value); }); }
  /** 素材の上下順を変更する。@param from 移動元 @param to 移動先 @returns なし */
  private moveMaterial(from: number, to: number): void { this.run(/** 素材を移動する。@param なし @returns なし */ () => { this.draft!.configuration = moveSegment(this.kind, this.draft!.configuration, from, to); }); }
  /** 素材を外し、最後の素材なら再配置を待つ。@param index 素材の位置 @returns なし */
  private removeMaterial(index: number): void { this.run(/** 素材を削除する。@param なし @returns なし */ () => { this.draft!.configuration = removeSegment(this.kind, this.draft!.configuration, index); this.pendingMaterial = this.draft!.configuration.treatment === 'opening'; }); }
  /** 試算中の設置先での実寸を返す。@param config 基準寸法 @returns プレビュー寸法 */
  private dimensions(config: Configuration): Configuration { return presetDimensions(this.kind, config, this.previewCeiling); }
  /** 正面図に開口・境界・素材位置のドラッグ領域を重ねる。@param svg 正面図 @param config 設定 @returns なし */
  private addHandles(svg: SVGSVGElement, config: Configuration): void {
    const ns = 'http://www.w3.org/2000/svg', top = this.previewCeiling - config.sillHeightCm - config.openingHeightCm;
    /** 操作用の透明な領域を作る。@param type 操作の種類 @param index 素材位置 @param x 横位置 @param y 縦位置 @param width 幅 @param height 高さ @returns なし */
    const handle = (type: 'top' | 'bottom' | 'boundary' | 'segment', index: number, x: number, y: number, width: number, height: number): void => {
      const rect = document.createElementNS(ns, 'rect');
      for (const [key, value] of Object.entries({ x, y, width, height })) rect.setAttribute(key, String(value));
      rect.setAttribute('fill', 'transparent'); rect.setAttribute('data-handle', type); rect.setAttribute('data-index', String(index)); rect.style.cursor = type === 'segment' ? 'grab' : 'ns-resize';
      rect.addEventListener('pointerdown', this.startHandle.bind(this, type, index)); svg.append(rect);
    };
    if (config.treatment === 'materials') {
      let y = top;
      for (const [index, segment] of config.segments.entries()) {
        handle('segment', index, 46, y + 5, 108, Math.max(0, segment.heightCm - 10)); y += segment.heightCm;
        if (index < config.segments.length - 1) handle('boundary', index, 40, y - 4, 120, 8);
      }
    }
    handle('top', 0, 35, top - 4, 130, 8);
    if (this.kind === 'window') handle('bottom', 0, 35, top + config.openingHeightCm - 4, 130, 8);
  }
  /** 画面座標を正面図の縦座標へ変換する。@param svg 正面図 @param clientY ポインターY @returns 正面図上のY */
  private previewY(svg: SVGSVGElement, clientY: number): number {
    const transform = svg.getScreenCTM()!;
    return (clientY - transform.f) / transform.d;
  }
  /** 正面図のドラッグを開始する。@param type 操作種類 @param index 要素の位置 @param event ポインター入力 @returns なし */
  private startHandle(type: 'top' | 'bottom' | 'boundary' | 'segment', index: number, event: PointerEvent): void {
    if (event.button !== 0 || !this.draft) return;
    const svg = (event.currentTarget as SVGElement).ownerSVGElement!;
    this.drag = { type, index, startY: this.previewY(svg, event.clientY), config: structuredClone(this.draft.configuration) };
    svg.setPointerCapture(event.pointerId); event.preventDefault();
  }
  /** ドラッグ中の寸法を10cm刻みで仮適用する。@param event ポインター移動 @returns なし */
  private moveHandle(event: PointerEvent): void {
    if (!this.drag || !this.draft || this.drag.type === 'segment') return;
    const svg = event.currentTarget as SVGSVGElement, delta = Math.round((this.previewY(svg, event.clientY) - this.drag.startY) * (this.drag.config.fitToCeiling === false ? 1 : 220 / this.previewCeiling) / 10) * 10, original = this.drag.config;
    try {
      if (this.drag.type === 'top') this.draft.configuration = resizeOpening(this.kind, original, original.sillHeightCm, original.openingHeightCm - delta);
      else if (this.drag.type === 'bottom') this.draft.configuration = resizeOpening(this.kind, original, original.sillHeightCm - delta, original.openingHeightCm + delta);
      else if (original.treatment === 'materials') this.draft.configuration = resizeBoundary(this.kind, original, this.drag.index, original.segments[this.drag.index].heightCm + delta);
      this.message = '';
    } catch { this.message = '寸法または分割の制約を超えています。'; }
    const actual = this.dimensions(this.draft.configuration), updated = fixturePreview(this.kind, actual, { ceiling: this.previewCeiling }); svg.replaceChildren(...updated.childNodes); this.addHandles(svg, actual);
    const status = this.dialog.querySelector<HTMLElement>('[role=status]'); if (status) status.textContent = this.message;
  }
  /** ドラッグを確定し、素材中央の移動は移動先と入れ替える。@param event ポインター解放 @returns なし */
  private endHandle(event: PointerEvent): void {
    if (!this.drag || !this.draft) return;
    const drag = this.drag, svg = event.currentTarget as SVGSVGElement; this.drag = null;
    if (svg.hasPointerCapture(event.pointerId)) svg.releasePointerCapture(event.pointerId);
    if (drag.type === 'segment' && drag.config.treatment === 'materials') {
      const y = this.previewY(svg, event.clientY), config = this.dimensions(drag.config); if (config.treatment !== 'materials') return; let top = this.previewCeiling - config.sillHeightCm - config.openingHeightCm;
      const target = config.segments.findIndex(/** 移動先を調べる。@param segment 素材 @returns 対象か */ segment => { const inside = y >= top && y <= top + segment.heightCm; top += segment.heightCm; return inside; });
      if (target >= 0 && target !== drag.index) this.draft.configuration = moveSegment(this.kind, drag.config, drag.index, target);
    }
    this.render();
  }
  /** ドラッグ取り消し時に操作前の設定を戻す。@param event ポインター取消 @returns なし */
  private cancelHandle(event: PointerEvent): void {
    if (!this.drag || !this.draft) return; this.draft.configuration = this.drag.config; this.drag = null;
    const svg = event.currentTarget as SVGSVGElement; if (svg.hasPointerCapture(event.pointerId)) svg.releasePointerCapture(event.pointerId); this.render();
  }
  /** 開口処理を変更する。素材方式では次に素材を選択する。@param event 選択イベント @returns なし */
  private treatmentChanged(event: Event): void {
    const value = (event.currentTarget as HTMLSelectElement).value, config = this.draft!.configuration;
    if (value === 'opening') { this.pendingMaterial = false; this.draft!.configuration = { fitToCeiling: config.fitToCeiling ?? true, sillHeightCm: config.sillHeightCm, openingHeightCm: config.openingHeightCm, treatment: 'opening' }; this.render(); return; }
    this.pendingMaterial = true; this.render();
  }
  /** 使用可能な素材一覧を指定先に表示する。@param parent 表示先 @returns なし */
  private appendMaterials(parent: HTMLElement): void {
    const section = document.createElement('div'); section.className = 'fixture-preset-materials'; section.setAttribute('aria-label', '素材一覧');
    for (const [id, item] of Object.entries(MATERIALS)) {
      if (this.kind === 'door' && id === 'komai') continue;
      const button = this.button(item.name, this.addMaterial.bind(this, id as MaterialId)); button.title = item.description; section.append(button);
      button.draggable = true; button.dataset.materialId = id; button.addEventListener('dragstart', this.startMaterialDrag.bind(this)); button.addEventListener('dragend', this.endMaterialDrag.bind(this));
    }
    parent.append(section);
  }
  /** 最初の素材を開口全面に配置する。@param id 素材ID @returns なし */
  private addMaterial(id: MaterialId): void {
    this.run(/** 素材を配置する。@param なし @returns なし */ () => {
      const config = this.draft!.configuration;
      if (config.treatment === 'opening') { this.draft!.configuration = { fitToCeiling: config.fitToCeiling ?? true, sillHeightCm: config.sillHeightCm, openingHeightCm: config.openingHeightCm, treatment: 'materials', segments: [{ materialId: id, heightCm: config.openingHeightCm }] }; this.pendingMaterial = false; }
      else {
        const index = config.segments.length - 1, height = Math.floor(config.segments[index].heightCm / 20) * 10;
        this.draft!.configuration = splitSegment(this.kind, config, index, id, height, false);
      }
    });
  }
  /** 素材IDをドラッグ操作へ載せる。@param event ドラッグ開始 @returns なし */
  private startMaterialDrag(event: DragEvent): void {
    const id = (event.currentTarget as HTMLElement).dataset.materialId;
    if (!event.dataTransfer || !id) return;
    this.draggedMaterial = id as MaterialId; event.dataTransfer.setData('text/plain', id); event.dataTransfer.effectAllowed = 'copy';
  }
  /** ドラッグ終了時にガイドを消す。@param なし @returns なし */
  private endMaterialDrag(): void { this.draggedMaterial = null; this.dialog.querySelector('[data-drop-guide]')?.remove(); }
  /** ドラッグが正面図を離れた際にガイドを消す。@param event ドラッグ入力 @returns なし */
  private dragLeave(event: DragEvent): void { if (!(event.currentTarget as SVGElement).contains(event.relatedTarget as Node | null)) this.dialog.querySelector('[data-drop-guide]')?.remove(); }
  /** 開口全体または分割先にドロップ可能な位置を示す。@param event ドラッグ中 @returns なし */
  private dragOver(event: DragEvent): void {
    event.preventDefault(); if (!this.draft || !this.draggedMaterial) return;
    const svg = event.currentTarget as SVGSVGElement, config = this.dimensions(this.draft.configuration), y = this.previewY(svg, event.clientY), top = this.previewCeiling - config.sillHeightCm - config.openingHeightCm;
    let guideTop = top, guideHeight = config.openingHeightCm, allowed = y >= top && y <= top + config.openingHeightCm;
    if (config.treatment === 'materials' && allowed) {
      let start = top; const index = config.segments.findIndex(/** ポインター直下の素材を探す。@param segment 素材 @returns 位置が含まれるか */ segment => { const found = y >= start && y <= start + segment.heightCm; if (!found) start += segment.heightCm; return found; });
      if (index < 0) allowed = false;
      else {
        const segment = config.segments[index], height = Math.floor(segment.heightCm / 20) * 10, before = y < start + segment.heightCm / 2;
        try { const base = this.draft.configuration; if (base.treatment !== 'materials') return; splitSegment(this.kind, base, index, this.draggedMaterial, Math.floor(base.segments[index].heightCm / 20) * 10, before); guideTop = before ? start : start + segment.heightCm - height; guideHeight = height; }
        catch { allowed = false; }
      }
    }
    svg.querySelector('[data-drop-guide]')?.remove();
    const guide = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); guide.setAttribute('data-drop-guide', ''); guide.setAttribute('x', '40'); guide.setAttribute('y', String(allowed ? guideTop : top)); guide.setAttribute('width', '120'); guide.setAttribute('height', String(allowed ? guideHeight : config.openingHeightCm)); guide.setAttribute('fill', allowed ? '#51af7b66' : '#777777aa'); guide.setAttribute('pointer-events', 'none'); svg.append(guide);
    const status = this.dialog.querySelector<HTMLElement>('[role=status]'); if (status) status.textContent = allowed ? '開口部へドロップできます。' : 'この位置には分割配置できません。';
    if (event.dataTransfer) event.dataTransfer.dropEffect = allowed ? 'copy' : 'none';
  }
  /** ドロップ位置の素材を分け、選択した素材を挿入する。@param event ドロップ入力 @returns なし */
  private dropMaterial(event: DragEvent): void {
    event.preventDefault(); this.dialog.querySelector('[data-drop-guide]')?.remove(); const id = event.dataTransfer?.getData('text/plain');
    if (!id || !Object.hasOwn(MATERIALS, id) || (this.kind === 'door' && id === 'komai') || !this.draft) return;
    const config = this.dimensions(this.draft.configuration);
    const y = this.previewY(event.currentTarget as SVGSVGElement, event.clientY);
    const openingTop = this.previewCeiling - config.sillHeightCm - config.openingHeightCm;
    if (y < openingTop || y > openingTop + config.openingHeightCm) { this.message = '開口部へ素材をドロップしてください。'; this.render(); return; }
    if (config.treatment === 'opening') { this.addMaterial(id as MaterialId); return; }
    let top = this.previewCeiling - config.sillHeightCm - config.openingHeightCm;
    const index = config.segments.findIndex(/** ドロップ位置の要素を探す。@param segment 素材 @returns 位置が含まれるか */ segment => {
      const inside = y >= top && y <= top + segment.heightCm; top += segment.heightCm; return inside;
    });
    if (index < 0) { this.message = '開口部へ素材をドロップしてください。'; this.render(); return; }
    const segment = config.segments[index], before = y < top - segment.heightCm / 2;
    this.run(/** 対象素材を分割する。@param なし @returns なし */ () => { const base = this.draft!.configuration; if (base.treatment !== 'materials') return; this.draft!.configuration = splitSegment(this.kind, base, index, id as MaterialId, Math.floor(base.segments[index].heightCm / 20) * 10, before); });
  }
  /** 未確定のプリセット編集を破棄する。@param なし @returns なし */
  private cancelDraft(): void { this.draft = null; this.fresh = false; this.pendingMaterial = false; this.message = ''; this.render(); }
  /** 個別の追加・変更だけを作品へ確定し、一覧の未確定操作を保つ。@param なし @returns 書き込み完了 */
  private async commitDraft(): Promise<void> {
    const draft = this.draft;
    if (!draft || this.busy) return;
    if (!this.openingDefined) { this.message = '先に開口部を設けてください。'; this.render(); return; }
    if (this.pendingMaterial) { this.message = '開口部に素材を配置してください。'; this.render(); return; }
    try {
      const next = savePreset(this.committed, this.kind, draft);
      const listDraft = this.collection === this.committed ? next : savePreset(this.collection, this.kind, draft);
      if (await this.persist(next)) {
        this.collection = listDraft;
        this.selected = this.list().findIndex(/** 確定した行を選ぶ。@param item プリセット @returns 対象の行か */ item => item.id === draft.id);
        this.draft = null;
        this.fresh = false;
      }
    } catch (error) { this.message = error instanceof Error ? error.message : '保存できません。'; }
    this.render();
  }
  /** 作業中の一覧を並べ替える。@param id 対象ID @param direction 方向 @returns なし */
  private reorder(id: string, direction: -1 | 1): void {
    try { this.collection = movePreset(this.collection, this.kind, id, direction); this.selected = this.list().findIndex(/** 移動したIDを探す。@param item プリセット @returns 一致するか */ item => item.id === id); this.message = ''; }
    catch (error) { this.message = error instanceof Error ? error.message : '並べ替えできません。'; } this.render();
  }
  /** 作業中の一覧から削除する。@param id 対象ID @returns なし */
  private remove(id: string): void {
    try {
      const selectedId = this.list()[this.selected].id; this.collection = deletePreset(this.collection, this.kind, id);
      this.selected = selectedId === id ? 0 : this.list().findIndex(/** 選択を維持する。@param item プリセット @returns 一致するか */ item => item.id === selectedId); this.message = '';
    }
    catch (error) { this.message = error instanceof Error ? error.message : '削除できません。'; } this.render();
  }
  /** 確定・取消を未確定の編集に合わせて更新する。@param なし @returns なし */
  private syncActions(): void { this.actions?.update(this.draft ? this.hasPresetDraft() : this.hasDraft(), this.busy, !!this.draft); }
  /** 確定済みの一覧に戻す。@param なし @returns なし */
  private resetCollection(): void {
    this.collection = this.committed;
    this.selected = 0;
    this.message = '';
    this.render();
  }
  /** 作業中の一覧を作品全体に保存する。@param なし @returns 保存処理 */
  private async commitAll(): Promise<void> {
    if (this.embedded && !this.hasDraft()) return;
    if (await this.persist(this.collection)) {
      if (!this.embedded) { this.close(); return; }
      this.message = '建具設定を反映しました。';
    }
    this.render();
  }
  /** 作業中の一覧を作品全体に保存する。@param next 更新候補 @returns 保存できたか */
  private async persist(next: PresetCollection): Promise<boolean> {
    if (this.busy || !this.save) return false; this.busy = true; this.render();
    try { if (!await this.save(structuredClone(next))) { this.message = '保存できませんでした。'; return false; } this.committed = next; this.message = ''; return true; }
    catch (error) { this.message = error instanceof Error ? error.message : '保存できませんでした。'; return false; }
    finally { this.busy = false; }
  }
  /** Escapeでは編集中の変更だけを破棄する。@param event キャンセルイベント @returns なし */
  private cancel(event: Event): void { event.preventDefault(); if (this.busy) return; if (this.draft) this.cancelDraft(); else this.close(); }
  /** 編集画面を閉じる。@param なし @returns なし */
  private close(): void { if (!this.busy) { this.dialog.close(); this.finish?.(); this.finish = undefined; } }
}
