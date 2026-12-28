/**
 * @file ワールドでの編集操作と地域への入場・照会を調整する。
 * @see [作業領域](../../../docs/specs/L2/io.workspace.md)
 * @see [地域と間取りの入場制限](../../../docs/specs/L4/ui.region-entry.md)
 * @see [ワールド](../../../docs/specs/L5/editor.world.md)
 */
import { saveRailRoutes } from '../../features/routing/rail-persistence.ts';
import { tileDrawing } from '../../models/tile-layer.ts';
import { cloneDrawing } from '../../models/tile-layer.ts';
import { RouteFeedback } from '../../features/routing/feedback.ts';
import { DraftController } from '../../features/draft-images/controller.ts';
import type { DraftPlacement } from '../../features/draft-images/model.ts';
import { excluded, displayExcluded, filteredOpacity, publishFilter } from '../../features/selection-filter/model.ts';
import { matchesWorldPoint, snapWorldPosition, worldPoint, type WorldPosition } from '../../features/world/position.ts';
import { drawSavedRoutes } from '../../features/routing/render.ts';
import { walking, type LineRoute, type TravelMode, type RoutePoint } from '../../features/routing/network.ts';
import { routeIssue } from '../../features/routing/geometry.ts';
import { LineEditor } from '../../features/routing/line-editor.ts';
import { openTravelModes } from '../../features/routing/presets.ts';
import { drawRoute } from '../../features/routing/render.ts';
import { RegionRoute } from '../../features/map/route.ts';
import { focusToolCanvas } from '../../components/tool-tooltip.ts';
import { RenderCache } from '../../features/mcp/render-cache.ts';
import { worldPlaces, type PlaceArgs } from '../../features/mcp/places.ts';
import { editorViewport } from '../../features/mcp/context.ts';
import { drawInitialPlacement, placementCells } from '../../features/placed-assets/initial-placement.ts';
import { bindZoomInput, displayZoom, isThemedTextInput } from '../../components/themed-input.ts';
import { mountDropdown, syncDropdown } from '../../components/themed-dropdown.ts';
import { pressButton, themedButton } from '../../components/themed-button.ts';
import type WaSwitch from '@awesome.me/webawesome/dist/components/switch/switch.js';
import { themedSwitch } from '../../components/themed-switch.ts';
import { pointPositionFields, nameSettingsFields, selectedLabelSide } from '../../features/labels/settings-fields.ts';
import { selectedWriting } from '../../features/labels/writing.ts';
import { documentTitle } from '../../components/document-title.ts';
import { inspectorDetail, inspectorSelection, inspectorSize } from '../../components/inspector-details.ts';
import type { ProjectSave } from '../../features/persistence/files.ts';
import { WorldWorkStorage, type SaveProgress } from './work-storage.ts';
import { renderWorldViewport } from './viewport.ts';
import { standard, type Preset } from '../../features/lights/model.ts';
import { openLightPresets } from '../../features/lights/presets.ts';
import { ExtensionPanels, type MountPanel, type PanelId } from '../../app/extension-panels.ts';
import {
  canUsePaletteTool,
  mountToolPalette,
  updateToolPalette,
  type ToolPaletteContext,
} from '../../components/tool-groups.ts';
import {
  applyComment,
  commentPreviewElement,
  retainCommentOrder,
  trimScenarioItems,
} from '../../features/comments/editing.ts';
import { pruneUnusedScenarioItems, type WorkComment } from '../../features/comments/model.ts';
import { hitCommentMarker } from '../../features/comments/marker.ts';
import { worldCommentMarker } from '../../features/world/comment-marker.ts';
import { commentDialog } from '../../features/comments/dialog.ts';
import { scenarioDialog } from '../../features/comments/scenario-dialog.ts';
import { decorateHeaderTools, decorateToolPalette, labelZoomControls } from '../../components/tool-icons.ts';
import { landmarkAt, type WorldLandmark } from '../../features/world/landmarks.ts';
import { drawLandmarks, hitLandmark } from '../../features/world/landmark-render.ts';
import { drawRegionPoints } from '../../features/world/region-render.ts';
import { hitWorldMarkerName } from '../../features/directions/appearance.ts';
import { hitRegionPoint, type WorldRegion } from '../../features/world/regions.ts';
import type { MapDocument } from '../../models/map.ts';
import type { PackageStore } from '../../features/persistence/package-store.ts';
import { type PaletteEditResult, PaletteEditor, paletteUsageDescription } from '../../features/palette/editor.ts';
import { FixturePresetEditor } from '../../features/fixture-presets/editor.ts';
import type { PresetCollection } from '../../features/fixture-presets/model.ts';
import { type PaletteReferenceChange } from '../../features/palette/history-references.ts';
import { InputDialog } from '../../components/dialog.ts';
import { PAINTS, type Cell, type CellKey, type Edge, type NameRange, type Paint } from '../../models/map.ts';
import { bounds, center, key, point, rectangle } from '../../utils/grid.ts';
import {
  drawDocument,
  invalidateMapRendering,
  drawnLabelHit,
  reuseMapRendering,
} from '../../features/canvas/render.ts';
import { invalidateMapCell } from '../../features/canvas/map-blocks.ts';
import { paintTerrain, paintTerrainAt } from '../../features/brush/stairs.ts';
import { BrushLineTool, type LineBrushContext } from '../../features/brush/line-tool.ts';
import { lineFootprint } from '../../features/brush/line.ts';
import { isBrushReplay } from '../../features/brush/replay.ts';
import { enclosedFill, fillBoundary, blankFillBoundary } from '../../features/brush/fill.ts';
import { cell } from '../../utils/grid.ts';
import {
  WorkHistory,
  type HistoryDirection,
  type WorkEdit,
  type TravelReference,
} from '../../features/history/work-history.ts';
import { restore } from '../../features/history/history.ts';
import {
  applyNameRangeCells,
  editNameRange,
  editNameRangeFont,
  transformNameRange,
  updateNameRangeCells,
} from '../../features/labels/editor.ts';
import { rectangularName } from '../../features/labels/resize.ts';
import { Pointing, pointingLimitMessage } from '../../features/canvas/pointing.ts';
import { CANVAS_METRICS, canvasOrigin, canvasToGrid, handleHit } from '../../features/canvas/metrics.ts';
import { drawMeasurementOverlay, formatMeasurement } from '../../features/canvas/measurement.ts';
import { canvasScrollAt, VIEW_MARGIN } from '../../features/canvas/viewport.ts';
import {
  connectWorldMarkers,
  extendWorld,
  hasNearbyWorldPoint,
  needsWideApproval,
  worldState,
  type WorldState,
} from '../../features/world/editing.ts';
import { WORLD_MAX, type WorldDocument } from '../../features/world/model.ts';
import type { WorkPackage } from '../../features/persistence/work-package.ts';
import { type OpenWorkRegion } from '../../features/persistence/region-read.ts';
import { WorldRegionValidation } from './region-validation.ts';
import { exportOptions } from '../../features/export/options.ts';
import { exportView, renderPNG, shapeCenter } from '../../features/export/frame.ts';
import { MAP_CELL_METERS, MAP_INITIAL_SIZE, MAP_MAX_SIZE, MAP_MIN_SIZE } from '../region/config.ts';
import { DEFAULT_FONT_SIZE } from '../../features/labels/defaults.ts';
import type { EditorCommand } from '../../models/commands.ts';

type WorldTool =
  | 'set-route'
  | 'route'
  | 'comment'
  | 'region'
  | 'landmark'
  | 'select'
  | 'erase'
  | 'name'
  | 'name-brush'
  | 'name-place'
  | 'measure'
  | 'pointing'
  | Paint;
type PointDrag = {
  item: WorldRegion | WorldLandmark | WorkComment;
  origin: Cell;
  offset: Cell;
  connection?: { regionId: string } | { landmarkId: string };
};
type Gesture = {
  start: Cell;
  last: Cell;
  before: WorldState;
  label?: NameRange;
  labelMode?: 'move' | 'resize' | 'label';
  erase?: boolean;
  point?: PointDrag;
  pan?: { x: number; y: number; left: number; top: number };
};

/** 基準セルのみのワールド編集と画面を管理する。 */
export class WorldEditor {
  readonly mcpLifetime = new AbortController();
  readonly mcpImages = new RenderCache();
  /**
   * 作品共通の光源プリセットを取得する。
   * @param なし
   * @returns 現在の一覧
   */
  get lightPresets(): Preset[] {
    return this.state.lightPresets ?? [{ ...standard }];
  }
  /**
   * 確定した光源プリセットを作品履歴に記録する。
   * @param presets 共有一覧
   * @returns なし
   */
  setLightPresets(presets: Preset[]): void {
    const before = cloneDrawing(this.state);
    this.state.lightPresets = structuredClone(presets);
    this.commit(before);
  }
  private readonly mcpWorkId = crypto.randomUUID();
  private state: WorldState;
  readonly draftImages: DraftController;
  private readonly storage: WorldWorkStorage;
  private root = document.createElement('section');
  private stage: HTMLElement;
  private extent: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dialog = new InputDialog();
  private renameDialog = new InputDialog(true);
  private panels: ExtensionPanels;
  private paletteEditor: PaletteEditor;
  private fixturePresetEditor = new FixturePresetEditor();
  private brush: BrushLineTool;
  private penListener = this.refreshBrush.bind(this);
  private readonly history = new WorkHistory(false);
  readonly workHistory?: WorkHistory;
  private lines = new LineEditor(this.commitRoutes.bind(this), this.setRouteEditing.bind(this));
  private route = new RegionRoute();
  private readonly pointing = new Pointing();
  private currentTool: WorldTool = 'select';
  /**
   * ワールドの操作ツールを取得する。
   * @param なし
   * @returns 現在のツール
   */
  private get tool(): WorldTool {
    return this.currentTool;
  }
  /**
   * ワールドの操作ツールを切り替える。
   * @param value 次のツール
   * @returns なし
   */
  private set tool(value: WorldTool) {
    if (this.currentTool === value) {
      return;
    }
    this.lines.reset();
    this.route.clear();
    this.pointing.clear();
    this.currentTool = value;
    this.clearStatus();
  }
  private selectedComment: string | null = null;
  private selectedLandmark: string | null = null;
  private selectedRegion: string | null = null;
  private regionSummaries = new Map<string, { name: string; cols: number; rows: number } | null>();
  private regionThumbnails = new Map<string, string>();
  private readonly validation = new WorldRegionValidation(this.update.bind(this), this.notify.bind(this));
  private selectedLabel: string | null = null;
  private nameCells = new Set<CellKey>();
  private selectedCell: Cell | null = null;
  private gesture: Gesture | null = null;
  private measure: { start: Cell; end: Cell } | null = null;
  private scale = 16;
  private frame: number | null = null;
  private closed = false;
  private placementShift = false;
  private placementPointer: PointerEvent | null = null;
  private suspended = false;
  private suspendedViewport: import('../../models/map.ts').MapViewport | null = null;
  private resize = new ResizeObserver(this.requestRender.bind(this));
  private keyListener = this.keyboard.bind(this);
  private cacheListener = this.requestRender.bind(this);

  /**
   * ワールドのツール・画面・イベントを作成する。
   * @param info 新規設定または復元済み状態
   * @param withSaveProgress 共通の保存中表示
   * @param source 作品の保存元
   * @param onRegion 地域編集へ移る処理
   * @param onGlobal ファイル操作
   * @param paletteEditor 共通パレット画面
   * @param panels 共通の拡張パネル
   * @returns 編集画面
   */
  constructor(
    info: WorldDocument | WorldState,
    withSaveProgress: SaveProgress,
    source?: WorkPackage,
    private onRegion?: OpenWorkRegion,
    private onGlobal?: (action: EditorCommand) => void,
    paletteEditor?: PaletteEditor,
    panels?: ExtensionPanels,
  ) {
    this.panels = panels ?? new ExtensionPanels(this.toggleStandalonePanel.bind(this));
    this.paletteEditor = paletteEditor ?? new PaletteEditor();
    this.state = 'drawing' in info ? cloneDrawing(info) : worldState(info);
    tileDrawing(this.state.drawing);
    if (!source) {
      this.state.drawing.editGrid ??= {};
    }
    const editor = this;
    this.storage = new WorldWorkStorage(
      {
        /**
         * 表示中のワールドを取得する。
         * @param なし
         * @returns ワールドの編集状態
         */
        get state() {
          return editor.state;
        },
        /**
         * 作品のUndo／Redoを取得する。
         * @param なし
         * @returns 作品履歴
         */
        get workHistory() {
          return editor.workHistory;
        },
        /**
         * ワールドの記録先を取得する。
         * @param なし
         * @returns 作品履歴またはブラウザのモード内履歴
         */
        get worldHistory() {
          return editor.workHistory ?? editor.history;
        },
        /**
         * 地域を追加した画面がまだ有効か確認する。
         * @param なし
         * @returns ワールドを編集中か
         */
        get worldActive() {
          return !editor.closed && !editor.suspended;
        },
        /**
         * 初期化済みのブラシを取得する。
         * @param なし
         * @returns ブラシ
         */
        get brush() {
          return editor.brush;
        },
        validation: this.validation,
        dialog: this.dialog,
        regionSummaries: this.regionSummaries,
        regionThumbnails: this.regionThumbnails,
        withSaveProgress,
        stateWithViewport: this.stateWithViewport.bind(this),
        loadRegionSummary: this.loadRegionSummary.bind(this),
        update: this.update.bind(this),
        notify: this.notify.bind(this),
        syncCommands: this.syncCommands.bind(this),
        cancelGesture: this.cancelGesture.bind(this, true),
      },
      source,
    );
    const drafts = this.storage.drafts;
    if (drafts) {
      this.workHistory = new WorkHistory(
        !!source,
        drafts.stage.bind(drafts, 'history'),
        undefined,
        this.storage.pruneHistorySources.bind(this.storage),
      );
    }
    this.draftImages = new DraftController(
      /**
       * 履歴適用後のモデルを取得する。
       * @param なし
       * @returns 現在の作品
       */
      () => this.state,
      this.workHistory ?? this.history,
    );
    this.root.className = 'world-view';
    this.root.innerHTML = `<header class="world-header header ui-surface ui-divider"></header>
      <div class="world-toolbar ui-surface ui-divider"><wa-breadcrumb class="world-name" label="編集中の場所"><wa-breadcrumb-item><wa-button slot="start" appearance="filled-outlined" data-world-command="rename"></wa-button></wa-breadcrumb-item></wa-breadcrumb><wa-button appearance="filled-outlined" type="button" data-world-command="zoom-out" data-zoom-label="縮小">−</wa-button><wa-number-input class="world-zoom zoom-value" inputmode="decimal" step="0.1" without-steppers><span slot="end" aria-hidden="true">%</span></wa-number-input><wa-button appearance="filled-outlined" type="button" data-world-command="zoom-in" data-zoom-label="拡大">＋</wa-button><wa-button appearance="filled-outlined" type="button" data-world-command="zoom-fit">全体表示</wa-button></div>
      <main class="world-main"><aside class="world-tools ui-surface"></aside>
      <section class="map-area world-map-area ui-canvas-background" style="--ruler: ${CANVAS_METRICS.rulerPx}px"><div class="canvas-tool-overlays"><div class="floating-controls world-brush-controls" hidden><strong class="world-active-tool"></strong><label>ブラシサイズ<input class="brush-size" type="range" aria-label="ブラシサイズ" min="1" max="8" value="1"></label><div class="brush-size-guide" aria-hidden="true"></div><output class="world-brush-size">1セル</output><p class="hint world-brush-info"></p><fieldset class="world-erase-controls" hidden><legend>消去対象</legend><div class="world-erase-targets"></div></fieldset></div></div>
      <div class="world-stage"><div class="world-extent"><canvas aria-label="ワールド表示キャンバス" tabindex="0"></canvas></div></div><div class="world-region-validation-layer"></div><div class="drawing-guides"></div></section>
      <aside class="world-info ui-surface ui-divider"><div class="section"><h3 class="section-heading">ワールドサイズ</h3><dl class="world-dimensions inspector-details"></dl></div><div class="section"><h3 class="section-heading">方位</h3><label>北の向き<select aria-label="北の向き"><option value="top">上 ↑</option><option value="right">右 →</option><option value="bottom">下 ↓</option><option value="left">左 ←</option></select></label></div><div class="section world-selection-section"><h3 class="section-heading">選択中</h3><dl class="inspector-details"><div><dt>ツール</dt><dd class="world-selection-tool"></dd></div><div><dt>オブジェクト</dt><dd class="world-selection">選択されていません</dd></div><div hidden><dt>詳細</dt><dd data-selection-details></dd></div><div hidden><dt>距離</dt><dd class="world-selection-distance"></dd></div></dl></div><div class="section inspector-edit"><h3 class="section-heading">編集</h3><div class="inspector-actions"><div class="world-pen-actions"></div><div class="world-shape-actions"></div><wa-button appearance="filled-outlined" data-world-command="settings">表示を設定</wa-button><wa-button appearance="filled-outlined" data-world-command="palette-select">色を選択</wa-button><wa-button appearance="filled-outlined" data-world-command="delete">選択した対象を削除</wa-button></div></div></aside></main><footer class="world-status-bar ui-surface"><span class="world-status" role="status"></span><span class="world-modified" hidden>未保存</span></footer>`;
    const commands = document.querySelector<HTMLElement>('.shell .header-actions')!.cloneNode(true) as HTMLElement;
    bindZoomInput(this.root.querySelector('wa-number-input')!, this.zoomInputChanged.bind(this));
    for (const button of commands.querySelectorAll<HTMLButtonElement>('button, wa-button')) {
      button.removeAttribute('id');
      button.removeAttribute('aria-describedby');
      button.dataset.worldCommand = button.dataset.action;
      delete button.dataset.action;
      if (!button.hidden) {
        button.disabled = false;
      }
    }
    this.root.querySelector('.world-header')!.prepend(commands);
    mountToolPalette(this.root.querySelector('.world-tools')!, 'world');
    const nameActions = document.createElement('div');
    nameActions.className = 'world-name-actions';
    this.root.querySelector('.world-pen-actions')!.after(nameActions);
    for (const [id, title] of [
      ['terrain', '地形'],
      ['landmark', '目印'],
    ]) {
      const control = themedSwitch(title, id === 'terrain');
      control.dataset.worldErase = id;
      this.root.querySelector('.world-erase-targets')!.append(control);
    }
    if (!window.desktop) {
      const edit = themedButton('編集');
      const menu = document.createElement('div');
      edit.type = 'button';
      edit.dataset.worldCommand = 'edit-menu';
      edit.textContent = '編集';
      menu.className = 'context world-edit-menu';
      menu.hidden = true;
      menu.setAttribute('role', 'menu');
      menu.setAttribute('aria-label', '編集');
      for (const [edge, title] of [
        ['left', '左に列を追加'],
        ['right', '右に列を追加'],
        ['top', '上に行を追加'],
        ['bottom', '下に行を追加'],
      ]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.worldCommand = `add-${edge}`;
        button.textContent = title;
        button.setAttribute('role', 'menuitem');
        menu.append(button);
      }
      this.root.querySelector('.world-header')!.append(edit);
      this.root.append(menu);
    }
    document.querySelector<HTMLElement>('.shell')!.style.display = 'none';
    document.body.append(this.root);
    this.attachPanels();
    decorateToolPalette(this.root);
    decorateHeaderTools(this.root.querySelector('.world-header')!);
    labelZoomControls(this.root);
    mountDropdown(this.root.querySelector('select')!, '北の向き');
    const thumbnail = document.createElement('img');
    thumbnail.className = 'world-region-thumbnail';
    thumbnail.alt = '地域のサムネイル';
    thumbnail.hidden = true;
    this.root.querySelector('.world-selection-section')!.append(thumbnail);
    const openRegion = themedButton('地域を編集');
    openRegion.type = 'button';
    openRegion.dataset.worldCommand = 'open-region';
    this.root.querySelector('.world-info .inspector-actions')!.prepend(openRegion);
    this.stage = this.root.querySelector('.world-stage')!;
    this.extent = this.root.querySelector('.world-extent')!;
    this.canvas = this.root.querySelector('canvas')!;
    this.ctx = this.canvas.getContext('2d')!;
    this.brush = new BrushLineTool(
      this.canvas,
      this.brushContext.bind(this),
      this.brushEligible.bind(this),
      this.requestRender.bind(this),
      this.clearStatus.bind(this),
    );
    this.brush.registerMenuTriggers(this.root);
    document.addEventListener('pen-brush-change', this.penListener);
    this.root.addEventListener('click', this.click.bind(this));
    this.root.addEventListener('change', this.change.bind(this));
    this.root.addEventListener('input', this.input.bind(this));
    this.route.feedback = new RouteFeedback(this.canvas);
    this.canvas.addEventListener('pointerdown', this.down.bind(this));
    this.canvas.addEventListener('pointermove', this.move.bind(this));
    this.canvas.addEventListener('pointerup', this.up.bind(this));
    this.canvas.addEventListener('pointercancel', this.cancelGesture.bind(this, false));
    this.canvas.addEventListener('contextmenu', this.contextMenu.bind(this));
    this.canvas.addEventListener('pointerleave', this.clearPlacementGuide.bind(this));
    this.stage.addEventListener('scroll', this.requestRender.bind(this));
    this.stage.addEventListener('wheel', this.wheel.bind(this), { passive: false });
    window.addEventListener('keydown', this.keyListener);
    window.addEventListener('keyup', this.keyListener);
    window.addEventListener('render-cache-ready', this.cacheListener);
    this.resize.observe(this.stage);
    publishFilter(this.filterLocked(), true);
    this.validation.begin(this.storage.source, this.state.regions, this.storage.regionArchive);
    for (const region of this.state.regions) {
      void this.loadRegionSummary(region.id);
    }
    if (this.state.viewport) {
      this.scale = this.state.viewport.zoom * 16;
    }
    this.updateZoomInput();
    this.render();
    this.stage.scrollTo(this.state.viewport?.left ?? VIEW_MARGIN, this.state.viewport?.top ?? VIEW_MARGIN);
    this.update();
    this.notify('');
  }

  /**
   * 編集画面のボタン操作を処理する。
   * @param event クリック
   * @returns 完了
   */
  private async click(event: MouseEvent): Promise<void> {
    if (this.storage.saving) {
      return;
    }
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button, wa-button');
    if (
      !button ||
      button.disabled ||
      button.closest('.extension-panel, .extension-panel-rail') ||
      document.querySelector('dialog[open]:modal')
    ) {
      return;
    }
    const palette = button.closest<HTMLElement>('.world-tools');
    if (palette && !canUsePaletteTool(palette, button, this.toolPaletteContext())) {
      return;
    }
    const editMenu = this.root.querySelector<HTMLElement>('.world-edit-menu');
    if (button.dataset.worldCommand === 'edit-menu' && editMenu) {
      const rect = button.getBoundingClientRect();
      editMenu.hidden = !editMenu.hidden;
      editMenu.style.left = `${rect.left}px`;
      editMenu.style.top = `${rect.bottom + 4}px`;
      return;
    }
    if (editMenu) {
      editMenu.hidden = true;
    }
    const context = this.root.querySelector<HTMLElement>('.world-context');
    if (context) {
      context.hidden = true;
    }
    const tool = button.dataset.worldTool as WorldTool | undefined;
    if (tool === 'comment' && !this.state.scenarioLayers.length) {
      void this.configureScenario().then(
        /**
         * 未設定のまま閉じた場合は選択ツールに戻る。
         * @param なし
         * @returns なし
         */
        () => {
          if (this.tool === 'comment' && !this.state.scenarioLayers.length) {
            this.tool = 'select';
            this.update();
          }
        },
      );
    }
    if (tool) {
      this.lines.reset();
      this.route.clear();
      if (tool === this.tool) {
        this.clearStatus();
      }
      this.brush.cancel();
      this.cancelGesture();
      if (tool !== 'name' && tool !== 'name-brush') {
        this.nameCells.clear();
      }
      this.tool = tool;
      this.selectedComment = null;
      this.selectedLandmark = null;
      this.selectedRegion = null;
      this.selectedLabel = null;
      this.selectedCell = null;
      this.measure = null;
      this.update();
      return;
    }
    await this.command(button.dataset.worldCommand ?? '');
  }

  /**
   * 作品に属する退避セッションを返す。
   * @param なし
   * @returns 退避非対応の環境では未定義
   */
  get workSession() {
    return this.storage.drafts;
  }

  /**
   * 作品を準備して指定地域へ移る。
   * @param id 地域ID
   * @returns 完了
   */
  private async openRegion(id: string): Promise<void> {
    const source = this.storage.source;
    const onRegion = this.onRegion;
    /**
     * 読込中に作品や移動先が変わっていないか確認する。
     * @param なし
     * @returns 入場できるか
     */
    const current = (): boolean =>
      !this.closed &&
      !this.workSession?.stopped &&
      this.storage.source === source &&
      this.validation.states.get(id)?.status === 'ready' &&
      this.state.regions.some(
        /**
         * 所属を確認する。
         * @param region 地域
         * @returns 対象か
         */
        region => region.id === id,
      );
    if (!source || !onRegion || !current()) {
      return;
    }
    await onRegion(
      id,
      /**
       * 移動元を退避してから地域を読み込む。
       * @param なし
       * @returns 入場する地域、対象変更時は未定義
       */
      async () => {
        if (!current()) {
          return;
        }
        this.cancelGesture();
        this.brush.cancel();
        await this.storage.stageWorld();
        if (!current()) {
          return;
        }
        const loaded = await this.storage.regionForEntry(id);
        return current() ? loaded : undefined;
      },
      this.state.info.name,
      this.validation.verifiedPlans.get(id) ?? [],
    );
  }

  /**
   * 地域または名称範囲の右クリックから操作メニューを開く。
   * @param event 右クリック
   * @returns なし
   */
  private contextMenu(event: MouseEvent): void {
    event.preventDefault();
    if (!this.storage.saving && this.tool === 'route' && this.route.stops.length) {
      this.canvas.focus();
      this.route.removeWaypoint(null, this.at(event), this.scale, this.update.bind(this));
      return;
    }
    if (
      !this.storage.saving &&
      !excluded.has('set-route') &&
      this.lines.context(this.at(event), this.scale, this.notify.bind(this))
    ) {
      this.update();
      return;
    }
    if (this.storage.saving || this.brush.editingShape || this.tool === 'name-place') {
      return;
    }
    const at = this.at(event);
    const region = excluded.has('region') ? undefined : hitRegionPoint(this.state.regions, at, this.scale);
    const label = region ? undefined : this.labelAt(at);
    if (!region && !label) {
      return;
    }
    this.selectedRegion = region?.id ?? null;
    this.selectedLandmark = null;
    this.selectedLabel = label?.id ?? null;
    this.selectedCell = null;
    this.selectedComment = null;
    if (region) {
      void this.loadRegionSummary(region.id);
    }
    this.update();
    let menu = this.root.querySelector<HTMLElement>('.world-context');
    if (!menu) {
      menu = document.createElement('div');
      menu.className = 'context world-context';
      this.root.append(menu);
    }
    menu.replaceChildren();
    const items: [string, string][] = region
      ? [
          ['open-region', '地域を編集'],
          ['settings', '表示を設定'],
          ['delete', '削除'],
        ]
      : [
          ['settings', '表示を設定'],
          ['name-font', 'フォントサイズ'],
          ['name-edit', '形状を変更'],
          ['delete', '削除'],
        ];
    for (const [action, name] of items) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.worldCommand = action;
      button.textContent = name;
      if (action === 'open-region' && region) {
        button.disabled = this.validation.states.get(region.id)?.status !== 'ready';
      }
      menu.append(button);
    }
    menu.hidden = false;
    menu.style.left = `${Math.max(0, Math.min(event.clientX, window.innerWidth - menu.offsetWidth))}px`;
    menu.style.top = `${Math.max(0, Math.min(event.clientY, window.innerHeight - menu.offsetHeight))}px`;
  }

  /**
   * UIやネイティブメニューから操作を実行する。
   * @param action 操作ID
   * @returns 完了
   */
  async command(action: string): Promise<void> {
    if (this.workSession?.stopped) {
      return;
    }
    if (this.draftImages.adjusting && !action.startsWith('zoom-')) {
      return;
    }
    if (this.storage.saving || document.querySelector('dialog[open]:modal')) {
      return;
    }
    try {
      if (action === 'open' || action === 'new') {
        this.onGlobal?.(action);
        return;
      }
      if (action === 'close' || action === 'close-work') {
        this.onGlobal?.('close-work');
        return;
      }
      if (action === 'export') {
        await this.exportPNG();
        return;
      }
      if (
        action === 'open-region' &&
        this.selectedRegion &&
        this.storage.source &&
        this.onRegion &&
        this.validation.states.get(this.selectedRegion)?.status === 'ready'
      ) {
        await this.openRegion(this.selectedRegion);
        return;
      }
      if (action.startsWith('zoom-')) {
        this.zoom(action);
        return;
      }
      if (action === 'undo' || action === 'redo') {
        if (this.brush.editingShape) {
          this.brush.replayShape(action);
          this.update();
          return;
        }
        if (this.panels.blocksModelReplacement()) {
          return;
        }
        if (this.workHistory) {
          this.root.dispatchEvent(new CustomEvent<HistoryDirection>('work-history', { detail: action, bubbles: true }));
          return;
        }
        this.applyWorldHistory(action);
        this.update();
        await this.panels.refresh(this.toggleStandalonePanel.bind(this));
        return;
      }
      if (this.brush.editingShape && (action.startsWith('add-') || action === 'delete')) {
        return;
      }
      if (action.startsWith('add-')) {
        await this.extend(action.slice(4) as Edge);
        return;
      }
      if (action === 'rename') {
        const values = await this.renameDialog.open('作品名を変更', [
          { id: 'name', label: '作品名', value: this.state.info.name },
        ]);
        if (values?.name.trim()) {
          const before = cloneDrawing(this.state);
          this.state.info.name = this.state.drawing.name = values.name.trim();
          this.commit(before);
        }
        return;
      }
      if (action === 'scenario') {
        await this.configureScenario();
        return;
      }
      if (action === 'palette') {
        await this.showHistoryPalette();
        return;
      }
      if (action === 'fixture-presets') {
        await this.showFixturePresets();
        return;
      }
      if (action === 'settings') {
        await this.settings();
        return;
      }
      if (action === 'palette-select') {
        await this.selectPaletteColor();
        return;
      }
      if (action === 'name-center') {
        const label = this.state.drawing.labels.find(
          /**
           * 選択範囲を探す。
           * @param item 範囲
           * @returns 選択中か
           */
          item => item.id === this.selectedLabel,
        );
        if (label) {
          const before = cloneDrawing(this.state);
          label.label = center(label.cells, 1);
          this.commit(before);
        }
        return;
      }
      if (action === 'name-edit' && this.selectedLabel) {
        this.beginShape();
        return;
      }
      if (action === 'name-font' && this.selectedLabel) {
        const label = this.state.drawing.labels.find(
          /**
           * 対象を探す。
           * @param item 名称範囲
           * @returns 一致するか
           */
          item => item.id === this.selectedLabel,
        );
        if (label) {
          const size = await editNameRangeFont(this.dialog, 'world', label);
          if (size !== null) {
            const before = cloneDrawing(this.state);
            label.fontSize = size;
            this.commit(before);
          }
        }
        return;
      }
      if (action === 'name-make' && this.nameCells.size) {
        await this.createLabel([...this.nameCells]);
        return;
      }
      if (action === 'name-clear') {
        this.nameCells.clear();
        this.update();
        return;
      }
      if (action === 'terrain-to-name' && !excluded.has('name-place') && this.selectedCell) {
        await this.createLabel([key(this.selectedCell.x, this.selectedCell.y)], true);
        return;
      }
      if (action === 'delete') {
        await this.remove();
        return;
      }
      if (action === 'save' || action === 'save-as') {
        await this.save(action);
      }
    } catch (error) {
      this.notify(error instanceof Error ? error.message : '操作を実行できませんでした。');
    }
  }

  /**
   * 方位の変更を履歴へ記録する。
   * @param event 入力変更
   * @returns なし
   */
  private change(event: Event): void {
    if (this.storage.saving) {
      this.update();
      return;
    }
    if (event.target !== this.root.querySelector('select')) {
      return;
    }
    const before = cloneDrawing(this.state);
    this.state.info.north = this.state.drawing.north = (event.target as HTMLSelectElement).value as Edge;
    this.commit(before);
  }
  /**
   * ブラシサイズの表示を更新する。
   * @param なし
   * @returns なし
   */
  private input(): void {
    const size = this.brushSize();
    const distance = size * this.state.info.cellKilometers;
    this.root.querySelector('.world-brush-size')!.textContent = `${size}セル`;
    this.root.querySelector('.world-brush-info')!.textContent =
      `${size} × ${size}セル（${distance} km × ${distance} km）`;
    this.requestRender();
  }
  /**
   * ブラシの辺長を取得する。
   * @param なし
   * @returns 基準セル数
   */
  private brushSize(): number {
    return Number(this.root.querySelector<HTMLInputElement>('input[type=range]')!.value);
  }
  /**
   * 画面位置をワールドのセル座標へ変換する。
   * @param event ポインタ
   * @returns 基準セル位置
   */
  private at(event: MouseEvent): Cell {
    const rect = this.canvas.getBoundingClientRect();
    return canvasToGrid(
      { x: event.clientX - rect.left, y: event.clientY - rect.top },
      { x: this.stage.scrollLeft, y: this.stage.scrollTop },
      this.scale,
      1,
    );
  }
  /**
   * セルがワールド内か確認する。
   * @param p 座標
   * @returns 内側ならtrue
   */
  private inside(p: Cell): boolean {
    return p.x >= 0 && p.y >= 0 && p.x < this.state.info.cols && p.y < this.state.info.rows;
  }
  /**
   * 基準セルの整数座標を返す。
   * @param p 座標
   * @returns セル
   */
  private integer(p: Cell): Cell {
    return { x: Math.floor(p.x), y: Math.floor(p.y) };
  }

  /**
   * 描画・選択・計測を開始する。
   * @param event ポインタ
   * @returns なし
   */
  private down(event: PointerEvent): void {
    if (this.storage.saving || document.querySelector('dialog[open]:modal')) {
      return;
    }
    const context = this.root.querySelector<HTMLElement>('.world-context');
    if (context) {
      context.hidden = true;
    }
    const panning = event.button === 1 || (event.button === 0 && event.altKey);
    const rect = this.canvas.getBoundingClientRect();
    if (!panning && (event.clientX - rect.left < 32 || event.clientY - rect.top < 32)) {
      return;
    }
    const at = this.at(event);
    const inside = this.inside(at);
    if (!panning && (event.button !== 0 || (!inside && this.tool !== 'select'))) {
      return;
    }
    if (this.brush.editingShape && !panning) {
      return;
    }

    event.preventDefault();
    this.canvas.focus();
    if (!isBrushReplay(event)) {
      this.canvas.setPointerCapture(event.pointerId);
    }
    if (!panning && this.tool === 'pointing') {
      if (!this.pointing.add(at)) {
        this.notify(pointingLimitMessage);
      }
      this.requestRender();
      return;
    }
    const checkMarker = !panning && (this.tool === 'select' || this.tool === 'route' || this.tool === 'set-route');
    const pointRegion =
      checkMarker && !excluded.has('region') ? hitRegionPoint(this.state.regions, at, this.scale) : undefined;
    const flag =
      checkMarker && !excluded.has('landmark') && !pointRegion
        ? hitLandmark(this.state.landmarks, at, this.scale)
        : undefined;
    const marker = pointRegion ?? flag;
    if (!panning && inside && this.tool === 'route') {
      const p = marker ? worldPoint(marker.position) : at;
      this.route.click(
        null,
        key(Math.floor(p.x), Math.floor(p.y)),
        this.update.bind(this),
        p,
        Math.min(0.8, 7 / this.scale),
      );
      return;
    }
    const named = !panning && this.tool === 'select' && !marker ? this.markerNameAt(at) : undefined;
    if (named) {
      this.lines.reset();
    } else if (
      !panning &&
      inside &&
      !excluded.has('set-route') &&
      (this.tool === 'set-route' || this.tool === 'select')
    ) {
      const placing = this.tool === 'set-route';
      const point: RoutePoint =
        marker && placing
          ? { ...worldPoint(marker.position), ...(pointRegion ? { regionId: marker.id } : { landmarkId: marker.id }) }
          : at;
      if (!placing && marker && !this.lines.selected) {
        this.lines.reset();
      } else if (this.lines.down(point, this.scale, placing, this.notify.bind(this))) {
        this.selectedLabel =
          this.selectedLandmark =
          this.selectedRegion =
          this.selectedCell =
          this.selectedComment =
            null;
        this.update();
        return;
      }
    }
    if (this.tool === 'name-place' && !panning) {
      this.placementPointer = event;
      this.placementShift = event.shiftKey;
      this.requestRender();
      const cells = placementCells(this.state.drawing, at, event.shiftKey);
      if (cells.length) {
        void this.createLabel(cells).catch(this.placementError.bind(this));
      }
      return;
    }
    if (!panning && (this.tool === 'region' || this.tool === 'landmark' || this.tool === 'comment')) {
      void this.placePoint(this.tool, this.integer(at));
      return;
    }
    const before = cloneDrawing(this.state);
    const start = this.integer(at);
    this.gesture = { start, last: start, before };
    if (panning) {
      this.gesture.pan = { x: event.clientX, y: event.clientY, left: this.stage.scrollLeft, top: this.stage.scrollTop };
      this.canvas.style.cursor = 'grabbing';
      return;
    }
    const doc = this.state.drawing;
    if (this.tool === 'name' || this.tool === 'name-brush') {
      this.gesture.erase = event.shiftKey;
      if (this.tool === 'name-brush') {
        this.paint(start, start, this.brushSize());
      }
      this.update();
      return;
    }
    if (this.tool === 'select') {
      const selected = doc.labels.find(
        /**
         * 選択中の範囲を探す。
         * @param item 名称範囲
         * @returns 一致するか
         */
        item => item.id === this.selectedLabel,
      );
      if (selected && rectangularName(selected.cells) && !event.metaKey && !event.ctrlKey) {
        const b = bounds(selected.cells);
        if (handleHit((at.x - b.x - b.width) * this.scale, (at.y - b.y - b.height) * this.scale)) {
          this.gesture.label = cloneDrawing(selected);
          this.gesture.labelMode = 'resize';
          this.update();
          return;
        }
      }
      this.selectedLandmark = null;
      this.selectedRegion = null;
      this.selectedLabel = null;
      this.selectedCell = null;
      const comment = excluded.has('comment')
        ? undefined
        : hitCommentMarker(
            this.state.commentData.comments.filter(
              /**
               * ワールド図面のコメントを残す。
               * @param item コメント
               * @returns ワールドのコメントか
               */
              item => item.commentTarget === 'world',
            ),
            at,
            this.scale,
            worldCommentMarker.bind(null, this.state, this.scale),
            false,
          );
      const region = pointRegion ?? named?.region;
      const landmark = flag ?? named?.landmark;
      const item = comment ?? region ?? landmark;
      this.selectedComment = comment?.commentId ?? null;
      if (item) {
        let connection: PointDrag['connection'];
        if (item === region) {
          this.selectedRegion = region.id;
          connection = { regionId: region.id };
          void this.loadRegionSummary(region.id);
        } else if (item === landmark) {
          this.selectedLandmark = landmark.id;
          connection = { landmarkId: landmark.id };
        }
        const origin = worldPoint(item.position);
        this.gesture.point = { item, origin, offset: { x: origin.x - at.x, y: origin.y - at.y }, connection };
        this.clearStatus();
      } else {
        const label = this.labelAt(at);
        if (label) {
          this.selectedLabel = label.id;
          this.gesture.label = cloneDrawing(label);
          this.gesture.labelMode = event.metaKey || event.ctrlKey ? 'label' : 'move';
          if (this.gesture.labelMode === 'label') {
            this.gesture.start = at;
          }
        } else {
          this.selectedCell = inside && !excluded.has(doc.paint[key(start.x, start.y)] ?? '') ? start : null;
        }
      }
    } else if (this.tool === 'measure') {
      this.measure = { start: { x: start.x + 0.5, y: start.y + 0.5 }, end: { x: start.x + 0.5, y: start.y + 0.5 } };
    } else {
      this.paint(start, start, this.brushSize());
    }
    this.update();
  }

  /**
   * 表示名の重なりを描画の逆順で調べる。
   * @param at ワールド座標
   * @returns 名称に当たった地域または目印
   */
  private markerNameAt(at: Cell): { region?: WorldRegion; landmark?: WorldLandmark } | undefined {
    const { regions, landmarks } = this.state;
    for (let i = regions.length - 1; i >= 0; i--) {
      const region = regions[i];
      const name = region.name ?? this.regionSummaries.get(region.id)?.name;
      if (!excluded.has('region') && hitWorldMarkerName(this.ctx, region, name, this.scale, at)) {
        return { region };
      }
    }
    for (let i = landmarks.length - 1; i >= 0; i--) {
      const item = landmarks[i];
      if (!excluded.has('landmark') && hitWorldMarkerName(this.ctx, item, item.name, this.scale, at)) {
        return { landmark: item };
      }
    }
  }

  /**
   * 名称または範囲に当たる名称範囲を探す。
   * @param at ワールド座標
   * @returns 対象、なければundefined
   */
  private labelAt(at: Cell): NameRange | undefined {
    if (excluded.has('name-place')) {
      return;
    }
    const doc = this.state.drawing;
    return [...doc.labels].reverse().find(
      /**
       * 描画された文字または範囲との一致を調べる。
       * @param item 名称範囲
       * @returns 一致するか
       */
      item => {
        return (
          drawnLabelHit(this.ctx, item, 1, this.scale, at) ||
          item.cells.includes(key(Math.floor(at.x), Math.floor(at.y)))
        );
      },
    );
  }

  /**
   * ドラッグと仮線を更新する。
   * @param event ポインタ
   * @returns なし
   */
  private move(event: PointerEvent): void {
    const at = this.at(event);
    const doc = this.state.drawing;
    const g = this.gesture;
    if (g?.pan) {
      this.stage.scrollLeft = g.pan.left - event.clientX + g.pan.x;
      this.stage.scrollTop = g.pan.top - event.clientY + g.pan.y;
      return;
    }
    if (!g && this.inside(at)) {
      const region =
        this.lines.placing && !excluded.has('region') ? hitRegionPoint(this.state.regions, at, this.scale) : undefined;
      const landmark =
        this.lines.placing && !excluded.has('landmark') && !region
          ? hitLandmark(this.state.landmarks, at, this.scale)
          : undefined;
      const marker = region ?? landmark;
      const point: RoutePoint = marker
        ? { ...worldPoint(marker.position), ...(region ? { regionId: marker.id } : { landmarkId: marker.id }) }
        : at;
      if (!excluded.has('set-route') && this.lines.move(point, this.scale)) {
        this.requestRender();
        return;
      }
    }
    this.canvas.style.cursor = event.altKey ? 'grab' : '';
    if (this.tool === 'name-place') {
      this.placementPointer = event;
      this.placementShift = event.shiftKey;
      this.requestRender();
      return;
    }
    if (g?.point) {
      this.previewPoint(g.point, at);
    } else if (g && this.inside(at)) {
      const end = this.integer(at);
      if (g.label) {
        try {
          const moved = transformNameRange(
            g.label,
            g.labelMode ?? 'move',
            g.labelMode === 'label' ? at : end,
            g.start,
            doc,
            'world',
          );
          const index = doc.labels.findIndex(
            /**
             * 移動対象を探す。
             * @param item 名称範囲
             * @returns 一致するか
             */
            item => item.id === moved.id,
          );
          doc.labels[index] = moved;
        } catch {
          /* 範囲外の候補は適用しない。 */
        }
      } else if (this.tool === 'measure' && this.measure) {
        this.measure.end = { x: end.x + 0.5, y: end.y + 0.5 };
        const label = this.measurementLabel();
        inspectorDetail(this.root.querySelector('.world-selection-distance')!, label);
        this.notify(`距離：${label}`);
      } else if (Object.hasOwn(PAINTS, this.tool) || this.tool === 'erase' || this.tool === 'name-brush') {
        this.paint(g.last, end, this.brushSize());
      }
      g.last = end;
    }
    this.requestRender();
  }

  /**
   * つかんだ位置を保って地点と接続ルートの仮位置を更新する。
   * @param drag 移動対象
   * @param at ポインタ座標
   * @returns 有効な範囲内か
   */
  private previewPoint(drag: PointDrag, at: Cell): boolean {
    const position = snapWorldPosition(
      { x: at.x + drag.offset.x, y: at.y + drag.offset.y },
      this.state.info.cols,
      this.state.info.rows,
    );
    if (!position) {
      return false;
    }
    if (matchesWorldPoint(position, worldPoint(drag.item.position))) {
      return true;
    }
    drag.item.position = position;
    if (drag.connection) {
      this.followRouteMarkers();
    }
    return true;
  }

  /**
   * 一連の編集を確定する。
   * @param event ポインタ
   * @returns 完了
   */
  private async up(event: PointerEvent): Promise<void> {
    if (this.lines.up(this.notify.bind(this))) {
      this.update();
      return;
    }
    const g = this.gesture;
    if (!g) {
      return;
    }
    this.gesture = null;
    publishFilter(this.filterLocked());
    if (this.canvas.hasPointerCapture(event.pointerId)) {
      this.canvas.releasePointerCapture(event.pointerId);
    }
    if (g.pan) {
      this.canvas.style.cursor = '';
      return;
    }
    if (this.tool === 'name') {
      updateNameRangeCells(this.nameCells, rectangle(g.start, g.last), !!g.erase);
    }
    if (this.tool === 'name') {
      this.update();
      return;
    }
    if (this.tool === 'name-brush') {
      this.update();
      return;
    }
    if (g.point) {
      const { item, origin, connection } = g.point;
      if (!this.previewPoint(g.point, this.at(event))) {
        this.state = g.before;
        this.update();
        return;
      }
      if (matchesWorldPoint(item.position, origin)) {
        this.update();
        return;
      }
      if (hasNearbyWorldPoint(this.state, item)) {
        this.state = g.before;
        this.update();
        this.notify('移動先から1基準セル以内に地域・目印・コメントがあります。');
        return;
      }
      if (connection) {
        this.connectMovedMarker(origin, worldPoint(item.position), connection);
      }
    }
    this.commit(g.before);
  }
  /**
   * 編集前の状態へ戻してドラッグを取り消す。
   * @param keepRouteDraft 保存時にルートの下書きを維持するか
   * @returns なし
   */
  cancelGesture(keepRouteDraft = false): void {
    this.lines.cancel(keepRouteDraft);
    if (this.gesture) {
      this.state = this.gesture.before;
      this.gesture = null;
    }
    this.canvas.style.cursor = '';
    this.requestRender();
  }

  /**
   * 連続ブラシで塗りまたは対象別の消去を行う。
   * @param start 前回セル
   * @param end 今回セル
   * @param size ブラシの辺長
   * @returns なし
   */
  private paint(start: Cell, end: Cell, size: number): void {
    const doc = this.state.drawing;
    this.paintCells(lineFootprint(start, end, size, doc.cols, doc.rows));
  }

  /**
   * ブラシの確定セルを塗りまたは消去へ反映する。
   * @param cells 対象セル
   * @returns なし
   */
  private paintCells(cells: Iterable<CellKey>): void {
    const doc = this.state.drawing;
    const erased = new Set<string>();
    for (const input of this.root.querySelectorAll<WaSwitch>('[data-world-erase]')) {
      if (input.checked) {
        erased.add(input.dataset.worldErase!);
      }
    }
    for (const at of cells) {
      const { x, y } = cell(at);
      if (!this.inside({ x, y })) {
        continue;
      }
      if (this.tool === 'name-brush') {
        updateNameRangeCells(this.nameCells, [at], !!this.gesture?.erase);
        invalidateMapCell(doc, at);
      } else if (this.tool !== 'erase') {
        paintTerrainAt(doc, x, y, this.tool as Paint);
      } else {
        if (erased.has('terrain')) {
          paintTerrainAt(doc, x, y);
        } else {
          invalidateMapCell(doc, at);
        }
        if (erased.has('landmark')) {
          this.state.landmarks = this.state.landmarks.filter(
            /**
             * ブラシに含まれる目印を除く。
             * @param item 目印
             * @returns 残すか
             */
            item => item.position.X !== x || item.position.Y !== y,
          );
        }
      }
    }
  }

  /**
   * 長押しで描き方を選べるボタンか判定する。
   * @param button ツール
   * @returns 対象ならtrue
   */
  private brushEligible(button: HTMLButtonElement): boolean {
    const tool = button.dataset.worldTool;
    return (
      this.root.contains(button) && !!tool && (Object.hasOwn(PAINTS, tool) || tool === 'erase' || tool === 'name-brush')
    );
  }

  /**
   * 共通ブラシへ現在の寸法・表示座標・適用処理を渡す。
   * @param なし
   * @returns 操作情報、対象外ならnull
   */
  private brushContext(): LineBrushContext | null {
    if (
      this.closed ||
      this.suspended ||
      document.querySelector('dialog[open]:not(.embedded-panel)') ||
      (!this.brush.editingShape &&
        !(Object.hasOwn(PAINTS, this.tool) || this.tool === 'erase' || this.tool === 'name-brush'))
    ) {
      return null;
    }
    const drawing = this.state.drawing;
    const paint = Object.hasOwn(PAINTS, this.tool) || this.tool === 'name-brush';
    return {
      rectangle: Object.hasOwn(PAINTS, this.tool),
      key: `world:${this.tool}`,
      label: this.root.querySelector<HTMLElement>('.world-active-tool')!,
      size: this.brushSize(),
      cols: drawing.cols,
      rows: drawing.rows,
      step: this.scale,
      ox: CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.stage.scrollLeft,
      oy: CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.stage.scrollTop,
      color: this.tool === 'name-brush' ? '#479663' : paint ? PAINTS[this.tool as Paint].color : '#cf4e4e',
      aligned: false,
      apply: paint ? this.applyPen.bind(this) : undefined,
      fill: paint ? this.fillCells.bind(this) : undefined,
      fillNotice: this.notify.bind(this),
    };
  }

  /** 共通ペンが確定した範囲を一度の履歴へ反映する。@param cells 塗るセル @returns なし */
  /**
   * ペンや矩形の確定セルを一操作として塗る。
   * @param cells 塗るセル
   * @returns なし
   */
  private applyPen(cells: CellKey[]): void {
    const before = cloneDrawing(this.state);
    this.paintCells(cells);
    if (this.tool === 'name-brush') {
      this.update();
    } else {
      this.commit(before);
    }
  }
  /**
   * 共通の閉塞判定で内側を塗りつぶす。
   * @param at 内側の基準セル
   * @returns セル集合、未閉塞ならnull
   */
  private fillCells(at: Cell): CellKey[] | null {
    const doc = this.state.drawing;
    const occupied = new Set<CellKey>();
    for (const label of doc.labels) {
      for (const value of label.cells) {
        occupied.add(value);
      }
    }
    const boundary =
      this.tool === 'name-brush'
        ? fillBoundary(this.tool, doc, this.nameCells)
        : doc.paint[key(at.x, at.y)]
          ? fillBoundary(this.tool, doc)
          : blankFillBoundary(doc, occupied);
    return enclosedFill(at, doc.cols, doc.rows, boundary);
  }

  /**
   * 共通ペンの状態変化を操作欄へ反映する。
   * @param なし
   * @returns なし
   */
  private refreshBrush(): void {
    if (!this.closed) {
      this.update();
    }
  }

  /**
   * 選択中の名称範囲を下書きへ開く。
   * @param なし
   * @returns なし
   */
  private beginShape(): void {
    const label = this.state.drawing.labels.find(
      /**
       * 選択した範囲を探す。
       * @param item 名称範囲
       * @returns 一致するか
       */
      item => item.id === this.selectedLabel,
    );
    if (!label) {
      return;
    }
    this.cancelGesture();
    this.tool = 'select';
    this.root.querySelector<HTMLInputElement>('.brush-size')!.value = '1';
    this.brush.beginShape(
      label.id,
      label.cells,
      { x: 0, y: 0 },
      this.applyShape.bind(this, label.id),
      this.notify.bind(this),
    );
    this.update();
  }

  /**
   * 確定形状を名称範囲へ反映する。
   * @param id 対象ID
   * @param cells 確定セル
   * @returns なし
   */
  private applyShape(id: string, cells: CellKey[]): void {
    const label = this.state.drawing.labels.find(
      /**
       * 編集対象を探す。
       * @param item 名称範囲
       * @returns 一致するか
       */
      item => item.id === id,
    );
    if (!label) {
      throw new Error('形状編集の対象が切り替わりました。');
    }
    const before = cloneDrawing(this.state);
    applyNameRangeCells(label, new Set(cells), 1, 'world');
    this.commit(before);
  }

  /**
   * 下書きまたは作品の履歴を操作できるか返す。
   * @param direction 履歴の方向
   * @returns 操作できるか
   */
  private canReplay(direction: HistoryDirection): boolean {
    if (this.brush.editingShape) {
      return this.brush.canReplayShape(direction);
    }
    return !!(this.workHistory ?? this.history).peek(direction);
  }

  /**
   * 図面から離れたポインターの配置ガイドを消す。
   * @param なし
   * @returns なし
   */
  private clearPlacementGuide(): void {
    this.placementPointer = null;
    this.requestRender();
  }

  /**
   * 名称設定のエラーを表示し、配置ツールに戻す。
   * @param error 発生したエラー
   * @returns なし
   */
  private placementError(error: Error): void {
    this.notify(error.message);
  }

  /**
   * ポインターの基準セルに名称範囲の仮配置を描く。
   * @param x 図面の横原点
   * @param y 図面の縦原点
   * @returns なし
   */
  private drawPlacementGuide(x: number, y: number): void {
    const pointer = this.placementPointer;
    if (this.tool !== 'name-place' || !pointer || this.gesture?.pan) {
      return;
    }
    const rect = this.canvas.getBoundingClientRect();
    const at = this.at(pointer);
    if (
      pointer.clientX < rect.left + CANVAS_METRICS.rulerPx ||
      pointer.clientY < rect.top + CANVAS_METRICS.rulerPx ||
      !this.inside(at)
    ) {
      return;
    }
    const cells = placementCells(this.state.drawing, at, this.placementShift);
    if (cells.length) {
      drawInitialPlacement(
        this.ctx,
        { origin: { x: 0, y: 0 }, cells },
        this.scale,
        x,
        y,
        this.canvas.clientWidth,
        this.canvas.clientHeight,
      );
    }
  }

  /**
   * 選択したセルから名称範囲を作成する。
   * @param cells 範囲セル
   * @param convertTerrain 元の地形を消すか
   * @returns 完了
   */
  private async createLabel(cells: CellKey[], convertTerrain = false): Promise<void> {
    const label = await editNameRange(
      this.dialog,
      'world',
      this.state.palette,
      cells,
      1,
      undefined,
      convertTerrain ? '地形を名称範囲に変換' : '名称範囲',
    );
    if (!label) {
      return;
    }
    const before = cloneDrawing(this.state);
    if (convertTerrain) {
      for (const at of cells) {
        paintTerrain(this.state.drawing, at);
      }
      this.selectedCell = null;
    }
    this.state.drawing.labels.push(label);
    this.nameCells.clear();
    this.selectedLabel = label.id;
    this.tool = 'select';
    this.commit(before);
  }
  /**
   * セル中央からの距離を確認して新規配置を始める。既存の目印はその場で編集する。
   * @param tool 配置ツール
   * @param at 基準セル
   * @returns 完了
   */
  private async placePoint(tool: 'region' | 'landmark' | 'comment', at: Cell): Promise<void> {
    this.clearStatus();
    const existing = tool === 'landmark' && landmarkAt(this.state.landmarks, at);
    if (existing) {
      this.selectedLandmark = existing.id;
      this.update();
      await this.editLandmark(existing);
      return;
    }
    const position = point(at.x, at.y, 1);
    if (hasNearbyWorldPoint(this.state, { position })) {
      this.notify('配置先から1基準セル以内に地域・目印・コメントがあります。');
      return;
    }
    if (tool === 'region') {
      await this.addRegion(position);
    } else if (tool === 'comment') {
      await this.editWorldComment({ commentTarget: 'world', position });
    } else {
      await this.editLandmark(
        { id: crypto.randomUUID(), name: '', subtitle: '', paletteId: 'standard', position },
        true,
      );
    }
  }

  /**
   * 名称・補足・ワールド色を入力して目印を確定する。
   * @param item 対象
   * @param creating 新規か
   * @returns 完了
   */
  private async editLandmark(item: WorldLandmark, creating = false): Promise<void> {
    const fields = nameSettingsFields(item.name, {
      subtitle: item.subtitle,
      writing: item.writing,
      size: { value: item.fontSize ?? DEFAULT_FONT_SIZE.map, minimum: 8 },
      section: '目印',
      display: [
        { id: 'showLabel', label: '名称を常に表示', type: 'switch', value: String(item.showLabel ?? true) },
        ...pointPositionFields(item.labelSide, item.labelGap),
      ],
    });
    if (creating) {
      fields.push({
        id: 'palette',
        label: '色（ワールド用パレット）',
        type: 'palette',
        value: item.paletteId,
        palette: this.state.palette,
      });
    }
    const values = await this.dialog.open(creating ? '目印を置く' : '表示を設定', fields);
    if (!values?.name.trim()) {
      return;
    }
    const before = cloneDrawing(this.state);
    item.name = values.name.trim();
    item.subtitle = values.subtitle.trim();
    item.writing = selectedWriting(values.writing);
    item.fontSize = Number(values.size);
    item.labelSide = selectedLabelSide(values.labelSide);
    if (values.labelGap) {
      item.labelGap = Number(values.labelGap);
    }
    item.showLabel = values.showLabel === 'true';
    if (creating) {
      item.paletteId = values.palette;
    }
    if (creating) {
      this.state.landmarks.push(item);
    }
    this.selectedLandmark = item.id;
    this.commit(before);
  }

  /**
   * 色の使用先をワールド内から取得する。
   * @param id 色ID
   * @returns 使用先の名称
   */
  private paletteUsages(id: string): string[] {
    const names: string[] = [];
    for (const item of this.state.landmarks) {
      if (item.paletteId === id) {
        names.push(`目印：${item.name}`);
      }
    }
    for (const item of this.state.drawing.labels) {
      if (item.paletteId === id) {
        names.push(`名称範囲：${item.name}`);
      }
    }
    return names;
  }

  /**
   * 使用中の色の削除と置換を確認する。
   * @param names 使用先
   * @returns 続行するか
   */
  private async confirmPaletteRemoval(names: string[]): Promise<boolean> {
    return !!(await this.dialog.open('使用中の色を削除', [], paletteUsageDescription(names), undefined, '削除'));
  }

  /**
   * 履歴で復元したワールドパレットを開く。
   * @param なし
   * @returns 完了
   */
  showHistoryPalette(): Promise<void> {
    return this.openPanel('palette');
  }

  /**
   * 履歴遷移中のポインタ入力を止める。
   * @param value 遷移中か
   * @returns なし
   */
  setHistoryBusy(value: boolean): void {
    this.root.inert = value || !!this.workSession?.stopped;
  }

  /**
   * 共通パレットを開き、編集の確定時にワールドの参照先へ反映する。
   * @param mount 埋め込み先
   * @returns 完了
   */
  private async editPalette(mount: MountPanel): Promise<void> {
    this.brush.cancel();
    const shared = await this.storage.sharedPalettes();
    await this.paletteEditor.open(
      shared,
      'world',
      undefined,
      {
        entries: this.state.palette,
        usages: this.paletteUsages.bind(this),
        confirm: this.confirmPaletteRemoval.bind(this),
        deletionIssue: this.paletteDeletionIssue.bind(this),
      },
      mount,
      this.applyWorldPalette.bind(this),
    );
  }

  /**
   * パレットをワールドの参照先へ反映する。
   * @param result 確定したパレット
   * @returns 反映できたか
   */
  private applyWorldPalette({ world: entries }: PaletteEditResult): boolean {
    if (!entries) {
      return false;
    }
    const before = cloneDrawing(this.state);
    const colors = new Map(
      entries.map(
        /**
         * 色IDの対応を作る。
         * @param item 色
         * @returns IDと定義
         */
        item => [item.id, item],
      ),
    );
    this.state.palette = entries;
    for (const item of this.state.landmarks) {
      if (!colors.has(item.paletteId)) {
        item.paletteId = entries[0].id;
      }
    }
    for (const item of this.state.drawing.labels) {
      const color = colors.get(item.paletteId ?? 'standard') ?? entries[0];
      item.paletteId = color.id;
      item.fillColor = color.color;
    }
    this.commit(before);
    return true;
  }
  /**
   * 作品のコメント状態を返す。
   * @param なし
   * @returns 独立した状態
   */
  commentsState(): {
    layers: import('../../features/comments/model.ts').ScenarioLayer[];
    data: import('../../features/comments/model.ts').CommentData;
    locked: string[];
  } {
    return {
      layers: structuredClone(this.state.scenarioLayers),
      data: structuredClone(this.state.commentData),
      locked: this.state.commentData.comments
        .filter(
          /**
           * 未検証の対象を調べる。
           * @param item コメント
           * @returns ロックか
           */
          item => !!item.regionId && this.validation.states.get(item.regionId)?.status !== 'ready',
        )
        .map(
          /**
           * IDを取る。
           * @param item コメント
           * @returns ID
           */
          item => item.commentId,
        ),
    };
  }
  /**
   * 一覧順を履歴外で更新する。
   * @param data 順番更新後のデータ
   * @returns なし
   */
  setCommentOrder(data: import('../../features/comments/model.ts').CommentData): void {
    if (this.storage.saving) {
      return;
    }
    for (const item of this.state.commentData.scenarioItems) {
      const next = data.scenarioItems.find(
        /**
         * 同じ項目を探す。
         * @param entry 項目
         * @returns 一致か
         */
        entry => entry.id === item.id,
      );
      if (next) {
        item.order = next.order;
      }
    }
    for (const item of this.state.commentData.comments) {
      const next = data.comments.find(
        /**
         * 同じコメントを探す。
         * @param entry コメント
         * @returns 一致か
         */
        entry => entry.commentId === item.commentId,
      );
      if (next) {
        item.order = next.order;
      }
    }
    this.update();
  }
  /**
   * ワールド上のコメントを選んで表示する。
   * @param comment 対象
   * @returns なし
   */
  jumpWorldComment(comment: WorkComment): void {
    if (this.tool === 'select') {
      this.clearStatus();
    }
    this.tool = 'select';
    this.measure = null;
    this.selectedComment = comment.commentId;
    this.selectedRegion = null;
    this.selectedLandmark = null;
    this.selectedLabel = null;
    this.selectedCell = null;
    this.update();
    const p = worldCommentMarker(this.state, this.scale, comment);
    this.stage.scrollTo(
      CANVAS_METRICS.rulerPx + VIEW_MARGIN + (p.x + 0.5) * this.scale - this.stage.clientWidth / 2,
      CANVAS_METRICS.rulerPx + VIEW_MARGIN + (p.y + 0.5) * this.scale - this.stage.clientHeight / 2,
    );
    this.canvas.focus({ preventScroll: true });
  }
  /**
   * コメントの地域を検証状態を確認して開く。
   * @param id 地域ID
   * @returns 開けたか
   */
  async openCommentRegion(id: string): Promise<boolean> {
    if (!this.storage.source || !this.onRegion || this.validation.states.get(id)?.status !== 'ready') {
      return false;
    }
    await this.openRegion(id);
    return true;
  }
  /**
   * 編集中のワールドパレットを返す。
   * @param なし
   * @returns 独立した色一覧
   */
  worldPalette(): import('../../features/palette/palette.ts').PaletteColor[] {
    return structuredClone(this.state.palette);
  }

  /**
   * 作品全体の色使用箇所を調べる。
   * @param scope パレット区分
   * @param id 色ID
   * @param regionId 編集中の地域ID
   * @param current 編集中の地域
   * @param sources 間取りの保存元
   * @returns 使用箇所
   */
  async sharedPaletteUsages(
    scope: 'map' | 'floorplan',
    id: string,
    regionId: string,
    current: MapDocument,
    sources: ReadonlyMap<string, PackageStore>,
  ): Promise<string[]> {
    const issue = this.paletteDeletionIssue();
    if (issue) {
      throw new Error(issue);
    }
    return this.storage.sharedPaletteUsages(scope, id, regionId, current, sources);
  }

  /**
   * ワールドの右端へボタン列を取り付ける。
   * @param なし
   * @returns なし
   */
  private attachPanels(): void {
    this.panels.attach(
      this.root.querySelector<HTMLElement>('.world-main')!,
      /**
       * ワールドの拡張機能を表示する。
       * @param なし
       * @returns 利用できるか
       */
      () => true,
    );
  }

  /**
   * ワールド単体の右端ボタンからパネルを開閉する。
   * @param id パネル
   * @returns なし
   */
  private toggleStandalonePanel(id: PanelId): void {
    if (id !== 'comments-list') {
      void this.openPanel(id, true).catch(
        /**
         * エラーを画面に表示する。
         * @param error エラー
         * @returns なし
         */
        error => this.notify(String(error)),
      );
    }
  }

  /**
   * ワールド側の拡張パネルを開く。
   * @param id パネル
   * @param toggle 同じパネルを閉じるか
   * @returns 表示完了
   */
  openPanel(id: Exclude<PanelId, 'comments-list'>, toggle = false): Promise<void> {
    if (id === 'draft-images') {
      return this.panels.open(
        id,
        this.draftImages.open.bind(
          this.draftImages,
          {
            name:
              /**
               * 最新の作品名を得る。
               * @param なし
               * @returns 作品名
               */
              () => this.state.info.name,
            target: { target: 'world' },
            grid: this.state.info,
            canvas: this.canvas,
            stage: this.stage,
            scale:
              /**
               * 現在のセル幅を得る。
               * @param なし
               * @returns 表示幅
               */
              () => this.scale,
            render: this.requestRender.bind(this),
            update: this.update.bind(this),
          },
          this.draftUsages.bind(this, undefined),
        ),
        toggle,
      );
    }
    if (id === 'travel-modes') {
      return this.travelPanel(toggle);
    }
    if (id === 'light-presets') {
      return this.panels.open(
        id,
        openLightPresets.bind(null, this.lightPresets, this.setLightPresets.bind(this)),
        toggle,
      );
    }
    const start =
      id === 'palette' ? this.editPalette : id === 'fixture-presets' ? this.editFixturePresets : this.editScenario;
    return this.panels.open(id, start.bind(this), toggle);
  }

  /**
   * 最新の地域名・施設名で下書きの全使用先を列挙する。
   * @param active 編集中の地域
   * @param places 対象の割り当て
   * @returns 表示名一覧
   */
  async draftUsages(active: { id: string; doc: MapDocument } | undefined, places: DraftPlacement[]): Promise<string[]> {
    const names: string[] = [];
    const floors = new Set<string>();
    const regions = new Set<string>();
    for (const p of places) {
      if (p.target === 'world') {
        names.push('ワールド');
      } else {
        (p.target === 'region' ? regions : floors).add(p.targetId);
      }
    }
    for (const region of this.state.regions) {
      const id = region.id;
      const current = active?.id === id ? active.doc : undefined;
      const name = current?.name ?? region.name ?? this.validation.states.get(id)?.name ?? id;
      if (regions.has(id)) {
        names.push(name);
      }
      if (!floors.size) {
        continue;
      }
      const source = current ? undefined : this.storage.draftUsageSource(id, floors);
      let doc = current;
      if (!doc && source) {
        try {
          doc = (await source.read()).document;
        } catch {
          for (const plan of source.ids) {
            if (floors.delete(plan)) {
              names.push(name + ' ＞ ' + plan);
            }
          }
        }
      }
      if (!doc) {
        continue;
      }
      for (const item of doc.facilities) {
        if (item.floorplanId && floors.delete(item.floorplanId)) {
          names.push((current?.name ?? region.name ?? doc.name) + ' ＞ ' + item.name);
        }
      }
    }
    return names;
  }

  /**
   * コメント操作に先立ってシナリオ構成を開く。
   * @param なし
   * @returns 編集完了
   */
  private configureScenario(): Promise<void> {
    return this.openPanel('scenario-settings');
  }

  /**
   * シナリオ構成の編集を処理する。
   * @param mount 埋め込み先
   * @returns 編集完了
   */
  private async editScenario(mount: MountPanel): Promise<void> {
    await scenarioDialog(
      new InputDialog(),
      this.state.scenarioLayers,
      this.notify.bind(this),
      this.state.commentData,
      mount,
      this.applyScenario.bind(this),
    );
  }

  /**
   * 確定した構成を反映し、開いたままフォームを更新する。
   * @param layers シナリオ構成
   * @returns なし
   */
  private applyScenario(layers: WorldState['scenarioLayers']): void {
    const before = cloneDrawing(this.state);
    this.state.scenarioLayers = layers;
    trimScenarioItems(this.state.commentData, layers.length);
    this.commit(before);
    queueMicrotask(
      /**
       * フォームの確定処理後に表示を更新する。
       * @param なし
       * @returns なし
       */
      () => {
        void this.panels.refresh(this.toggleStandalonePanel.bind(this));
      },
    );
  }

  /**
   * ワールドコメントの所属と内容を入力する。
   * @param target 新規配置位置または既存コメント
   * @returns 完了
   */
  private async editWorldComment(
    target: { commentTarget: 'world'; position: WorldPosition } | WorkComment,
  ): Promise<void> {
    const layers = this.state.scenarioLayers;
    const data = this.state.commentData;
    if (!layers.length) {
      void this.configureScenario();
      return;
    }
    try {
      const original = 'commentId' in target ? target : undefined;
      const input = await commentDialog(this.dialog, layers, data, original);
      if (!input) {
        return;
      }
      const before = cloneDrawing(this.state);
      applyComment(data, input, target, original);
      this.commit(before);
    } catch (error) {
      this.notify(error instanceof Error ? error.message : 'コメントを作成できません。');
    }
  }

  /**
   * 選択した対象の設定を変更する。
   * @param なし
   * @returns 完了
   */
  private async settings(): Promise<void> {
    const comment = this.state.commentData.comments.find(
      /**
       * 選択したコメントを探す。
       * @param item コメント
       * @returns 一致するか
       */
      item => item.commentId === this.selectedComment,
    );
    if (comment) {
      await this.editWorldComment(comment);
      return;
    }
    const region = this.state.regions.find(
      /**
       * 選択地域を探す。
       * @param item 地域
       * @returns 一致するか
       */
      item => item.id === this.selectedRegion,
    );
    if (region) {
      const name = region.name ?? this.regionSummaries.get(region.id)?.name;
      if (!name) {
        throw new Error('地域の名称を読み込めません。');
      }
      const values = await this.dialog.open(
        '表示を設定',
        nameSettingsFields(name, {
          writing: region.writing,
          size: { value: region.fontSize ?? DEFAULT_FONT_SIZE.map, minimum: 8 },
          section: '地域',
          display: [
            { id: 'showLabel', label: '名称を常に表示', type: 'switch', value: String(region.showLabel ?? true) },
            ...pointPositionFields(region.labelSide, region.labelGap),
          ],
        }),
      );
      if (!values?.name.trim()) {
        return;
      }
      const before = cloneDrawing(this.state);
      region.name = values.name.trim();
      region.writing = selectedWriting(values.writing);
      region.fontSize = Number(values.size);
      region.labelSide = selectedLabelSide(values.labelSide);
      if (values.labelGap) {
        region.labelGap = Number(values.labelGap);
      }
      region.showLabel = values.showLabel === 'true';
      this.commit(before);
      return;
    }
    const landmark = this.state.landmarks.find(
      /**
       * 選択中の目印を探す。
       * @param item 目印
       * @returns 一致するか
       */
      item => item.id === this.selectedLandmark,
    );
    if (landmark) {
      await this.editLandmark(landmark);
      return;
    }
    const label = this.state.drawing.labels.find(
      /**
       * 選択中の名称を探す。
       * @param item 名称範囲
       * @returns 対象か
       */
      item => item.id === this.selectedLabel,
    );
    if (label) {
      const edited = await editNameRange(this.dialog, 'world', this.state.palette, label.cells, 1, label, '表示を設定');
      if (edited) {
        const before = cloneDrawing(this.state);
        Object.assign(label, edited);
        this.commit(before);
      }
      return;
    }
  }
  /**
   * 選択中の目印または名称範囲にパレットの色を設定する。
   * @param なし
   * @returns 完了
   */
  private async selectPaletteColor(): Promise<void> {
    const landmark = this.state.landmarks.find(
      /**
       * 選択中の目印を探す。
       * @param item 目印
       * @returns 一致するか
       */
      item => item.id === this.selectedLandmark,
    );
    const label = this.state.drawing.labels.find(
      /**
       * 選択中の名称範囲を探す。
       * @param item 名称範囲
       * @returns 一致するか
       */
      item => item.id === this.selectedLabel,
    );
    if (!landmark && !label) {
      return;
    }
    const values = await this.dialog.open('色を選択', [
      {
        id: 'palette',
        label: '',
        type: 'palette',
        value: landmark?.paletteId ?? label?.paletteId ?? 'standard',
        palette: this.state.palette,
      },
    ]);
    if (!values) {
      return;
    }
    const color = this.state.palette.find(
      /**
       * 選ばれた色定義を取得する。
       * @param entry 色
       * @returns 一致するか
       */
      entry => entry.id === values.palette,
    );
    if (!color) {
      return;
    }
    const before = cloneDrawing(this.state);
    if (landmark) {
      landmark.paletteId = color.id;
    }
    if (label) {
      label.paletteId = color.id;
      label.fillColor = color.color;
    }
    this.commit(before);
  }
  /**
   * 選択した要素を削除する。
   * @param なし
   * @returns 完了
   */
  private async remove(): Promise<void> {
    const before = cloneDrawing(this.state);
    const doc = this.state.drawing;
    if (this.selectedComment) {
      this.state.commentData.comments = this.state.commentData.comments.filter(
        /**
         * 選択したコメントを除く。
         * @param item コメント
         * @returns 残すか
         */
        item => item.commentId !== this.selectedComment,
      );
      this.selectedComment = null;
    } else if (this.selectedRegion) {
      const id = this.selectedRegion;
      const name = this.regionSummaries.get(id)?.name ?? id;
      if (
        !(await this.dialog.open(
          '地域を削除',
          [],
          `「${name}」と配下の間取り・コメントを削除します。保存前なら元に戻せます。`,
          undefined,
          '地域を削除',
        ))
      ) {
        return;
      }
      this.state.regions = this.state.regions.filter(
        /**
         * 選択した地域を除く。
         * @param region 地域
         * @returns 残すか
         */
        region => region.id !== id,
      );
      this.state.commentData.comments = this.state.commentData.comments.filter(
        /**
         * 対象地域のコメントを除く。
         * @param comment コメント
         * @returns 残すか
         */
        comment => comment.regionId !== id,
      );
      this.selectedRegion = null;
    } else if (this.selectedLandmark) {
      this.state.landmarks = this.state.landmarks.filter(
        /**
         * 選択中の目印を除く。
         * @param item 目印
         * @returns 残すか
         */
        item => item.id !== this.selectedLandmark,
      );
    } else if (this.selectedLabel) {
      doc.labels = doc.labels.filter(
        /**
         * 選択中を除く。
         * @param item 名称範囲
         * @returns 残すか
         */
        item => item.id !== this.selectedLabel,
      );
    } else if (this.selectedCell) {
      paintTerrain(doc, key(this.selectedCell.x, this.selectedCell.y));
    }
    if (this.state.commentData.comments.length < before.commentData.comments.length) {
      pruneUnusedScenarioItems(this.state.commentData);
    }
    this.selectedLandmark = null;
    this.selectedLabel = null;
    this.selectedCell = null;
    this.commit(before);
  }
  /**
   * 拡張数と必要な広域承認を入力する。
   * @param edge 拡張辺
   * @returns 完了
   */
  private async extend(edge: Edge): Promise<void> {
    if (!['left', 'right', 'top', 'bottom'].includes(edge)) {
      return;
    }
    this.brush.cancel();
    this.cancelGesture();
    const remaining = WORLD_MAX - this.state.info[edge === 'left' || edge === 'right' ? 'cols' : 'rows'];
    if (!remaining) {
      this.notify('上限4096セルに達しています。');
      return;
    }
    const values = await this.dialog.open('空白の行・列を追加', [
      { id: 'count', label: '追加数', value: '1', type: 'number', min: 1, max: remaining },
    ]);
    if (!values) {
      return;
    }
    const count = Number(values.count);
    let approved = false;
    if (needsWideApproval(this.state, edge, count)) {
      const choice = await this.dialog.open(
        '広域ワールドへの拡張',
        [{ id: 'approved', label: '負荷の増大を理解し、広域ワールドを許可する', value: 'false', type: 'switch' }],
        '2049セル以上では描画・編集・保存時の負荷が増大する可能性があります。',
        undefined,
        '拡張',
      );
      if (choice?.approved !== 'true') {
        return;
      }
      approved = true;
    }
    this.measure = null;
    const before = cloneDrawing(this.state);
    extendWorld(this.state, edge, count, approved);
    this.selectedCell = null;
    this.commit(before);
  }
  /**
   * 操作を戻したワールドを表示する。
   * @param direction 操作方向
   * @param edit 作品履歴の対象
   * @returns なし
   */
  applyWorldHistory(direction: HistoryDirection, edit?: WorkEdit): void {
    this.brush.closeShape();
    this.brush.cancel();
    this.measure = null;
    this.cancelGesture();
    const previous = this.state;
    const approved = previous.info.wideWorldApproved;
    const previousComments = structuredClone(previous.commentData);
    const entry = edit ?? this.history.peek(direction);
    if (entry?.position.kind === 'draft') {
      this.draftImages.replay(entry, direction);
      if (!edit) {
        this.history.move(direction);
      }
      return;
    }
    if (!entry || entry.position.kind !== 'world') {
      return;
    }
    this.state = restore(previous, entry.delta, direction === 'undo' ? 'before' : 'after') as WorldState;
    if (entry.position.travelReferences) {
      this.storage.changeTravelModes(entry.position.travelReferences, direction === 'undo');
    }
    if (!edit) {
      this.history.move(direction);
    }
    retainCommentOrder(previousComments, this.state.commentData);
    this.state.info.wideWorldApproved ||= approved;
    reuseMapRendering(previous.drawing, this.state.drawing);
    this.selectedComment = null;
    this.selectedLandmark = null;
    this.selectedRegion = null;
    this.selectedLabel = null;
    this.selectedCell = null;
  }

  /**
   * 現在の作品に属する移動手段を得る。
   * @param なし
   * @returns 標準を含む一覧
   */
  get travelModes(): TravelMode[] {
    return this.state.travelModes;
  }

  /**
   * 表示中の編集と未表示の地域の参照を合わせて移動手段を編集する。
   * @param toggle 再選択時に閉じるか
   * @param active 表示中の地域
   * @param refresh 地域の再描画
   * @returns パネル終了
   */
  travelPanel(toggle: boolean, active?: { id: string; doc: MapDocument }, refresh?: () => void): Promise<void> {
    const editor = this;
    /**
     * ワールドと各地域で指定の移動手段を使う本数を調べる。
     * @param id 移動手段ID
     * @param railOnly 軌道用の解除だけを行うか
     * @param changes 削除を取り消すための地域別の参照記録
     * @returns 使用箇所。未検証の地域があればnull
     */
    function usages(
      id: string,
      railOnly: boolean,
      changes?: TravelReference[],
    ): { places: string[]; rails: string[] } | null {
      const rails: string[] = [];
      const places: string[] = [];
      let count = 0;
      for (const line of editor.state.drawing.routes ?? []) {
        if (line.travelModeId === id) {
          count++;
        }
      }
      if (count && !railOnly) {
        places.push(`ワールド　${count}本`);
      }
      for (const region of editor.state.regions) {
        const state = editor.validation.states.get(region.id);
        const current = active?.id === region.id ? active.doc : undefined;
        if (!current && (state?.status !== 'ready' || !state.routeModes)) {
          return null;
        }
        const railRoutes = current ? saveRailRoutes(current.railRoutes ?? []) : (state?.railRoutes ?? []);
        for (const [index, route] of railRoutes.entries()) {
          if (route.travelModeId !== id) {
            continue;
          }
          rails.push(`地域「${current?.name ?? region.name ?? state?.name ?? region.id}」　${route.name}`);
          changes?.push({ regionId: region.id, routeId: route.id, modeId: id, rail: { index, route } });
        }
        if (railOnly) {
          continue;
        }
        const routes = current ? new Map<string, string>() : state!.routeModes!;
        for (const line of current?.routes ?? []) {
          routes.set(line.id, line.travelModeId);
        }
        count = 0;
        for (const [routeId, modeId] of routes) {
          if (modeId === id) {
            changes?.push({ regionId: region.id, routeId, modeId });
            count++;
          }
        }
        if (count) {
          places.push(`地域「${current?.name ?? region.name ?? state?.name ?? region.id}」　${count}本`);
        }
      }
      return { places, rails };
    }
    /**
     * プリセットと全図面の割り当てを一つの履歴として反映する。
     * @param next 新しい一覧
     * @returns なし
     */
    function save(next: TravelMode[]): void {
      const removed = new Set<string>();
      const travelReferences: TravelReference[] = [];
      for (const mode of editor.travelModes) {
        const remaining = next.find(
          /**
           * 確定後も同じ手段があるか確認する。
           * @param entry 候補
           * @returns IDの一致
           */
          entry => entry.id === mode.id,
        );
        if (remaining && (!mode.railEligible || remaining.railEligible)) {
          continue;
        }
        if (mode.id === walking.id || !usages(mode.id, !!remaining, travelReferences)) {
          return;
        }
        if (!remaining) {
          removed.add(mode.id);
        }
      }
      const drawing = editor.state.drawing;
      const before = { ...editor.state, drawing: { ...drawing, routes: structuredClone(drawing.routes) } };
      editor.state.travelModes = cloneDrawing(next);
      for (const line of drawing.routes ?? []) {
        if (removed.has(line.travelModeId)) {
          line.travelModeId = walking.id;
        }
      }
      for (const line of active?.doc.routes ?? []) {
        if (removed.has(line.travelModeId)) {
          line.travelModeId = walking.id;
        }
      }
      if (active) {
        editor.storage.rememberActiveRailRoutes(active.id, active.doc);
      }
      editor.storage.changeTravelModes(travelReferences, false);
      if (active) {
        editor.storage.applyRailRoutes(active.id, active.doc);
      }
      (editor.workHistory ?? editor.history).record({ kind: 'world', travelReferences }, before, editor.state);
      editor.update();
      refresh?.();
    }
    return this.panels.open(
      'travel-modes',
      openTravelModes.bind(null, this.travelModes, usages, this.dialog, save),
      toggle,
    );
  }

  /**
   * 下書きと選択をリセットせずに再編集の表示を切り替える。
   * @param active 再編集中か
   * @returns なし
   */
  private setRouteEditing(active: boolean): void {
    this.currentTool = active ? 'set-route' : 'select';
    this.clearStatus();
    if (active) {
      focusToolCanvas(this.canvas);
    }
  }

  /**
   * 新規作成または再編集の下書きを確定・破棄する。
   * @param confirm 確定するか
   * @returns なし
   */
  private finishRoute(confirm: boolean): void {
    focusToolCanvas(this.canvas);
    this.clearStatus();
    if (confirm) {
      const error = this.lines.confirm(this.state.drawing, connectWorldMarkers.bind(null, this.state));
      if (error) {
        this.update();
        this.notify(error);
      }
      return;
    }
    this.lines.cancel();
    this.update();
  }

  /**
   * ルート編集前の配列をワールド履歴に渡す。
   * @param routes 編集前のルート
   * @returns なし
   */
  private commitRoutes(routes: LineRoute[]): void {
    this.commit({ ...this.state, drawing: { ...this.state.drawing, routes } });
  }

  /**
   * モードをまたぐ履歴更新後にワールドを描き直す。
   * @param なし
   * @returns なし
   */
  refreshHistory(): void {
    this.update();
  }

  /**
   * 対象地域へ履歴の適用に必要なモデルを読み込む。
   * @param id 地域ID
   * @returns 開けたか
   */
  async openHistoryRegion(id: string): Promise<boolean> {
    if (this.validation.states.get(id)?.status !== 'ready') {
      return false;
    }
    await this.openRegion(id);
    return true;
  }

  /**
   * 未接続の共有点が移動元に残っている場合も同じ操作で追従させる。
   * 離れていた記号を未接続の頂点へ戻した場合は移動先で結ぶ。途中で通過した頂点には接続しない。
   * @param origin 移動前の実座標
   * @param destination 移動後の実座標
   * @param connection 地域または目印の接続先ID
   * @returns なし
   */
  private connectMovedMarker(origin: Cell, destination: Cell, connection: NonNullable<PointDrag['connection']>): void {
    const routes = this.state.drawing.routes;
    if (!routes?.length) {
      return;
    }
    connectWorldMarkers(this.state, routes, [{ ...origin, ...connection }]);
    for (const line of routes) {
      for (const p of line.points) {
        if ('regionId' in connection ? p.regionId === connection.regionId : p.landmarkId === connection.landmarkId) {
          return;
        }
      }
    }
    connectWorldMarkers(this.state, routes, [{ ...destination, ...connection }]);
  }

  /**
   * マーカーを移動したときは頂点を追従させ、削除時は接続だけを外す。
   * @param なし
   * @returns なし
   */
  private followRouteMarkers(): void {
    for (const line of this.state.drawing.routes ?? []) {
      for (const p of line.points) {
        if (!p.regionId && !p.landmarkId) {
          continue;
        }
        const marker = p.regionId
          ? this.state.regions.find(
              /**
               * 接続地域を探す。
               * @param r 地域
               * @returns 一致するか
               */
              r => r.id === p.regionId,
            )
          : this.state.landmarks.find(
              /**
               * 接続目印を探す。
               * @param l 目印
               * @returns 一致するか
               */
              l => l.id === p.landmarkId,
            );
        if (marker) {
          Object.assign(p, worldPoint(marker.position));
        } else {
          delete p.regionId;
          delete p.landmarkId;
        }
      }
    }
  }

  /**
   * 整合性を保ち変更を履歴へ記録する。
   * @param before 編集前
   * @returns なし
   */
  private commit(before: WorldState): void {
    tileDrawing(this.state.drawing);
    if (this.state.drawing.routes?.length) {
      this.followRouteMarkers();
      const error = routeIssue(this.state.drawing.routes, this.state.drawing);
      if (error) {
        this.state = before;
        this.update();
        this.notify(error);
        return;
      }
    }
    const palette = JSON.stringify(before.palette) !== JSON.stringify(this.state.palette);
    (this.workHistory ?? this.history).record(
      { kind: 'world', ...(palette ? { palette: true } : {}) },
      before,
      this.state,
    );
    this.update();
  }
  /**
   * ワールドの状態をパレットの判定へ渡す。
   * @param なし
   * @returns パレットの判定条件
   */
  private toolPaletteContext(): ToolPaletteContext {
    return { state: 'world-edit', locked: this.brush.editingShape, excluded };
  }

  /**
   * 情報欄とツール、履歴操作を更新する。
   * @param なし
   * @returns なし
   */
  private update(): void {
    this.brush.invalidateFill();
    this.lines.bind({ routes: (this.state.drawing.routes ??= []), modes: this.travelModes });
    this.route.book = this.lines.book;
    if (this.suspended) {
      return;
    }
    window.dispatchEvent(new Event('work-comments-change'));
    const info = this.state.info;
    const doc = this.state.drawing;
    this.root.querySelector('[data-world-command=rename]')!.textContent = info.name;
    this.root.querySelector<HTMLElement>('.world-modified')!.hidden = !this.workHistory?.unsaved();
    document.title = documentTitle(info.name);
    inspectorSize(this.root.querySelector('.world-dimensions')!, info.cols, info.rows, info.cellKilometers, 'km');
    const northSelect = this.root.querySelector<HTMLSelectElement>('select')!;
    northSelect.value = info.north;
    syncDropdown(northSelect);
    updateToolPalette(this.root.querySelector('.world-tools')!, this.toolPaletteContext());
    for (const button of this.root.querySelectorAll<HTMLButtonElement>('[data-world-tool]')) {
      const selected = button.dataset.worldTool === this.tool;
      button.classList.toggle('active', selected);
      if (button.matches('wa-button')) {
        pressButton(button as unknown as ReturnType<typeof themedButton>, selected);
      } else {
        button.setAttribute('aria-pressed', String(selected));
      }
    }
    this.root.querySelector('.world-selection-tool')!.textContent =
      this.root.querySelector('[data-world-tool].active')?.getAttribute('data-label') ?? '';
    const shape = this.brush.editingShape;
    this.root.querySelector('.world-main')!.classList.toggle('shape-editing', shape);
    this.root.querySelector('.world-shape-actions')!.replaceChildren();
    this.brush.shapeControls(this.root.querySelector('.world-shape-actions')!, this.update.bind(this));
    if (shape) {
      this.root.querySelector('.world-selection-tool')!.textContent = '形状変更';
    }
    const brush = shape || Object.hasOwn(PAINTS, this.tool) || this.tool === 'erase' || this.tool === 'name-brush';
    this.root.querySelector<HTMLElement>('.world-brush-controls')!.hidden = !brush;
    this.root.querySelector<HTMLElement>('.world-erase-controls')!.hidden = this.tool !== 'erase';
    this.root.querySelector('.world-active-tool')!.textContent = shape
      ? '形状ブラシ'
      : (this.root.querySelector(`[data-world-tool="${this.tool}"]`)?.getAttribute('data-label') ?? '');
    this.input();
    this.root.querySelector<HTMLButtonElement>('[data-world-command=undo]')!.disabled = !this.canReplay('undo');
    this.root.querySelector<HTMLButtonElement>('[data-world-command=redo]')!.disabled = !this.canReplay('redo');
    const label = doc.labels.find(
      /**
       * 選択対象を探す。
       * @param item 名称範囲
       * @returns 対象か
       */
      item => item.id === this.selectedLabel,
    );
    const material = this.selectedCell ? doc.paint[key(this.selectedCell.x, this.selectedCell.y)] : undefined;
    const landmark = this.state.landmarks.find(
      /**
       * 選択中の目印を探す。
       * @param item 目印
       * @returns 一致するか
       */
      item => item.id === this.selectedLandmark,
    );
    const selectionInfo = this.root.querySelector<HTMLElement>('.world-selection')!;
    if (landmark) {
      inspectorSelection(selectionInfo, '目印', landmark.name, landmark.subtitle);
    } else if (label) {
      inspectorSelection(selectionInfo, '名称範囲', label.name, label.subtitle);
    } else {
      inspectorSelection(selectionInfo, material ? PAINTS[material].name : '選択されていません');
    }
    const selectedComment = this.state.commentData.comments.find(
      /**
       * 選択中のコメントを探す。
       * @param item コメント
       * @returns 一致するか
       */
      item => item.commentId === this.selectedComment,
    );
    if (selectedComment) {
      const path: (string | number)[] = [];
      let item = this.state.commentData.scenarioItems.find(
        /**
         * コメントの所属項目を探す。
         * @param entry 項目
         * @returns 一致するか
         */
        entry => entry.id === selectedComment.scenarioItemId,
      );
      while (item) {
        path.unshift(item.value);
        item = this.state.commentData.scenarioItems.find(
          /**
           * 親項目を探す。
           * @param entry 項目
           * @returns 一致するか
           */
          entry => entry.id === item?.parentId,
        );
      }
      const selection = this.root.querySelector<HTMLElement>('.world-selection')!;
      const memo = commentPreviewElement(selectedComment.memo);
      inspectorSelection(selection, 'コメント', path.join('/'));
      if (memo) {
        selection.append(memo);
      }
    }
    if (this.selectedRegion) {
      const summary = this.regionSummaries.get(this.selectedRegion);
      const name =
        this.state.regions.find(
          /**
           * 選択地域を探す。
           * @param item 地域
           * @returns 一致するか
           */
          item => item.id === this.selectedRegion,
        )?.name ?? summary?.name;
      const validation = this.validation.states.get(this.selectedRegion);
      const details =
        validation?.status === 'error'
          ? `検証失敗：${validation.error}`
          : validation?.status === 'checking'
            ? '検証中'
            : summary
              ? `${summary.cols}列 × ${summary.rows}行\n${summary.cols * MAP_CELL_METERS} m × ${summary.rows * MAP_CELL_METERS} m`
              : summary === null
                ? '地域情報を読み込めません'
                : '';
      inspectorSelection(selectionInfo, '地域', name, undefined, details);
    }
    const thumbnail = this.root.querySelector<HTMLImageElement>('.world-region-thumbnail')!;
    const thumbnailUrl = this.selectedRegion ? this.regionThumbnails.get(this.selectedRegion) : undefined;
    // 他地域の検証通知が押下中に届いても、ボタンの内容を作り直さずクリックを保つ。
    const openRegion = this.root.querySelector<HTMLButtonElement>('.world-info [data-world-command=open-region]')!;
    openRegion.hidden = !this.selectedRegion || !this.onRegion;
    openRegion.disabled = !this.selectedRegion || this.validation.states.get(this.selectedRegion)?.status !== 'ready';
    const contextOpen = this.root.querySelector<HTMLButtonElement>('.world-context [data-world-command=open-region]');
    if (contextOpen) {
      contextOpen.disabled =
        !this.selectedRegion || this.validation.states.get(this.selectedRegion)?.status !== 'ready';
    }
    thumbnail.hidden = !thumbnailUrl;
    if (thumbnailUrl && thumbnail.src !== thumbnailUrl) {
      thumbnail.src = thumbnailUrl;
    }
    inspectorDetail(
      this.root.querySelector('.world-selection-distance')!,
      this.tool === 'measure' ? this.measurementLabel() : '',
    );
    const settings = this.root.querySelector<HTMLButtonElement>('.world-info [data-world-command=settings]')!;
    settings.hidden = !this.selectedComment && !this.selectedRegion && !landmark && !label;
    settings.textContent = this.selectedComment ? 'コメントを編集' : '表示を設定';
    const remove = this.root.querySelector<HTMLButtonElement>('.world-info [data-world-command=delete]')!;
    remove.hidden = !this.selectedComment && !this.selectedRegion && !landmark && !label && !material;
    remove.textContent = this.selectedComment
      ? 'コメントを削除'
      : this.selectedRegion
        ? '地域を削除'
        : landmark
          ? '目印を削除'
          : label
            ? '名称範囲を削除'
            : '地形を削除';
    this.root.querySelector<HTMLButtonElement>('.world-info [data-world-command=palette-select]')!.hidden =
      !label && !landmark;
    const nameActions = this.root.querySelector<HTMLElement>('.world-name-actions')!;
    nameActions.replaceChildren();
    if (label || material) {
      const action = label ? ['name-edit', '形状を変更'] : ['terrain-to-name', '名称範囲に変換'];
      const button = themedButton(action[1]);
      button.disabled = !label && excluded.has('name-place');
      button.dataset.worldCommand = action[0];
      nameActions.append(button);
      if (label) {
        const reset = themedButton('名称を中央に戻す');
        reset.dataset.worldCommand = 'name-center';
        nameActions.append(reset);
      }
    }
    const actions = this.root.querySelector<HTMLElement>('.world-pen-actions')!;
    actions.replaceChildren();
    if (!shape) {
      this.brush.controls(actions);
    }
    if (this.tool === 'route') {
      selectionInfo.style.whiteSpace = 'pre-line';
      selectionInfo.replaceChildren(this.route.description(doc));
      if (this.route.walk || this.route.addingWaypoint) {
        const via = themedButton(this.route.waypointAction, this.waypoint.bind(this));
        via.disabled = !this.route.addingWaypoint && this.route.waypointLimitReached;
        actions.append(via);
      }
      actions.append(themedButton('ルート探索を解除', this.endRoute.bind(this)));
    } else {
      this.lines.inspector(
        selectionInfo,
        actions,
        this.dialog,
        this.update.bind(this),
        doc.cellMeters,
        this.finishRoute.bind(this),
      );
    }
    this.syncCommands();
    this.requestRender();
  }
  /**
   * 作図や入力の途中か確認する。
   * @param なし
   * @returns フィルターを固定するか
   */
  filterLocked(): boolean {
    return !!(
      this.suspended ||
      this.storage.saving ||
      this.brush.editing ||
      this.lines.editing ||
      this.gesture ||
      this.nameCells.size ||
      document.querySelector('dialog[open]:not(.embedded-panel)')
    );
  }

  /**
   * ワールド再開時や設定変更時に対象外の選択とツールを解除する。
   * @param なし
   * @returns なし
   */
  applyFilter(): void {
    if (excluded.has(this.tool)) {
      this.tool = 'select';
      this.brush.cancel();
      this.placementPointer = null;
    }
    if (excluded.has('region')) {
      this.selectedRegion = null;
    }
    if (excluded.has('landmark')) {
      this.selectedLandmark = null;
    }
    if (excluded.has('name-place')) {
      this.selectedLabel = null;
    }
    if (excluded.has('comment')) {
      this.selectedComment = null;
    }
    if (excluded.has('set-route')) {
      this.lines.reset();
    }
    const at = this.selectedCell;
    if (at && excluded.has(this.state.drawing.paint[key(at.x, at.y)] ?? '')) {
      this.selectedCell = null;
    }
    const context = this.root.querySelector<HTMLElement>('.world-context');
    if (context) {
      context.hidden = true;
    }
    this.update();
  }

  /**
   * テキスト入力とワールド編集に合わせてOSメニューを更新する。
   * @param なし
   * @returns なし
   */
  syncCommands(): void {
    if (this.suspended) {
      return;
    }
    publishFilter(this.filterLocked());
    const focused = document.activeElement;
    const text =
      isThemedTextInput(focused) ||
      focused instanceof HTMLTextAreaElement ||
      (focused instanceof HTMLInputElement && !['range', 'checkbox', 'color'].includes(focused.type));
    window.desktop?.setCommandState({
      created: true,
      stopped: this.workSession?.stopped,
      worldActive: true,
      undo: text || !!this.canReplay('undo'),
      redo: text || !!this.canReplay('redo'),
      rename: true,
      selectAll: text,
      copy: text,
      paste: text,
      textEditing: text,
      cut: text,
      busy: this.storage.saving,
    });
  }
  /**
   * 案内を画面に表示する。
   * @param text 案内文
   * @returns なし
   */
  notify(text: string): void {
    this.root.querySelector('.world-status')!.textContent = text;
  }

  /**
   * ワールドの操作メッセージを消す。
   * @param なし
   * @returns なし
   */
  private clearStatus(): void {
    this.notify('');
  }
  /**
   * 地域・間取りを検証中か判定する。
   * @param なし
   * @returns 検証中ならtrue
   */
  validatingRegions(): boolean {
    return this.validation.running();
  }
  /**
   * 地域検証の状態からパレット削除の可否を調べる。
   * @param なし
   * @returns 削除不可の理由、可能ならnull
   */
  private paletteDeletionIssue(): string | null {
    for (const state of this.validation.states.values()) {
      if (state.status === 'checking') {
        return '地域を検証中のため、パレットの色は削除できません。';
      }
    }
    for (const [id, state] of this.validation.states) {
      if (state.status === 'error') {
        return `検証に失敗した地域があります。修復後に削除してください。\n${this.regionSummaries.get(id)?.name ?? id}\n${state.error ?? ''}`;
      }
    }
    return null;
  }
  /**
   * 指定セルに空の地域を追加する。
   * @param position 配置可能なセル中央の位置
   * @returns 完了
   */
  private async addRegion(position: WorldPosition): Promise<void> {
    try {
      const values = await this.dialog.open(
        '地域を作成',
        [
          { id: 'name', label: '地域名', value: '新しい地域' },
          {
            id: 'cols',
            label: `列数（${MAP_MIN_SIZE}〜${MAP_MAX_SIZE}）`,
            value: String(MAP_INITIAL_SIZE),
            type: 'number',
            min: MAP_MIN_SIZE,
            max: MAP_MAX_SIZE,
          },
          {
            id: 'rows',
            label: `行数（${MAP_MIN_SIZE}〜${MAP_MAX_SIZE}）`,
            value: String(MAP_INITIAL_SIZE),
            type: 'number',
            min: MAP_MIN_SIZE,
            max: MAP_MAX_SIZE,
          },
        ],
        '',
        regionCreateNote,
        '作成',
      );
      if (!values) {
        return;
      }
      if (!values.name.trim() || values.name.trim().length > 300) {
        throw new Error('地域名は1〜300文字で入力してください。');
      }
      const id = await this.storage.addRegion(position, values.name.trim(), Number(values.cols), Number(values.rows));
      if (!id) {
        return;
      }
      this.tool = 'select';
      this.selectedRegion = id;
      await this.loadRegionSummary(id);
      this.update();
    } catch (error) {
      this.notify(error instanceof Error ? error.message : '地域を作成できませんでした。');
    }
  }
  /**
   * デスクトップの作業領域でモード移動できるか返す。
   * @param なし
   * @returns 作業領域を使うならtrue
   */
  usesDrafts(): boolean {
    return this.storage.usesDrafts();
  }
  /**
   * 地域を退避し、確定後に作品の共有編集情報を更新する。
   * @param id 地域ID
   * @param doc 地域と編集中の間取り
   * @param ids 間取りID
   * @param sources 未展開間取りの保存元
   * @param leavingRegion ワールドへ戻るか
   * @returns 完了
   */
  stageRegion(
    id: string,
    doc: MapDocument,
    ids: ReadonlyMap<string, string>,
    sources: ReadonlyMap<string, PackageStore>,
    leavingRegion: boolean,
  ): Promise<void> {
    return this.storage.stageRegion(id, doc, ids, sources, leavingRegion);
  }
  /**
   * 履歴が参照する未展開間取りの元データを保持する。
   * @param regionId 地域ID
   * @param sources 間取りの保存元
   * @returns なし
   */
  rememberHistorySources(regionId: string, sources: ReadonlyMap<string, PackageStore>): void {
    return this.storage.rememberHistorySources(regionId, sources);
  }
  /**
   * 現在の保存元にない間取りを履歴から復元するときに使用する。
   * @param regionId 地域ID
   * @returns 元データの対応
   */
  historySources(regionId: string): ReadonlyMap<string, PackageStore> | undefined {
    return this.storage.historySources(regionId);
  }
  /**
   * 削除直前の使用箇所を現在の退避データも含めて記録する。
   * @param regionId 編集中の地域
   * @param current 編集中の文書
   * @param sources 間取りの保存元
   * @param next 確定するパレット
   * @returns 削除される色の使用箇所
   */
  paletteRemovalReferences(
    regionId: string,
    current: MapDocument,
    sources: ReadonlyMap<string, PackageStore>,
    next: MapDocument['palettes'],
  ): Promise<PaletteReferenceChange[]> {
    return this.storage.paletteRemovalReferences(regionId, current, sources, next);
  }
  /**
   * 色参照を拾い直し、成功した地域をまとめて退避先に登録する。
   * @param regionId 表示中の地域
   * @param current 復元候補
   * @param sources 間取りの保存元
   * @param changes 作品全体の色参照差分
   * @param side 復元する側
   * @returns 完了
   */
  replayPaletteReferences(
    regionId: string,
    current: MapDocument,
    sources: ReadonlyMap<string, PackageStore>,
    changes: readonly PaletteReferenceChange[],
    side: 'before' | 'after',
  ): Promise<void> {
    return this.storage.replayPaletteReferences(regionId, current, sources, changes, side);
  }
  /**
   * 地域名の上書き値を取得する。
   * @param id 地域ID
   * @returns 編集中の地域名
   */
  regionName(id: string): string | undefined {
    return this.storage.regionName(id);
  }
  /**
   * 編集中の共有パレットを地域に反映する。
   * @param doc 地域モデル
   * @returns なし
   */
  applyDraftPalettes(doc: MapDocument): void {
    return this.storage.applyDraftPalettes(doc);
  }
  /**
   * 現在の作品の共有建具プリセットを返す。
   * @param なし
   * @returns 独立した一覧
   */
  fixturePresets(): PresetCollection {
    return this.storage.fixturePresets();
  }
  /**
   * 履歴から建具プリセットを復元して作業領域へ確定する。
   * @param edit 履歴
   * @param direction 操作方向
   * @returns 完了
   */
  applyPresetHistory(edit: WorkEdit, direction: HistoryDirection): Promise<void> {
    return this.storage.applyPresetHistory(edit, direction);
  }
  /**
   * 編集中の作品へ共有プリセットを確定する。
   * @param presets 確定する一覧
   * @param deferSave 作品の保存を確認完了まで保留するか
   * @returns 確定できたか
   */
  saveFixturePresets(presets: PresetCollection, deferSave = false): Promise<boolean> {
    return this.storage.saveFixturePresets(presets, deferSave);
  }
  /**
   * 地域から作品全体を保存し、成功した保存元を引き継ぐ。
   * @param id 地域ID
   * @param doc 編集文書
   * @param ids 施設と間取りの対応
   * @param sources 間取りの保存元
   * @param target 保存要求
   * @param presets 保存する共有建具プリセット
   * @returns 保存後の作品と地域保存元、取消時はnull
   */
  saveRegion(
    id: string,
    doc: MapDocument,
    ids: ReadonlyMap<string, string>,
    sources: ReadonlyMap<string, PackageStore>,
    target: ProjectSave,
    presets?: PresetCollection,
  ): Promise<{ work: WorkPackage; store: PackageStore } | null> {
    return this.storage.saveRegion(id, doc, ids, sources, target, presets);
  }
  /**
   * 作品の全体を検証して保存する。
   * @param mode 保存方法
   * @returns 保存できたか
   */
  async save(mode: 'save' | 'save-as'): Promise<boolean> {
    const saved = await this.storage.save(mode);
    if (this.brush.editingShape) {
      this.requestRender();
    }
    return saved;
  }
  /**
   * 切替前の保存に成功した時点の作品を再表示用に渡す。
   * @param なし
   * @returns 保存済み作品
   */
  savedWork(): WorkPackage {
    if (!this.storage.source) {
      throw new Error('保存済みの作品を取得できませんでした。');
    }
    return this.storage.source;
  }
  /**
   * 作品を保存中か確認する。
   * @param なし
   * @returns 保存中ならtrue
   */
  isSaving(): boolean {
    return this.storage.isSaving();
  }
  /**
   * 最後に保存した状態との差分を調べる。
   * @param なし
   * @returns 未保存の変更があるか
   */
  hasUnsavedChanges(): boolean {
    return this.storage.hasUnsavedChanges();
  }

  /**
   * 編集中の作品を軽量な識別情報で返す。
   * @param なし
   * @returns 作品セッションIDと現在の作品名
   */
  mcpWork() {
    return { id: this.mcpWorkId, name: this.state.info.name };
  }

  /**
   * 作品コメントの読み取り元を取得する。
   * @param なし
   * @returns 現在の構成とコメント
   */
  mcpComments() {
    return { layers: this.state.scenarioLayers, data: this.state.commentData };
  }

  /**
   * 対象地域の検証状況を取得する。
   * @param id 地域ID
   * @returns 検証状態
   */
  mcpRegionStatus(id: string) {
    return this.validation.states.get(id)?.status ?? 'missing';
  }

  /**
   * 図面を切り替えずに最新の地域と未展開間取りの参照元を読む。
   * @param id 地域ID
   * @returns 独立した地域モデル
   */
  async mcpRegion(id: string) {
    if (
      this.mcpRegionStatus(id) !== 'ready' ||
      !this.state.regions.some(
        /**
         * 所属を確認する。
         * @param region 地域
         * @returns 一致
         */
        region => region.id === id,
      )
    ) {
      throw new Error('地域を参照できません。検証状態を確認してください。');
    }
    const region = await this.storage.readRegion(id, true);
    region.document.name = this.regionName(id) ?? region.document.name;
    this.applyDraftPalettes(region.document);
    return region;
  }

  /**
   * MCPの照会時点のワールド探索を得る。
   * @param なし
   * @returns 画面の探索状態
   */
  mcpRoute(): RegionRoute {
    return this.route;
  }

  /**
   * PNG用のワールド描画モデルを読む。
   * @param なし
   * @returns 描画面・マーカー・配色
   */
  mcpDrawing() {
    const { drawing, regions, landmarks, palette } = this.state;
    return { drawing, regions, landmarks, palette, names: this.regionSummaries };
  }

  /**
   * ワールドの登録場所を照会用に取り出す。
   * @param name 照会名
   * @param args 照会条件
   * @returns 対象一覧
   */
  mcpPlaces(name: string, args: PlaceArgs) {
    return worldPlaces(this.state, this.regionSummaries, name, args);
  }

  /**
   * ワールドの選択と表示範囲を編集状態から読む。
   * @param なし
   * @returns 現在地の情報
   */
  mcpContext() {
    const { info, regions, landmarks, drawing } = this.state;
    let selection = null;
    if (this.lines.selected) {
      selection = { kind: 'route', id: this.lines.selected.id };
    } else if (this.selectedComment) {
      selection = { kind: 'comment', id: this.selectedComment };
    } else if (this.selectedRegion) {
      const item = regions.find(
        /**
         * 選択中の地域を探す。
         * @param entry 地域
         * @returns 一致するか
         */
        entry => entry.id === this.selectedRegion,
      );
      selection = {
        kind: 'region',
        id: this.selectedRegion,
        name: item?.name || this.regionSummaries.get(this.selectedRegion)?.name || null,
      };
    } else if (this.selectedLandmark) {
      const item = landmarks.find(
        /**
         * 選択中の地点を探す。
         * @param entry 地点
         * @returns 一致するか
         */
        entry => entry.id === this.selectedLandmark,
      );
      selection = { kind: 'landmark', id: this.selectedLandmark, name: item?.name };
    } else if (this.selectedLabel) {
      const item = drawing.labels.find(
        /**
         * 選択中の名称を探す。
         * @param entry 名称範囲
         * @returns 一致するか
         */
        entry => entry.id === this.selectedLabel,
      );
      selection = { kind: 'label', id: this.selectedLabel, name: item?.name };
    } else if (this.selectedCell) {
      selection = { kind: 'cell', cell: this.selectedCell };
    }
    return {
      work: this.mcpWork(),
      mode: 'world',
      tool: this.tool,
      north: info.north,
      cellKilometers: info.cellKilometers,
      pointing: this.pointing.snapshot(),
      selection,
      viewport: editorViewport(this.stage, this.scale, { workId: this.mcpWorkId, mode: 'world' }, info),
    };
  }

  /**
   * ワールド全体をPNGで出力する。
   * @param なし
   * @returns 完了
   */
  private async exportPNG(): Promise<void> {
    const state = this.state;
    const marker = [...state.landmarks, ...state.regions].find(
      /**
       * 選択した地点を探す。
       * @param item 地点
       * @returns 選択中か
       */
      item => item.id === this.selectedLandmark || item.id === this.selectedRegion,
    );
    const label = state.drawing.labels.find(
      /**
       * 選択した範囲を探す。
       * @param item 名称範囲
       * @returns 選択中か
       */
      item => item.id === this.selectedLabel,
    );
    const comment =
      this.selectedComment &&
      state.commentData.comments.find(
        /**
         * 選択コメントを識別する。
         * @param item コメント
         * @returns 選択中か
         */
        item => item.commentId === this.selectedComment,
      );
    const location = comment ? comment.position : marker?.position;
    const at = this.selectedCell;
    const center = label
      ? shapeCenter(label, 1)
      : location
        ? worldPoint(location)
        : at
          ? { x: at.x + 0.5, y: at.y + 0.5 }
          : undefined;
    const options = await exportOptions(this.dialog, 'world', state.info, exportView(this.stage, this.scale, center), [
      state.info.name,
    ]);
    if (!options) {
      return;
    }
    const blob = await renderPNG(
      options.frame,
      /**
       * ワールドを描く。
       * @param ctx 描画先
       * @param scale 倍率
       * @param ox 原点X
       * @param oy 原点Y
       * @returns なし
       */
      (ctx, scale, ox, oy) => {
        drawDocument(ctx, state.drawing, scale, ox, oy, options.content);
        if (options.content.includeRoutes) {
          drawSavedRoutes(ctx, state.drawing, scale, ox, oy);
        }
        drawLandmarks(
          ctx,
          state.landmarks,
          state.palette,
          scale,
          ox,
          oy,
          null,
          Number(options.content.includeLandmarkNames),
        );
        drawRegionPoints(
          ctx,
          state.regions,
          this.regionSummaries,
          scale,
          ox,
          oy,
          null,
          undefined,
          Number(options.content.includeRegionNames),
        );
      },
      { north: state.info.north, cell: { size: state.info.cellKilometers, unit: 'km' } },
    );
    if (await options.save(blob)) {
      this.notify('PNGを書き出しました。');
    }
  }
  /**
   * 履歴から建具プリセットのパネルを開く。
   * @param なし
   * @returns 表示完了
   */
  showFixturePresets(): Promise<void> {
    return this.openPanel('fixture-presets');
  }

  /**
   * 建具プリセットを編集する。
   * @param mount 埋め込み先
   * @returns 編集完了
   */
  private editFixturePresets(mount: MountPanel): Promise<void> {
    return this.fixturePresetEditor.open(this.fixturePresets(), this.saveFixturePresets.bind(this), mount);
  }
  /**
   * 現在の表示位置を保存用の状態へ添える。
   * @param なし
   * @returns 保存用ワールド
   */
  private stateWithViewport(): WorldState {
    return {
      ...cloneDrawing(this.state),
      viewport: this.suspendedViewport ?? {
        zoom: this.scale / 16,
        left: this.stage.scrollLeft,
        top: this.stage.scrollTop,
      },
    };
  }
  /**
   * 選択した地域の概要を保存元から取得する。
   * @param id 地域ID
   * @returns 完了
   */
  private async loadRegionSummary(id: string): Promise<void> {
    if (this.regionSummaries.has(id)) {
      return;
    }
    const preview = this.storage.regionPreview(id);
    if (!preview) {
      return;
    }
    /**
     * 表示先と保存元の両方を確認する。
     * @param なし
     * @returns 表示に使えるか
     */
    const current = (): boolean => !this.closed && preview.current();
    try {
      const summary = await preview.readSummary();
      if (!current()) {
        return;
      }
      this.regionSummaries.set(id, summary);
      const bytes = await preview.readThumbnail();
      if (!current()) {
        return;
      }
      const url = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
      const image = new Image();
      image.src = url;
      try {
        await image.decode();
        if (!current() || this.regionThumbnails.has(id)) {
          URL.revokeObjectURL(url);
        } else {
          this.regionThumbnails.set(id, url);
        }
      } catch {
        URL.revokeObjectURL(url);
        throw new Error('地域サムネイルを表示できません。');
      }
    } catch {
      if (current()) {
        this.regionSummaries.set(id, null);
      }
    }
    if (current()) {
      if (this.selectedRegion === id) {
        this.update();
      } else {
        this.requestRender();
      }
    }
  }
  /**
   * 表示更新を次のフレームへまとめる。
   * @param なし
   * @returns なし
   */
  private requestRender(): void {
    if (this.closed || this.suspended || this.frame !== null) {
      return;
    }
    this.frame = requestAnimationFrame(this.render.bind(this));
  }
  /**
   * 地域への遷移中はワールドを保持して操作を休止する。
   * @param なし
   * @returns なし
   */
  suspend(): void {
    this.cancelGesture();
    this.brush.closeShape();
    this.brush.cancel();
    this.tool = 'select';
    this.lines.reset();
    this.route.clear();
    this.measure = null;
    this.nameCells.clear();
    this.placementPointer = null;
    this.suspendedViewport = { zoom: this.scale / 16, left: this.stage.scrollLeft, top: this.stage.scrollTop };
    this.suspended = true;
    this.root.style.display = 'none';
    window.removeEventListener('keydown', this.keyListener);
    window.removeEventListener('keyup', this.keyListener);
    document.removeEventListener('pen-brush-change', this.penListener);
    this.resize.disconnect();
    if (this.frame !== null) {
      cancelAnimationFrame(this.frame);
    }
    this.frame = null;
  }
  /**
   * 保持していたワールドの表示と操作を再開する。
   * @param なし
   * @returns なし
   */
  resume(): void {
    this.clearStatus();
    this.attachPanels();
    this.suspended = false;
    this.root.style.display = '';
    document.querySelector<HTMLElement>('.shell')!.style.display = 'none';
    if (this.suspendedViewport) {
      this.stage.scrollTo(this.suspendedViewport.left, this.suspendedViewport.top);
    }
    this.suspendedViewport = null;
    window.addEventListener('keydown', this.keyListener);
    window.addEventListener('keyup', this.keyListener);
    document.addEventListener('pen-brush-change', this.penListener);
    this.resize.observe(this.stage);
    this.applyFilter();
    if (this.storage.hasRegionDrafts()) {
      this.notify('未保存の編集を作業領域に保持しています。');
    }
  }
  /**
   * 現在のワールドをキャンバスへ表示する。
   * @param なし
   * @returns なし
   */
  private render(): void {
    this.frame = null;
    if (!this.suspended) {
      publishFilter(this.filterLocked());
    }
    renderWorldViewport({
      draft: this.draftImages.layer({ target: 'world' }, this.requestRender.bind(this)),
      drawLines: this.drawLines.bind(this),
      root: this.root,
      stage: this.stage,
      extent: this.extent,
      canvas: this.canvas,
      ctx: this.ctx,
      state: this.state,
      scale: this.scale,
      tool: this.tool,
      nameCells: this.nameCells,
      gesture: this.gesture,
      drawPlacement: this.drawPlacementGuide.bind(this),
      selectedLabel: this.brush.editingShape ? null : this.selectedLabel,
      selectedLandmark: this.selectedLandmark,
      selectedComment: this.selectedComment,
      selectedRegion: this.selectedRegion,
      regionSummaries: this.regionSummaries,
      regionValidation: this.validation.states,
      brush: this.brush,
      drawMeasurement: this.drawMeasurement.bind(this),
    });
    if (this.tool === 'pointing') {
      this.pointing.draw(this.ctx, canvasOrigin({ x: this.stage.scrollLeft, y: this.stage.scrollTop }), this.scale);
    }
  }

  /**
   * 経由地の連続入力を切り替える。
   * @param なし
   * @returns なし
   */
  private waypoint() {
    this.route.toggleWaypoints();
    this.update();
    this.canvas.focus();
  }
  /**
   * 探索を終了する。
   * @param なし
   * @returns なし
   */
  private endRoute() {
    this.tool = 'select';
    this.update();
    this.canvas.focus();
  }
  /**
   * 設定ルートと探索中の行程を描く。
   * @param x 原点横
   * @param y 原点縦
   * @returns なし
   */
  private drawLines(x: number, y: number) {
    this.ctx.save();
    if (displayExcluded.has('set-route')) {
      this.ctx.globalAlpha *= filteredOpacity;
    }
    this.lines.draw(this.ctx, this.scale, x, y, this.tool === 'set-route' || this.tool === 'route');
    this.ctx.restore();
    if (this.tool === 'route') {
      this.route.feedback?.layout(
        x,
        y,
        this.scale,
        this.state.drawing.cols * this.scale,
        this.state.drawing.rows * this.scale,
      );
    }
    if (this.tool === 'route') {
      drawRoute(this.ctx, [], this.route.stops, this.scale, x, y, this.route.walk?.edges ?? [], []);
    }
  }

  /**
   * 計測値をセル数とkmで表示する。
   * @param なし
   * @returns 計測結果
   */
  private measurementLabel(): string {
    return this.measure ? formatMeasurement(this.measure, 'セル', this.state.info.cellKilometers, 'km') : '';
  }

  /**
   * 計測線・両端・距離ラベルを表示位置に合わせて描く。
   * @param ox 横原点
   * @param oy 縦原点
   * @returns なし
   */
  private drawMeasurement(ox: number, oy: number): void {
    if (this.tool !== 'measure' || !this.measure) {
      return;
    }
    drawMeasurementOverlay(this.ctx, this.measure, { x: ox, y: oy }, this.scale, this.measurementLabel(), {
      color: '#df5f35',
      outline: '#fffef9',
      viewport: { width: this.stage.clientWidth, height: this.stage.clientHeight },
    });
  }

  /**
   * 中央の位置を保ちながら倍率を変える。
   * @param action 倍率操作
   * @param scale 数値入力で指定されたセルの画素数
   * @returns なし
   */
  private zoom(action: string, scale = this.scale * (action === 'zoom-in' ? 1.25 : 0.8)): void {
    const fit = action === 'zoom-fit';
    const { cols, rows } = this.state.info;
    const center = fit
      ? { x: cols / 2, y: rows / 2 }
      : canvasToGrid(
          { x: this.stage.clientWidth / 2, y: this.stage.clientHeight / 2 },
          { x: this.stage.scrollLeft, y: this.stage.scrollTop },
          this.scale,
          1,
        );
    if (fit) {
      this.scale = Math.max(
        0.05,
        Math.min(32, (this.stage.clientWidth - 80) / cols, (this.stage.clientHeight - 80) / rows),
      );
    } else {
      this.scale = Math.max(0.05, Math.min(64, scale));
    }
    this.updateZoomInput();
    this.render();
    const scroll = canvasScrollAt(
      center,
      { x: this.stage.clientWidth / 2, y: this.stage.clientHeight / 2 },
      this.scale,
    );
    this.stage.scrollLeft = fit ? Math.max(0, scroll.x) : scroll.x;
    this.stage.scrollTop = fit ? Math.max(0, scroll.y) : scroll.y;
  }
  /**
   * 数値入力で指定された倍率を表示に反映する。
   * @param ratio 入力倍率または空欄
   * @returns なし
   */
  private zoomInputChanged(ratio: number | null): void {
    if (ratio === null) {
      this.updateZoomInput();
    } else {
      this.zoom('zoom-value', ratio * 16);
    }
  }
  /**
   * 現在の倍率を数値欄に表示する。
   * @param なし
   * @returns なし
   */
  private updateZoomInput(): void {
    displayZoom(this.root.querySelector('wa-number-input.zoom-value')!, this.scale / 16);
  }
  /**
   * 修飾キー付きホイールで拡大縮小する。
   * @param event ホイール
   * @returns なし
   */
  private wheel(event: WheelEvent): void {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      this.zoom(event.deltaY < 0 ? 'zoom-in' : 'zoom-out');
    }
  }
  /**
   * 編集用ショートカットを処理する。
   * @param event キー入力
   * @returns なし
   */
  private keyboard(event: KeyboardEvent): void {
    if (this.workSession?.stopped) {
      return;
    }
    if (event.key === 'Shift' && this.placementPointer && this.tool === 'name-place') {
      this.placementShift = event.shiftKey;
      this.requestRender();
    }
    if (event.type === 'keyup') {
      return;
    }
    if ((event.target as Element).closest('wa-dropdown[open]')) {
      return;
    }
    if (
      this.storage.saving ||
      document.querySelector('dialog[open]:not(.embedded-panel)') ||
      isThemedTextInput(event.target as Element) ||
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLSelectElement
    ) {
      return;
    }
    if (event.key === 'Escape') {
      const menu = this.root.querySelector<HTMLElement>(':is(.world-edit-menu, .world-context):not([hidden])');
      if (menu) {
        menu.hidden = true;
        if (menu.classList.contains('world-edit-menu')) {
          this.root.querySelector<HTMLElement>('[data-world-command=edit-menu]')?.focus();
        } else {
          this.canvas.focus();
        }
      } else {
        if (this.lines.cancel()) {
          this.clearStatus();
        } else if (this.tool === 'route' && this.route.stops.length) {
          this.route.clear();
        } else if (this.tool === 'pointing' && this.pointing.clear()) {
          this.clearStatus();
        } else if (this.tool === 'measure' && this.measure) {
          this.cancelGesture();
          this.measure = null;
          this.clearStatus();
        } else if (this.gesture) {
          this.cancelGesture();
        } else if (this.brush.editingShape) {
          this.clearStatus();
          this.brush.closeShape();
        } else {
          this.lines.reset();
          const leavingMeasurement = this.tool === 'measure';
          this.tool = 'select';
          if (leavingMeasurement) {
            this.notify('計測を解除しました。');
          }
          this.nameCells.clear();
          this.selectedLabel = null;
          this.selectedCell = null;
          this.selectedLandmark = null;
          this.selectedRegion = null;
          this.selectedComment = null;
          this.clearPlacementGuide();
        }
        focusToolCanvas(this.canvas);
      }
      this.update();
      event.preventDefault();
      return;
    }
    if (event.key === 'Enter' && this.brush.editingShape && event.target === this.canvas) {
      event.preventDefault();
      this.brush.confirmShape();
      this.update();
      return;
    }

    if ((event.key === 'Delete' || event.key === 'Backspace') && this.lines.selected) {
      event.preventDefault();
      this.lines.remove();
      this.update();
      return;
    }
    if (!window.desktop && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      void this.command(event.shiftKey ? 'save-as' : 'save');
      return;
    }
    if (window.desktop && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      void this.command(event.shiftKey ? 'redo' : 'undo');
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      if (!this.brush.editingShape) {
        void this.remove();
      }
    }
  }
  /**
   * 確認なしでワールド画面と関連リソースを破棄する。
   * @param なし
   * @returns なし
   */
  dispose(): void {
    this.route.clear();
    this.mcpLifetime.abort();
    this.draftImages.release();
    this.mcpImages.dispose();
    this.validation.dispose();
    void this.storage.dispose().catch(
      /**
       * 作業領域の整理失敗を記録する。
       * @param error 整理エラー
       * @returns なし
       */
      error => console.error(error),
    );
    this.closed = true;
    for (const url of this.regionThumbnails.values()) {
      URL.revokeObjectURL(url);
    }
    this.regionThumbnails.clear();
    document.removeEventListener('pen-brush-change', this.penListener);
    this.brush.dispose();
    this.resize.disconnect();
    window.removeEventListener('keydown', this.keyListener);
    window.removeEventListener('keyup', this.keyListener);
    window.removeEventListener('render-cache-ready', this.cacheListener);
    if (this.frame !== null) {
      cancelAnimationFrame(this.frame);
    }
    invalidateMapRendering(this.state.drawing);
    this.root.remove();
  }
}

/**
 * 地域作成ダイアログの入力値から描画範囲と縮尺の説明文を生成する。
 * @param values ダイアログの入力値
 * @returns 説明文
 */
function regionCreateNote(values: Record<string, string>): string {
  const cols = Number(values.cols);
  const rows = Number(values.rows);
  const valid =
    Number.isInteger(cols) &&
    Number.isInteger(rows) &&
    cols >= MAP_MIN_SIZE &&
    cols <= MAP_MAX_SIZE &&
    rows >= MAP_MIN_SIZE &&
    rows <= MAP_MAX_SIZE;
  const range = valid
    ? `描画範囲：${cols * MAP_CELL_METERS}m × ${rows * MAP_CELL_METERS}m`
    : `列数・行数は${MAP_MIN_SIZE}〜${MAP_MAX_SIZE}の整数で入力してください。`;
  return `${range}\n基準セルは${MAP_CELL_METERS}m固定。256セル=2.048km、512セル=4.096km、2048セル=16.384km。\n基準セルの縮尺は作成後に変更できません。`;
}
