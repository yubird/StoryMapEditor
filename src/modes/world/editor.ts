import { ExtensionPanels, type MountPanel, type PanelId } from '../../app/extension-panels.ts';
import { groupTools } from '../../components/tool-groups.ts';
import { applyComment, commentPreviewElement, retainCommentOrder, trimScenarioItems } from '../../features/comments/editing.ts';
import { pruneUnusedScenarioItems, type WorkComment } from '../../features/comments/model.ts';
import { commentDialog } from '../../features/comments/dialog.ts';
import { scenarioDialog } from '../../features/comments/scenario-dialog.ts';
import { decorateHeaderTools, decorateToolPalette } from '../../components/tool-icons.ts';
import { selectionLabel } from '../../components/selection-label.ts';
import { terrainPalette } from '../../components/environment-tools.ts';
import { landmarkAt, type WorldLandmark } from '../../features/world/landmarks.ts';
import { drawLandmarks } from '../../features/world/landmark-render.ts';
import { drawRegionPoints } from '../../features/world/region-render.ts';
import { hitRegionPoint, moveRegion, regionAt, type WorldRegion } from '../../features/world/regions.ts';
import { regionThumbnail } from '../../features/world/thumbnail.ts';
import { createDocument } from '../../features/map/document.ts';
import type { MapDocument } from '../../models/map.ts';
import type { PackageStore } from '../../features/persistence/package-store.ts';
import { PaletteEditor, paletteUsageDescription } from '../../features/palette/editor.ts';
import { FixturePresetEditor } from '../../features/fixture-presets/editor.ts';
import type { PresetCollection } from '../../features/fixture-presets/model.ts';
import { defaultPresets } from '../../features/fixture-presets/model.ts';
import { applyPaletteHistory, paletteTargets, type PaletteReferenceChange } from '../../features/palette/history-references.ts';
import { loadPackageFloorplan, packageFloorplanIds } from '../../features/persistence/package-file.ts';
import { defaultPalettes, replacePalette } from '../../features/palette/palette.ts';
import { InputDialog } from '../../components/dialog.ts';
import { PAINTS, type Cell, type CellKey, type Edge, type NameRange, type Paint } from '../../models/map.ts';
import { bounds, key, point, rectangle } from '../../utils/grid.ts';
import { drawDocument, drawRulers, invalidateMapRendering, labelLayout, outline, reuseMapRendering } from '../../features/canvas/render.ts';
import { invalidateMapCell } from '../../features/canvas/map-blocks.ts';
import { BrushLineTool, type LineBrushContext } from '../../features/brush/line-tool.ts';
import { lineFootprint } from '../../features/brush/line.ts';
import { isBrushReplay } from '../../features/brush/replay.ts';
import { enclosedFill, fillBoundary, blankFillBoundary } from '../../features/brush/fill.ts';
import { cell } from '../../utils/grid.ts';
import { WorkHistory, type HistoryDirection, type WorkEdit } from '../../features/history/work-history.ts';
import { History, restore } from '../../features/history/history.ts';
import { applyNameRangeCells, editNameRange, editNameRangeFont, transformNameRange, updateNameRangeCells } from '../../features/labels/editor.ts';
import { drawNameAnchor, rectangularName } from '../../features/labels/resize.ts';
import { CANVAS_METRICS, handleHit } from '../../features/canvas/metrics.ts';
import { VIEW_MARGIN } from '../../features/canvas/viewport.ts';
import { extendWorld, needsWideApproval, worldState, type WorldState } from '../../features/world/editing.ts';
import { WORLD_MAX, type WorldDocument } from '../../features/world/model.ts';
import { encodeNewWork, WorkPackage, type WorkRegionUpdate } from '../../features/persistence/work-package.ts';
import { PreparedWork, type OpenWorkRegion } from '../../features/persistence/prepared-work.ts';
import type { RegionValidationResult } from '../../features/world/region-validation.worker.ts';
import { download } from '../../features/persistence/files.ts';
import { MAP_CELL_METERS, MAP_INITIAL_SIZE, MAP_MAX_SIZE, MAP_MIN_SIZE } from '../region/config.ts';
import { DEFAULT_FONT_SIZE } from '../../features/labels/defaults.ts';
import type { EditorCommand } from '../../models/commands.ts';

type WorldTool = 'comment' | 'region' | 'landmark' | 'select' | 'erase' | 'name' | 'name-brush' | 'measure' | Paint;
type Gesture = { start: Cell; last: Cell; before: WorldState; label?: NameRange; labelMode?: 'move' | 'resize' | 'label'; erase?: boolean; landmark?: WorldLandmark; region?: WorldRegion; comment?: WorkComment; pan?: { x: number; y: number; left: number; top: number } };

/** 基準セルのみのワールド編集と画面を管理する。 */
export class WorldEditor {
  private state: WorldState;
  private root = document.createElement('section');
  private stage: HTMLElement;
  private extent: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dialog = new InputDialog();
  private panels: ExtensionPanels;
  private paletteEditor: PaletteEditor;
  private fixturePresetEditor = new FixturePresetEditor();
  private brush: BrushLineTool;
  private penListener = this.refreshBrush.bind(this);
  private history = new History<WorldState>();
  readonly workHistory?: WorkHistory;
  private tool: WorldTool = 'select';
  private selectedComment: string | null = null;
  private selectedLandmark: string | null = null;
  private selectedRegion: string | null = null;
  private regionSummaries = new Map<string, { name: string; cols: number; rows: number } | null>();
  private regionThumbnails = new Map<string, string>();
  private regionValidation = new Map<string, { status: 'checking' | 'ready' | 'error'; error?: string }>();
  private validationWorker: Worker | null = null;
  private readonly drafts = window.desktop?.workspace ? new PreparedWork(window.desktop.workspace) : undefined;
  private readonly historicalSources = new Map<string, Map<string, PackageStore>>();
  private readonly paletteStageIds = new Map<string, string>();
  private readonly regionDrafts = new Map<string, { fileId?: string; ids: Map<string, string>; sources: Map<string, PackageStore> }>();
  private draftPalettes?: MapDocument['palettes'];
  private draftPresets?: PresetCollection;
  private preparedWork?: PreparedWork;
  private readonly preparedRegions = new Map<string, WorkPackage>();
  private verifiedPlans = new Map<string, string[]>();
  private regionArchive = new Map<string, WorkPackage>();
  private selectedLabel: string | null = null;
  private editingLabel: string | null = null;
  private nameCells = new Set<CellKey>();
  private selectedCell: Cell | null = null;
  private gesture: Gesture | null = null;
  private measurementTool: WorldTool = 'select';
  private measure: { start: Cell; end: Cell } | null = null;
  private scale = 16;
  private frame: number | null = null;
  private closed = false;
  private suspended = false;
  private saving = false;
  private savedSnapshot: string | null = null;
  private suspendedViewport: import('../../models/map.ts').MapViewport | null = null;
  private resize = new ResizeObserver(this.requestRender.bind(this));
  private keyListener = this.keyboard.bind(this);
  private cacheListener = this.requestRender.bind(this);

  /** ワールドのツール・画面・イベントを作成する。@param info 新規設定または復元済み状態 @param onClose 閉じた後の処理 @param withSaveProgress 共通の保存中表示 @param source 作品の保存元 @param onRegion 地域編集へ移る処理 @param onGlobal ファイル操作 @param paletteEditor 共通パレット画面 @param readOnly 閲覧専用で開くか @param hasProjectFile 再読込可能なファイルパスがあるか @param panels 共通の拡張パネル @returns 編集画面 */
  constructor(info: WorldDocument | WorldState, private onClose: () => void, private withSaveProgress: (save: () => Promise<boolean>) => Promise<boolean>, private source?: WorkPackage, private onRegion?: OpenWorkRegion, private onGlobal?: (action: EditorCommand) => void, paletteEditor?: PaletteEditor, private readOnly = false, private hasProjectFile = false, panels?: ExtensionPanels) {
    this.panels = panels ?? new ExtensionPanels(this.toggleStandalonePanel.bind(this));
    this.paletteEditor = paletteEditor ?? new PaletteEditor();
    if (this.drafts && !this.readOnly) this.workHistory = new WorkHistory(!!source, this.drafts.stage.bind(this.drafts, 'history'), undefined, this.pruneHistorySources.bind(this));
    this.state = 'drawing' in info ? structuredClone(info) : worldState(info); this.root.className = readOnly ? 'world-view world-read-only' : 'world-view';
    if (source) { this.savedSnapshot = JSON.stringify(this.state); for (const region of source.regions) this.regionArchive.set(region.id, source); }
    this.root.innerHTML = `<header class="world-header header"></header>
      <div class="world-toolbar"><button type="button" data-world-command="rename" class="world-name"></button><span class="world-modified" aria-label="未保存の編集" hidden>•</span><button type="button" data-world-command="zoom-out" aria-label="縮小">−</button><span class="world-zoom"></span><button type="button" data-world-command="zoom-in" aria-label="拡大">＋</button><button type="button" data-world-command="zoom-fit">全体表示</button></div>
      <main class="world-main"><aside class="world-tools"><div class="section"><h3>操作</h3><button class="tool" data-world-tool="select">選択・編集</button><button class="tool" data-world-tool="erase">消しゴム</button><button class="tool" data-world-tool="measure">計測</button></div>
      ${terrainPalette('world-tool', ['stone', 'road', 'street'])}
      <div class="section"><h3>コメント</h3><button class="tool" data-world-tool="comment">コメントを置く</button></div><div class="section"><h3>地域</h3><button class="tool" data-world-tool="region" data-tooltip-detail="クリックしたセルに地域を作成します。">地域を置く</button></div><div class="section"><h3>目印</h3><button class="tool" data-world-tool="landmark" data-tooltip-detail="関所などの目印を置きます。選択・編集で移動し、名称・補足・色を設定できます。">目印を置く</button></div><div class="section"><h3>名称範囲</h3><button class="tool" data-world-tool="name" data-tooltip-detail="ドラッグで四角形の範囲を作成。選択・編集で移動できます。">名称範囲</button></div></aside>
      <section class="map-area world-map-area"><div class="floating-controls world-brush-controls" hidden><strong class="world-active-tool"></strong><label>ブラシサイズ<input class="brush-size" type="range" aria-label="ブラシサイズ" min="1" max="8" value="1"></label><div class="brush-size-guide" aria-hidden="true"></div><output class="world-brush-size">1セル</output><p class="hint world-brush-info"></p><fieldset class="world-erase-controls" hidden><legend>消去対象</legend><div class="world-erase-targets"></div></fieldset></div>
      <div class="world-stage"><div class="world-extent"><canvas aria-label="ワールド表示キャンバス" tabindex="0"></canvas></div></div><div class="world-region-validation-layer"></div></section>
      <aside class="world-info"><h3>ワールド</h3><p class="world-dimensions"></p><label>北の向き<select aria-label="北の向き"><option value="top">上 ↑</option><option value="right">右 →</option><option value="bottom">下 ↓</option><option value="left">左 ←</option></select></label><h3>選択中</h3><div class="world-pen-actions"></div><p class="world-selection">選択なし</p><div class="world-display-settings"></div><button type="button" data-world-command="settings">名称を編集</button><button type="button" data-world-command="delete">選択した対象を削除</button><p class="hint">地域を配置し、選択して編集できます。</p></aside></main><footer class="world-status" role="status"></footer>`;
    const commands = document.querySelector<HTMLElement>('.shell .header-actions')!.cloneNode(true) as HTMLElement;
    for (const button of commands.querySelectorAll<HTMLButtonElement>('button')) {
      button.removeAttribute('id'); button.removeAttribute('aria-describedby');
      button.dataset.worldCommand = button.dataset.action; delete button.dataset.action;
      if (!button.hidden) button.disabled = false;
    }
    this.root.querySelector('.world-header')!.prepend(commands);
    const nameTool = this.root.querySelector<HTMLButtonElement>('[data-world-tool=name]')!, nameBrush = document.createElement('button'); nameTool.textContent = '四角形で範囲選択'; nameBrush.className = 'tool'; nameBrush.dataset.worldTool = 'name-brush'; nameBrush.textContent = 'ブラシで範囲を追加'; nameTool.after(nameBrush);
    for (const [action, text] of [['name-make', '範囲に名称を設定'], ['name-clear', '範囲選択をクリア']]) { const button = document.createElement('button'); button.type = 'button'; button.className = 'side-action'; button.dataset.worldCommand = action; button.textContent = text; nameTool.parentElement!.append(button); }
    groupTools(this.root.querySelector('.world-tools')!, 'world');
    const nameActions = document.createElement('div'); nameActions.className = 'world-name-actions'; this.root.querySelector('.world-pen-actions')!.after(nameActions);
    for (const [id, title] of [['terrain', '地形'], ['landmark', '目印']]) { const label = document.createElement('label'), input = document.createElement('input'); input.type = 'checkbox'; input.dataset.worldErase = id; input.checked = id === 'terrain'; label.append(input, title); this.root.querySelector('.world-erase-targets')!.append(label); }
    if (!window.desktop) {
      const edit = document.createElement('button'), menu = document.createElement('div'); edit.type = 'button'; edit.dataset.worldCommand = 'edit-menu'; edit.textContent = '編集'; menu.className = 'context world-edit-menu'; menu.hidden = true; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', '編集');
      for (const [edge, title] of [['left', '左に列を追加'], ['right', '右に列を追加'], ['top', '上に行を追加'], ['bottom', '下に行を追加']]) { const button = document.createElement('button'); button.type = 'button'; button.dataset.worldCommand = `add-${edge}`; button.textContent = title; button.setAttribute('role', 'menuitem'); menu.append(button); }
      this.root.querySelector('.world-header')!.append(edit); this.root.append(menu);
    }
    document.querySelector<HTMLElement>('.shell')!.style.display = 'none'; document.body.append(this.root); this.attachPanels(); decorateToolPalette(this.root); decorateHeaderTools(this.root.querySelector('.world-header')!);
    const thumbnail = document.createElement('img'); thumbnail.className = 'world-region-thumbnail'; thumbnail.alt = '地域のサムネイル'; thumbnail.hidden = true; this.root.querySelector('.world-selection')!.after(thumbnail);
    const openRegion = document.createElement('button'); openRegion.type = 'button'; openRegion.dataset.worldCommand = 'open-region'; openRegion.textContent = '地域を編集'; thumbnail.after(openRegion);
    this.stage = this.root.querySelector('.world-stage')!; this.extent = this.root.querySelector('.world-extent')!; this.canvas = this.root.querySelector('canvas')!; this.ctx = this.canvas.getContext('2d')!;
    this.brush = new BrushLineTool(this.canvas, this.brushContext.bind(this), this.brushEligible.bind(this), this.requestRender.bind(this));
    document.addEventListener('pen-brush-change', this.penListener);
    for (const button of this.root.querySelectorAll<HTMLButtonElement>('[data-world-tool]')) if (this.brushEligible(button)) button.dataset.tooltipDetail = '長押しで描き方を選択（フリー・直線など）';
    this.root.addEventListener('click', this.click.bind(this)); this.root.addEventListener('change', this.change.bind(this)); this.root.addEventListener('input', this.input.bind(this));
    this.canvas.addEventListener('pointerdown', this.down.bind(this)); this.canvas.addEventListener('pointermove', this.move.bind(this)); this.canvas.addEventListener('pointerup', this.up.bind(this)); this.canvas.addEventListener('pointercancel', this.cancelGesture.bind(this));
    this.canvas.addEventListener('contextmenu', this.contextMenu.bind(this));
    this.stage.addEventListener('scroll', this.requestRender.bind(this)); this.stage.addEventListener('wheel', this.wheel.bind(this), { passive: false });
    window.addEventListener('keydown', this.keyListener); window.addEventListener('render-cache-ready', this.cacheListener); this.resize.observe(this.stage);
    this.beginRegionValidation(); for (const region of this.state.regions) void this.loadRegionSummary(region.id); if (this.state.viewport) this.scale = this.state.viewport.zoom * 16; this.render(); this.stage.scrollTo(this.state.viewport?.left ?? VIEW_MARGIN, this.state.viewport?.top ?? VIEW_MARGIN); this.update(); this.notify(readOnly ? '閲覧専用モードです。地域・間取りの閲覧、移動、計測ができます。' : '地形・名称範囲・目印を編集できます。');
  }

  /** 編集画面のボタン操作を処理する。@param event クリック @returns 完了 */
  private async click(event: MouseEvent): Promise<void> {
    if (this.saving) return;
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button'); if (!button || button.disabled || button.closest('.extension-panel, .extension-panel-rail') || document.querySelector('dialog[open]:modal')) return;
    const editMenu = this.root.querySelector<HTMLElement>('.world-edit-menu');
    if (button.dataset.worldCommand === 'edit-menu' && editMenu) { const rect = button.getBoundingClientRect(); editMenu.hidden = !editMenu.hidden; editMenu.style.left = `${rect.left}px`; editMenu.style.top = `${rect.bottom + 4}px`; return; }
    if (editMenu) editMenu.hidden = true;
    const context = this.root.querySelector<HTMLElement>('.world-context'); if (context) context.hidden = true;
    const tool = button.dataset.worldTool as WorldTool | undefined;
    if (tool === 'comment' && !this.state.scenarioLayers.length) { await this.configureScenario(); if (!this.state.scenarioLayers.length) return; }
    if (tool) { if (tool === 'measure' && this.tool !== 'measure') this.measurementTool = this.tool; this.brush.cancel(); this.cancelGesture(); if (tool !== 'name' && tool !== 'name-brush') { this.editingLabel = null; this.nameCells.clear(); } this.tool = tool; this.selectedComment = null; this.selectedLandmark = null; this.selectedRegion = null; this.selectedLabel = null; this.selectedCell = null; this.measure = null; this.update(); return; }
    await this.command(button.dataset.worldCommand ?? '');
  }

  /** 作品を準備して指定地域へ移る。@param id 地域ID @returns 完了 */
  private async openRegion(id: string): Promise<void> {
    const source = this.source!, onRegion = this.onRegion!;
    const original = this.preparedRegions.get(id);
    const prepared = original && this.preparedWork && this.regionArchive.get(id) === original &&
      (source === original || JSON.stringify(await source.sharedPalettes()) === JSON.stringify(await original.sharedPalettes()))
      ? await this.preparedWork.region(id) : undefined;
    if (this.closed || this.source !== source || !this.state.regions.some(/** 移動先の地域が残っているか調べる。@param region 地域 @returns 対象ならtrue */ (region) => region.id === id)) return;
    const name = this.state.regions.find(/** 地域の編集中の名称を探す。@param region 地域 @returns 対象ならtrue */ (region) => region.id === id)?.name;
    if (prepared && name !== undefined) prepared.document.name = name;
    await onRegion(id, /** 地域用の作品を準備する。@param なし @returns 作品 */ async () => {
      if (this.readOnly) return source;
      this.cancelGesture(); this.brush.cancel();
      if (this.drafts) {
        await this.workHistory?.sync();
        await this.drafts.stage('world', JSON.stringify(this.stateWithViewport()));
        return source.floorplans.has(id) ? source : this.regionArchive.get(id)!;
      }
      return WorkPackage.open(await source.encodeWorld(this.state, new Date().toISOString(), this.regionArchive));
    }, this.state.info.name, this.verifiedPlans.get(id) ?? [], prepared);
  }

  /** 地域または名称範囲の右クリックから操作メニューを開く。@param event 右クリック @returns なし */
  private contextMenu(event: MouseEvent): void {
    event.preventDefault();
    if (this.saving) return; const at = this.at(event), region = hitRegionPoint(this.state.regions, at, this.scale), label = region || this.readOnly ? undefined : this.labelAt(at); if (!region && !label) return;
    this.selectedRegion = region?.id ?? null; this.selectedLandmark = null; this.selectedLabel = label?.id ?? null; this.selectedCell = null; if (region) void this.loadRegionSummary(region.id); this.update();
    let menu = this.root.querySelector<HTMLElement>('.world-context'); if (!menu) { menu = document.createElement('div'); menu.className = 'context world-context'; this.root.append(menu); }
    menu.replaceChildren();
    const items: [string, string][] = this.readOnly ? [['open-region', '地域を閲覧']] : region ? [['settings', '名称を設定'], ['label-font', 'フォントサイズ'], ['open-region', '地域を編集'], ['delete', '削除']] : [['settings', '名称を設定'], ['name-font', 'フォントサイズ'], ['name-edit', '名称範囲を編集'], ['delete', '削除']];
    for (const [action, name] of items) {
      const button = document.createElement('button'); button.type = 'button'; button.dataset.worldCommand = action; button.textContent = name;
      if (action === 'open-region' && region) button.disabled = this.regionValidation.get(region.id)?.status !== 'ready'; menu.append(button);
    }
    menu.hidden = false; menu.style.left = `${Math.max(0, Math.min(event.clientX, window.innerWidth - menu.offsetWidth))}px`; menu.style.top = `${Math.max(0, Math.min(event.clientY, window.innerHeight - menu.offsetHeight))}px`;
  }

  /** UIやネイティブメニューから操作を実行する。@param action 操作ID @returns 完了 */
  async command(action: string): Promise<void> {
    if (this.saving || document.querySelector('dialog[open]:modal')) return;
    if (this.readOnly && !['new', 'open', 'open-readonly', 'reload', 'zoom-in', 'zoom-out', 'zoom-fit', 'open-region', 'palette', 'fixture-presets', 'scenario', 'close', 'close-work'].includes(action)) return;
    try {
      if (action === 'reload') { this.onGlobal?.('reload'); return; }
      if (action === 'open' || action === 'open-readonly') { this.onGlobal?.(action); return; }
      if (action === 'new') { await this.close(); if (this.closed) this.onGlobal?.(action); return; }
      if (action === 'export') { await this.exportPNG(); return; }
      if (action === 'open-region' && this.selectedRegion && this.source && this.onRegion && this.regionValidation.get(this.selectedRegion)?.status === 'ready') { await this.openRegion(this.selectedRegion); return; }
      if (action === 'close' || action === 'close-work') { await this.close(); return; }
      if (action.startsWith('zoom-')) { this.zoom(action); return; }
      if (action === 'undo' || action === 'redo') {
        if (this.panels.blocksModelReplacement()) return;
        if (this.workHistory) { this.root.dispatchEvent(new CustomEvent<HistoryDirection>('work-history', { detail: action, bubbles: true })); return; }
        this.applyWorldHistory(action); this.update(); await this.panels.refresh(this.toggleStandalonePanel.bind(this)); return;
      }
      if (action.startsWith('add-')) { await this.extend(action.slice(4) as Edge); return; }
      if (action === 'rename') {
        const values = await this.dialog.open('作品名を変更', [{ id: 'name', label: '作品名', value: this.state.info.name }]);
        if (values?.name.trim()) { const before = structuredClone(this.state); this.state.info.name = this.state.drawing.name = values.name.trim(); this.commit(before); } return;
      }
      if (action === 'scenario') { await this.configureScenario(); return; }
      if (action === 'palette') { await this.showHistoryPalette(); return; }
      if (action === 'fixture-presets') { await this.showFixturePresets(); return; }
      if (action === 'settings') { await this.settings(); return; }
      if (action === 'name-edit' && this.selectedLabel) { this.editingLabel = this.selectedLabel; this.nameCells.clear(); this.selectedLabel = null; this.tool = 'name'; this.update(); return; }
      if (action === 'name-font' && this.selectedLabel) { const label = this.state.drawing.labels.find(/** 対象を探す。@param item 名称範囲 @returns 一致するか */ item => item.id === this.selectedLabel); if (label) { const size = await editNameRangeFont(this.dialog, 'world', label); if (size !== null) { const before = structuredClone(this.state); label.fontSize = size; this.commit(before); } } return; }
      if (action === 'name-finish') { this.selectedLabel = this.editingLabel; this.editingLabel = null; this.nameCells.clear(); this.tool = 'select'; this.update(); return; }
      if (action === 'name-make' && this.nameCells.size) { await this.createLabel([...this.nameCells]); return; }
      if (action === 'name-clear') { this.nameCells.clear(); this.update(); return; }
      if (action === 'label-font') { await this.editDisplayFont(); return; }
      if (action === 'delete') { await this.remove(); return; }
      if (action === 'save' || action === 'save-as') await this.save(action);
    } catch (error) { this.notify(error instanceof Error ? error.message : '操作を実行できませんでした。'); }
  }

  /** 方位の変更を履歴へ記録する。@param event 入力変更 @returns なし */
  private change(event: Event): void {
    if (this.readOnly) return;
    if (this.saving) { this.update(); return; }
    const control = event.target as HTMLSelectElement;
    if (control.dataset.worldDisplay) { const target = this.displayTarget(); if (!target) return; const before = structuredClone(this.state); if (control.dataset.worldDisplay === 'side') target.labelSide = control.value as Edge; else target.writing = control.value === 'vertical' ? 'vertical' : 'horizontal'; this.commit(before); return; }
    if (event.target !== this.root.querySelector('select')) return;
    const before = structuredClone(this.state); this.state.info.north = this.state.drawing.north = (event.target as HTMLSelectElement).value as Edge; this.commit(before);
  }
  /** ブラシサイズの表示を更新する。@param なし @returns なし */
  private input(): void { const size = this.brushSize(), distance = size * this.state.info.cellKilometers; this.root.querySelector('.world-brush-size')!.textContent = `${size}セル`; this.root.querySelector('.world-brush-info')!.textContent = `${size} × ${size}セル（${distance} km × ${distance} km）`; this.requestRender(); }
  /** ブラシの辺長を取得する。@param なし @returns 基準セル数 */
  private brushSize(): number { return Number(this.root.querySelector<HTMLInputElement>('input[type=range]')!.value); }
  /** 画面位置をワールドのセル座標へ変換する。@param event ポインタ @returns 基準セル位置 */
  private at(event: MouseEvent): Cell { const rect = this.canvas.getBoundingClientRect(); return { x: (event.clientX - rect.left + this.stage.scrollLeft - (CANVAS_METRICS.rulerPx + VIEW_MARGIN)) / this.scale, y: (event.clientY - rect.top + this.stage.scrollTop - (CANVAS_METRICS.rulerPx + VIEW_MARGIN)) / this.scale }; }
  /** セルがワールド内か確認する。@param p 座標 @returns 内側ならtrue */
  private inside(p: Cell): boolean { return p.x >= 0 && p.y >= 0 && p.x < this.state.info.cols && p.y < this.state.info.rows; }
  /** 基準セルの整数座標を返す。@param p 座標 @returns セル */
  private integer(p: Cell): Cell { return { x: Math.floor(p.x), y: Math.floor(p.y) }; }

  /** 描画・選択・計測を開始する。@param event ポインタ @returns なし */
  private down(event: PointerEvent): void {
    if (this.saving || document.querySelector('dialog[open]:modal')) return;
    const context = this.root.querySelector<HTMLElement>('.world-context'); if (context) context.hidden = true;
    const panning = event.button === 1 || event.button === 0 && event.altKey;
    const rect = this.canvas.getBoundingClientRect(); if (!panning && (event.clientX - rect.left < 32 || event.clientY - rect.top < 32)) return;
    const at = this.at(event); if (!panning && (!this.inside(at) || event.button !== 0)) return;
    if (this.readOnly && !panning && !['select', 'measure'].includes(this.tool)) return;
    event.preventDefault(); this.canvas.focus(); if (!isBrushReplay(event)) this.canvas.setPointerCapture(event.pointerId);
    if (this.tool === 'comment' && !panning) { void this.editWorldComment(undefined, this.integer(at)); return; }
    if (this.tool === 'region' && !panning) { void this.addRegion(this.integer(at)); return; }
    if (this.tool === 'landmark' && !panning) { void this.addLandmark(this.integer(at)); return; }
    const before = structuredClone(this.state), start = this.integer(at); this.gesture = { start, last: start, before };
    if (panning) { this.gesture.pan = { x: event.clientX, y: event.clientY, left: this.stage.scrollLeft, top: this.stage.scrollTop }; this.canvas.style.cursor = 'grabbing'; return; }
    const doc = this.state.drawing;
    if (this.tool === 'name' || this.tool === 'name-brush') {
      if (this.editingLabel) { const label = doc.labels.find(/** 編集対象を探す。@param item 名称範囲 @returns 一致するか */ item => item.id === this.editingLabel); if (label) this.nameCells = new Set(label.cells); }
      this.gesture.erase = event.shiftKey; if (this.tool === 'name-brush') this.paint(start, start, this.brushSize()); this.update(); return;
    }
    if (this.tool === 'select') {
      const selected = doc.labels.find(/** 選択中の範囲を探す。@param item 名称範囲 @returns 一致するか */ item => item.id === this.selectedLabel);
      if (!this.readOnly && selected && rectangularName(selected.cells) && !event.metaKey && !event.ctrlKey) { const b = bounds(selected.cells); if (handleHit((at.x - b.x - b.width) * this.scale, (at.y - b.y - b.height) * this.scale)) { this.gesture.label = structuredClone(selected); this.gesture.labelMode = 'resize'; this.update(); return; } }
      this.selectedLandmark = null; this.selectedRegion = null; this.selectedLabel = null; this.selectedCell = null;
      const region = hitRegionPoint(this.state.regions, at, this.scale);
      const comment = region ? undefined : this.state.commentData.comments.find(/** セル上のワールドコメントを探す。@param item コメント @returns 一致するか */ item => item.commentTarget === 'world' && item.position.X === start.x && item.position.Y === start.y);
      this.selectedComment = comment?.commentId ?? null;
      const landmark = landmarkAt(this.state.landmarks, start);
      const label = this.labelAt(at);
      if (region) { this.selectedRegion = region.id; if (!this.readOnly) this.gesture.region = structuredClone(region); void this.loadRegionSummary(region.id); }
      else if (comment) { if (!this.readOnly) this.gesture.comment = structuredClone(comment); }
      else if (landmark) { this.selectedLandmark = landmark.id; if (!this.readOnly) this.gesture.landmark = structuredClone(landmark); }
      else if (label) { this.selectedLabel = label.id; if (!this.readOnly) { this.gesture.label = structuredClone(label); this.gesture.labelMode = event.metaKey || event.ctrlKey ? 'label' : 'move'; } }
      else this.selectedCell = start;
    } else if (this.tool === 'measure') this.measure = { start: { x: start.x + .5, y: start.y + .5 }, end: { x: start.x + .5, y: start.y + .5 } };
    else this.paint(start, start, this.brushSize());
    this.update();
  }

  /** 名称または範囲に当たる名称範囲を探す。@param at ワールド座標 @returns 対象、なければundefined */
  private labelAt(at: Cell): NameRange | undefined {
    const doc = this.state.drawing;
    return [...doc.labels].reverse().find(/** 描画された文字または範囲との一致を調べる。@param item 名称範囲 @returns 一致するか */ item => {
      const layout = labelLayout(this.ctx, item.name, item.label, item.fontSize, bounds(item.cells), doc, this.scale, 0, 0, item.writing);
      return !!layout && Math.abs(at.x * this.scale - layout.x) <= layout.width / 2 && Math.abs(at.y * this.scale - layout.y) <= layout.height / 2 || item.cells.includes(key(Math.floor(at.x), Math.floor(at.y)));
    });
  }

  /** ドラッグと仮線を更新する。@param event ポインタ @returns なし */
  private move(event: PointerEvent): void {
    const at = this.at(event), doc = this.state.drawing, g = this.gesture;
    if (g?.pan) { this.stage.scrollLeft = g.pan.left - event.clientX + g.pan.x; this.stage.scrollTop = g.pan.top - event.clientY + g.pan.y; return; }
    this.canvas.style.cursor = event.altKey ? 'grab' : '';
    if (g && this.inside(at)) {
      const end = this.integer(at);
      if (g.comment) {
        const x = g.comment.position.X + end.x - g.start.x, y = g.comment.position.Y + end.y - g.start.y;
        const item = this.state.commentData.comments.find(/** 移動するコメントを探す。@param comment コメント @returns 一致するか */ comment => comment.commentId === g.comment!.commentId);
        if (item && this.inside({ x, y })) item.position = point(x, y, 1);
      } else if (g.region) {
        moveRegion(this.state.regions, g.region.id, { x: g.region.position.X + end.x - g.start.x, y: g.region.position.Y + end.y - g.start.y }, doc.cols, doc.rows);
      } else if (g.landmark) {
        const x = g.landmark.position.X + end.x - g.start.x, y = g.landmark.position.Y + end.y - g.start.y;
        if (this.inside({ x, y }) && !landmarkAt(this.state.landmarks, { x, y }, g.landmark.id)) {
          const item = this.state.landmarks.find(/** 移動する目印を探す。@param marker 目印 @returns 一致するか */ marker => marker.id === g.landmark!.id)!; item.position = point(x, y, 1);
        }
      } else if (g.label) {
        try { const moved = transformNameRange(g.label, g.labelMode ?? 'move', end, g.start, doc, 'world'); const index = doc.labels.findIndex(/** 移動対象を探す。@param item 名称範囲 @returns 一致するか */ item => item.id === moved.id); doc.labels[index] = moved; } catch { /* 範囲外の候補は適用しない。 */ }
      } else if (this.tool === 'measure' && this.measure) { this.measure.end = { x: end.x + .5, y: end.y + .5 }; const label = this.measurementLabel(); this.root.querySelector('.world-selection')!.textContent = label; this.notify(`距離：${label}`); }
      else if (Object.hasOwn(PAINTS, this.tool) || this.tool === 'erase' || this.tool === 'name-brush') this.paint(g.last, end, this.brushSize());
      g.last = end;
    }
    this.requestRender();
  }

  /** 一連の編集を確定する。@param event ポインタ @returns 完了 */
  private async up(event: PointerEvent): Promise<void> {
    const g = this.gesture; if (!g) return; this.gesture = null;
    if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
    if (g.pan) { this.canvas.style.cursor = ''; return; } if (this.readOnly) return;
    if (this.tool === 'name') updateNameRangeCells(this.nameCells, rectangle(g.start, g.last), !!g.erase);
    if ((this.tool === 'name' || this.tool === 'name-brush') && this.editingLabel) {
      const target = this.state.drawing.labels.find(/** 編集対象を探す。@param item 名称範囲 @returns 一致するか */ item => item.id === this.editingLabel);
      if (target && applyNameRangeCells(target, this.nameCells, 1, 'world')) { this.nameCells.clear(); this.commit(g.before); } else { this.nameCells.clear(); this.notify('名称範囲をすべて消去することはできません。'); this.update(); } return;
    }
    if (this.tool === 'name') { this.update(); return; }
    if (this.tool === 'name-brush') { this.update(); return; }
    this.commit(g.before);
  }
  /** 編集前の状態へ戻してドラッグを取り消す。@param なし @returns なし */
  private cancelGesture(): void { if (this.gesture) { this.state = this.gesture.before; this.gesture = null; } this.canvas.style.cursor = ''; this.requestRender(); }

  /** 連続ブラシで塗りまたは対象別の消去を行う。@param start 前回セル @param end 今回セル @param size ブラシの辺長 @returns なし */
  private paint(start: Cell, end: Cell, size: number): void {
    const doc = this.state.drawing;
    this.paintCells(lineFootprint(start, end, size, doc.cols, doc.rows));
  }

  /** ブラシの確定セルを塗りまたは消去へ反映する。@param cells 対象セル @returns なし */
  private paintCells(cells: Iterable<CellKey>): void {
    const doc = this.state.drawing, erased = new Set<string>();
    for (const input of this.root.querySelectorAll<HTMLInputElement>('[data-world-erase]:checked')) erased.add(input.dataset.worldErase!);
    for (const at of cells) {
      const { x, y } = cell(at); if (!this.inside({ x, y })) continue;
      if (this.tool === 'name-brush') updateNameRangeCells(this.nameCells, [at], !!this.gesture?.erase);
      else if (this.tool !== 'erase') doc.paint[at] = this.tool as Paint;
      else {
        const current = doc.paint[at]; if (current && erased.has('terrain')) delete doc.paint[at];
        if (erased.has('landmark')) this.state.landmarks = this.state.landmarks.filter(/** ブラシに含まれる目印を除く。@param item 目印 @returns 残すか */ item => item.position.X !== x || item.position.Y !== y);
      }
      invalidateMapCell(doc, at);
    }
  }

  /** 長押しで描き方を選べるボタンか判定する。@param button ツール @returns 対象ならtrue */
  private brushEligible(button: HTMLButtonElement): boolean { const tool = button.dataset.worldTool; return this.root.contains(button) && !!tool && (Object.hasOwn(PAINTS, tool) || tool === 'erase' || tool === 'name-brush'); }

  /** 共通ブラシへ現在の寸法・表示座標・適用処理を渡す。@param なし @returns 操作情報、対象外ならnull */
  private brushContext(): LineBrushContext | null {
    if (this.closed || document.querySelector('dialog[open]:not(.embedded-panel)') || !(Object.hasOwn(PAINTS, this.tool) || this.tool === 'erase' || this.tool === 'name-brush')) return null;
    const drawing = this.state.drawing, paint = Object.hasOwn(PAINTS, this.tool) || this.tool === 'name-brush';
    return { key: `world:${this.tool}`, label: this.root.querySelector<HTMLElement>('.world-active-tool')!, size: this.brushSize(), cols: drawing.cols, rows: drawing.rows, step: this.scale, ox: CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.stage.scrollLeft, oy: CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.stage.scrollTop, color: this.tool === 'name-brush' ? '#479663' : paint ? PAINTS[this.tool as Paint].color : '#cf4e4e', aligned: false, apply: paint ? this.applyPen.bind(this) : undefined, fill: paint ? this.fillBrush.bind(this) : undefined };
  }

  /** 共通ペンが確定した範囲を一度の履歴へ反映する。@param cells 塗るセル @returns なし */
  private applyPen(cells: CellKey[]): void { const before = structuredClone(this.state); if (this.tool === 'name-brush' && this.editingLabel) { const item = this.state.drawing.labels.find(/** 編集対象を探す。@param label 名称範囲 @returns 一致するか */ label => label.id === this.editingLabel); if (item) this.nameCells = new Set(item.cells); } this.paintCells(cells); if (this.tool === 'name-brush') { this.commitNameBrush(before); return; } this.commit(before); }
  /** ブラシによる既存範囲の変更を確定する。@param before 操作前 @returns なし */
  private commitNameBrush(before: WorldState): void { if (!this.editingLabel) { this.update(); return; } const item = this.state.drawing.labels.find(/** 編集対象を探す。@param label 名称範囲 @returns 一致するか */ label => label.id === this.editingLabel); if (item && applyNameRangeCells(item, this.nameCells, 1, 'world')) { this.nameCells.clear(); this.commit(before); } else { this.nameCells.clear(); this.notify('名称範囲をすべて消去することはできません。'); this.update(); } }

  /** 共通の閉塞判定で内側を塗りつぶす。@param at 内側の基準セル @returns なし */
  private fillBrush(at: Cell): void {
    const doc = this.state.drawing, occupied = new Set<CellKey>(); for (const label of doc.labels) for (const value of label.cells) occupied.add(value);
    const edited = this.editingLabel ? doc.labels.find(/** 編集中の範囲を探す。@param label 名称範囲 @returns 一致するか */ label => label.id === this.editingLabel) : undefined;
    const boundary = this.tool === 'name-brush' ? fillBoundary(this.tool, doc, edited ? new Set(edited.cells) : this.nameCells) : doc.paint[key(at.x, at.y)] ? fillBoundary(this.tool, doc) : blankFillBoundary(doc, occupied);
    const cells = enclosedFill(at, doc.cols, doc.rows, boundary);
    if (!cells) { this.notify('ブラシや名称範囲で閉じた範囲の内側をクリックしてください。'); return; }
    if (cells.length) this.applyPen(cells);
  }

  /** 共通ペンの状態変化を操作欄へ反映する。@param なし @returns なし */
  private refreshBrush(): void { if (!this.closed) this.update(); }

  /** 選択したセルから名称範囲を作成する。@param cells 範囲セル @returns 完了 */
  private async createLabel(cells: CellKey[]): Promise<void> {
    const label = await editNameRange(this.dialog, 'world', this.state.palette, cells, 1, undefined, '名称範囲'); if (!label) return;
    const before = structuredClone(this.state); this.state.drawing.labels.push(label); this.nameCells.clear(); this.selectedLabel = label.id; this.tool = 'select'; this.commit(before);
  }
  /** クリックしたセルへ目印を作成する。@param at 基準セル @returns 完了 */
  private async addLandmark(at: Cell): Promise<void> {
    const existing = landmarkAt(this.state.landmarks, at);
    if (existing) { this.selectedLandmark = existing.id; this.update(); await this.editLandmark(existing); return; }
    await this.editLandmark({ id: crypto.randomUUID(), name: '', subtitle: '', paletteId: 'standard', position: point(at.x, at.y, 1) }, true);
  }

  /** 名称・補足・ワールド色を入力して目印を確定する。@param item 対象 @param creating 新規か @returns 完了 */
  private async editLandmark(item: WorldLandmark, creating = false): Promise<void> {
    const values = await this.dialog.open(creating ? '目印を置く' : '目印の設定', [
      { id: 'name', label: '名称', value: item.name }, { id: 'subtitle', label: '補足', value: item.subtitle, required: false },
      { id: 'palette', label: '色（ワールド用パレット）', type: 'palette', value: item.paletteId, palette: this.state.palette },
    ]);
    if (!values?.name.trim()) return;
    const before = structuredClone(this.state); item.name = values.name.trim(); item.subtitle = values.subtitle; item.paletteId = values.palette;
    if (creating) this.state.landmarks.push(item); this.selectedLandmark = item.id; this.commit(before);
  }

  /** 色の使用先をワールド内から取得する。@param id 色ID @returns 使用先の名称 */
  private paletteUsages(id: string): string[] {
    const names: string[] = [];
    for (const item of this.state.landmarks) if (item.paletteId === id) names.push(`目印：${item.name}`);
    for (const item of this.state.drawing.labels) if (item.paletteId === id) names.push(`名称範囲：${item.name}`);
    return names;
  }

  /** 使用中の色の削除と置換を確認する。@param names 使用先 @returns 続行するか */
  private async confirmPaletteRemoval(names: string[]): Promise<boolean> {
    return !!await this.dialog.open('使用中の色を削除', [], paletteUsageDescription(names), undefined, '削除');
  }

  /** 履歴で復元したワールドパレットを開く。@param なし @returns 完了 */
  showHistoryPalette(): Promise<void> { return this.openPanel('palette'); }

  /** 履歴遷移中のポインタ入力を止める。@param value 遷移中か @returns なし */
  setHistoryBusy(value: boolean): void { this.root.inert = value; }

  /** 共通パレットを開き、編集の確定時にワールドの参照先へ反映する。@param mount 埋め込み先 @returns 完了 */
  private async editPalette(mount: MountPanel): Promise<void> {
    this.brush.cancel();
    const shared = this.draftPalettes ?? (this.source ? await this.source.sharedPalettes() : defaultPalettes());
    const result = await this.paletteEditor.open(shared, 'world', 40, { entries: this.state.palette, usages: this.paletteUsages.bind(this), confirm: this.confirmPaletteRemoval.bind(this), deletionIssue: this.paletteDeletionIssue.bind(this) }, this.readOnly, mount);
    const entries = result?.world; if (!entries) return;
    const before = structuredClone(this.state), colors = new Map(entries.map(/** 色IDの対応を作る。@param item 色 @returns IDと定義 */ item => [item.id, item])); this.state.palette = entries;
    for (const item of this.state.landmarks) if (!colors.has(item.paletteId)) item.paletteId = entries[0].id;
    for (const item of this.state.drawing.labels) { const color = colors.get(item.paletteId ?? 'standard') ?? entries[0]; item.paletteId = color.id; item.fillColor = color.color; }
    this.commit(before);
  }
  /** 作品のコメント状態を返す。@param なし @returns 独立した状態 */
  commentsState(): { layers: import('../../features/comments/model.ts').ScenarioLayer[]; data: import('../../features/comments/model.ts').CommentData; locked: string[] } { return { layers: structuredClone(this.state.scenarioLayers), data: structuredClone(this.state.commentData), locked: this.state.commentData.comments.filter(/** 未検証の対象を調べる。@param item コメント @returns ロックか */ item => !!item.regionId && this.regionValidation.get(item.regionId)?.status !== 'ready').map(/** IDを取る。@param item コメント @returns ID */ item => item.commentId) }; }
  /** 一覧順を履歴外で更新する。@param data 順番更新後のデータ @returns なし */
  setCommentOrder(data: import('../../features/comments/model.ts').CommentData): void { if (this.saving) return; for (const item of this.state.commentData.scenarioItems) { const next = data.scenarioItems.find(/** 同じ項目を探す。@param entry 項目 @returns 一致か */ entry => entry.id === item.id); if (next) item.order = next.order; } for (const item of this.state.commentData.comments) { const next = data.comments.find(/** 同じコメントを探す。@param entry コメント @returns 一致か */ entry => entry.commentId === item.commentId); if (next) item.order = next.order; } this.update(); }
  /** ワールド上のコメントを選んで表示する。@param comment 対象 @returns なし */
  jumpWorldComment(comment: WorkComment): void { this.tool = 'select'; this.selectedComment = comment.commentId; this.selectedRegion = null; this.selectedLandmark = null; this.selectedLabel = null; this.update(); this.stage.scrollTo(CANVAS_METRICS.rulerPx + VIEW_MARGIN + (comment.position.X + .5) * this.scale - this.stage.clientWidth / 2, CANVAS_METRICS.rulerPx + VIEW_MARGIN + (comment.position.Y + .5) * this.scale - this.stage.clientHeight / 2); }
  /** コメントの地域を検証状態を確認して開く。@param id 地域ID @returns 開けたか */
  async openCommentRegion(id: string): Promise<boolean> { if (!this.source || !this.onRegion || this.regionValidation.get(id)?.status !== 'ready') return false; await this.openRegion(id); return true; }
  /** 編集中のワールドパレットを返す。@param なし @returns 独立した色一覧 */
  worldPalette(): import('../../features/palette/palette.ts').PaletteColor[] { return structuredClone(this.state.palette); }

  /** 編集中以外の地域の色使用箇所を調べる。@param scope パレット区分 @param id 色ID @param regionId 編集中の地域ID @returns 使用箇所 */
  async sharedPaletteUsages(scope: 'map' | 'floorplan', id: string, regionId: string): Promise<string[]> {
    const issue = this.paletteDeletionIssue(); if (issue) throw new Error(issue);
    return this.source ? this.source.paletteUsages(scope, id, regionId) : [];
  }

  /** ワールドの右端へボタン列を取り付ける。@param なし @returns なし */
  private attachPanels(): void {
    this.panels.attach(this.root.querySelector<HTMLElement>('.world-main')!, /** ワールドでは4機能を表示する。@param なし @returns 利用できるか */ () => true);
  }

  /** ワールド単体の右端ボタンからパネルを開閉する。@param id パネル @returns なし */
  private toggleStandalonePanel(id: PanelId): void {
    if (id !== 'comments-list') void this.openPanel(id, true).catch(/** エラーを画面に表示する。@param error エラー @returns なし */ error => this.notify(String(error)));
  }

  /** ワールド側の拡張パネルを開く。@param id パネル @param toggle 同じパネルを閉じるか @returns 表示完了 */
  openPanel(id: Exclude<PanelId, 'comments-list'>, toggle = false): Promise<void> {
    const start = id === 'palette' ? this.editPalette : id === 'fixture-presets' ? this.editFixturePresets : this.editScenario;
    return this.panels.open(id, start.bind(this), toggle);
  }

  /** コメント操作に先立ってシナリオ構成を開く。@param なし @returns 編集完了 */
  private configureScenario(): Promise<void> { return this.openPanel('scenario-settings'); }

  /** シナリオ構成の編集を処理する。@param mount 埋め込み先 @returns 編集完了 */
  private async editScenario(mount: MountPanel): Promise<void> {
    const layers = this.state.scenarioLayers;
    const result = await scenarioDialog(new InputDialog(), layers, this.notify.bind(this), this.state.commentData, mount, this.readOnly); if (!result) return;
    const before = structuredClone(this.state); this.state.scenarioLayers = result; trimScenarioItems(this.state.commentData, result.length);
    this.commit(before);
  }

  /** ワールドコメントの所属と内容を入力する。@param original 編集対象 @param at 新規配置位置 @returns 完了 */
  private async editWorldComment(original?: WorkComment, at?: Cell): Promise<void> {
    const layers = this.state.scenarioLayers, data = this.state.commentData;
    if (!layers.length) { await this.configureScenario(); if (!this.state.scenarioLayers.length) return; return this.editWorldComment(original, at); }
    try {
      const input = await commentDialog(this.dialog, layers, data, original); if (!input) return;
      const before = structuredClone(this.state);
      applyComment(data, input, original ?? { commentTarget: 'world', position: point(at!.x, at!.y, 1) }, original);
      this.commit(before);
    } catch (error) { this.notify(error instanceof Error ? error.message : 'コメントを作成できません。'); }
  }

  /** 選択した対象の設定を変更する。@param なし @returns 完了 */
  private async settings(): Promise<void> {
    const comment = this.state.commentData.comments.find(/** 選択したコメントを探す。@param item コメント @returns 一致するか */ item => item.commentId === this.selectedComment);
    if (comment) { await this.editWorldComment(comment); return; }
    const region = this.state.regions.find(/** 選択地域を探す。@param item 地域 @returns 一致するか */ item => item.id === this.selectedRegion);
    if (region) {
      const name = region.name ?? this.regionSummaries.get(region.id)?.name; if (!name) throw new Error('地域の名称を読み込めません。');
      const values = await this.dialog.open('地域の名称を設定', [{ id: 'name', label: '名称', value: name }]); if (!values?.name.trim()) return;
      const before = structuredClone(this.state); region.name = values.name.trim(); this.commit(before); return;
    }
    const landmark = this.state.landmarks.find(/** 選択中の目印を探す。@param item 目印 @returns 一致するか */ item => item.id === this.selectedLandmark);
    if (landmark) { await this.editLandmark(landmark); return; }
    const label = this.state.drawing.labels.find(/** 選択中の名称を探す。@param item 名称範囲 @returns 対象か */ item => item.id === this.selectedLabel);
    if (label) { const edited = await editNameRange(this.dialog, 'world', this.state.palette, label.cells, 1, label, '名称を編集'); if (edited) { const before = structuredClone(this.state); Object.assign(label, edited); this.commit(before); } return; }
  }
  /** 選択中の地域または目印の表示設定を返す。@param なし @returns 対象、なければundefined */
  private displayTarget(): WorldRegion | WorldLandmark | undefined {
    return this.state.regions.find(/** 地域IDを照合する。@param region 地域 @returns 一致するか */ region => region.id === this.selectedRegion) ?? this.state.landmarks.find(/** 目印IDを照合する。@param item 目印 @returns 一致するか */ item => item.id === this.selectedLandmark);
  }
  /** 名称の文字サイズを変更する。@param なし @returns 完了 */
  private async editDisplayFont(): Promise<void> {
    const target = this.displayTarget(); if (!target) return;
    const values = await this.dialog.open('フォントサイズ', [{ id: 'size', label: 'フォントサイズ（8〜72）', type: 'number', value: String(target.fontSize ?? DEFAULT_FONT_SIZE.map), min: 8, max: 72 }]);
    if (values) { const before = structuredClone(this.state); target.fontSize = Number(values.size); this.commit(before); }
  }
  /** 選択した要素を削除する。@param なし @returns 完了 */
  private async remove(): Promise<void> {
    const before = structuredClone(this.state), doc = this.state.drawing;
    if (this.selectedComment) { this.state.commentData.comments = this.state.commentData.comments.filter(/** 選択したコメントを除く。@param item コメント @returns 残すか */ item => item.commentId !== this.selectedComment); this.selectedComment = null; }
    else if (this.selectedRegion) {
      const id = this.selectedRegion, name = this.regionSummaries.get(id)?.name ?? id;
      if (!await this.dialog.open('地域を削除', [], `「${name}」と配下の間取り・コメントを削除します。保存前なら元に戻せます。`, undefined, '地域を削除')) return;
      this.state.regions = this.state.regions.filter(/** 選択した地域を除く。@param region 地域 @returns 残すか */ region => region.id !== id);
      this.state.commentData.comments = this.state.commentData.comments.filter(/** 対象地域のコメントを除く。@param comment コメント @returns 残すか */ comment => comment.regionId !== id); this.selectedRegion = null;
    } else if (this.selectedLandmark) this.state.landmarks = this.state.landmarks.filter(/** 選択中の目印を除く。@param item 目印 @returns 残すか */ item => item.id !== this.selectedLandmark);
    else if (this.selectedLabel) doc.labels = doc.labels.filter(/** 選択中を除く。@param item 名称範囲 @returns 残すか */ item => item.id !== this.selectedLabel);
    else if (this.selectedCell) { const at = key(this.selectedCell.x, this.selectedCell.y); delete doc.paint[at]; invalidateMapCell(doc, at); }
    if (this.state.commentData.comments.length < before.commentData.comments.length) pruneUnusedScenarioItems(this.state.commentData);
    this.selectedLandmark = null; this.selectedLabel = null; this.selectedCell = null; this.commit(before);
  }
  /** 拡張数と必要な広域承認を入力する。@param edge 拡張辺 @returns 完了 */
  private async extend(edge: Edge): Promise<void> {
    if (!['left', 'right', 'top', 'bottom'].includes(edge)) return;
    this.brush.cancel(); this.cancelGesture(); const remaining = WORLD_MAX - this.state.info[edge === 'left' || edge === 'right' ? 'cols' : 'rows'];
    if (!remaining) { this.notify('上限4096セルに達しています。'); return; }
    const values = await this.dialog.open('空白の行・列を追加', [{ id: 'count', label: '追加数', value: '1', type: 'number', min: 1, max: remaining }]); if (!values) return;
    const count = Number(values.count); let approved = false;
    if (needsWideApproval(this.state, edge, count)) {
      const choice = await this.dialog.open('広域ワールドへの拡張', [{ id: 'approved', label: '負荷の増大を理解し、広域ワールドを許可する', value: 'false', type: 'checkbox' }], '2049セル以上では描画・編集・保存時の負荷が増大する可能性があります。', undefined, '拡張');
      if (choice?.approved !== 'true') return; approved = true;
    }
    this.measure = null; const before = structuredClone(this.state); extendWorld(this.state, edge, count, approved); this.selectedCell = null; this.commit(before);
  }
  /** 操作を戻したワールドを表示する。@param direction 操作方向 @param edit 作品履歴の対象 @returns なし */
  applyWorldHistory(direction: HistoryDirection, edit?: WorkEdit): void {
    this.brush.cancel(); this.measure = null; this.cancelGesture();
    const previous = this.state, approved = previous.info.wideWorldApproved;
    const previousComments = structuredClone(previous.commentData);
    this.state = edit ? restore(previous, edit.delta, direction === 'undo' ? 'before' : 'after') as WorldState
      : direction === 'undo' ? this.history.undo(previous) : this.history.redo(previous);
    retainCommentOrder(previousComments, this.state.commentData); this.state.info.wideWorldApproved ||= approved;
    reuseMapRendering(previous.drawing, this.state.drawing);
    this.selectedComment = null; this.selectedLandmark = null; this.selectedRegion = null; this.selectedLabel = null; this.selectedCell = null;
  }

  /** モードをまたぐ履歴更新後にワールドを描き直す。@param なし @returns なし */
  refreshHistory(): void { this.update(); }

  /** 対象地域へ履歴の適用に必要なモデルを読み込む。@param id 地域ID @returns 開けたか */
  async openHistoryRegion(id: string): Promise<boolean> {
    if (this.regionValidation.get(id)?.status !== 'ready') return false;
    await this.openRegion(id); return true;
  }

  /** 整合性を保ち変更を履歴へ記録する。@param before 編集前 @returns なし */
  private commit(before: WorldState): void {
    if (this.workHistory) {
      const palette = JSON.stringify(before.palette) !== JSON.stringify(this.state.palette);
      this.workHistory.record({ kind: 'world', ...(palette ? { palette: true } : {}) }, before, this.state);
    }
    else this.history.record(before, this.state);
    this.update();
  }
  /** 情報欄とツール、履歴操作を更新する。@param なし @returns なし */
  private update(): void {
    if (this.suspended) return;
    window.dispatchEvent(new Event('work-comments-change'));
    const info = this.state.info, doc = this.state.drawing;
    this.root.querySelector('.world-name')!.textContent = info.name;
    this.root.querySelector<HTMLElement>('.world-modified')!.hidden = !this.workHistory?.unsaved(); document.title = `${info.name}${this.readOnly ? '（閲覧）' : ''} — StoryMapEditor`;
    this.root.querySelector<HTMLButtonElement>('[data-world-command=rename]')!.disabled = this.readOnly;
    this.root.querySelector('.world-dimensions')!.textContent = `${info.cols}列 × ${info.rows}行\n${info.cellKilometers} km / 基準セル\n${info.cols * info.cellKilometers} km × ${info.rows * info.cellKilometers} km`;
    const northSelect = this.root.querySelector<HTMLSelectElement>('select')!; northSelect.value = info.north; northSelect.disabled = this.readOnly;
    for (const button of this.root.querySelectorAll<HTMLButtonElement>('[data-world-tool]')) button.classList.toggle('active', button.dataset.worldTool === this.tool);
    const brush = Object.hasOwn(PAINTS, this.tool) || this.tool === 'erase' || this.tool === 'name-brush';
    this.root.querySelector<HTMLElement>('.world-brush-controls')!.hidden = !brush;
    this.root.querySelector<HTMLElement>('.world-erase-controls')!.hidden = this.tool !== 'erase';
    this.root.querySelector('.world-active-tool')!.textContent = this.root.querySelector(`[data-world-tool="${this.tool}"]`)?.getAttribute('aria-label') ?? ''; this.input();
    const reload = this.root.querySelector<HTMLButtonElement>('[data-world-command=reload]'); if (reload) { reload.hidden = !this.readOnly; reload.disabled = !this.readOnly || !window.desktop || !this.hasProjectFile; }
    this.root.querySelector<HTMLButtonElement>('[data-world-command=undo]')!.disabled = this.readOnly || !(this.workHistory ? this.workHistory.peek('undo') : this.history.canUndo()); this.root.querySelector<HTMLButtonElement>('[data-world-command=redo]')!.disabled = this.readOnly || !(this.workHistory ? this.workHistory.peek('redo') : this.history.canRedo());
    const label = doc.labels.find(/** 選択対象を探す。@param item 名称範囲 @returns 対象か */ item => item.id === this.selectedLabel);
    const material = this.selectedCell ? doc.paint[key(this.selectedCell.x, this.selectedCell.y)] : undefined;
    const landmark = this.state.landmarks.find(/** 選択中の目印を探す。@param item 目印 @returns 一致するか */ item => item.id === this.selectedLandmark);
    this.root.querySelector('.world-selection')!.textContent = landmark ? `${selectionLabel('目印', landmark.name, landmark.subtitle)}\n色：${this.state.palette.find(/** 色名を取得する。@param entry 色 @returns 一致するか */ entry => entry.id === landmark.paletteId)?.name ?? '標準色'}` : label ? selectionLabel('名称範囲', label.name, label.subtitle) : material ? PAINTS[material].name : '選択なし';
    const selectedComment = this.state.commentData.comments.find(/** 選択中のコメントを探す。@param item コメント @returns 一致するか */ item => item.commentId === this.selectedComment);
    if (selectedComment) {
      const path: (string | number)[] = []; let item = this.state.commentData.scenarioItems.find(/** コメントの所属項目を探す。@param entry 項目 @returns 一致するか */ entry => entry.id === selectedComment.scenarioItemId);
      while (item) { path.unshift(item.value); item = this.state.commentData.scenarioItems.find(/** 親項目を探す。@param entry 項目 @returns 一致するか */ entry => entry.id === item?.parentId); }
      const selection = this.root.querySelector<HTMLElement>('.world-selection')!, memo = commentPreviewElement(selectedComment.memo);
      selection.textContent = `コメント：${path.join('/')}`; if (memo) selection.append(memo);
    }
    if (this.editingLabel) this.root.querySelector('.world-selection')!.textContent = '名称範囲を編集中\n四角形・ブラシで追加、Shiftで消去';
    if (this.selectedRegion) { const summary = this.regionSummaries.get(this.selectedRegion), name = this.state.regions.find(/** 選択地域を探す。@param item 地域 @returns 一致するか */ item => item.id === this.selectedRegion)?.name ?? summary?.name; this.root.querySelector('.world-selection')!.textContent = summary ? `地域：${name}\n${summary.cols}列 × ${summary.rows}行\n${summary.cols * MAP_CELL_METERS} m × ${summary.rows * MAP_CELL_METERS} m` : summary === null ? '地域情報を読み込めません' : '地域'; }
    if (this.selectedRegion) { const validation = this.regionValidation.get(this.selectedRegion); if (validation?.status === 'checking') this.root.querySelector('.world-selection')!.textContent += '\n地域を検証中'; else if (validation?.status === 'error') this.root.querySelector('.world-selection')!.textContent += `\n検証失敗：${validation.error}`; }
    const thumbnail = this.root.querySelector<HTMLImageElement>('.world-region-thumbnail')!, thumbnailUrl = this.selectedRegion ? this.regionThumbnails.get(this.selectedRegion) : undefined;
    const openRegion = this.root.querySelector<HTMLButtonElement>('[data-world-command=open-region]')!; openRegion.textContent = this.readOnly ? '地域を閲覧' : '地域を編集'; openRegion.hidden = !this.selectedRegion || !this.onRegion; openRegion.disabled = !this.selectedRegion || this.regionValidation.get(this.selectedRegion)?.status !== 'ready';
    const contextOpen = this.root.querySelector<HTMLButtonElement>('.world-context [data-world-command=open-region]'); if (contextOpen) contextOpen.disabled = !this.selectedRegion || this.regionValidation.get(this.selectedRegion)?.status !== 'ready';
    thumbnail.hidden = !thumbnailUrl; if (thumbnailUrl && thumbnail.src !== thumbnailUrl) thumbnail.src = thumbnailUrl;
    if (this.tool === 'measure') this.root.querySelector('.world-selection')!.textContent = this.measure ? this.measurementLabel() : 'ドラッグでセル数と距離（km）を計測';
    this.root.querySelector<HTMLButtonElement>('[data-world-command=settings]')!.disabled = !this.selectedComment && !this.selectedRegion && !landmark && !label;
    this.root.querySelector('[data-world-command=settings]')!.textContent = landmark ? '設定を編集' : '名称を編集';
    this.root.querySelector<HTMLButtonElement>('[data-world-command=delete]')!.disabled = !this.selectedComment && !this.selectedRegion && !landmark && !label && !material;
    const display = this.root.querySelector<HTMLElement>('.world-display-settings')!, target = this.displayTarget(); display.replaceChildren();
    const nameActions = this.root.querySelector<HTMLElement>('.world-name-actions')!; nameActions.replaceChildren();
    if (label || this.tool === 'name' || this.tool === 'name-brush') {
      for (const [action, text] of this.editingLabel ? [['name-finish', '範囲編集を終了']] : label ? [['name-font', `文字サイズ · ${label.fontSize}`], ['name-edit', '名称範囲を編集']] : []) {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'side-action'; button.dataset.worldCommand = action; button.textContent = text; if (action === 'name-make' && !this.nameCells.size) button.disabled = true; nameActions.append(button);
      }
    }
    if (target) {
      const font = document.createElement('button'); font.type = 'button'; font.dataset.worldCommand = 'label-font'; font.textContent = `文字サイズ · ${target.fontSize ?? DEFAULT_FONT_SIZE.map}`; font.className = 'side-action'; display.append(font);
      for (const [id, title, options, value] of [['side', '表示位置', [['top', '上'], ['bottom', '下'], ['left', '左'], ['right', '右']], target.labelSide ?? 'right'], ['writing', '文字方向', [['horizontal', '横書き'], ['vertical', '縦書き']], target.writing ?? 'horizontal']] as const) {
        const label = document.createElement('label'), select = document.createElement('select'); label.textContent = title; select.dataset.worldDisplay = id; select.setAttribute('aria-label', title);
        for (const [key, text] of options) select.add(new Option(text, key)); select.value = value; label.append(select); display.append(label);
      }
    }
    const actions = this.root.querySelector<HTMLElement>('.world-pen-actions')!; actions.replaceChildren(); this.brush.controls(actions);
    this.syncCommands();
    this.requestRender();
  }
  /** テキスト入力とワールド編集に合わせてOSメニューを更新する。@param なし @returns なし */
  syncCommands(): void {
    if (this.suspended) return;
    const focused = document.activeElement, text = focused instanceof HTMLTextAreaElement || focused instanceof HTMLInputElement && !['range', 'checkbox', 'color'].includes(focused.type);
    window.desktop?.setCommandState({ created: true, worldActive: true, undo: text || !!(this.workHistory ? this.workHistory.peek('undo') : this.history.canUndo()), redo: text || !!(this.workHistory ? this.workHistory.peek('redo') : this.history.canRedo()), rename: true, selectAll: text, copy: text, paste: text, textEditing: text, cut: text, mapName: this.state.info.name, busy: this.saving });
  }
  /** 案内を画面に表示する。@param text 案内文 @returns なし */
  notify(text: string): void { this.root.querySelector('.world-status')!.textContent = text; }
  /** 地域・間取りを検証中か判定する。@param なし @returns 検証中ならtrue */
  validatingRegions(): boolean { return this.validationWorker !== null; }
  /** 地域検証の状態からパレット削除の可否を調べる。@param なし @returns 削除不可の理由、可能ならnull */
  private paletteDeletionIssue(): string | null {
    for (const state of this.regionValidation.values()) if (state.status === 'checking') return '地域を検証中のため、パレットの色は削除できません。';
    for (const [id, state] of this.regionValidation) if (state.status === 'error') return `検証に失敗した地域があります。修復後に削除してください。\n${this.regionSummaries.get(id)?.name ?? id}\n${state.error ?? ''}`;
    return null;
  }
  /** 保存元の地域をWorkerで順次検証する。@param なし @returns なし */
  private beginRegionValidation(): void {
    if (!this.source || !this.state.regions.length) return;
    for (const region of this.state.regions) this.regionValidation.set(region.id, { status: 'checking' });
    const source = this.source;
    const bridge = window.desktop?.workspace;
    const prepared = bridge ? new PreparedWork(bridge) : undefined;
    this.preparedWork = prepared;
    const worker = new Worker(new URL('../../features/world/region-validation.worker.ts', import.meta.url), { type: 'module' });
    this.validationWorker = worker;
    const failed = new Set<string>();
    worker.addEventListener('message', /** 検証結果を作業領域に確定してから入場を許可する。@param event 検証結果 @returns 完了 */ async (event: MessageEvent<RegionValidationResult>) => {
      if (this.closed || this.validationWorker !== worker) return;
      const result = event.data;
      if (result.status === 'floorplan' || result.status === 'ready') {
        try {
          if (this.regionArchive.get(result.id) !== source || failed.has(result.id)) return;
          if (result.status === 'floorplan') {
            await prepared?.write(`floorplan-${result.planId}`, result.content);
            return;
          }
          if (prepared && result.content) await prepared.write(`region-${result.id}`, result.content);
          if (this.validationWorker !== worker || this.regionArchive.get(result.id) !== source) return;
          if (prepared && result.content) this.preparedRegions.set(result.id, source);
          this.verifiedPlans.set(result.id, result.plans);
          this.regionValidation.set(result.id, { status: 'ready' });
        } catch (error) {
          if (this.validationWorker !== worker || this.regionArchive.get(result.id) !== source) return;
          failed.add(result.id);
          this.regionValidation.set(result.id, { status: 'error', error: '検証済みデータを作業領域へ保存できません。作品を開き直してください。' });
          this.notify(error instanceof Error ? error.message : '作業領域に書き込めません。');
        } finally {
          if (this.validationWorker === worker) { if (prepared) worker.postMessage(null); this.update(); }
        }
        return;
      }
      if (result.status === 'error') {
        if (result.id && this.regionArchive.get(result.id) === source) this.regionValidation.set(result.id, { status: 'error', error: result.error });
        this.notify(`地域の検証に失敗しました。${result.name ?? ''}\n${result.error}`);
      }
      if (result.status === 'complete' || result.status === 'error' && !result.id) {
        for (const [id, state] of this.regionValidation) if (state.status === 'checking') this.regionValidation.set(id, { status: 'error', error: result.status === 'error' ? result.error : '地域の検証が完了しませんでした。' });
        worker.terminate(); this.validationWorker = null;
      }
      this.update();
    });
    worker.addEventListener('error', /** Workerの実行失敗を未検証地域へ反映する。@param event エラー @returns なし */ event => {
      if (this.validationWorker !== worker) return;
      for (const [id, state] of this.regionValidation) if (state.status === 'checking') this.regionValidation.set(id, { status: 'error', error: event.message || '地域の検証Workerが停止しました。' });
      worker.terminate(); this.validationWorker = null; if (!this.closed) this.update();
    });
    worker.postMessage({ blob: source.sourceBlob(), prepare: !!prepared });
  }
  /** 指定セルに空の地域を追加する。@param at ワールド内の基準セル @returns 完了 */
  private async addRegion(at: Cell): Promise<void> {
    try {
      if (regionAt(this.state.regions, at)) throw new Error('このセルには既に地域があります。');
      const values = await this.dialog.open('地域を作成', [
        { id: 'name', label: '地域名', value: '新しい地域' },
        { id: 'cols', label: `列数（${MAP_MIN_SIZE}〜${MAP_MAX_SIZE}）`, value: String(MAP_INITIAL_SIZE), type: 'number', min: MAP_MIN_SIZE, max: MAP_MAX_SIZE },
        { id: 'rows', label: `行数（${MAP_MIN_SIZE}〜${MAP_MAX_SIZE}）`, value: String(MAP_INITIAL_SIZE), type: 'number', min: MAP_MIN_SIZE, max: MAP_MAX_SIZE },
      ], '', regionCreateNote);
      if (!values) return;
      if (!values.name.trim() || values.name.trim().length > 300) throw new Error('地域名は1〜300文字で入力してください。');
      const doc = createDocument(Number(values.cols), Number(values.rows)); doc.name = values.name.trim();
      const before = structuredClone(this.state), timestamp = new Date().toISOString();
      const base = this.source ? await WorkPackage.open(await this.source.encodeWorld(this.snapshotBeforeDrafts(structuredClone(before)), timestamp, this.regionArchive)) : await WorkPackage.open(await encodeNewWork(before, timestamp));
      doc.palettes = await base.sharedPalettes();
      const id = crypto.randomUUID(), next = structuredClone(before); next.regions.push({ id, position: { X: at.x, Y: at.y, SX: 0, SY: 0 } });
      const source = await WorkPackage.open(await base.encodeRegion(id, doc, new Map(), new Map(), await regionThumbnail(doc), timestamp, next));
      this.source = source; this.regionArchive.set(id, source); this.state = next; this.regionValidation.set(id, { status: 'ready' }); this.verifiedPlans.set(id, []);
      this.commit(before); this.tool = 'select'; this.selectedRegion = id; await this.loadRegionSummary(id); this.update();
    } catch (error) { this.notify(error instanceof Error ? error.message : '地域を作成できませんでした。'); }
  }
  /** デスクトップの作業領域でモード移動できるか返す。@param なし @returns 作業領域を使うならtrue */
  usesDrafts(): boolean { return !!this.drafts && !this.readOnly; }

  /** 地域を退避し、確定後に作品の共有編集情報を更新する。@param id 地域ID @param doc 地域と編集中の間取り @param ids 間取りID @param sources 未展開間取りの保存元 @param leavingRegion ワールドへ戻るか @returns 完了 */
  async stageRegion(id: string, doc: MapDocument, ids: ReadonlyMap<string, string>, sources: ReadonlyMap<string, PackageStore>, leavingRegion: boolean): Promise<void> {
    if (!this.drafts) throw new Error('作品の作業領域がありません。');
    await this.workHistory?.sync();
    await this.drafts.stage(`region-${id}`, JSON.stringify(doc));
    this.regionDrafts.set(id, { ids: new Map(ids), sources: new Map(sources) });
    if (!leavingRegion) return;
    this.draftPalettes = structuredClone(doc.palettes);
    if (doc.workComments) {
      this.state.commentData = structuredClone(doc.workComments.data);
      this.state.scenarioLayers = structuredClone(doc.workComments.layers);
    }
    const region = this.state.regions.find(/** 編集した地域を探す。@param item 地域 @returns 対象ならtrue */ (item) => item.id === id);
    if (region) region.name = doc.name;
  }

  /** 履歴が参照する未展開間取りの元データを保持する。@param regionId 地域ID @param sources 間取りの保存元 @returns なし */
  rememberHistorySources(regionId: string, sources: ReadonlyMap<string, PackageStore>): void {
    if (!this.workHistory) return;
    const retained = this.historicalSources.get(regionId) ?? new Map<string, PackageStore>();
    for (const [id, source] of sources) if (!retained.has(id)) retained.set(id, source);
    this.historicalSources.set(regionId, retained);
  }

  /** 現在の保存元にない間取りを履歴から復元するときに使用する。@param regionId 地域ID @returns 元データの対応 */
  historySources(regionId: string): ReadonlyMap<string, PackageStore> | undefined { return this.historicalSources.get(regionId); }

  /** 現在の作品にもUndo・Redoにも不要な保存元を解放する。@param なし @returns なし */
  private pruneHistorySources(): void {
    if (!this.workHistory) return;
    const activeRegions = new Set(this.state.regions.map(/** 現在の地域IDを得る。@param region 地域 @returns ID */ region => region.id));
    const candidates = new Set<string>();
    for (const id of this.regionArchive.keys()) if (!activeRegions.has(id)) candidates.add(id);
    for (const sources of this.historicalSources.values()) for (const id of sources.keys()) candidates.add(id);
    const unused = this.workHistory.unreferenced(candidates);
    for (const [regionId, sources] of this.historicalSources) {
      for (const id of sources.keys()) if (unused.has(id)) sources.delete(id);
      if (!sources.size) this.historicalSources.delete(regionId);
    }
    for (const id of this.regionArchive.keys()) if (unused.has(id)) {
      this.regionArchive.delete(id);
      this.preparedRegions.delete(id);
      this.verifiedPlans.delete(id);
      this.regionValidation.delete(id);
      this.regionSummaries.delete(id);
      const thumbnail = this.regionThumbnails.get(id);
      if (thumbnail) URL.revokeObjectURL(thumbnail);
      this.regionThumbnails.delete(id);
      this.discardRegionDraft(id);
    }
  }

  /** 作品へ反映済みまたは参照されなくなった地域の退避を消す。@param id 地域ID @returns なし */
  private discardRegionDraft(id: string): void {
    this.regionDrafts.delete(id);
    this.drafts?.discard(`region-${id}`);
    const alternate = this.paletteStageIds.get(id);
    if (alternate) this.drafts?.discard(`region-${alternate}`);
    this.paletteStageIds.delete(id);
  }

  /** 編集用の地域と参照先を取得する。@param id 地域ID @returns 退避した地域と参照先 */
  async stagedRegion(id: string): Promise<{ document: MapDocument; ids: Map<string, string>; sources: Map<string, PackageStore> } | undefined> {
    const references = this.regionDrafts.get(id);
    if (!references || !this.drafts) return undefined;
    return { ...references, document: await this.drafts.draftRegion(references.fileId ?? id) };
  }

  /** 地域の現在のモデルと未展開間取りの保存元を得る。@param id 地域ID @returns 地域の編集データ */
  private async paletteRegion(id: string): Promise<{ document: MapDocument; ids: Map<string, string>; sources: Map<string, PackageStore> }> {
    const draft = await this.stagedRegion(id);
    if (draft) return draft;
    const source = this.source?.floorplans.has(id) ? this.source : this.regionArchive.get(id);
    if (!source) throw new Error('地域の保存元がありません。');
    const loaded = await source.loadRegion(id), ids = packageFloorplanIds(loaded.store.region), sources = new Map<string, PackageStore>();
    for (const planId of ids.values()) sources.set(planId, loaded.store);
    return { document: loaded.document, ids, sources };
  }

  /** 対象となる未展開間取りだけを読み込む。@param doc 地域文書 @param sources 間取りの保存元 @param facilities 対象施設、省略時は全施設 @returns 完了 */
  private async loadPalettePlans(doc: MapDocument, sources: ReadonlyMap<string, PackageStore>, facilities?: ReadonlySet<string>): Promise<void> {
    for (const facility of doc.facilities) {
      if (facility.floorplan || !facility.floorplanId || facilities && !facilities.has(facility.id)) continue;
      const source = sources.get(facility.floorplanId);
      if (!source) throw new Error('間取りの保存元がありません。');
      facility.floorplan = await loadPackageFloorplan(doc, facility, source, true, 40);
    }
  }

  /** 削除直前の使用箇所を現在の退避データも含めて記録する。@param regionId 編集中の地域 @param current 編集中の文書 @param sources 間取りの保存元 @param next 確定するパレット @returns 削除される色の使用箇所 */
  async paletteRemovalReferences(regionId: string, current: MapDocument, sources: ReadonlyMap<string, PackageStore>, next: MapDocument['palettes']): Promise<PaletteReferenceChange[]> {
    const removed = { map: new Set<string>(), floorplan: new Set<string>() };
    for (const scope of ['map', 'floorplan'] as const) for (const color of current.palettes[scope]) {
      if (!next[scope].some(/** 確定後にも色があるか調べる。@param entry 色 @returns 一致するか */ (entry) => entry.id === color.id)) removed[scope].add(color.id);
    }
    if (!removed.map.size && !removed.floorplan.size) return [];
    const result: PaletteReferenceChange[] = [];
    for (const { id } of this.state.regions) {
      const active = id === regionId;
      const region = active ? { document: structuredClone(current), sources } : await this.paletteRegion(id);
      if (removed.floorplan.size) await this.loadPalettePlans(region.document, region.sources);
      for (const { facilityId, key, item } of paletteTargets(region.document)) {
        const scope = facilityId ? 'floorplan' : 'map';
        if (item.paletteId && removed[scope].has(item.paletteId)) result.push({ regionId: id, facilityId, key, before: item.paletteId, after: next[scope][0].id });
      }
    }
    return result;
  }

  /** 色参照を拾い直し、成功した地域をまとめて退避先に登録する。@param regionId 表示中の地域 @param current 復元候補 @param sources 間取りの保存元 @param changes 作品全体の色参照差分 @param side 復元する側 @returns 完了 */
  async replayPaletteReferences(regionId: string, current: MapDocument, sources: ReadonlyMap<string, PackageStore>, changes: readonly PaletteReferenceChange[], side: 'before' | 'after'): Promise<void> {
    const grouped = new Map<string, PaletteReferenceChange[]>();
    for (const change of changes) {
      const group = grouped.get(change.regionId) ?? [];
      group.push(change);
      grouped.set(change.regionId, group);
    }
    const pending = new Map<string, { fileId: string; ids: Map<string, string>; sources: Map<string, PackageStore> }>();
    for (const [id, references] of grouped) {
      const facilities = new Set<string>();
      for (const change of references) if (change.facilityId) facilities.add(change.facilityId);
      if (id === regionId) {
        await this.loadPalettePlans(current, sources, facilities);
        applyPaletteHistory(current, references, side);
        continue;
      }
      const region = await this.paletteRegion(id);
      for (const scope of ['map', 'floorplan'] as const) replacePalette(region.document, scope, current.palettes[scope], 40);
      await this.loadPalettePlans(region.document, region.sources, facilities);
      applyPaletteHistory(region.document, references, side);
      const alternate = this.paletteStageIds.get(id) ?? crypto.randomUUID();
      this.paletteStageIds.set(id, alternate);
      const fileId = this.regionDrafts.get(id)?.fileId === alternate ? id : alternate;
      await this.drafts!.stage(`region-${fileId}`, JSON.stringify(region.document));
      pending.set(id, { fileId, ids: region.ids, sources: region.sources });
    }
    for (const [id, draft] of pending) this.regionDrafts.set(id, draft);
    this.draftPalettes = structuredClone(current.palettes);
  }

  /** 地域名の上書き値を取得する。@param id 地域ID @returns 編集中の地域名 */
  regionName(id: string): string | undefined {
    return this.state.regions.find(/** 対象の地域を探す。@param region 地域 @returns 対象ならtrue */ (region) => region.id === id)?.name;
  }

  /** 編集中の共有パレットを地域に反映する。@param doc 地域モデル @returns なし */
  applyDraftPalettes(doc: MapDocument): void {
    if (this.draftPalettes) {
      for (const scope of ['map', 'floorplan'] as const) replacePalette(doc, scope, this.draftPalettes[scope], 40);
    }
  }

  /** 図面の更新前に有効なコメントだけでワールドの保存候補を作る。@param snapshot ワールドの編集状態 @returns 保存候補のワールド状態 */
  private snapshotBeforeDrafts(snapshot: WorldState): WorldState {
    snapshot.commentData.comments = snapshot.commentData.comments.filter(/** 退避地域のコメントを図面と同じ段階で反映する。@param comment コメント @returns ワールドの段階で保存するならtrue */ (comment) => !comment.regionId || !this.regionDrafts.has(comment.regionId));
    return snapshot;
  }

  /** 保存元に存在して確定後に消える共有色を調べる。@param base 保存元 @param next 確定する共有色 @returns スコープごとの削除ID */
  private async removedPaletteIds(base: WorkPackage, next: MapDocument['palettes']): Promise<{ map: Set<string>; floorplan: Set<string> }> {
    const original = await base.sharedPalettes(), removed = { map: new Set<string>(), floorplan: new Set<string>() };
    for (const scope of ['map', 'floorplan'] as const) {
      const ids = new Set(next[scope].map(/** 現在の色IDを取得する。@param color 色 @returns 色ID */ (color) => color.id));
      for (const entry of original[scope]) if (!ids.has(entry.id)) removed[scope].add(entry.id);
    }
    return removed;
  }

  /** 退避地域を保存順に読み込み、最後に表示中の地域を渡す。@param base 保存候補 @param active 表示中の地域の更新 @returns 地域の更新一覧 */
  private async *regionUpdates(base: WorkPackage, active?: WorkRegionUpdate): AsyncGenerator<WorkRegionUpdate> {
    let comments = base.commentData.comments;
    for (const id of this.regionDrafts.keys()) {
      if (id === active?.id || !base.floorplans.has(id)) continue;
      const draft = (await this.stagedRegion(id))!;
      const doc = draft.document;
      if (active) {
        for (const scope of ['map', 'floorplan'] as const) replacePalette(doc, scope, active.doc.palettes[scope], 40);
      } else this.applyDraftPalettes(doc);
      doc.name = this.regionName(id) ?? doc.name;
      const shared = active?.doc.workComments ?? { layers: this.state.scenarioLayers, data: this.state.commentData };
      comments = comments.filter(/** 今回書き換える地域以外を残す。@param comment コメント @returns 残すならtrue */ (comment) => comment.regionId !== id);
      comments.push(...shared.data.comments.filter(/** 今回書き換える地域のコメントを得る。@param comment コメント @returns 対象ならtrue */ (comment) => comment.regionId === id));
      doc.workComments = { regionId: id, layers: shared.layers, data: { ...shared.data, comments } };
      yield { id, doc, ids: draft.ids, sources: draft.sources, thumbnail: await regionThumbnail(doc) };
    }
    if (active) yield active;
  }

  /** 保存に成功した作品を基準にし、使用済みの未保存情報を整理する。@param source 保存した作品 @returns なし */
  private acceptDrafts(source: WorkPackage): void {
    for (const id of this.regionDrafts.keys()) if (source.floorplans.has(id)) {
      this.regionArchive.set(id, source);
      this.verifiedPlans.set(id, [...(source.floorplans.get(id) ?? [])]);
      this.regionValidation.set(id, { status: 'ready' });
      const url = this.regionThumbnails.get(id);
      if (url) URL.revokeObjectURL(url);
      this.regionThumbnails.delete(id); this.regionSummaries.delete(id);
      void this.loadRegionSummary(id);
    }
    for (const id of source.floorplans.keys()) this.discardRegionDraft(id);
    this.pruneHistorySources();
    this.draftPalettes = undefined;
    this.draftPresets = undefined;
  }

  /** 保存によって確定する地域削除を確認する。@param なし @returns 保存を続けるか */
  private async confirmDeletedRegions(): Promise<boolean> {
    if (!this.savedSnapshot) return true;
    const saved = JSON.parse(this.savedSnapshot) as WorldState, current = new Set(this.state.regions.map(/** 地域IDを得る。@param region 地域 @returns ID */ region => region.id));
    const deleted = saved.regions.filter(/** 削除された地域を得る。@param region 地域 @returns 削除されたか */ region => !current.has(region.id));
    if (!deleted.length) return true;
    const names = deleted.map(/** 削除対象の名称を得る。@param region 地域 @returns 地域名 */ region => this.regionSummaries.get(region.id)?.name ?? region.id);
    return !!await this.dialog.open('地域の削除を保存', [], `次の地域と配下の間取り・コメントを作品から削除します。\n${names.join('\n')}`, undefined, '削除して保存');
  }
  /** ワールド全体をPNGで出力する。@param なし @returns 完了 */
  private async exportPNG(): Promise<void> {
    const canvas = document.createElement('canvas'); canvas.width = this.state.info.cols; canvas.height = this.state.info.rows;
    const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('PNGを描画できません。');
    drawDocument(ctx, this.state.drawing, 1, 0, 0, true); drawLandmarks(ctx, this.state.landmarks, this.state.palette, 1, 0, 0, null); drawRegionPoints(ctx, this.state.regions, this.regionSummaries, 1, 0, 0, null);
    const blob = await new Promise<Blob | null>(/** PNGの生成完了を受け取る。@param resolve 完了通知 @returns なし */ resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('PNGを生成できません。');
    if (await download(blob, `${this.state.info.name}.png`)) this.notify('PNGを書き出しました。');
  }
  /** 履歴から建具プリセットのパネルを開く。@param なし @returns 表示完了 */
  showFixturePresets(): Promise<void> { return this.openPanel('fixture-presets'); }

  /** 建具プリセットを編集する。@param mount 埋め込み先 @returns 編集完了 */
  private editFixturePresets(mount: MountPanel): Promise<void> {
    return this.fixturePresetEditor.open(this.fixturePresets(), this.readOnly ? undefined : this.saveFixturePresets.bind(this), mount);
  }
  /** 現在の作品の共有建具プリセットを返す。@param なし @returns 独立した一覧 */
  fixturePresets(): PresetCollection { return structuredClone(this.draftPresets ?? this.source?.fixturePresets ?? defaultPresets()); }
  /** 履歴から建具プリセットを復元して作業領域へ確定する。@param edit 履歴 @param direction 操作方向 @returns 完了 */
  async applyPresetHistory(edit: WorkEdit, direction: HistoryDirection): Promise<void> {
    const presets = restore(this.fixturePresets(), edit.delta, direction === 'undo' ? 'before' : 'after') as PresetCollection;
    await this.drafts!.stage('shared', JSON.stringify(presets));
    this.draftPresets = presets;
  }

  /** 編集中の作品へ共有プリセットを確定する。@param presets 確定する一覧 @returns 確定できたか */
  async saveFixturePresets(presets: PresetCollection): Promise<boolean> {
    if (this.usesDrafts()) {
      const previous = this.fixturePresets();
      await this.drafts!.stage('shared', JSON.stringify(presets));
      this.workHistory?.record({ kind: 'presets' }, previous, presets);
      this.draftPresets = structuredClone(presets);
      this.notify('建具プリセットを更新しました。');
      this.update();
      return true;
    }
    return this.saveWithProgress(this.writeFixturePresets.bind(this, presets));
  }
  /** ディスクに保存する共有プリセットを作品へ反映する。@param presets 保存する一覧 @returns 保存成功か */
  private async writeFixturePresets(presets: PresetCollection): Promise<boolean> {
    const snapshot = this.stateWithViewport(), timestamp = new Date().toISOString();
    const base = await WorkPackage.open(this.source ? await this.source.encodeWorld(snapshot, timestamp, this.regionArchive) : await encodeNewWork(snapshot, timestamp));
    const blob = await base.replaceFixturePresets(presets), source = await WorkPackage.open(blob);
    if (!await download(blob, `${snapshot.info.name}.smepkg`, 'save')) return false;
    this.source = source; this.savedSnapshot = JSON.stringify(this.state); this.notify('作品を保存しました。'); return true;
  }
  /** 地域から作品全体を保存し、成功した保存元を引き継ぐ。@param id 地域ID @param doc 編集文書 @param ids 施設と間取りの対応 @param sources 間取りの保存元 @param mode 保存方法 @param presets 保存する共有建具プリセット @returns 保存後の作品と地域保存元、取消時はnull */
  async saveRegion(id: string, doc: MapDocument, ids: ReadonlyMap<string, string>, sources: ReadonlyMap<string, PackageStore>, mode: 'save' | 'save-as', presets?: PresetCollection): Promise<{ work: WorkPackage; store: PackageStore } | null> {
    if (!this.source || this.saving) return null;
    if (!await this.confirmDeletedRegions()) return null;
    this.saving = true;
    try {
      await this.workHistory?.sync();
      const timestamp = new Date().toISOString(); let base = await WorkPackage.open(await this.source.encodeWorld(this.snapshotBeforeDrafts(this.stateWithViewport()), timestamp, this.regionArchive));
      const removed = await this.removedPaletteIds(base, doc.palettes);
      if (removed.map.size || removed.floorplan.size) base = await base.replaceSharedPalettes(doc.palettes, regionThumbnail);
      const active = { id, doc, ids, sources, thumbnail: await regionThumbnail(doc) };
      let blob = await base.encodeRegions(this.regionUpdates(base, active), timestamp, removed.floorplan);
      const pendingPresets = presets ?? this.draftPresets;
      if (pendingPresets) blob = await (await WorkPackage.open(blob)).replaceFixturePresets(pendingPresets);
      const source = await WorkPackage.open(blob), store = await source.regionStore(id);
      if (!await download(blob, `${this.state.info.name}.smepkg`, mode)) return null;
      this.state.commentData = structuredClone(source.commentData); this.state.scenarioLayers = source.drawingBase().scenarioLayers;
      this.source = source; this.acceptDrafts(source); this.regionArchive.set(id, source); const region = this.state.regions.find(/** 保存地域を探す。@param entry 地域 @returns 一致するか */ entry => entry.id === id); if (region) delete region.name; this.savedSnapshot = JSON.stringify(this.state); this.workHistory?.markSaved();
      const url = this.regionThumbnails.get(id); if (url) URL.revokeObjectURL(url);
      this.regionThumbnails.delete(id); this.regionSummaries.delete(id); void this.loadRegionSummary(id);
      this.verifiedPlans.set(id, [...(source.floorplans.get(id) ?? [])]); this.regionValidation.set(id, { status: 'ready' });
      return { work: source, store };
    } finally { this.saving = false; }
  }
  /** 作品の全体を検証して保存する。@param mode 保存方法 @returns 保存できたか */
  async save(mode: 'save' | 'save-as'): Promise<boolean> {
    return this.saveWithProgress(this.writeWorld.bind(this, mode));
  }
  /** 削除を確認し、共通表示を使ってワールドの保存処理を実行する。@param save 保存処理 @returns 保存成功か */
  private async saveWithProgress(save: () => Promise<boolean>): Promise<boolean> {
    if (this.saving) return false;
    this.saving = true;
    this.syncCommands();
    try {
      if (!await this.confirmDeletedRegions()) return false;
      this.cancelGesture();
      this.brush.cancel();
      return await this.withSaveProgress(save);
    } finally {
      this.saving = false;
      this.syncCommands();
    }
  }
  /** ワールドから作品全体をパッケージへ書き出す。@param mode 保存方法 @returns 保存成功か */
  private async writeWorld(mode: 'save' | 'save-as'): Promise<boolean> {
    await this.workHistory?.sync();
    const snapshot = this.stateWithViewport(), timestamp = new Date().toISOString();
    let blob = this.source ? await this.source.encodeWorld(this.snapshotBeforeDrafts(snapshot), timestamp, this.regionArchive) : await encodeNewWork(snapshot, timestamp);
    let base = await WorkPackage.open(blob);
    const removed = this.draftPalettes && await this.removedPaletteIds(base, this.draftPalettes);
    const activeDraft = base.regions.some(/** 保存対象に退避地域があるか確認する。@param region 地域 @returns 退避済みならtrue */ (region) => this.regionDrafts.has(region.id));
    if (this.draftPalettes && removed && (removed.map.size || removed.floorplan.size || !activeDraft)) base = await base.replaceSharedPalettes(this.draftPalettes, regionThumbnail);
    blob = await base.encodeRegions(this.regionUpdates(base), timestamp, removed?.floorplan);
    if (this.draftPresets) blob = await (await WorkPackage.open(blob)).replaceFixturePresets(this.draftPresets);
    const source = await WorkPackage.open(blob);
    if (!await download(blob, `${snapshot.info.name}.smepkg`, mode)) return false;
    this.source = source; this.state.commentData = structuredClone(source.commentData); this.acceptDrafts(source); this.savedSnapshot = JSON.stringify(this.state); this.workHistory?.markSaved(); this.update(); this.notify('作品を保存しました。'); return true;
  }
  /** 作品を保存中か確認する。@param なし @returns 保存中ならtrue */
  isSaving(): boolean { return this.saving; }
  /** 最後に保存した状態との差分を調べる。@param なし @returns 未保存の変更があるか */
  hasUnsavedChanges(): boolean { return !this.readOnly && (this.workHistory?.unsaved() ?? (this.savedSnapshot === null || this.savedSnapshot !== JSON.stringify(this.state))); }
  /** 現在の表示位置を保存用の状態へ添える。@param なし @returns 保存用ワールド */
  private stateWithViewport(): WorldState { return { ...structuredClone(this.state), viewport: this.suspendedViewport ?? { zoom: this.scale / 16, left: this.stage.scrollLeft, top: this.stage.scrollTop } }; }
  /** 選択した地域の概要を保存元から取得する。@param id 地域ID @returns 完了 */
  private async loadRegionSummary(id: string): Promise<void> {
    const source = this.source?.floorplans.has(id) ? this.source : this.regionArchive.get(id);
    if (!source || this.regionSummaries.has(id)) return;
    /** 読み込み中に対象が破棄・差し替えられたか確認する。@param なし @returns 結果が使用できるか */
    const current = (): boolean => !this.closed && this.regionArchive.has(id) &&
      (this.source?.floorplans.has(id) ? this.source : this.regionArchive.get(id)) === source;
    try {
      const summary = await source.regionSummary(id);
      if (!current()) return;
      this.regionSummaries.set(id, summary);
      const bytes = await source.thumbnailBytes(id), url = URL.createObjectURL(new Blob([bytes], { type: 'image/png' })), image = new Image(); image.src = url;
      try { await image.decode(); if (!current() || this.regionThumbnails.has(id)) URL.revokeObjectURL(url); else this.regionThumbnails.set(id, url); }
      catch { URL.revokeObjectURL(url); throw new Error('地域サムネイルを表示できません。'); }
    }
    catch { if (current()) this.regionSummaries.set(id, null); }
    if (current()) { if (this.selectedRegion === id) this.update(); else this.requestRender(); }
  }
  /** 表示更新を次のフレームへまとめる。@param なし @returns なし */
  private requestRender(): void { if (this.closed || this.suspended || this.frame !== null) return; this.frame = requestAnimationFrame(this.render.bind(this)); }
  /** 地域への遷移中はワールドを保持して操作を休止する。@param なし @returns なし */
  suspend(): void { this.cancelGesture(); this.brush.cancel(); this.suspendedViewport = { zoom: this.scale / 16, left: this.stage.scrollLeft, top: this.stage.scrollTop }; this.suspended = true; this.root.style.display = 'none'; this.root.querySelector('.world-display-settings')?.replaceChildren(); window.removeEventListener('keydown', this.keyListener); document.removeEventListener('pen-brush-change', this.penListener); this.resize.disconnect(); if (this.frame !== null) cancelAnimationFrame(this.frame); this.frame = null; }
  /** 保持していたワールドの表示と操作を再開する。@param なし @returns なし */
  resume(): void { this.attachPanels(); this.suspended = false; this.root.style.display = ''; document.querySelector<HTMLElement>('.shell')!.style.display = 'none'; if (this.suspendedViewport) this.stage.scrollTo(this.suspendedViewport.left, this.suspendedViewport.top); this.suspendedViewport = null; window.addEventListener('keydown', this.keyListener); document.addEventListener('pen-brush-change', this.penListener); this.resize.observe(this.stage); this.update(); if (this.regionDrafts.size) this.notify('未保存の編集を作業領域に保持しています。'); }
  /** 表示範囲と共有ブロックキャッシュを使いワールドを描画する。@param なし @returns なし */
  private render(): void {
    this.frame = null; const width = this.stage.clientWidth, height = this.stage.clientHeight, ratio = Math.min(2, window.devicePixelRatio || 1); if (!width || !height) return;
    const doc = this.state.drawing; this.extent.style.width = `${Math.max(width, doc.cols * this.scale) + CANVAS_METRICS.rulerPx * 2 + VIEW_MARGIN * 2}px`; this.extent.style.height = `${Math.max(height, doc.rows * this.scale) + CANVAS_METRICS.rulerPx * 2 + VIEW_MARGIN * 2}px`;
    this.canvas.style.width = `${width}px`; this.canvas.style.height = `${height}px`; this.canvas.width = Math.ceil(width * ratio); this.canvas.height = Math.ceil(height * ratio);
    const ctx = this.ctx, x = CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.stage.scrollLeft, y = CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.stage.scrollTop;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.fillStyle = '#202328'; ctx.fillRect(0, 0, width, height);
    ctx.save(); ctx.beginPath(); ctx.rect(32, 32, width - 32, height - 32); ctx.clip(); drawDocument(ctx, doc, this.scale, x, y, true);
    const label = doc.labels.find(/** 選択した範囲を描く。@param item 名称範囲 @returns 対象か */ item => item.id === this.selectedLabel); if (label) { outline(ctx, label.cells, this.scale, x, y, '#26734c'); drawNameAnchor(ctx, label.cells, this.scale, x, y); }
    if (this.nameCells.size) outline(ctx, [...this.nameCells], this.scale, x, y, '#26734c');
    if (this.gesture && this.tool === 'name') { const a = this.gesture.start, b = this.gesture.last; ctx.strokeStyle = '#26734c'; ctx.lineWidth = 2; ctx.strokeRect(x + Math.min(a.x, b.x) * this.scale, y + Math.min(a.y, b.y) * this.scale, (Math.abs(a.x - b.x) + 1) * this.scale, (Math.abs(a.y - b.y) + 1) * this.scale); }
    drawLandmarks(ctx, this.state.landmarks, this.state.palette, this.scale, x, y, this.selectedLandmark);
    for (const comment of this.state.commentData.comments) if (comment.commentTarget === 'world') { const px = x + (comment.position.X + .5) * this.scale, py = y + (comment.position.Y + .5) * this.scale; ctx.fillStyle = comment.commentId === this.selectedComment ? '#d95225' : '#f3bc36'; ctx.strokeStyle = '#46361c'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(px, py, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    this.drawMeasurement(x, y);
    drawRegionPoints(ctx, this.state.regions, this.regionSummaries, this.scale, x, y, this.selectedRegion, this.regionValidation);
    this.renderRegionValidation(x, y, width, height);
    ctx.restore(); this.brush.draw(ctx); drawRulers(ctx, doc, this.scale, this.stage.scrollLeft - VIEW_MARGIN, this.stage.scrollTop - VIEW_MARGIN, width, height);
    this.root.querySelector('.world-zoom')!.textContent = `${Number((this.scale / 16 * 100).toFixed(1))}%`;
  }
  /** 検証中・失敗の地域ポイントに状態を表示する。@param ox 横原点 @param oy 縦原点 @param width 表示幅 @param height 表示高さ @returns なし */
  private renderRegionValidation(ox: number, oy: number, width: number, height: number): void {
    const layer = this.root.querySelector<HTMLElement>('.world-region-validation-layer')!, remaining = new Map<string, HTMLElement>();
    for (const marker of layer.querySelectorAll<HTMLElement>('.world-region-validation')) remaining.set(marker.dataset.regionId!, marker);
    for (const region of this.state.regions) {
      const state = this.regionValidation.get(region.id); if (!state || state.status === 'ready') continue;
      let marker = remaining.get(region.id); remaining.delete(region.id);
      if (!marker) { marker = document.createElement('span'); marker.className = 'world-region-validation'; marker.dataset.regionId = region.id; marker.setAttribute('role', 'img'); layer.append(marker); }
      if (marker.dataset.state !== state.status) { marker.className = `world-region-validation ${state.status}`; marker.dataset.state = state.status; marker.textContent = state.status === 'error' ? '⚠️' : ''; }
      const x = ox + (region.position.X + .5) * this.scale, y = oy + (region.position.Y + .5) * this.scale;
      marker.style.left = `${x}px`; marker.style.top = `${y}px`; marker.style.visibility = x < 32 || y < 32 || x > width || y > height ? 'hidden' : 'visible';
      marker.setAttribute('aria-label', `${region.name ?? this.regionSummaries.get(region.id)?.name ?? '地域'}: ${state.status === 'checking' ? '検証中' : `検証失敗：${state.error ?? '不明なエラー'}`}`);
    }
    for (const marker of remaining.values()) marker.remove();
  }

  /** 計測値をセル数とkmで表示する。@param なし @returns 計測結果 */
  private measurementLabel(): string {
    if (!this.measure) return '';
    const cells = Math.hypot(this.measure.end.x - this.measure.start.x, this.measure.end.y - this.measure.start.y);
    return `${Number(cells.toFixed(2))} セル / ${Number((cells * this.state.info.cellKilometers).toFixed(2))} km`;
  }

  /** 計測線・両端・距離ラベルを表示位置に合わせて描く。@param ox 横原点 @param oy 縦原点 @returns なし */
  private drawMeasurement(ox: number, oy: number): void {
    if (this.tool !== 'measure' || !this.measure) return;
    const ctx = this.ctx, start = this.measure.start, end = this.measure.end;
    const x = ox + start.x * this.scale, y = oy + start.y * this.scale, ex = ox + end.x * this.scale, ey = oy + end.y * this.scale;
    ctx.save(); ctx.strokeStyle = '#df5f35'; ctx.fillStyle = '#df5f35'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();
    for (const p of [start, end]) { ctx.beginPath(); ctx.arc(ox + p.x * this.scale, oy + p.y * this.scale, 4, 0, Math.PI * 2); ctx.fill(); }
    ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    const text = this.measurementLabel(), half = ctx.measureText(text).width / 2;
    const tx = Math.max(36 + half, Math.min(this.stage.clientWidth - half - 4, (x + ex) / 2)), ty = Math.max(50, Math.min(this.stage.clientHeight - 4, (y + ey) / 2 - 10));
    ctx.lineWidth = 4; ctx.strokeStyle = '#fffef9'; ctx.strokeText(text, tx, ty); ctx.fillText(text, tx, ty); ctx.restore();
  }

  /** 中央の位置を保ちながら倍率を変える。@param action 倍率操作 @returns なし */
  private zoom(action: string): void {
    const old = this.scale, center = { x: (this.stage.scrollLeft + this.stage.clientWidth / 2 - CANVAS_METRICS.rulerPx - VIEW_MARGIN) / old, y: (this.stage.scrollTop + this.stage.clientHeight / 2 - CANVAS_METRICS.rulerPx - VIEW_MARGIN) / old };
    if (action === 'zoom-fit') this.scale = Math.max(.05, Math.min(32, (this.stage.clientWidth - 80) / this.state.info.cols, (this.stage.clientHeight - 80) / this.state.info.rows));
    else this.scale = Math.max(.05, Math.min(64, old * (action === 'zoom-in' ? 1.25 : .8)));
    this.render(); this.stage.scrollLeft = action === 'zoom-fit' ? Math.max(0, VIEW_MARGIN + CANVAS_METRICS.rulerPx - (this.stage.clientWidth - this.state.info.cols * this.scale) / 2) : center.x * this.scale + CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.stage.clientWidth / 2; this.stage.scrollTop = action === 'zoom-fit' ? Math.max(0, VIEW_MARGIN + CANVAS_METRICS.rulerPx - (this.stage.clientHeight - this.state.info.rows * this.scale) / 2) : center.y * this.scale + CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.stage.clientHeight / 2;
  }
  /** 修飾キー付きホイールで拡大縮小する。@param event ホイール @returns なし */
  private wheel(event: WheelEvent): void { if (event.ctrlKey || event.metaKey) { event.preventDefault(); this.zoom(event.deltaY < 0 ? 'zoom-in' : 'zoom-out'); } }
  /** 編集用ショートカットを処理する。@param event キー入力 @returns なし */
  private keyboard(event: KeyboardEvent): void {
    if (this.saving || document.querySelector('dialog[open]:not(.embedded-panel)') || event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
    if (event.key === 'Escape') {
      { this.cancelGesture(); if (this.tool === 'measure') { this.measure = null; this.tool = this.measurementTool; this.notify('計測を解除しました。'); } this.update(); }
      return;
    }
    if (this.readOnly) return;
    if (!window.desktop && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') { event.preventDefault(); void this.command(event.shiftKey ? 'save-as' : 'save'); return; }
    if (window.desktop && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); void this.command(event.shiftKey ? 'redo' : 'undo'); }
    else if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); void this.remove(); }
  }
  /** 破棄を確認してワールド画面を閉じる。@param なし @returns 完了 */
  private async close(): Promise<void> {
    if (!await this.panels.dismiss()) return;
    this.cancelGesture();
    if (this.hasUnsavedChanges()) {
      const values = await this.dialog.open('ワールドの編集を保存しますか？', [{ id: 'choice', label: '閉じる前の操作', type: 'select', value: '保存して閉じる', options: ['保存して閉じる', '変更を破棄して閉じる'] }], '保存すると作品全体を保存します。キャンセルするとワールドに残ります。', undefined, '実行');
      if (!values) return;
      if (values.choice === '保存して閉じる' && (!await this.save('save') || this.hasUnsavedChanges())) return;
    }
    this.dispose();
    document.querySelector<HTMLElement>('.shell')!.style.display = ''; this.onClose();
  }

  /** 履歴の書き込みを止めてから編集用セッションを解放する。@param なし @returns 完了 */
  private async disposeDrafts(): Promise<void> {
    await this.workHistory?.dispose();
    await this.drafts?.dispose();
  }

  /** 確認なしでワールド画面と関連リソースを破棄する。@param なし @returns なし */
  dispose(): void {
    this.validationWorker?.terminate(); this.validationWorker = null;
    void this.preparedWork?.dispose().catch(/** 作業領域の整理失敗を記録する。@param error 整理エラー @returns なし */ (error) => console.error(error));
    void this.disposeDrafts().catch(/** 作業領域の整理失敗を記録する。@param error 整理エラー @returns なし */ (error) => console.error(error));
    this.preparedRegions.clear();
    this.closed = true; for (const url of this.regionThumbnails.values()) URL.revokeObjectURL(url); this.regionThumbnails.clear(); document.removeEventListener('pen-brush-change', this.penListener); this.brush.dispose(); this.resize.disconnect(); window.removeEventListener('keydown', this.keyListener); window.removeEventListener('render-cache-ready', this.cacheListener); if (this.frame !== null) cancelAnimationFrame(this.frame);
    invalidateMapRendering(this.state.drawing);
    this.root.remove();
  }
}

/** 地域作成ダイアログの入力値から描画範囲と縮尺の説明文を生成する。@param values ダイアログの入力値 @returns 説明文 */
function regionCreateNote(values: Record<string, string>): string {
  const cols = Number(values.cols), rows = Number(values.rows);
  const valid = Number.isInteger(cols) && Number.isInteger(rows) && cols >= MAP_MIN_SIZE && cols <= MAP_MAX_SIZE && rows >= MAP_MIN_SIZE && rows <= MAP_MAX_SIZE;
  const range = valid ? `描画範囲：${cols * MAP_CELL_METERS}m × ${rows * MAP_CELL_METERS}m` : `列数・行数は${MAP_MIN_SIZE}〜${MAP_MAX_SIZE}の整数で入力してください。`;
  return `${range}\n基準セルは${MAP_CELL_METERS}m固定。256セル=2.048km、512セル=4.096km、2048セル=16.384km。\n基準セルの縮尺は作成後に変更できません。`;
}
