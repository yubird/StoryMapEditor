/**
 * @file 地域と間取りの入力・表示・コマンドを現在の作品セッションに接続する。
 * @see [アプリの画面とメニュー](../../docs/specs/L4/ui.application-menu.md)
 * @see [地域と間取りの入場制限](../../docs/specs/L4/ui.region-entry.md)
 * @see [共有色の使用箇所](../../docs/specs/L5/editor.brush-fill-and-palettes.md)
 */
import { tileDrawing } from '../models/tile-layer.ts';
import { cloneDrawing } from '../models/tile-layer.ts';
import { RouteFeedback } from '../features/routing/feedback.ts';
import type { RailRoute } from '../features/routing/rail-draft.ts';
import { RailEditor } from '../features/routing/rail-editor.ts';
import { RouteMenu } from '../features/routing/route-menu.ts';
import { LineEditor } from '../features/routing/line-editor.ts';
import type { LineRoute, RoutePoint } from '../features/routing/network.ts';
import {
  connectStationVertices,
  StationRouteDraft,
  syncRouteEntrances,
} from '../features/routing/station-entrances.ts';
import { routeIssue } from '../features/routing/geometry.ts';
import { reconcileMountainTunnels } from '../features/tunnel/terrain-edit.ts';
import { focusToolCanvas } from '../components/tool-tooltip.ts';
import { CEILING_RULE, pointVerticalContext, verticalLevels } from '../features/mcp/vertical-context.ts';
import { floorplanOverview, floorRegistration } from '../features/mcp/floorplan-overview.ts';
import { getFixtures } from '../features/mcp/fixtures.ts';
import { renderFixture } from '../features/mcp/render-fixture.ts';
import { describeLight } from '../features/mcp/room-structure.ts';
import { LightEditor } from '../features/lights/editor.ts';
import { openLightPresets } from '../features/lights/presets.ts';
import type { LegendArgs } from '../features/mcp/render-cache.ts';
import { geometry } from '../features/mcp/place-geometry.ts';
import { readLegend, renderMap, type RenderArgs, type RenderData } from '../features/mcp/render.ts';
import { runQuery } from '../features/mcp/worker-query.ts';
import type { CommentArgs } from '../features/mcp/comments.worker.ts';
import { readRouteOrLayers, type RegionArgs } from '../features/mcp/region.ts';
import { diagramPlaces, readPlaces, sameDiagram, type Diagram } from '../features/mcp/places.ts';
import { objectVisibility } from '../features/mcp/object-visibility.ts';
import { editorViewport } from '../features/mcp/context.ts';
import { refreshEntrances } from '../features/placed-assets/entrances.ts';
import {
  drawInitialPlacement,
  initialNameCells,
  type PlacementGuide,
  nameFacilityPlacement,
  placedGuide,
} from '../features/placed-assets/initial-placement.ts';
import { applyNameRangeCells, editNameRange } from '../features/labels/editor.ts';
import { bindZoomInput, displayZoom, isThemedTextInput, type WaNumberInput } from '../components/themed-input.ts';
import { mountDropdown, syncDropdown } from '../components/themed-dropdown.ts';
import { type EditorButton, pressButton, themedButton } from '../components/themed-button.ts';
import { themedSwitch } from '../components/themed-switch.ts';
import type WaSwitch from '@awesome.me/webawesome/dist/components/switch/switch.js';
import { documentTitle } from '../components/document-title.ts';
import { inspectorDetail, inspectorSelection, inspectorSize } from '../components/inspector-details.ts';
import { levelBreadcrumb } from '../modes/floorplan/level-breadcrumb.ts';
import { EditorDocumentSession } from './document-session.ts';
import { RegionPointerEditing } from '../modes/region/pointer-editing.ts';
import { PlacementClipboard } from './placement-clipboard.ts';
import { ExtensionPanels, type MountPanel, type PanelId } from './extension-panels.ts';
import { WorkHistoryController } from './work-history.ts';
import { TrackEdit, TrackMenu, reviewRailRoutes } from './track-edit.ts';
import { drawTrackConnections } from '../features/track/render.ts';
import { RailTools } from './track-tunnel-tools.ts';
import { drawFloorplanViewport } from '../modes/floorplan/viewport.ts';
import { ProjectFiles } from './project-files.ts';
import { exportView, shapeCenter } from '../features/export/frame.ts';
import { exportEditorPNG } from '../features/export/editor-png.ts';
import { EditorFeedback } from './editor-feedback.ts';
import { element } from '../utils/element.ts';
import {
  excluded,
  displayExcluded,
  filteredOpacity,
  filterSession,
  publishFilter,
  selectableFacility,
} from '../features/selection-filter/model.ts';
import {
  selectionFilterGroups,
  canUsePaletteTool,
  mountToolPalette,
  updateToolPalette,
  type ToolPaletteContext,
} from '../components/tool-groups.ts';
import {
  CommentList,
  reorderCommentList,
  type CommentListAction,
  type CommentListState,
} from '../features/comments/list.ts';
import { commentDialog } from '../features/comments/dialog.ts';
import { scenarioDialog } from '../features/comments/scenario-dialog.ts';
import {
  applyComment,
  commentPreviewElement,
  scenarioPath,
  trimScenarioItems,
  retainCommentOrder,
} from '../features/comments/editing.ts';
import { pruneUnusedScenarioItems, type WorkComment } from '../features/comments/model.ts';
import { drawCommentMarker, hitCommentMarker } from '../features/comments/marker.ts';
import { regionReconnection } from '../features/track/reconnect.ts';
import { cleanTrackConnections, connectTracks, syncStationConnections } from '../features/track/connection-edit.ts';
import { PackageValidation, type ValidationState } from '../features/persistence/package-validation.ts';
import { normalizeFurnitureNames } from '../features/placed-assets/furniture-name-history.ts';
import { BuildingUpdates, type RangeHistory } from '../features/floorplan/building-updates.ts';
import type { Floorplan } from '../features/floorplan/model.ts';
import { allFloors, floorAt, floorNumber, floorConnections } from '../features/floorplan/floors.ts';
import {
  CANVAS_METRICS,
  cellPixels,
  canvasToGrid,
  canvasBufferSize,
  canvasOrigin,
  gridPixels,
} from '../features/canvas/metrics.ts';
import { Pointing, pointingLimitMessage } from '../features/canvas/pointing.ts';
import { drawMeasurementOverlay, formatMeasurement } from '../features/canvas/measurement.ts';
import { checkRailCrop, deleteMapLines, mapLinesOccupied } from '../features/map/row-column-edit.ts';
import { lineRange, lineSelectionText } from '../features/canvas/row-column-selection.ts';
import { convertNameRangeToFacility } from '../features/placed-assets/convert-name-range.ts';
import { RegionRoute } from '../features/routing/search-session.ts';
import { MIN_FONT_SIZE } from '../features/labels/defaults.ts';
import { editSnapshot } from '../features/history/edit-snapshot.ts';
import { PaletteEditor, type PaletteEditResult } from '../features/palette/editor.ts';
import { FixturePresetEditor } from '../features/fixture-presets/editor.ts';
import type { PresetCollection } from '../features/fixture-presets/model.ts';
import { MapFill, paintFill } from '../features/brush/map-fill.ts';
import { FillArea, enclosedFill, fillBoundary, blankFillBoundary } from '../features/brush/fill.ts';
import { canChooseColor, renderPalette } from '../features/palette/panel.ts';
import { applyPalette, replacePalette, paletteField, type ColoredItem } from '../features/palette/palette.ts';
import { BrushLineTool, type LineBrushContext } from '../features/brush/drawing-tool.ts';
import { updateNameRangeCells } from '../features/labels/editor.ts';
import { invalidateFloorplanRendering } from '../features/floorplan/render-cache.ts';
import { refreshDirectionWarnings } from '../features/directions/markers.ts';
import { newlyExceedsSiteLimit, SITE_LIMIT_MESSAGE } from '../features/floorplan/site-limits.ts';
import { type PlanObject } from '../features/placed-assets/objects.ts';
import { COMMANDS, EDGE_COMMANDS, type EditorCommand } from '../models/commands.ts';
import { decorateTools } from '../components/tool-icons.ts';
import { eraserControls, type EraseTarget } from '../components/eraser-controls.ts';
import { canvasScrollAt, VIEW_MARGIN } from '../features/canvas/viewport.ts';
import { isEnvironmentTool, paintEnvironment } from '../features/brush/environment.ts';
import { FloorplanEditor } from '../modes/floorplan/editor.ts';
import { RegionEditor, type RegionHost, type RegionSelection } from '../modes/region/editor.ts';
import { renderRegion } from '../modes/region/viewport.ts';
import { renderRegionInspector } from '../modes/region/inspector.ts';
import { InputDialog } from '../components/dialog.ts';
import {
  PAINTS,
  type Paint,
  type Cell,
  type CellKey,
  type Edge,
  type DirectionMarker,
  type Facility,
  type MapDocument,
  type NameRange,
  type Tool,
} from '../models/map.ts';
import { bounds, center, key, point, position } from '../utils/grid.ts';
import { initialFacility, connectedPaint, createDocument, facilityCells } from '../features/map/document.ts';
import type { PaletteReferenceChange } from '../features/palette/history-references.ts';
import type { HistoryDirection, WorkPosition } from '../features/history/work-history.ts';
import { History } from '../features/history/history.ts';
import { reuseMapRendering } from '../features/canvas/render.ts';
import { PackageStore } from '../features/persistence/package-store.ts';
import { paintTerrain } from '../features/brush/terrain-brush.ts';
import { createPlacementCheck } from '../features/placed-assets/facility-placement.ts';
import { NORTH_DIRECTIONS } from '../features/map/orientation.ts';

type Selection = RegionSelection;
const MCP_QUERY_TIMEOUT_MS = 4500;

export class Editor {
  doc = createDocument();
  private created = false;
  private lights: LightEditor = new LightEditor(
    /**
     * 編集中の施設の間取りを返す。
     * @param なし
     * @returns 施設の1階
     */
    () => this.floorplan.facility()?.floorplan,
    /**
     * 編集中の図面を返す。
     * @param なし
     * @returns 現在図面
     */
    () => this.floorplan.plan() ?? this.doc,
    /**
     * 編集前の図面を履歴用に保持する。
     * @param なし
     * @returns 編集確定処理
     */
    () => this.commit.bind(this, editSnapshot(this.doc, this.floorplan.activeId ?? undefined)),
    this.preparePlacement.bind(this),
  );
  private panels = new ExtensionPanels(this.togglePanel.bind(this));
  private commentList = new CommentList(this.commentListState.bind(this), this.commentListAction.bind(this));
  private commentTool = false;
  private selectedComment: string | null = null;
  private commentDrag: { id: string; offset: Cell; preview?: Cell } | null = null;
  private stationDraft = new StationRouteDraft();
  private lines = new LineEditor(this.commitRoutes.bind(this), this.setRouteEditing.bind(this));
  private route = new RegionRoute(this.updateRoute.bind(this));
  private feedback = new EditorFeedback(this.syncCommandState.bind(this));
  private modeBaseline: string | number | null = null;
  private modeBaselineDirty = false;
  private modeHadFloorplan = false;
  private switchingMode = false;
  private canvas = element<HTMLCanvasElement>('#map-canvas');
  private stage = element('#stage');
  private extent = element('#extent');
  private context = this.canvas.getContext('2d')!;
  private dialog = new InputDialog();
  private readonly routeMenu: RouteMenu;
  private readonly trackMenu: TrackMenu;
  private readonly railEditor = new RailEditor(
    this.commitRailRoutes.bind(this),
    this.dialog,
    this.setRailEditing.bind(this),
    this.update.bind(this),
    this.railStatus.bind(this),
  );
  private readonly renameDialog = new InputDialog(true);
  private paletteEditor = new PaletteEditor();
  private fixturePresetEditor = new FixturePresetEditor();
  private history = new History();
  private readonly buildingUpdates = new BuildingUpdates();
  private placementCheck?: AbortController;
  private placementWrite?: Promise<void>;
  private rangeCheck?: { root: Floorplan; abort: AbortController; timer: ReturnType<typeof setTimeout> };
  private floorplan: FloorplanEditor = new FloorplanEditor({
    preparePlacement: this.preparePlacement.bind(this),
    openFixturePresets: this.openReviewPresets.bind(this),
    presetBusy: this.panels.busy.bind(this.panels),
    allowReviewFinish: this.allowReviewFinish.bind(this),
    centerFixture: this.centerFixture.bind(this),
    fixtureBlocked: this.lights.fixtureBlocked.bind(this.lights),
    terrainStairIssue: this.lights.terrainStairIssue.bind(this.lights),
    lightConnectionIssue:
      /**
       * 光源と接続候補の重なりを調べる。
       * @param root 施設
       * @param connection 候補
       * @returns 拒否理由
       */
      (root, connection) => this.lights.connectionIssue(root, connection),
    document: this.document.bind(this),
    replace: this.replace.bind(this),
    commit: this.commit.bind(this),
    refresh: this.refreshFloorplan.bind(this),
    notify: this.message.bind(this),
    clearStatus: this.feedback.clearStatus.bind(this.feedback),
    dialog: this.dialog,
    scale: this.scale.bind(this),
    fixturePresets: this.currentFixturePresets.bind(this),
  });
  private regionHost = this.createRegionHost();
  private region = new RegionEditor(this.regionHost);
  private mapFill?: MapFill;
  private lineBrush = new BrushLineTool(
    this.canvas,
    this.lineBrushContext.bind(this),
    this.lineBrushEligible.bind(this),
    this.requestRender.bind(this),
    this.feedback.clearStatus.bind(this.feedback),
  );
  private clipboard = this.createClipboard();
  private regionPointer = this.createRegionPointer();
  private readonly pointing = new Pointing();
  private inspection: 'measure' | 'pointing' | null = null;
  private measurement: { start: Cell; end: Cell; dragging: boolean; view: string } | null = null;
  private trackEdit?: TrackEdit;
  /**
   * 地域の線路を下書きに切り替える。
   * @param selected 選択ツールから引き継ぐ線分ID
   * @returns なし
   */
  private beginTrackEdit(selected: string | null = null): void {
    if (!this.trackEdit) {
      this.selectTool();
      this.trackEdit = new TrackEdit(this.doc);
      this.panels.setInert(true);
      this.doc = editSnapshot(this.doc);
    }
    this.rails.trackEditor.reset();
    this.rails.trackEditor.selected = selected;
    this.tool = 'track';
    this.selection = null;
    this.clearPlacementGuide();
    this.update();
    focusToolCanvas(this.canvas);
  }

  /**
   * 下書き用の表示と確定・取消を選択対象の下に配置する。
   * @param edit 進行中の線路編集
   * @returns なし
   */
  private trackControls(edit: TrackEdit): void {
    element('#selection-heading').textContent = this.trackMenu.secondary ? '線路の消去' : '線路の編集';
    const actions = element('#selection-actions');
    edit.controls(actions, this.requestRender.bind(this));
    this.actionButton(actions, 'tracks-apply', '確定');
    this.actionButton(actions, 'tracks-cancel', 'キャンセル');
  }

  /**
   * 他の操作へ移る前に未確定の下書きを破棄するか確認する。
   * @param なし
   * @returns 移動可能か
   */
  private async leaveTrackEdit(): Promise<boolean> {
    if (
      (this.trackEdit?.changed || (this.trackEdit && this.rails.trackEditor.editing)) &&
      !(await this.dialog.open('線路の編集を破棄しますか？', [], '', undefined, '破棄'))
    ) {
      focusToolCanvas(this.canvas);
      return false;
    }
    await this.finishTrackEdit(false);
    return true;
  }

  /**
   * 編集全体を破棄するか、影響のある軌道ルートとともに一度だけ記録する。
   * @param apply 下書きを確定するか
   * @returns 完了
   */
  private async finishTrackEdit(apply: boolean): Promise<void> {
    const edit = this.trackEdit;
    if (!edit) {
      return;
    }
    if (apply) {
      const result = this.rails.trackEditor.confirm(this.doc);
      if (result.issue) {
        this.message(result.issue, true);
        return;
      }
      if (result.candidates) {
        if (!this.rails.applyTrackCandidates(result.candidates)) {
          return;
        }
        this.rails.trackEditor.cancel();
      }
      if (edit.changed && !(await edit.confirm(this.doc, this.dialog))) {
        this.update();
        return;
      }
    }
    this.trackEdit = undefined;
    this.trackMenu.display(false);
    edit.release();
    this.panels.setInert(this.session.stopped);
    this.selectTool();
    if (!apply || !edit.changed) {
      this.doc = edit.before;
      this.update();
      return;
    }
    this.commit(edit.before);
  }

  private rails = this.createRailTools();
  private workHistory = this.createWorkHistory();
  private currentTool: Tool = 'select';
  /**
   * 地域の操作ツールを取得する。
   * @param なし
   * @returns 現在のツール
   */
  private get tool(): Tool {
    return this.currentTool;
  }
  /**
   * 地域の操作ツールを切り替える。
   * @param value 次のツール
   * @returns なし
   */
  private set tool(value: Tool) {
    if (this.currentTool === value) {
      return;
    }
    this.lines.reset();
    this.railEditor.reset();
    this.currentTool = value;
    this.feedback.clearStatus();
  }
  private brushSize = 4;
  private selection: Selection = null;
  private nameCells = new Set<CellKey>();
  private placementShift = false;
  private placementPointer: MouseEvent | null = null;
  private zoom = 1;
  private renderFrame: number | null = null;
  private renderedViewport = '';
  private mapView: { zoom: number; left: number; top: number } | null = null;
  private eraseTargets = new Set<EraseTarget>(['terrain', 'road', 'street']);
  private pan: { x: number; y: number; left: number; top: number; moved: boolean } | null = null;
  private dirty = false;

  private reviewDisabledControls = new Map<
    HTMLButtonElement | HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
    boolean
  >();
  /**
   * 確認モードで変更した操作部品の有効状態を戻す。
   * @param なし
   * @returns なし
   */
  private restoreReviewControls(): void {
    for (const [control, disabled] of this.reviewDisabledControls) {
      control.disabled = disabled;
    }
    this.reviewDisabledControls.clear();
  }
  /**
   * 確認に必要な閲覧操作だけを残して編集部品を無効にする。
   * @param なし
   * @returns なし
   */
  private lockReviewControls(): void {
    const reviewing = !!this.floorplan.buildingReview;
    const palette = element('#plan-tools');
    palette.inert = reviewing;
    palette.classList.toggle('building-review-locked', reviewing);
    if (reviewing) {
      palette.setAttribute('aria-disabled', 'true');
    } else {
      palette.removeAttribute('aria-disabled');
    }
    element('.inspector').classList.toggle('building-review-active', reviewing);
    element('#selection-heading').textContent = this.floorplan.fixtureReview
      ? '建具確認モード'
      : reviewing
        ? '建物確認モード'
        : '選択中';
    this.panels.restrictTo(this.floorplan.fixtureReview ? 'fixture-presets' : undefined);
    if (!reviewing) {
      return;
    }
    for (const control of document.querySelectorAll<
      HTMLButtonElement | HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >('button, wa-button, #plan-tools input, #plan-tools select, #plan-tools textarea')) {
      if (this.floorplan.fixtureReview && control.dataset.panel === 'fixture-presets') {
        continue;
      }
      if (
        control.closest('dialog, [data-tool-palette], #site-warnings') ||
        control.matches('.level-breadcrumb [slot=trigger]')
      ) {
        continue;
      }
      const action = control.dataset.action;
      if (
        action &&
        (action.startsWith('plan-level-') ||
          action.startsWith('plan-review-') ||
          ['plan-building-review-confirm', 'plan-building-review-cancel', 'zoom-in', 'zoom-out', 'zoom-fit'].includes(
            action,
          ))
      ) {
        continue;
      }
      this.reviewDisabledControls.set(control, control.disabled);
      control.disabled = true;
    }
  }
  private session = this.createDocumentSession();
  private files = new ProjectFiles({
    busy: this.fileOpenBusy.bind(this),
    loading: this.isLoading.bind(this),
    load: this.session.loadFile.bind(this.session),
    syncCommands: this.syncCommandState.bind(this),
    notify: this.message.bind(this),
  });
  private packageValidation = new Map<PackageStore, PackageValidation>();
  private readonly verifiedPackagePlans = new WeakMap<PackageStore, ReadonlySet<string>>();

  /**
   * 画面のイベントと初期表示を用意する。
   * @param なし
   * @returns 編集画面
   */
  constructor() {
    window.addEventListener(
      'focus',
      /**
       * 他アプリで移動した画像の参照状態を調べる。
       * @param なし
       * @returns なし
       */
      () => {
        if (document.querySelector('.draft-manager[open]')) {
          return;
        }
        void this.session.worldEditor?.draftImages.checkReferences().catch(this.saveError.bind(this));
      },
    );
    window.desktop?.onDraftRemoved?.(
      /**
       * 全作品のローカル参照を無効にする。
       * @param ids 登録ID
       * @returns なし
       */
      ids => this.session.worldEditor?.draftImages.removed(ids),
    );
    window.desktop?.onLightDefault?.(
      /**
       * 通常の表示状態を設定に合わせる。
       * @param enabled 設定値
       * @returns なし
       */
      enabled => {
        this.lights.shown = enabled;
        if (!this.session.worldActive) {
          this.update();
        }
      },
    );
    window.addEventListener('work-history', this.onWorkHistory.bind(this));
    window.addEventListener('work-comments-change', this.commentList.update.bind(this.commentList));
    element<HTMLDialogElement>('#loading-dialog').addEventListener('cancel', this.feedback.preventLoadingCancel);
    document.addEventListener('pen-brush-change', this.refreshPen.bind(this));
    document.addEventListener('focusin', this.syncCommandState.bind(this));
    document.addEventListener('focusout', this.syncCommandState.bind(this));
    document.addEventListener('keydown', this.placementModifier.bind(this));
    document.addEventListener('keyup', this.placementModifier.bind(this));
    document.addEventListener('click', this.click.bind(this));
    document.addEventListener('keydown', this.keyboard.bind(this));
    this.route.feedback = new RouteFeedback(this.canvas);
    this.route.connectPreferences(this.dialog, this.canvas);
    this.canvas.addEventListener('pointerdown', this.down.bind(this));
    this.canvas.addEventListener('pointermove', this.move.bind(this));
    this.canvas.addEventListener('pointerleave', this.regionPointer.hideDirectionTooltip.bind(this.regionPointer));
    this.canvas.addEventListener('pointerleave', this.clipboard.hidePasteGuide.bind(this.clipboard));
    this.canvas.addEventListener('pointerleave', this.clearPlacementGuide.bind(this));
    this.canvas.addEventListener(
      'pointerleave',
      /**
       * 候補を消去する。
       * @param なし
       * @returns なし
       */
      () => {
        this.lights.preview = undefined;
        this.railEditor.move();
        this.route.hover();
        this.rails.trackEditor.eraseCandidate = null;
        const draft = this.rails.tunnelEditor.mountain;
        draft.hover = undefined;
        if (draft.points.length >= 2) {
          draft.pointer = undefined;
        }
        this.requestRender();
      },
    );
    this.canvas.addEventListener('pointerup', this.up.bind(this));
    this.canvas.addEventListener('pointercancel', this.cancelGesture.bind(this, false));
    this.stage.addEventListener('wheel', this.wheel.bind(this), { passive: false });
    element('#erase-targets').addEventListener('change', this.eraseChange.bind(this));
    mountToolPalette(element('#map-tools'), 'region');
    mountToolPalette(element('#plan-tools'), 'floorplan');
    decorateTools();
    this.lineBrush.registerMenuTriggers(element('.workspace'));
    this.trackMenu = new TrackMenu(element('#map-tools'));
    this.routeMenu = new RouteMenu(element('#map-tools'), this.railEditor.available.bind(this.railEditor));
    this.floorplan.setupTools();
    window.addEventListener('render-cache-ready', this.requestRender.bind(this));
    this.canvas.addEventListener('contextmenu', this.contextMenu.bind(this));
    this.stage.addEventListener('scroll', this.viewportChanged.bind(this));
    this.canvas.addEventListener('dragover', this.dragOver.bind(this));
    this.canvas.addEventListener('drop', this.drop.bind(this));
    for (const button of document.querySelectorAll<HTMLElement>('.workspace [data-palette-tool][draggable=true]')) {
      button.addEventListener('dragstart', this.dragStart.bind(this));
    }
    element('#brush-size').addEventListener('input', this.brushSizeChange.bind(this));
    mountDropdown(element('#north'), '北の向き');
    mountDropdown(element('#stairs-direction'), '段差の向き');
    element('#north').addEventListener('change', this.northChange.bind(this));
    element('#map-name').addEventListener('contextmenu', this.breadcrumbMenu.bind(this));
    bindZoomInput(element('#zoom'), this.zoomInputChanged.bind(this));
    element('#file').addEventListener('change', this.files.loadSelection.bind(this.files));
    new ResizeObserver(this.viewportChanged.bind(this)).observe(this.stage);
    window.addEventListener('beforeunload', this.beforeUnload.bind(this));
    window.desktop?.onFilterChange?.(this.changeFilter.bind(this));
    if (window.desktop?.filterState) {
      const dialogs = new MutationObserver(
        /**
         * ダイアログ開閉後にロックを再判定する。
         * @param なし
         * @returns なし
         */
        () => this.syncFilter(),
      );
      dialogs.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
    }
    window.desktop?.onAction(this.menuAction.bind(this));
    element('#browser-edit').hidden = !!window.desktop;
    this.update();
    window.desktop?.onMcpContext?.(
      /**
       * IPCへ渡す前に照会の時間切れと取消を区別する。
       * @param name ツール名
       * @param args 照会条件
       * @param onCancel 取消の購読
       * @returns 照会結果
       */
      async (name, args, onCancel) => {
        try {
          return await this.mcpQuery(name, args, onCancel);
        } catch (error) {
          if (error instanceof DOMException && error.name === 'TimeoutError') {
            throw new Error(
              `[MCP_TIMEOUT] 編集画面での照会がタイムアウトしました（${MCP_QUERY_TIMEOUT_MS / 1000}秒）。少し待って同じ条件で再試行してください。`,
            );
          }
          if (error instanceof DOMException && error.name === 'AbortError') {
            throw new Error('[MCP_CANCELLED] 照会が取り消されました。');
          }
          throw error;
        }
      },
    );
    window.desktop?.onExternalOpen(this.files.openExternal.bind(this.files));
  }
  /**
   * 表示中の編集または別地域の退避データから指定階を読む。
   * @param diagram 作品内図面
   * @param signal 要求の寿命
   * @param floorplanId コメントが記録した間取りID
   * @returns 地域・施設・階の読み取り元
   */
  private async mcpLocalDiagram(diagram: Diagram, signal: AbortSignal, floorplanId?: string) {
    const world = this.session.worldEditor!;
    const id = diagram.regionId;
    if (!id || diagram.mode === 'world') {
      throw new Error('対象の地域IDが必要です。');
    }
    const active = !this.session.worldActive && this.session.workRegion?.id === id;
    const local = active
      ? { document: this.trackEdit?.before ?? this.doc, sources: this.session.packageSources }
      : await world.mcpRegion(id);
    signal.throwIfAborted();
    const doc = local.document;
    if (diagram.mode === 'region') {
      if (diagram.facilityId !== undefined || diagram.floorNumber !== undefined) {
        throw new Error('地域指定に施設・階は含められません。');
      }
      return { doc };
    }
    const facility = doc.facilities.find(
      /**
       * 指定された施設または間取りを探す。
       * @param item 施設
       * @returns 一致するか
       */
      item => (floorplanId ? (item.floorplanId ?? item.floorplan?.id) === floorplanId : item.id === diagram.facilityId),
    );
    if (!facility || diagram.floorNumber === undefined) {
      throw new Error('対象の施設・階が見つかりません。');
    }
    const status = active && this.planValidation(facility);
    if (status && status.status !== 'ready') {
      throw new Error(status.status === 'checking' ? '間取りを検証中です。' : '間取りの検証に失敗しました。');
    }
    let root = facility.floorplan;
    if (!root && facility.floorplanId) {
      root = await this.session.readFloorplan(facility, active ? undefined : local);
    }
    signal.throwIfAborted();
    const plan = root && floorAt(root, diagram.floorNumber);
    if (!plan || !root) {
      throw new Error('対象の階が見つかりません。');
    }
    return { doc, facility, root, plan };
  }

  /**
   * 作品のシナリオとコメントを読む。
   * @param args 作品と照会条件
   * @param signal 要求の寿命
   * @returns 一覧または本文と移動先
   */
  private async mcpComments(args: CommentArgs, signal: AbortSignal) {
    const world = this.session.worldEditor!;
    const work = world.mcpWork();
    if (args.workId !== work.id) {
      throw new Error('作品が変わりました。現在地を取得し直してください。');
    }
    const model = (!this.session.worldActive && this.doc.workComments) || world.mcpComments();
    const result = await runQuery<
      Record<string, unknown> & {
        destination?: Pick<WorkComment, 'regionId' | 'floorplanId' | 'position'> & {
          mode: Diagram['mode'];
          floorNumber?: number;
        };
      }
    >(
      new Worker(new URL('../features/mcp/comments.worker.ts', import.meta.url), { type: 'module' }),
      { layers: model.layers, data: model.data, args },
      signal,
    );
    let local: Awaited<ReturnType<Editor['mcpLocalDiagram']>> | undefined;
    const target = result.destination;
    if (target) {
      const { mode, regionId, floorplanId, floorNumber: level } = target;
      const diagram: Diagram = { workId: work.id, mode, regionId, floorNumber: level };
      const status = regionId ? world.mcpRegionStatus(regionId) : 'ready';
      let jump: Record<string, unknown> = { status, diagram };
      let division = 1;
      if (status === 'ready' && mode !== 'world') {
        try {
          local = await this.mcpLocalDiagram(diagram, signal, floorplanId);
          const { doc, facility, plan } = local;
          if (facility) {
            diagram.facilityId = facility.id;
          }
          division = (plan ?? doc).division;
          jump = { ...jump, regionName: doc.name, facilityName: facility?.name, floorName: plan?.level };
        } catch (error) {
          jump = {
            ...jump,
            status: 'unavailable',
            reason: error instanceof Error ? error.message : '図面を参照できません。',
          };
        }
      }
      if (jump.status === 'ready') {
        const p = position(target.position, division);
        jump.center = { x: (p.x + 0.5) / division, y: (p.y + 0.5) / division };
      }
      Object.assign(target, jump);
    }
    signal.throwIfAborted();
    if (world !== this.session.worldEditor) {
      throw new Error('作品が変わりました。');
    }
    return { value: { work, ...result }, local };
  }

  /**
   * 作品と図面を照合し、編集操作から独立して問い合わせる。
   * @param name ツール名
   * @param args 検証済みの引数
   * @param onCancel 接続元の取消を購読する処理
   * @returns 要求時点の結果
   */
  private async mcpQuery(
    name: string,
    args: RenderArgs & RegionArgs & CommentArgs & LegendArgs & { ids?: string[] },
    onCancel: (cancel: () => void) => void,
  ) {
    const context = this.mcpContext();
    const world = this.session.worldEditor!;
    const controller = new AbortController();
    onCancel(controller.abort.bind(controller));
    const signal = AbortSignal.any([
      controller.signal,
      world.mcpLifetime.signal,
      AbortSignal.timeout(MCP_QUERY_TIMEOUT_MS),
    ]);
    signal.throwIfAborted();
    if (name === 'get_editor_context') {
      const visibility = objectVisibility(context.viewport.excludedObjects);
      const root = this.floorplan.facility()?.floorplan;
      const light = this.lights.selected;
      if (context.mode === 'floorplan' && root && light && context.selection?.kind === 'light') {
        return {
          ...context,
          objectVisibility: visibility,
          selection: {
            ...context.selection,
            verticalContext: pointVerticalContext(
              verticalLevels(await this.previewBuildings(root, signal)),
              light.cell,
            ),
          },
        };
      }
      return { ...context, objectVisibility: visibility };
    }
    const legend = name === 'get_map_legend';
    const source =
      (legend || name === 'render_map') && args.renderId !== undefined
        ? world.mcpImages.lookup(args.renderId)
        : undefined;
    if (
      source &&
      !legend &&
      (args.diagram ||
        args.viewport ||
        args.commentId !== undefined ||
        args.id !== undefined ||
        args.workId !== undefined ||
        args.kind ||
        args.area)
    ) {
      throw new Error('renderIdと初回の描画範囲は併用できません。');
    }
    if (name === 'list_comments' || name === 'get_comment') {
      return (await this.mcpComments(args, signal)).value;
    }
    if (name === 'list_nearby') {
      const sources = Number(args.id !== undefined) + Number(!!args.viewport) + Number(!!args.area);
      if (sources !== 1 || (args.viewport && args.diagram) || (args.size && !args.id)) {
        throw new Error('対象ID・矩形・表示範囲のいずれか一つを指定してください。');
      }
    }
    let diagram = source?.diagram ?? args.diagram ?? args.viewport?.diagram;
    let center: Cell | undefined;
    if (name === 'get_floorplan_overview') {
      diagram ??= context.viewport.diagram;
    }
    let commentDiagram: Awaited<ReturnType<Editor['mcpLocalDiagram']>> | undefined;
    if (name === 'render_map' && args.commentId !== undefined) {
      if (args.diagram || args.viewport || args.id !== undefined) {
        throw new Error('コメントを描画するには作品IDとコメントIDを指定してください。');
      }
      const detail = await this.mcpComments(args, signal);
      commentDiagram = detail.local;
      const target = detail.value.destination as
        | { status?: string; diagram?: Diagram; center?: Cell; reason?: string }
        | undefined;
      if (target?.status !== 'ready' || !target.center) {
        throw new Error(target?.reason ?? 'コメントの図面を参照できません。');
      }
      diagram = target.diagram;
      center = target.center;
    } else if (args.workId !== undefined || (args.diagram && args.viewport)) {
      throw new Error('図面の指定を確認してください。');
    }
    if (!diagram || diagram.workId !== context.work.id) {
      throw new Error('対象の作品・図面を取得し直してください。');
    }
    if (
      diagram.mode === 'world' &&
      (diagram.regionId !== undefined || diagram.facilityId !== undefined || diagram.floorNumber !== undefined)
    ) {
      throw new Error('ワールドの図面指定が不正です。');
    }
    if (name === 'get_world_route') {
      if (diagram.mode !== 'world' || !sameDiagram(diagram, context.viewport.diagram)) {
        throw new Error('対象のワールドを開いてください。');
      }
      const drawing = world.mcpDrawing().drawing;
      const result = await readRouteOrLayers(name, args, drawing, world.mcpRoute(), context.tool === 'route', signal);
      if (!sameDiagram(diagram, this.mcpContext().viewport.diagram)) {
        throw new Error('照会中に図面が変わりました。');
      }
      return {
        work: context.work,
        diagram,
        north: context.north,
        cellMeters: drawing.cellMeters,
        coordinateUnit: 'baseCell',
        origin: 'topLeftZeroBased',
        ...result,
      };
    }
    if (name === 'get_region_route' || name === 'inspect_region_layers') {
      if (diagram.mode !== 'region' || !sameDiagram(diagram, context.viewport.diagram)) {
        throw new Error('対象の地域マップを開いてください。');
      }
      const result = await readRouteOrLayers(name, args, this.doc, this.route, this.tool === 'route', signal);
      if (!sameDiagram(diagram, this.mcpContext().viewport.diagram)) {
        throw new Error('照会中に図面が変わりました。');
      }
      return {
        work: context.work,
        diagram,
        region: 'region' in context ? context.region : undefined,
        north: context.north,
        cellMeters: this.doc.cellMeters,
        coordinateUnit: 'baseCell',
        origin: 'topLeftZeroBased',
        ...result,
      };
    }
    const local =
      diagram.mode === 'world' ? undefined : (commentDiagram ?? (await this.mcpLocalDiagram(diagram, signal)));
    signal.throwIfAborted();
    const { doc, facility } = local ?? {};
    let { root, plan } = local ?? {};
    if (
      root &&
      plan &&
      doc === this.doc &&
      !source &&
      (name === 'get_floorplan_overview' ||
        name === 'get_place' ||
        name === 'list_nearby' ||
        name === 'render_fixture' ||
        legend ||
        (name === 'render_map' &&
          (args.includeBuildings || args.id !== undefined || args.viewport?.layers?.includeBuildings)))
    ) {
      root = await this.previewBuildings(root, signal);
      plan = floorAt(root, floorNumber(plan));
      signal.throwIfAborted();
    }
    const worldData = world.mcpDrawing();
    const metadata = {
      work: context.work,
      diagram,
      region: doc && { id: diagram.regionId, name: doc.name },
      facility: facility && { id: facility.id, name: facility.name, floorplanId: facility.floorplanId ?? root?.id },
      floor: plan && { number: floorNumber(plan), name: plan.level },
      north: (doc ?? worldData.drawing).north,
      cellMeters: (plan ?? doc ?? worldData.drawing).cellMeters,
      coordinateUnit: 'baseCell',
      origin: 'topLeftZeroBased',
    };
    let result: Record<string, unknown>;
    if (name === 'get_floorplan_overview') {
      if (!root || !plan) {
        throw new Error('対象施設の間取り図面を指定してください。');
      }
      result = { ...floorplanOverview(root, diagram, args.includeSiteShape), ceilingRule: CEILING_RULE };
    } else if (name === 'get_fixtures' || name === 'render_fixture') {
      if (!root || !plan) {
        throw new Error('建具のある間取り図面を指定してください。');
      }
      result =
        name === 'get_fixtures' ? getFixtures(plan, args.ids!) : await renderFixture(root, plan, args.id!, signal);
    } else if (name === 'render_map' || legend) {
      if (args.includeBuildings && !plan) {
        throw new Error('建物の重ね表示には間取り図面を指定してください。');
      }
      let targetBounds: ReturnType<typeof geometry>['bounds'] = null;
      if (!legend && args.id !== undefined) {
        const places = doc
          ? diagramPlaces(doc, plan, 'get_place', args, root, world.travelModes)
          : world.mcpPlaces('get_place', args);
        const match = places.places.find(
          /**
           * 中心にする対象を特定する。
           * @param place 場所
           * @returns 一致するか
           */
          place => place.id === args.id,
        );
        if (match?.kind === 'building' && !match.cells?.length) {
          throw new Error('この階に建物の登録範囲がありません。');
        }
        if (!match) {
          throw new Error('指定の場所が見つかりません。');
        }
        const location = geometry(match, places.division);
        center = location.center;
        targetBounds = location.bounds;
      }
      let data: RenderData;
      if (plan && root && doc) {
        const { editGrid, basement, upperFloors, buildings, ...floor } = plan;
        data = {
          mode: 'floorplan',
          plan: floor,
          levels: verticalLevels(root),
          registration: floorRegistration(root, plan),
          connections: floorConnections(root, floorNumber(plan)),
          palette: doc.palettes.floorplan,
        };
      } else if (doc) {
        data = { mode: 'region', drawing: doc, palette: doc.palettes.map };
      } else {
        data = { mode: 'world', ...worldData };
      }
      const model = (!this.session.worldActive && this.doc.workComments) || world.mcpComments();
      const comments = model.data.comments.filter(
        /**
         * 対象図面の記号だけを選ぶ。
         * @param item コメント
         * @returns 対象か
         */
        item =>
          item.commentTarget === diagram.mode &&
          (diagram.mode === 'world' ||
            (item.regionId === diagram.regionId &&
              (!plan ||
                (item.floorplanId === (facility?.floorplanId ?? root?.id) && item.floorId === floorNumber(plan))))),
      );
      const imageContext = {
        source,
        diagram,
        revision: world.workHistory?.editSequence ?? 0,
        modes: world.travelModes,
        markers: comments,
      };
      if (legend) {
        return readLegend(data, args, signal, imageContext);
      }
      result = await renderMap(world.mcpImages, data, args, signal, center, targetBounds, imageContext);
    } else {
      const data = doc ? diagramPlaces(doc, plan, name, args, root, world.travelModes) : world.mcpPlaces(name, args);
      result = await readPlaces({ name, args, data }, signal);
      if (name === 'get_place' && result.kind === 'region') {
        result.childDiagram = { workId: context.work.id, mode: 'region', regionId: result.id };
      }
      if (name === 'get_place' && doc && !plan) {
        const item = doc.facilities.find(
          /**
           * 間取りの有無を調べる。
           * @param f 施設
           * @returns 照会対象か
           */
          f => f.id === args.id,
        );
        if (item?.floorplan || item?.floorplanId) {
          const child: Diagram = { ...diagram, mode: 'floorplan', facilityId: item.id, floorNumber: 1 };
          result.childDiagram = child;
          if (args.details) {
            const levels = (await this.mcpLocalDiagram(child, signal)).root!;
            result.floors = allFloors(levels).map(
              /**
               * 各階の照会先を返す。
               * @param floor 階
               * @returns 名称と図面
               */
              floor => ({ name: floor.level, diagram: { ...child, floorNumber: floorNumber(floor) } }),
            );
          }
        }
      }
    }
    if (
      world !== this.session.worldEditor ||
      !sameDiagram(context.viewport.diagram, this.mcpContext().viewport.diagram)
    ) {
      throw new Error('照会中に図面が変わりました。');
    }
    return { ...metadata, ...result };
  }
  /**
   * MCPの要求時点で表示中の図面と選択情報だけを読む。
   * @param なし
   * @returns 編集コンテキスト
   */
  private mcpContext() {
    const world = this.session.worldEditor;
    if (this.feedback.loading || this.switchingMode) {
      throw new Error('図面を切り替えています。');
    }
    if (!world) {
      throw new Error('作品が開かれていません。');
    }
    if (this.session.worldActive) {
      return world.mcpContext();
    }
    const region = this.session.workRegion;
    if (!region || !this.created) {
      throw new Error('地域が開かれていません。');
    }
    const plan = this.floorplan.plan();
    const facility = this.floorplan.facility();
    const mode = plan ? 'floorplan' : 'region';
    const work = world.mcpWork();
    const tunnel = !plan && this.tool === 'select' ? this.rails.tunnelEditor.selection(this.doc) : undefined;
    const picked = plan ? this.floorplan.selection : this.selection;
    let selection = null;
    if (this.lights.selected) {
      selection = { kind: 'light', ...describeLight(this.lights.selected, (plan ?? this.doc).division) };
    } else if (this.selectedComment) {
      selection = { kind: 'comment', id: this.selectedComment };
    } else if (!plan && this.lines.selected) {
      selection = { kind: 'route', id: this.lines.selected.id };
    } else if (tunnel) {
      selection = { kind: 'tunnel', id: tunnel.id, name: tunnel.name, part: this.rails.tunnelEditor.pickedPart };
    } else if (picked && 'id' in picked) {
      const regionItem = plan ? undefined : this.selected();
      const item = plan ? this.floorplan.selected() : (this.selectedDirection() ?? regionItem);
      const building =
        picked.kind === 'building'
          ? facility?.floorplan?.buildings?.find(
              /**
               * 選択中の建物を探す。
               * @param entry 建物
               * @returns 一致するか
               */
              entry => entry.id === picked.id,
            )
          : undefined;
      const name = building ? building.name : item && 'name' in item ? item.name : null;
      const station = regionItem && 'kind' in regionItem && regionItem.kind === 'station';
      selection = { kind: station ? 'station' : picked.kind, id: picked.id, name };
    } else if (picked && 'ids' in picked) {
      selection = {
        kind: picked.kind,
        count: picked.ids.length,
        ids: picked.ids.slice(0, 100),
        truncated: picked.ids.length > 100,
      };
    } else if (picked && 'cells' in picked) {
      selection = {
        kind: picked.kind,
        material: picked.kind === 'terrain' ? picked.paint : picked.material,
        cellCount: picked.cells.length,
      };
    } else if (picked) {
      selection = { ...picked };
    }
    return {
      work,
      mode,
      tool:
        this.inspection === 'pointing'
          ? 'pointing'
          : this.lights.active
            ? 'light'
            : plan
              ? this.floorplan.tool
              : this.tool,
      pointing: this.pointing.snapshot(),
      region: { id: region.id, name: this.doc.name },
      facility:
        plan && facility
          ? { id: facility.id, name: facility.name, floorplanId: facility.floorplanId ?? facility.floorplan?.id }
          : null,
      floor: plan ? { number: floorNumber(plan), name: plan.level } : null,
      north: this.doc.north,
      cellMeters: (plan ?? this.doc).cellMeters,
      selection,
      viewport: editorViewport(
        this.stage,
        this.scale(),
        {
          workId: work.id,
          mode,
          regionId: region.id,
          facilityId: facility?.id,
          floorNumber: plan ? floorNumber(plan) : undefined,
        },
        plan ?? this.doc,
        {
          includeBuildings: !!plan && this.floorplan.buildingsVisible,
          includeLights: this.lights.visible(this.erasingLights()),
          includeAdjacentWalls: !!plan && !!this.floorplan.reference().adjacentWalls,
        },
      ),
    };
  }

  /**
   * ファイル選択と競合する操作を検出する。
   * @param なし
   * @returns 操作中か
   */
  private fileOpenBusy(): boolean {
    return (
      this.feedback.saving ||
      !!this.session.worldEditor?.isSaving() ||
      this.feedback.loading ||
      this.switchingMode ||
      !!this.floorplan.buildingReview
    );
  }
  /**
   * 処理中のダイアログが表示されているか返す。
   * @param なし
   * @returns 処理中か
   */
  private isLoading(): boolean {
    return this.feedback.loading;
  }
  /**
   * 色を適用できる選択対象を取得する。
   * @param なし
   * @returns 名称範囲・家具・施設、未選択ならundefined
   */
  private paletteTarget(): ColoredItem | undefined {
    const objects = this.selectedItems().filter(canChooseColor);
    if (objects.length > 1) {
      const id = objects[0].paletteId;
      for (const item of objects) {
        if (item.paletteId !== id) {
          return {};
        }
      }
      return { paletteId: id };
    }
    const object = objects[0];
    return object && ('origin' in object || ('fontSize' in object && !('start' in object)))
      ? (object as ColoredItem)
      : undefined;
  }
  /**
   * 一括編集できる選択対象を列挙する。
   * @param なし
   * @returns 名称範囲・家具・施設
   */
  private selectedItems(): (Facility | NameRange | PlanObject)[] {
    if (this.floorplan.plan()) {
      return this.floorplan.selectedObjects();
    }
    if (this.selection?.kind === 'multiple') {
      const ids = new Set(this.selection.ids);
      const items: (Facility | NameRange)[] = [];
      for (const item of [...this.doc.facilities, ...this.doc.labels]) {
        if (ids.has(item.id)) {
          items.push(item);
        }
      }
      return items;
    }
    const item = this.selected();
    return item ? [item] : [];
  }
  /**
   * 選択対象の文字サイズをまとめて変更する。
   * @param なし
   * @returns 操作完了
   */
  private async bulkFont(): Promise<void> {
    const items = this.selectedItems();
    if (items.length < 2) {
      return;
    }
    const minimum = this.floorplan.plan() ? MIN_FONT_SIZE.floorplan : MIN_FONT_SIZE.map;
    const values = await this.dialog.open('文字サイズを統一', [
      {
        id: 'size',
        label: `フォントサイズ（${minimum}〜72）`,
        value: String(items[0].fontSize),
        type: 'number',
        min: minimum,
        max: 72,
      },
    ]);
    if (!values) {
      return;
    }
    const size = Number(values.size);
    if (!Number.isInteger(size) || size < minimum || size > 72) {
      throw new Error(`文字サイズは${minimum}〜72の整数で設定してください。`);
    }
    const before = cloneDrawing(this.doc);
    for (const item of items) {
      item.fontSize = size;
    }
    this.commit(before);
  }
  /**
   * 地域または間取りのパレットから選んだ色を選択中の対象に適用し、変更を履歴に記録する。
   * @param なし
   * @returns 色の選択処理の完了
   */
  private async selectPaletteColor(): Promise<void> {
    const scope = this.floorplan.plan() ? 'floorplan' : 'map';
    const targets = this.selectedItems().filter(canChooseColor);
    if (!targets.length) {
      return;
    }
    const values = await this.dialog.open('色を選択', [
      { ...paletteField(this.doc, scope, this.paletteTarget()?.paletteId), label: '' },
    ]);
    if (!values) {
      return;
    }
    const before = cloneDrawing(this.doc);
    for (const target of targets) {
      applyPalette(this.doc, scope, target, values.paletteId);
    }
    this.commit(before);
  }
  /**
   * 編集メニューや履歴から同じパレット一覧を開く。
   * @param なし
   * @returns 操作完了
   */
  private editColorPalette(): Promise<void> {
    return this.panels.open('palette', this.editPalettePanel.bind(this));
  }

  /**
   * 現在のモードのパレット編集を処理する。
   * @param mount 埋め込み先
   * @param restoring 遷移先で表示を継続するか
   * @returns 編集完了
   */
  private async editPalettePanel(mount: MountPanel, restoring = false): Promise<void> {
    if (!restoring && this.session.workRegion && this.session.worldEditor?.validatingRegions()) {
      this.message('地域・間取りを検証中のため、共有パレットは検証が終わってから編集してください。', true);
      return;
    }
    const scope = this.floorplan.plan() ? 'floorplan' : 'map';
    const world =
      this.session.workRegion && this.session.worldEditor
        ? { entries: this.session.worldEditor.worldPalette(), sharedUsages: this.sharedPaletteUsages.bind(this) }
        : undefined;
    await this.paletteEditor.open(
      this.doc.palettes,
      scope,
      undefined,
      world,
      mount,
      this.applyPalettePanel.bind(this, scope),
    );
  }

  /**
   * パレットの変更を反映し、必要な保存の結果を返す。
   * @param scope 編集モード
   * @param result 入力内容
   * @returns 反映できたか
   */
  private async applyPalettePanel(scope: 'map' | 'floorplan', result: PaletteEditResult): Promise<boolean> {
    const removed =
      !!this.session.workRegion &&
      (['map', 'floorplan'] as const).some(
        /**
         * 削除色を調べる。
         * @param kind パレット区分
         * @returns 削除があるか
         */
        kind =>
          this.doc.palettes[kind].some(
            /**
             * 元の色を調べる。
             * @param color 元の色
             * @returns 削除されたか
             */
            color =>
              !result.palettes[kind].some(
                /**
                 * IDを比較する。
                 * @param item 新しい色
                 * @returns 一致するか
                 */
                item => item.id === color.id,
              ),
          ),
      );
    if (removed && !this.session.worldEditor?.usesDrafts()) {
      if (
        !(await this.dialog.open(
          '色の削除を保存',
          [],
          '作品全体を保存し、現在のUndo／Redo履歴を消去します。保存後は色の削除を取り消せません。',
          undefined,
          '保存する',
        ))
      ) {
        return false;
      }
      const before = this.doc;
      const candidate = cloneDrawing(this.doc);
      const wasDirty = this.dirty;
      replacePalette(candidate, scope, result.palettes[scope]);
      this.doc = candidate;
      let saved = false;
      try {
        saved = await this.session.save();
      } finally {
        if (!saved) {
          this.doc = before;
          this.dirty = wasDirty;
          this.update();
        }
      }
      if (saved) {
        this.history.clear();
        this.update();
      }
      return saved;
    }
    const before = cloneDrawing(this.doc);
    let paletteReferences: PaletteReferenceChange[] | undefined;
    if (removed && this.session.workRegion && this.session.worldEditor) {
      const indicator = this.feedback.beginLoading('色の使用箇所を確認しています');
      try {
        paletteReferences = await this.session.worldEditor.paletteRemovalReferences(
          this.session.workRegion.id,
          before,
          this.session.packageSources,
          result.palettes,
        );
      } finally {
        this.feedback.finishLoading(indicator);
      }
    }
    replacePalette(this.doc, scope, result.palettes[scope]);
    this.commit(before, false, paletteReferences);
    return true;
  }
  /**
   * 作品全体の指定色の使用箇所を取得する。
   * @param scope パレット区分
   * @param id 色ID
   * @returns 地域・施設と要素の名称
   */
  private async sharedPaletteUsages(scope: 'map' | 'floorplan', id: string): Promise<string[]> {
    if (!this.session.workRegion || !this.session.worldEditor) {
      return [];
    }
    if (scope === 'floorplan') {
      for (const facility of this.doc.facilities) {
        const status = this.planValidation(facility);
        if (status && status.status !== 'ready') {
          throw new Error('間取りの検証完了後に色を削除してください。');
        }
      }
    }
    return this.session.worldEditor.sharedPaletteUsages(
      scope,
      id,
      this.session.workRegion.id,
      this.doc,
      this.session.packageSources,
    );
  }
  /**
   * 選択ブラシで塗りつぶせる範囲を調べる。
   * @param at 内側のセル
   * @returns 予定範囲、未閉塞ならnull
   */
  private fillCells(at: Cell): CellKey[] | FillArea | null {
    if (this.floorplan.plan()) {
      return this.floorplan.fillCells(at);
    }
    if (Object.hasOwn(PAINTS, this.tool)) {
      return (this.mapFill ??= new MapFill(this.doc)).at(at, this.tool as Paint) ?? [];
    }
    const source = this.tool === 'name-brush' ? this.nameCells : undefined;
    let boundary = fillBoundary(this.tool, this.doc, source);
    if (this.tool === 'name-brush' && !this.doc.paint[key(at.x, at.y)]) {
      const occupied = new Set(source);
      for (const facility of this.doc.facilities) {
        for (const value of facilityCells(facility, this.doc.division)) {
          occupied.add(value);
        }
      }
      for (const label of this.doc.labels) {
        for (const value of label.cells) {
          occupied.add(value);
        }
      }
      boundary = blankFillBoundary(this.doc, occupied);
    }
    return enclosedFill(at, this.doc.cols * this.doc.division, this.doc.rows * this.doc.division, boundary);
  }

  /**
   * 選択したセル集合を一操作で反映する。
   * @param cells 塗り範囲
   * @returns なし
   */
  private applyPen(cells: CellKey[] | FillArea): void {
    if (!(cells instanceof FillArea) && this.floorplan.plan()) {
      this.floorplan.applyBrushCells(cells);
      return;
    }
    try {
      const before = cloneDrawing(this.doc);
      if (cells instanceof FillArea) {
        paintFill(this.doc, cells, this.tool as Paint);
        this.commit(before);
        return;
      }
      if (this.tool === 'name-brush') {
        updateNameRangeCells(this.nameCells, cells, false);
      } else if (isEnvironmentTool(this.tool)) {
        for (const value of cells) {
          paintEnvironment(this.doc, value, this.tool);
        }
      }
      if (JSON.stringify(before) !== JSON.stringify(this.doc)) {
        this.commit(before);
      } else {
        this.update();
      }
    } catch (error) {
      this.message((error as Error).message, true);
    }
  }
  /**
   * ペン操作の右ペインとプレビューを更新する。
   * @param なし
   * @returns なし
   */
  private refreshPen(): void {
    if (!this.session.worldActive) {
      this.update();
    }
  }
  /**
   * 地域・間取りで描き方を切り替えられるブラシか調べる。
   * @param tool ブラシ名
   * @returns 対象か
   */
  private supportsLineBrush(tool: string): boolean {
    return (
      isEnvironmentTool(tool) ||
      ['stairs-erase', 'name-brush', 'site', 'site-erase', 'dig', 'fill'].includes(tool) ||
      tool.startsWith('floor-')
    );
  }
  /**
   * ブラシ系のパレットボタンか判定する。
   * @param button ボタン
   * @returns 長押しの対象か
   */
  private lineBrushEligible(button: HTMLButtonElement): boolean {
    const tool = button.dataset.planTool ?? button.dataset.tool;
    return !!tool && this.supportsLineBrush(tool) && !this.lineBrush.editingShape;
  }
  /**
   * 直線ブラシの対象とキャンバス表示情報を返す。
   * @param なし
   * @returns ブラシ情報、対象外ならnull
   */
  private lineBrushContext(): LineBrushContext | null {
    if (
      this.session.worldActive ||
      !this.created ||
      !!this.inspection ||
      this.commentTool ||
      this.clipboard.pastePending ||
      !!this.floorplan.buildingReview ||
      document.querySelector('dialog[open]:not(.embedded-panel)')
    ) {
      return null;
    }
    const plan = this.floorplan.plan();
    const view = plan ?? this.doc;
    const tool = plan ? this.floorplan.tool : this.tool;
    const floorShape = !!plan && !!this.floorplan.editingFloor;
    if (!floorShape && !this.lineBrush.editingShape && !this.supportsLineBrush(tool)) {
      return null;
    }
    const aligned = tool === 'stairs' || tool === 'stairs-erase';
    const supportsCellSets =
      floorShape ||
      Object.hasOwn(PAINTS, tool) ||
      tool === 'site' ||
      tool === 'name-brush' ||
      (tool.startsWith('floor-') && tool !== 'floor-erase');
    const rectangle =
      !floorShape &&
      (Object.hasOwn(PAINTS, tool) || tool === 'site' || (tool.startsWith('floor-') && tool !== 'floor-erase'));
    return {
      rectangle,
      rectangleIssue: plan ? this.floorplan.rectangleIssue.bind(this.floorplan) : undefined,
      label: element('#active-tool-name'),
      key: `${plan ? plan.id : 'map'}:${floorShape ? 'shape:floor' : tool}`,
      size: aligned ? view.division : plan ? this.floorplan.brushSize : this.brushSize,
      cols: view.cols * view.division,
      rows: view.rows * view.division,
      step: gridPixels(this.scale(), view.division),
      ox: CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.stage.scrollLeft,
      oy: CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.stage.scrollTop,
      color:
        tool === 'erase' || tool.endsWith('-erase') || tool === 'fill'
          ? '#cf4e4e'
          : (PAINTS[tool as keyof typeof PAINTS]?.color ?? '#479663'),
      aligned,
      applyTerrain: this.applyPen.bind(this),
      apply: supportsCellSets ? this.applyPen.bind(this) : undefined,
      fill: supportsCellSets ? this.fillCells.bind(this) : undefined,
      fillNotice: this.shapeIssue.bind(this),
    };
  }
  /**
   * メニューとキー操作を共通の編集処理へ渡す。
   * @param action 操作名
   * @returns なし
   */
  private menuAction(action: EditorCommand): void {
    if (this.session.stopped) {
      if (action === 'close-work' && !document.querySelector('dialog[open]:modal')) {
        void this.session.closeWork().catch(this.saveError.bind(this));
      }
      return;
    }
    if (
      this.workHistory.applyingWorkHistory ||
      this.feedback.saving ||
      (this.session.worldActive && this.session.worldEditor?.isSaving())
    ) {
      return;
    }
    if ((action === 'copy' || action === 'paste') && this.textFocused()) {
      document.execCommand(action);
      return;
    }
    if (action === 'select-all' && this.textFocused()) {
      document.execCommand('selectAll');
      return;
    }
    if ((action === 'undo' || action === 'redo') && this.textFocused()) {
      document.execCommand(action);
      return;
    }
    if (action === 'open') {
      if (document.querySelector('dialog[open]:not(.embedded-panel)')) {
        return;
      }
      if (window.desktop) {
        void this.files.openNative().catch(this.saveError.bind(this));
      } else {
        void this.runCommand(action).catch(this.saveError.bind(this));
      }
      return;
    }
    if (this.session.worldActive && action !== 'new' && action !== 'close-work') {
      void this.session.worldEditor?.command(action);
      return;
    }
    if (!document.querySelector('dialog[open]:not(.embedded-panel)')) {
      void this.runCommand(action).catch(this.saveError.bind(this));
    }
  }
  /**
   * ワールドの履歴操作を作品の編集順へ接続する。
   * @param event 操作方向の通知
   * @returns なし
   */
  private onWorkHistory(event: Event): void {
    void this.workHistory
      .replayWorkHistory((event as CustomEvent<HistoryDirection>).detail)
      .catch(this.saveError.bind(this));
  }

  /**
   * 現在の編集位置に関係なく履歴操作が可能か調べる。
   * @param direction 操作方向
   * @returns 操作できるならtrue
   */
  private canReplay(direction: HistoryDirection): boolean {
    if (this.trackEdit && !this.lineBrush.editingShape) {
      return false;
    }
    if (this.session.stopped) {
      return false;
    }
    if (this.lineBrush.editingShape) {
      return this.lineBrush.canReplayShape(direction);
    }
    const history = this.session.worldEditor?.workHistory;
    return history ? !!history.peek(direction) : direction === 'undo' ? this.history.canUndo() : this.history.canRedo();
  }

  /**
   * 現在の地域と間取りの位置を履歴用に得る。
   * @param id 地域ID
   * @param palette パレットが変わったか
   * @returns 編集位置
   */
  private regionHistoryPosition(id: string, palette: boolean): WorkPosition {
    const facility = this.floorplan.facility();
    return {
      kind: 'region',
      regionId: id,
      ...(palette ? { palette: true } : {}),
      ...(facility ? { floor: { facilityId: facility.id, level: this.floorplan.activeLevel } } : {}),
    };
  }

  /**
   * 作品履歴の適用に必要な編集画面の状態を接続する。
   * @param なし
   * @returns 作品履歴の操作
   */
  private createWorkHistory(): WorkHistoryController {
    const editor = this;
    return new WorkHistoryController({
      floorplan: this.floorplan,
      stage: this.stage,
      feedback: this.feedback,
      /**
       * 表示中のワールドを返す。
       * @param なし
       * @returns ワールド編集
       */
      get worldEditor() {
        return editor.session.worldEditor;
      },
      /**
       * ワールド表示中か返す。
       * @param なし
       * @returns ワールド表示中ならtrue
       */
      get worldActive() {
        return editor.session.worldActive;
      },
      /**
       * 編集中の地域を返す。
       * @param なし
       * @returns 地域
       */
      get workRegion() {
        return editor.session.workRegion;
      },
      /**
       * 遷移中か返す。
       * @param なし
       * @returns 遷移中ならtrue
       */
      get switchingMode() {
        return editor.switchingMode;
      },
      /**
       * 未保存の変更があるか返す。
       * @param なし
       * @returns 未保存ならtrue
       */
      get dirty() {
        return editor.dirty;
      },
      /**
       * 履歴適用後の編集状態を設定する。
       * @param dirty 未保存か
       * @returns なし
       */
      set dirty(dirty) {
        editor.dirty = dirty;
      },
      /**
       * 編集モデルを返す。
       * @param なし
       * @returns 地域モデル
       */
      get doc() {
        return editor.doc;
      },
      /**
       * 履歴から復元したモデルを設定する。
       * @param doc 地域モデル
       * @returns なし
       */
      set doc(doc) {
        editor.doc = doc;
      },
      /**
       * 間取りの保存元を返す。
       * @param なし
       * @returns 保存元の対応表
       */
      get packageSources() {
        return editor.session.packageSources;
      },
      /**
       * 履歴の対象地域と保存元を指定して間取りを読み込む。
       * @param facility 対象施設
       * @param region 復元中の地域
       * @returns 間取り
       */
      readFloorplan(facility, region) {
        return editor.session.readFloorplan(facility, region);
      },
      /**
       * 現在の倍率を返す。
       * @param なし
       * @returns 倍率
       */
      get zoom() {
        return editor.zoom;
      },
      /**
       * 遷移前の倍率を復元する。
       * @param zoom 倍率
       * @returns なし
       */
      set zoom(zoom) {
        editor.zoom = zoom;
      },
      /**
       * 地域の表示位置を返す。
       * @param なし
       * @returns 地域の表示位置
       */
      get mapView() {
        return editor.mapView;
      },
      /**
       * 地域の表示位置を保持する。
       * @param view 地域の表示位置
       * @returns なし
       */
      set mapView(view) {
        editor.mapView = view;
      },
      cancelGesture: this.cancelGesture.bind(this),
      /**
       * 現在の地域を履歴用に退避する。
       * @param leavingRegion ワールドへ戻るか
       * @returns 完了
       */
      stageCurrentRegion: leavingRegion => this.session.stageCurrentRegion(leavingRegion),
      prepareFloorplanExit: this.prepareFloorplanExit.bind(this),
      /**
       * 間取りを開いたままプリセット履歴を適用する必要があるか調べる。
       * @param なし
       * @returns 退避に修正が必要か
       */
      needsFixtureRepair: () => this.session.needsFixtureRepair(),
      refreshPackageValidation: this.refreshPackageValidation.bind(this),
      /**
       * 地域の履歴を保持してワールドへ戻る。
       * @param prepare 遷移前の処理
       * @returns 完了
       */
      returnToWorld: prepare => this.session.returnToWorld(prepare),
      update: this.update.bind(this),
      syncCommandState: this.syncCommandState.bind(this),
      saveError: this.saveError.bind(this),
      editColorPalette: this.editColorPalette.bind(this),
      refreshPanel: this.refreshPanel.bind(this),
      /**
       * 履歴適用前の選択と範囲編集を解除する。
       * @param なし
       * @returns なし
       */
      clearEditingSelection() {
        editor.selection = null;
        editor.nameCells.clear();
        editor.floorplan.selection = null;
        editor.floorplan.nameCells.clear();
      },
      /**
       * 間取りがなくなった施設を選択する。
       * @param id 施設ID
       * @returns なし
       */
      selectFacility(id) {
        editor.selection = { kind: 'facility', id };
      },
      /**
       * 間取りに入った時点の比較を破棄する。
       * @param なし
       * @returns なし
       */
      clearFloorplanBaseline() {
        editor.modeBaseline = null;
      },
    });
  }

  /**
   * 文字編集のフォーカスか判定する。
   * @param なし
   * @returns 文字の選択・編集を優先するか
   */
  private textFocused(): boolean {
    const focused = document.activeElement;
    return (
      isThemedTextInput(focused) ||
      focused instanceof HTMLTextAreaElement ||
      (focused instanceof HTMLElement && focused.isContentEditable) ||
      (focused instanceof HTMLInputElement &&
        !['range', 'checkbox', 'radio', 'file', 'button', 'submit', 'reset', 'color'].includes(focused.type))
    );
  }
  /**
   * 各図面で未確定の編集を続けているか確認する。
   * @param なし
   * @returns ロック状態
   */
  private filterLocked(): boolean {
    if (this.session.worldActive) {
      return this.session.worldEditor?.filterLocked() ?? true;
    }
    return !!(
      (this.floorplan.plan() && this.floorplan.filterLocked()) ||
      this.lineBrush.editing ||
      this.regionPointer.gesture ||
      this.lines.editing ||
      this.railEditor.editing ||
      this.trackEdit ||
      this.rails.trackEditor.editing ||
      this.rails.tunnelEditor.mountain.points.length ||
      this.nameCells.size ||
      this.commentDrag ||
      this.clipboard.pastePending ||
      this.clipboard.dragging() ||
      this.lights.dragging ||
      this.placementWrite ||
      this.switchingMode ||
      this.feedback.loading ||
      this.feedback.saving ||
      document.querySelector('dialog[open]:not(.embedded-panel)')
    );
  }
  /**
   * 編集画面の選択条件とロックの変化だけを送る。
   * @param force 項目の変更時も送るか
   * @returns なし
   */
  private syncFilter(force = false): void {
    if ((!this.created && !this.session.worldActive) || !window.desktop?.filterState) {
      return;
    }
    publishFilter(this.filterLocked(), force);
  }
  /**
   * フィルターを一括確定し、対象外になった選択とツールを解除する。
   * @param off 対象外の全項目
   * @param session 作品の読み込み番号
   * @returns なし
   */
  private changeFilter(off: string[], session: number): void {
    if (!this.created && !this.session.worldActive) {
      return;
    }
    if (session !== filterSession || displayExcluded !== excluded || this.filterLocked()) {
      this.syncFilter(true);
      return;
    }
    const next = new Set(off);
    excluded.clear();
    for (const [, items] of selectionFilterGroups()) {
      for (const { id } of items) {
        if (next.has(id)) {
          excluded.add(id);
        }
      }
    }
    if (this.session.worldActive) {
      this.session.worldEditor?.applyFilter();
      this.syncFilter(true);
      return;
    }
    if (this.floorplan.plan()) {
      this.floorplan.applyFilter();
    }
    if (excluded.has(this.tool)) {
      this.tool = 'select';
      this.placementPointer = null;
      this.lineBrush.cancel();
    }
    if (excluded.has('comment')) {
      this.clearCommentSelection();
    }
    if (excluded.has('track')) {
      this.rails.trackEditor.reset();
    }
    if (excluded.has('tunnel')) {
      this.rails.tunnelEditor.reset();
    }
    if (excluded.has('set-route')) {
      this.lines.reset();
      this.railEditor.reset();
    }
    const selected = this.selection;
    if (selected?.kind === 'multiple') {
      const remaining = this.selectedItems().filter(
        /**
         * 選択中の種類だけ残す。
         * @param item 対象
         * @returns 選択可否
         */
        item => ('origin' in item ? selectableFacility(item) : !excluded.has('name-place')),
      );
      this.selectMultiple(
        remaining.map(
          /**
           * 選択IDを得る。
           * @param item 対象
           * @returns ID
           */
          item => item.id,
        ),
      );
    } else if (
      (selected?.kind === 'facility' &&
        !selectableFacility(this.doc.facilities.find(this.matchesSelection.bind(this)) ?? {})) ||
      (selected?.kind === 'label' && excluded.has('name-place')) ||
      (selected?.kind === 'direction' && excluded.has('direction')) ||
      (selected?.kind === 'terrain' && excluded.has(selected.paint))
    ) {
      this.selection = null;
    }
    element('#context').hidden = true;
    this.canvas.title = '';
    if (!this.pan) {
      this.canvas.style.cursor = '';
    }
    this.syncFilter(true);
    this.update();
  }
  /**
   * 履歴と入力欄のフォーカスに合わせてMacメニューを更新する。
   * @param なし
   * @returns なし
   */
  private syncCommandState(): void {
    this.syncFilter();
    if (this.session.worldActive) {
      this.session.worldEditor?.syncCommands();
      return;
    }
    const text = this.textFocused();
    const reviewing = !!this.floorplan.buildingReview;
    const focused = document.activeElement;
    const cut =
      text &&
      (!isThemedTextInput(focused) || (!focused.readonly && !focused.disabled)) &&
      (!(focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement) ||
        (!focused.readOnly && !focused.disabled));
    document.title = documentTitle(this.created ? (this.floorplan.facility()?.name ?? this.doc.name) : undefined);
    window.desktop?.setCommandState({
      created: this.created && (!reviewing || this.session.stopped),
      stopped: this.session.stopped,
      undo: !reviewing && (text || (this.created && this.canReplay('undo'))),
      redo: !reviewing && (text || (this.created && this.canReplay('redo'))),
      rename: !reviewing && this.created && !this.floorplan.plan(),
      selectAll: !reviewing && (this.created || text),
      copy: !reviewing && (text || !!this.lights.selected || !!this.clipboard.copyTarget()),
      paste: !reviewing && (text || !!this.lights.copied || this.clipboard.canPaste()),
      textEditing: !reviewing && text,
      cut: !reviewing && cut,
      adjacentWalls: this.floorplan.showAdjacentWalls,
      floorplanActive: !!this.floorplan.plan(),
      showLights: this.lights.shown,
      buildingNames: !!this.floorplan.plan() && this.floorplan.buildingsVisible,
      buildingReview: reviewing,
      busy: this.feedback.loading || this.feedback.saving || this.switchingMode || this.files.choosing,
    });
  }
  /**
   * ファイル・編集の操作を一箇所で実行する。
   * @param action 操作名
   * @returns 完了
   */
  private async runCommand(action: EditorCommand): Promise<void> {
    if (this.session.stopped) {
      return;
    }
    if (this.session.worldEditor?.draftImages.adjusting) {
      return;
    }
    if (this.placementWrite) {
      await this.placementWrite;
    }
    this.placementCheck?.abort();
    if (this.floorplan.buildingReview) {
      this.syncCommandState();
      return;
    }
    if (this.tool === 'route' && ['undo', 'redo', 'paste', 'new', 'open'].includes(action)) {
      this.endRoute();
    }
    if (this.feedback.saving || this.feedback.loading || this.switchingMode) {
      return;
    }
    if (document.querySelector('dialog[open]:not(.embedded-panel)')) {
      return;
    }
    if (this.trackEdit && ['undo', 'redo'].includes(action) && !this.lineBrush.editingShape) {
      return;
    }
    if (this.trackEdit && !['save', 'save-as', 'show-lights', 'undo', 'redo'].includes(action)) {
      if (!(await this.leaveTrackEdit())) {
        return;
      }
    }
    if (action === 'adjacent-walls') {
      if (this.floorplan.plan()) {
        this.floorplan.showAdjacentWalls = !this.floorplan.showAdjacentWalls;
        this.update();
      }
      return;
    }
    if (action === 'show-lights') {
      this.lights.shown = !this.lights.shown;
      this.lights.selected = undefined;
      this.update();
      return;
    }
    if (action === 'building-names') {
      if (
        !this.floorplan.plan() ||
        this.lineBrush.editingShape ||
        document.querySelector('dialog[open]:not(.embedded-panel)')
      ) {
        this.syncCommandState();
        return;
      }
      this.clipboard.pastePending = false;
      this.selectTool(this.floorplan.tool !== 'structure');
      this.update();
      focusToolCanvas(this.canvas);
      return;
    }
    if (action === 'new') {
      await this.session.newMap();
      return;
    }
    if (action === 'close-work') {
      await this.session.closeWork();
      return;
    }
    if (action === 'open') {
      if (window.desktop) {
        await this.files.openNative();
        return;
      }
      element<HTMLInputElement>('#file').value = '';
      element('#file').click();
      return;
    }
    if (!this.created) {
      return;
    }
    if (action === 'palette') {
      await this.editColorPalette();
      return;
    }
    if (this.lineBrush.editingShape) {
      if (action === 'undo' || action === 'redo') {
        this.lineBrush.replayShape(action);
        this.update();
        return;
      }
      if (action === 'select-all' || action === 'paste' || action === 'copy' || action.startsWith('add-')) {
        return;
      }
    }
    if ((action === 'undo' || action === 'redo') && this.panels.blocksModelReplacement()) {
      return;
    }
    if (action === 'copy' && this.lights.selected) {
      this.lights.copied = structuredClone(this.lights.selected);
      this.syncCommandState();
      return;
    }
    if (action === 'paste' && this.lights.copied) {
      this.lights.pasting = true;
      this.canvas.focus();
      this.update();
      return;
    }
    if (action === 'copy') {
      this.lights.copied = undefined;
      await this.clipboard.copyPlaced();
      return;
    }
    if (action === 'paste') {
      if (!this.clipboard.canPaste()) {
        return;
      }
      this.resetInspection();
      this.cancelGesture();
      this.clipboard.beginPaste();
      this.canvas.focus();
      this.message('貼り付け先を選択中');
      this.syncCommandState();
      this.requestRender();
      return;
    }
    if (action === 'select-all') {
      this.cancelGesture();
      window.getSelection()?.removeAllRanges();
      this.canvas.focus();
      this.nameCells.clear();
      this.selection = null;
      if (this.floorplan.plan()) {
        this.floorplan.nameCells.clear();
        this.floorplan.tool = 'select';
        this.floorplan.selection = { kind: 'all' };
      } else {
        this.tool = 'select';
        this.selection = { kind: 'all' };
      }
      this.update();
      return;
    }
    if (action === 'add-left' || action === 'add-right' || action === 'add-top' || action === 'add-bottom') {
      const edge = action.slice(4) as Edge;
      if (this.floorplan.plan()) {
        await this.floorplan.add(edge);
      } else {
        await this.add(edge);
      }
      return;
    }
    if (action === 'save' || action === 'save-as') {
      await this.session.save(action);
      if (this.lineBrush.editingShape) {
        this.requestRender();
      }
    }
    if (action === 'export') {
      const plan = this.floorplan.plan();
      const selected = plan ? this.floorplan.selected() : this.selected();
      const n = (plan ?? this.doc).division;
      const selection = plan ? this.floorplan.selection : this.selection;
      let center = selected && 'cells' in selected ? shapeCenter(selected, n) : undefined;
      if (selection && 'cells' in selection) {
        center = shapeCenter(selection, n);
      }
      if (selected && 'start' in selected) {
        const a = position(selected.start, n);
        const b = position(selected.end, n);
        const parent =
          'parentId' in selected
            ? plan?.walls.find(
                /**
                 * 建具の親壁を探す。
                 * @param wall 壁
                 * @returns 親か
                 */
                wall => wall.id === selected.parentId,
              )
            : undefined;
        const offset = parent ? position(parent.start, n) : { x: 0, y: 0 };
        center = { x: (offset.x + (a.x + b.x) / 2) / n, y: (offset.y + (a.y + b.y) / 2) / n };
      }
      const marker = this.selectedComment
        ? this.localComments().find(
            /**
             * 選択コメントを識別する。
             * @param item コメント
             * @returns 選択中か
             */
            item => item.commentId === this.selectedComment,
          )
        : plan
          ? undefined
          : this.selectedDirection();
      if (marker) {
        const at = position(marker.position, n);
        center = { x: (at.x + 0.5) / n, y: (at.y + 0.5) / n };
      }
      await exportEditorPNG(
        this.session.workRegion!.worldName,
        this.document.bind(this),
        this.floorplan,
        this.dialog,
        exportView(this.stage, this.scale(), center),
        this.message.bind(this),
        this.previewBuildings.bind(this),
      );
    }
    if ((action === 'undo' || action === 'redo') && this.session.worldEditor?.workHistory) {
      await this.workHistory.replayWorkHistory(action);
      return;
    }
    if ((action === 'undo' && this.canReplay('undo')) || (action === 'redo' && this.canReplay('redo'))) {
      this.cancelGesture();
      this.floorplan.nameCells.clear();
      this.floorplan.selection = null;
      const before = this.doc;
      this.doc = action === 'undo' ? this.history.undo(this.doc) : this.history.redo(this.doc);
      retainCommentOrder(before.workComments?.data, this.doc.workComments?.data);
      reuseMapRendering(before, this.doc);
      this.selection = null;
      this.nameCells.clear();
      this.dirty = true;
      this.update();
      if (newlyExceedsSiteLimit(before, this.doc)) {
        this.message(SITE_LIMIT_MESSAGE, true);
      }
    }
    if (action === 'undo' || action === 'redo') {
      await this.refreshPanel();
    }
    if (action === 'rename') {
      await this.renameCurrentMap();
    }
  }

  /**
   * 現在の地域、または表示中の間取りを持つ施設の名称を変更する。
   * @param なし
   * @returns 完了
   */
  private async renameCurrentMap(): Promise<void> {
    const target = this.floorplan.facility() ?? this.doc;
    const values = await this.renameDialog.open(target === this.doc ? '地域名を変更' : '間取りの名称を変更', [
      { id: 'name', label: '名前', value: target.name },
    ]);
    const name = values?.name.trim();
    if (!name || name === target.name) {
      return;
    }
    const before = editSnapshot(this.doc, this.floorplan.activeId ?? undefined);
    target.name = name;
    this.commit(before);
    element('#map-name').querySelector<HTMLElement>('[data-action=rename]')?.focus();
  }
  /**
   * 設置物コピーに必要な状態と図面操作を接続する。
   * @param なし
   * @returns クリップボード制御
   */
  private createClipboard(): PlacementClipboard {
    const editor = this;
    return new PlacementClipboard({
      preparePlacement: this.preparePlacement.bind(this),
      floorplan: this.floorplan,
      feedback: this.feedback,
      canvas: this.canvas,
      stage: this.stage,
      /**
       * 現在の地域文書を取得する。
       * @param なし
       * @returns 地域文書
       */
      get doc() {
        return editor.doc;
      },
      /**
       * 一時的な編集を取り消す。
       * @param value 復元する地域文書
       * @returns なし
       */
      set doc(value) {
        editor.doc = value;
      },
      /**
       * 地域の選択を取得する。
       * @param なし
       * @returns 選択状態
       */
      get selection() {
        return editor.selection;
      },
      /**
       * 地域の貼付結果を選択する。
       * @param value 選択状態
       * @returns なし
       */
      set selection(value) {
        editor.selection = value;
      },
      /**
       * 地域の使用中のツールを取得する。
       * @param なし
       * @returns ツール
       */
      get tool() {
        return editor.tool;
      },
      /**
       * 地域の使用中のツールを変更する。
       * @param value ツール
       * @returns なし
       */
      set tool(value) {
        editor.tool = value;
      },
      /**
       * コピー用の間取りを読む。
       * @param facility 未展開の施設
       * @returns 間取り全階
       */
      readFloorplan(facility) {
        return editor.session.readFloorplan(facility);
      },
      /**
       * 地域が開いているか取得する。
       * @param なし
       * @returns 地域が開いているか
       */
      get created() {
        return editor.created;
      },
      cancelGesture: this.cancelGesture.bind(this),
      canOpenPackagePlan: this.canOpenPackagePlan.bind(this),
      scale: this.scale.bind(this),
      commit: this.commit.bind(this),
      message: this.message.bind(this),
      syncCommandState: this.syncCommandState.bind(this),
      update: this.update.bind(this),
      requestRender: this.requestRender.bind(this),
    });
  }

  /**
   * 地域のポインタ操作を編集画面へつなぐ。
   * @param なし
   * @returns 地域のポインタ制御
   */
  private createRegionPointer(): RegionPointerEditing {
    const editor = this;
    return new RegionPointerEditing({
      terrainStairIssue: this.lights.terrainStairIssue.bind(this.lights),
      canvas: this.canvas,
      route: this.route,
      region: this.region,
      clipboard: this.clipboard,
      /**
       * 現在の地域文書を取得する。
       * @param なし
       * @returns 地域文書
       */
      get doc() {
        return editor.doc;
      },
      /**
       * 中断した編集中の状態を戻す。
       * @param value 元の文書
       * @returns なし
       */
      set doc(value) {
        editor.doc = value;
      },
      /**
       * 地域の選択を得る。
       * @param なし
       * @returns 選択状態
       */
      get selection() {
        return editor.selection;
      },
      /**
       * ポインタで選択された対象を反映する。
       * @param value 選択状態
       * @returns なし
       */
      set selection(value) {
        editor.selection = value;
      },
      /**
       * 使用中のツールを得る。
       * @param なし
       * @returns ツール
       */
      get tool() {
        return editor.tool;
      },
      /**
       * 使用中のツールを更新する。
       * @param value ツール
       * @returns なし
       */
      set tool(value) {
        editor.tool = value;
      },
      /**
       * 名称範囲の一時選択を取得する。
       * @param なし
       * @returns セル集合
       */
      get nameCells() {
        return editor.nameCells;
      },
      /**
       * 名称範囲の一時選択を置き換える。
       * @param value セル集合
       * @returns なし
       */
      set nameCells(value) {
        editor.nameCells = value;
      },
      /**
       * 消しゴムの対象を取得する。
       * @param なし
       * @returns 対象集合
       */
      get eraseTargets() {
        return editor.eraseTargets;
      },
      /**
       * 使用中のブラシ幅を取得する。
       * @param なし
       * @returns ブラシ幅
       */
      get brushSize() {
        return editor.brushSize;
      },
      selected: this.selected.bind(this),
      paletteTarget: this.paletteTarget.bind(this),
      selectedDirection: this.selectedDirection.bind(this),
      scale: this.scale.bind(this),
      pointerPosition: this.pointerPosition.bind(this),
      at: this.at.bind(this),
      inside: this.inside.bind(this),
      clamp: this.clamp.bind(this),
      selectMultiple: this.selectMultiple.bind(this),
      update: this.update.bind(this),
      render: this.render.bind(this),
      commit: this.commit.bind(this),
      message: this.message.bind(this),
      saveError: this.saveError.bind(this),
      inspector: this.inspector.bind(this),
      actionButton: this.actionButton.bind(this),
      planAction: this.planAction.bind(this),
    });
  }

  /**
   * 作品を開く、閉じる、保存する操作を編集画面につなぐ。
   * @param なし
   * @returns 作品セッション
   */
  private createDocumentSession(): EditorDocumentSession {
    const editor = this;
    return new EditorDocumentSession({
      panels: this.panels,
      dialog: this.dialog,
      route: this.route,
      rails: this.rails,
      floorplan: this.floorplan,
      prepareBuildings: this.prepareBuildings.bind(this),
      history: this.history,
      lineBrush: this.lineBrush,
      feedback: this.feedback,
      paletteEditor: this.paletteEditor,
      workHistory: this.workHistory,
      stage: this.stage,
      clipboard: this.clipboard,
      /**
       * 操作中のファイル選択画面を取得する。
       * @param なし
       * @returns ファイル選択制御
       */
      get files() {
        return editor.files;
      },
      /**
       * 地域文書を取得する。
       * @param なし
       * @returns 地域文書
       */
      get doc() {
        return editor.trackEdit?.before ?? editor.doc;
      },
      /**
       * 地域文書を更新する。
       * @param value 設定する値
       * @returns なし
       */
      set doc(value: MapDocument) {
        editor.doc = value;
      },
      /**
       * 地域を開いた状態を取得する。
       * @param なし
       * @returns 地域を開いた状態
       */
      get created() {
        return editor.created;
      },
      /**
       * 地域を開いた状態を更新する。
       * @param value 設定する値
       * @returns なし
       */
      set created(value: boolean) {
        editor.created = value;
      },
      /**
       * 地域の未保存状態を取得する。
       * @param なし
       * @returns 地域の未保存状態
       */
      get dirty() {
        return editor.dirty;
      },
      /**
       * 地域の未保存状態を更新する。
       * @param value 設定する値
       * @returns なし
       */
      set dirty(value: boolean) {
        editor.dirty = value;
      },
      /**
       * 入場時の間取りの状態を取得する。
       * @param なし
       * @returns 入場時の間取りの状態
       */
      get modeBaseline() {
        return editor.modeBaseline;
      },
      /**
       * 入場時の間取りの状態を更新する。
       * @param value 設定する値
       * @returns なし
       */
      set modeBaseline(value: string | number | null) {
        editor.modeBaseline = value;
      },
      /**
       * 間取り入場時の未保存状態を取得する。
       * @param なし
       * @returns 間取り入場時の未保存状態
       */
      get modeBaselineDirty() {
        return editor.modeBaselineDirty;
      },
      /**
       * 間取り入場時の未保存状態を更新する。
       * @param value 設定する値
       * @returns なし
       */
      set modeBaselineDirty(value: boolean) {
        editor.modeBaselineDirty = value;
      },
      /**
       * 入場元の地域の表示位置を取得する。
       * @param なし
       * @returns 入場元の地域の表示位置
       */
      get mapView() {
        return editor.mapView;
      },
      /**
       * 入場元の地域の表示位置を更新する。
       * @param value 設定する値
       * @returns なし
       */
      set mapView(value: NonNullable<MapDocument['viewport']> | null) {
        editor.mapView = value;
      },
      /**
       * 倍率を取得する。
       * @param なし
       * @returns 倍率
       */
      get zoom() {
        return editor.zoom;
      },
      /**
       * 倍率を更新する。
       * @param value 設定する値
       * @returns なし
       */
      set zoom(value: number) {
        editor.zoom = value;
      },
      /**
       * モード切り替え状態を取得する。
       * @param なし
       * @returns モード切り替え状態
       */
      get switchingMode() {
        return editor.switchingMode;
      },
      /**
       * モード切り替え状態を更新する。
       * @param value 設定する値
       * @returns なし
       */
      set switchingMode(value: boolean) {
        editor.switchingMode = value;
      },
      /**
       * ブラシ幅を取得する。
       * @param なし
       * @returns ブラシ幅
       */
      get brushSize() {
        return editor.brushSize;
      },
      /**
       * ブラシ幅を更新する。
       * @param value 設定する値
       * @returns なし
       */
      set brushSize(value: number) {
        editor.brushSize = value;
      },
      resetRegionTools: this.resetRegionTools.bind(this),
      resetEditingTools: this.resetEditingTools.bind(this),
      refreshPackageValidation: this.refreshPackageValidation.bind(this),
      update: this.update.bind(this),
      menuAction: this.menuAction.bind(this),
      refreshPanel: this.refreshPanel.bind(this),
      render: this.render.bind(this),
      resetView: this.resetView.bind(this),
      cancelGesture: this.cancelGesture.bind(this),
      syncCommandState: this.syncCommandState.bind(this),
      message: this.message.bind(this),
      floorplanSnapshot: this.floorplanSnapshot.bind(this),
      clearCommentSelection: this.clearCommentSelection.bind(this),
      clearRegionSelection: this.clearRegionSelection.bind(this),
    });
  }

  /**
   * 地域に入る際に直前のコメント選択を解く。
   * @param なし
   * @returns なし
   */
  private clearCommentSelection(): void {
    this.commentTool = false;
    this.selectedComment = null;
  }

  /**
   * 文書を切り替える際に地域の選択と形状編集を解く。
   * @param なし
   * @returns なし
   */
  private clearRegionSelection(): void {
    this.lineBrush.closeShape();
    this.placementPointer = null;
    this.selection = null;
    this.nameCells.clear();
  }

  /**
   * ブラウザ確認環境に編集メニューの行・列追加を表示する。
   * @param button メニューの入口
   * @returns なし
   */
  private browserEditMenu(button: HTMLButtonElement): void {
    const menu = element('#context');
    menu.replaceChildren();
    this.actionButton(menu, 'copy', 'コピー', !this.clipboard.copyTarget());
    this.actionButton(menu, 'paste', 'ペースト', !this.clipboard.canPaste());
    this.actionButton(menu, 'palette', 'カラーパレット', !this.created);
    this.actionButton(menu, 'select-all', 'すべて選択', !this.created);
    for (const command of EDGE_COMMANDS) {
      this.actionButton(menu, command.id, command.name, !this.created);
    }
    menu.dataset.openedBy = 'edit-menu';
    menu.hidden = false;
    const rect = button.getBoundingClientRect();
    menu.style.left = `${rect.left}px`;
    menu.style.top = `${rect.bottom + 4}px`;
  }
  /**
   * マップ名の右クリックに改名操作を表示する。
   * @param event 右クリック
   * @returns なし
   */
  private breadcrumbMenu(event: MouseEvent): void {
    event.preventDefault();
    if (
      !this.created ||
      this.floorplan.buildingReview ||
      !(event.target as HTMLElement).closest('[data-action="rename"]')
    ) {
      return;
    }
    const menu = element('#context');
    menu.replaceChildren();
    this.actionButton(menu, 'rename', '名前変更');
    menu.dataset.openedBy = 'rename';
    menu.hidden = false;
    menu.style.left = `${Math.max(0, Math.min(event.clientX, window.innerWidth - menu.offsetWidth))}px`;
    menu.style.top = `${Math.max(0, Math.min(event.clientY, window.innerHeight - menu.offsetHeight))}px`;
  }
  /**
   * 施設と間取りを含む保存文書を返す。
   * @param なし
   * @returns 文書
   */
  private document(): MapDocument {
    return this.doc;
  }
  /**
   * 間取り操作の中断を復元し、変更していない地域の参照を保つ。
   * @param doc 復元するスナップショット
   * @returns なし
   */
  private replace(doc: MapDocument): void {
    if (this.floorplan.activeId && doc.facilities.length === this.doc.facilities.length) {
      const facilities: Facility[] = [];
      let same = true;
      for (let i = 0; i < this.doc.facilities.length; i++) {
        const current = this.doc.facilities[i];
        const snapshot = doc.facilities[i];
        if (current.id !== snapshot.id) {
          same = false;
          break;
        }
        const restored = { ...current };
        if (snapshot.floorplan) {
          restored.floorplan = snapshot.floorplan;
        } else {
          delete restored.floorplan;
        }
        facilities.push(restored);
      }
      if (same) {
        const restored = {
          ...this.doc,
          workComments: doc.workComments,
          facilities,
          objectNames: doc.objectNames,
          objectColors: doc.objectColors,
          palettes: doc.palettes,
        };
        reuseMapRendering(this.doc, restored);
        this.doc = restored;
        return;
      }
    }
    reuseMapRendering(this.doc, doc);
    this.doc = doc;
  }
  /**
   * 表示上のセルサイズを返す。
   * @param なし
   * @returns 基準セルの画素数
   */
  private scale(): number {
    return cellPixels(this.zoom);
  }
  /**
   * イベント位置をサブガイドセルに変換する。
   * @param event ポインタイベント
   * @returns セル位置
   */
  private at(event: MouseEvent): Cell {
    const p = this.pointerPosition(event);
    return { x: Math.floor(p.x), y: Math.floor(p.y) };
  }
  /**
   * ポインタ位置を小数を保持したサブガイド座標へ変換する。
   * @param event ポインタイベント
   * @returns 位置
   */
  private pointerPosition(event: MouseEvent): Cell {
    const rect = this.canvas.getBoundingClientRect();
    return canvasToGrid(
      { x: event.clientX - rect.left, y: event.clientY - rect.top },
      { x: this.stage.scrollLeft, y: this.stage.scrollTop },
      this.scale(),
      this.doc.division,
    );
  }
  /**
   * セルがマップ内か判定する。
   * @param p セル位置
   * @returns 内側ならtrue
   */
  private inside(p: Cell): boolean {
    return p.x >= 0 && p.y >= 0 && p.x < this.doc.cols * this.doc.division && p.y < this.doc.rows * this.doc.division;
  }
  /**
   * セル位置をマップ内に収める。
   * @param p 位置
   * @returns 範囲内の位置
   */
  private clamp(p: Cell): Cell {
    return {
      x: Math.max(0, Math.min(this.doc.cols * this.doc.division - 1, p.x)),
      y: Math.max(0, Math.min(this.doc.rows * this.doc.division - 1, p.y)),
    };
  }
  /**
   * 下書きと選択をリセットせずに再編集の表示を切り替える。
   * @param active 再編集中か
   * @returns なし
   */
  private setRouteEditing(active: boolean): void {
    this.currentTool = active ? 'set-route' : 'select';
    this.feedback.clearStatus();
    if (active) {
      this.routeMenu.display(false);
      focusToolCanvas(this.canvas);
    }
  }

  /**
   * 軌道ルートの操作結果をステータス欄へ反映する。
   * @param issue 拒否理由。指定がなければ前の表示を消す
   * @returns なし
   */
  private railStatus(issue?: string): void {
    this.feedback.clearStatus();
    if (issue) {
      this.message(issue, true);
    }
  }

  /**
   * 軌道ルートの駅指定と全体選択を切り替えて図面へ戻る。
   * @param active 駅を指定中か
   * @returns なし
   */
  private setRailEditing(active: boolean): void {
    this.lines.reset();
    this.selection = null;
    this.currentTool = active ? 'set-route' : 'select';
    this.railStatus();
    if (active) {
      this.routeMenu.display(true);
    }
    this.update();
    focusToolCanvas(this.canvas);
  }

  /**
   * 通常ルートの作図中だけ、駅の出入り口から境界上の接続位置を得る。
   * @param event 図面上のポインター操作
   * @returns 指定された出入り口または通常の入力位置
   */
  private routePoint(event: MouseEvent): RoutePoint {
    if (this.tool === 'set-route') {
      const hit = this.region.entranceAt(event, true);
      if (hit?.facility.kind === 'station') {
        return this.stationDraft.point(hit.facility, hit.index, this.doc.division);
      }
    }
    return this.pointerPosition(event);
  }

  /**
   * 新規作成または再編集の下書きを確定・破棄する。
   * @param confirm 確定するか
   * @returns なし
   */
  private finishRoute(confirm: boolean): void {
    focusToolCanvas(this.canvas);
    this.feedback.clearStatus();
    if (confirm) {
      const error = this.lines.confirm(this.doc, connectStationVertices);
      if (error) {
        this.update();
        this.message(error, true);
      }
      return;
    }
    this.lines.cancel();
    this.update();
  }
  /**
   * 軌道ルートの追加・差し替え・削除を地域の履歴に記録する。
   * @param routes 確定後のルート
   * @returns なし
   */
  private commitRailRoutes(routes: RailRoute[]): void {
    const before = { ...this.doc };
    if (routes.length) {
      this.doc.railRoutes = routes;
    } else {
      delete this.doc.railRoutes;
    }
    this.commit(before);
  }
  /**
   * 地域ルートの変更を履歴と退避の対象にする。
   * @param routes 変更前のルート
   * @returns なし
   */
  private commitRoutes(routes: LineRoute[]): void {
    const before = { ...this.doc, routes };
    this.stationDraft.register(this.doc);
    this.commit(before);
  }
  /**
   * 編集前の文書を履歴へ保存する。
   * @param before 編集前
   * @param brush ブラシの下地更新を通知済みか
   * @param paletteReferences 色削除に伴う参照差分
   * @param changedTrack 選択ツールで伸縮または削除した線路のID
   * @returns なし
   */
  private commit(
    before: MapDocument,
    brush = false,
    paletteReferences?: PaletteReferenceChange[],
    changedTrack?: string,
  ): void {
    if (this.trackEdit) {
      syncStationConnections(before, this.doc);
      this.trackEdit.changed = true;
      this.update();
      return;
    }
    tileDrawing(this.doc);
    if (!this.floorplan.plan()) {
      syncRouteEntrances(this.doc, this.doc.routes ?? [], false);
      const issue = reconcileMountainTunnels(before, this.doc) || routeIssue(this.doc.routes ?? [], this.doc);
      if (issue) {
        this.doc = before;
        this.update();
        this.message(issue, true);
        return;
      }
    }
    const active = this.floorplan.plan();
    const previousRoot = active
      ? before.facilities.find(this.matchesActiveTrackFacility.bind(this))?.floorplan
      : undefined;
    const previous = active && previousRoot ? floorAt(previousRoot, floorNumber(active)) : before;
    if (previous) {
      const affected = syncStationConnections(previous, this.rails.trackSurface());
      if (!active && (affected || changedTrack !== undefined)) {
        const draft = this.doc;
        const approval = reviewRailRoutes(before, draft, this.dialog);
        if (approval) {
          // 確認中の保存と取消には確定済みの地域を使う。
          this.doc = before;
          void approval
            .then(
              /**
               * 駅・線路の直接編集とルートの更新を一操作として記録する。
               * @param accepted 削除を承認したか
               * @returns なし
               */
              accepted => {
                if (accepted) {
                  this.doc = draft;
                  this.recordEdit(before, brush, paletteReferences);
                } else {
                  if (changedTrack !== undefined) {
                    this.rails.trackEditor.selected = changedTrack;
                  }
                  this.update();
                }
                focusToolCanvas(this.canvas);
              },
            )
            .catch(this.saveError.bind(this));
          return;
        }
      }
    } else {
      cleanTrackConnections(this.rails.trackSurface());
    }
    this.recordEdit(before, brush, paletteReferences);
  }
  /**
   * 確定した変更に関連するコメントを整理し、履歴と退避に反映する。
   * @param before 編集前
   * @param brush ブラシの下地更新を通知済みか
   * @param paletteReferences 色削除に伴う参照差分
   * @returns なし
   */
  private recordEdit(before: MapDocument, brush: boolean, paletteReferences?: PaletteReferenceChange[]): void {
    if (this.doc.workComments) {
      const data = this.doc.workComments.data;
      const removed = new Set<string>();
      for (const old of before.facilities) {
        if (old.floorplanId) {
          const next = this.doc.facilities.find(
            /**
             * 保存先施設を探す。
             * @param item 施設
             * @returns 一致か
             */
            item => item.id === old.id,
          );
          if (!next || (!next.floorplan && !next.floorplanId)) {
            removed.add(old.floorplanId);
          } else if (old.floorplan && next.floorplan) {
            const deleted = allFloors(old.floorplan)
              .filter(
                /**
                 * 削除された階を探す。
                 * @param floor 階
                 * @returns 削除済みか
                 */
                floor => !floorAt(next.floorplan!, floorNumber(floor)),
              )
              .map(
                /**
                 * 階番号を取る。
                 * @param floor 階
                 * @returns 番号
                 */
                floor => floorNumber(floor),
              );
            data.comments = data.comments.filter(
              /**
               * 削除階以外を残す。
               * @param item コメント
               * @returns 残すか
               */
              item => item.floorplanId !== old.floorplanId || !deleted.includes(item.floorId!),
            );
          }
        }
      }
      data.comments = data.comments.filter(
        /**
         * 削除した配置先のコメントを除く。
         * @param item コメント
         * @returns 残すか
         */
        item => !item.floorplanId || !removed.has(item.floorplanId),
      );
      if (data.comments.length < (before.workComments?.data.comments.length ?? 0)) {
        pruneUnusedScenarioItems(data);
      }
    }
    normalizeFurnitureNames(this.doc);
    if (!this.floorplan.plan()) {
      refreshDirectionWarnings(this.doc);
    }
    const history = this.session.worldEditor?.workHistory;
    const ranges = this.buildingUpdates.review(this.rangeHistory(), before, this.doc);
    const changed =
      history && this.session.workRegion
        ? history.record(
            this.regionHistoryPosition(
              this.session.workRegion.id,
              JSON.stringify(before.palettes) !== JSON.stringify(this.doc.palettes),
            ),
            before,
            this.doc,
            paletteReferences,
          )
        : this.history.record(before, this.doc);
    if (!changed) {
      this.update();
      return;
    }
    this.buildingUpdates.recorded(this.rangeHistory(), ranges);
    this.dirty = true;
    invalidateFloorplanRendering(brush);
    this.update();
    if (newlyExceedsSiteLimit(before, this.doc)) {
      this.message(SITE_LIMIT_MESSAGE, true);
    }
  }
  /**
   * 現在の間取りに対応する編集前の施設か調べる。
   * @param facility 施設
   * @returns 対象ならtrue
   */
  private matchesActiveTrackFacility(facility: Facility): boolean {
    return facility.id === this.floorplan.activeId;
  }
  /**
   * エラーまたは通知を表示する。
   * @param message 内容
   * @param error エラー状態
   * @returns なし
   */
  private message(message: string, error = false): void {
    if (error && this.session.worldActive) {
      this.session.worldEditor?.notify(message);
    }
    this.feedback.message(message, error);
  }
  /**
   * UI更新だけで間取りの画像を破棄せず、通知のないブラシ変更時だけ無効化する。
   * @param brush 部分更新済みか
   * @returns なし
   */
  private refreshFloorplan(brush = false): void {
    if (this.floorplan.gesture?.mode === 'paint' && !brush) {
      invalidateFloorplanRendering();
    }
    this.update();
  }
  /**
   * 開いている作品・階の状態をパレットの判定へ渡す。
   * @param plan 現在の階
   * @returns パレットの判定条件
   */
  private toolPaletteContext(plan = this.floorplan.plan()): ToolPaletteContext {
    if (!this.created) {
      return { state: 'unopened' };
    }
    const locked = this.lineBrush.editingShape || !!this.floorplan.buildingReview;
    const hasComments = !!this.doc.workComments;
    return plan
      ? {
          state: 'floorplan-edit',
          level: floorNumber(plan),
          hasConnectionFloor: this.floorplan.hasConnectionFloor(),
          hasComments,
          locked,
          excluded,
        }
      : { state: 'region-edit', hasComments, locked, excluded: this.trackEdit ? displayExcluded : excluded };
  }
  /**
   * 確認中の建具を画面中央に表示する。
   * @param at 基準セル単位の位置
   * @returns なし
   */
  private centerFixture(at: Cell): void {
    const offset = VIEW_MARGIN + CANVAS_METRICS.rulerPx;
    this.stage.scrollTo(
      offset + at.x * this.scale() - this.stage.clientWidth / 2,
      offset + at.y * this.scale() - this.stage.clientHeight / 2,
    );
    this.render();
  }

  /**
   * 地域編集と同じ履歴を参照する。
   * @param なし
   * @returns 編集履歴
   */
  private rangeHistory(): RangeHistory {
    const history = this.session.workRegion && this.session.worldEditor?.workHistory;
    return history ? history.regionHistory : this.history;
  }

  /**
   * 書き出し前に間取りの範囲を解決する。
   * @param なし
   * @returns 反映前の下書き
   */
  private prepareBuildings() {
    return this.buildingUpdates.prepare(this.rangeHistory(), this.trackEdit?.before ?? this.doc);
  }

  /**
   * 図面を変更しない照会と出力で算出結果を共有する。
   * @param root 間取り
   * @param signal 参照の寿命
   * @returns 参照用の間取り
   */
  private previewBuildings(root: Floorplan, signal?: AbortSignal): Promise<Floorplan> {
    return this.buildingUpdates.preview(this.rangeHistory(), root, signal);
  }

  /**
   * ポインタを離した後の配置確定がコピーや保存に追い越されないようにする。
   * @param task 配置操作
   * @returns なし
   */
  private finishPlacement(task: Promise<void>): void {
    const write = task.catch(this.saveError.bind(this));
    if (!this.placementCheck) {
      return;
    }
    this.placementWrite = write;
    void write.finally(
      /**
       * 終了した配置だけ待機を解除する。
       * @param なし
       * @returns なし
       */
      () => {
        if (this.placementWrite === write) {
          this.placementWrite = undefined;
          this.syncFilter();
        }
      },
    );
  }

  /**
   * 配置前に未算出の所属を解決する。既に判定済みなら同期操作のまま進める。
   * @param なし
   * @returns 待機が必要な場合のみ、操作を続けられるかの判定
   */
  private preparePlacement(): Promise<boolean> | undefined {
    const plan = this.floorplan.plan();
    const root = this.floorplan.facility()?.floorplan;
    if (!plan || !root || this.floorplan.buildingReview) {
      return;
    }
    const history = this.rangeHistory();
    const pending = this.buildingUpdates.pending(history);
    if (!pending || pending.id !== root.id || pending.placementReady) {
      return;
    }
    this.placementCheck?.abort();
    const abort = (this.placementCheck = new AbortController());
    return this.resolvePlacement(history, plan, abort);
  }

  /**
   * 遅い建物判定だけを表示する。
   * @param signal 操作の寿命
   * @returns 表示用タイマー
   */
  private rangeTimer(signal: AbortSignal): ReturnType<typeof setTimeout> {
    return setTimeout(
      /**
       * 操作が継続中か確認する。
       * @param なし
       * @returns なし
       */
      () => {
        if (!signal.aborted) {
          element('#status').textContent = '構造を確認中です…';
        }
      },
      150,
    );
  }

  /**
   * 操作が続いている場合だけ範囲を反映し、再生成された光源を選び直す。
   * @param history 図面の履歴
   * @param plan 操作開始時の階
   * @param abort 待機の取消
   * @returns 操作を続けてよいか
   */
  private async resolvePlacement(history: RangeHistory, plan: Floorplan, abort: AbortController): Promise<boolean> {
    const timer = this.rangeTimer(abort.signal);
    try {
      const result = await this.buildingUpdates.prepare(history, this.doc, abort.signal);
      if (
        abort.signal.aborted ||
        this.floorplan.plan() !== plan ||
        this.switchingMode ||
        this.feedback.saving ||
        this.feedback.loading ||
        this.floorplan.buildingReview
      ) {
        return false;
      }
      result.apply?.();
      if (this.floorplan.plan() !== plan) {
        const id = this.lights.selected?.id;
        if (id) {
          this.lights.selected = this.floorplan.plan()?.lights?.find(
            /**
             * 選択中の光源を照合する。
             * @param item 更新後の光源
             * @returns 同じ光源か
             */
            item => item.id === id,
          );
        }
        invalidateFloorplanRendering();
        this.update();
      }
      return true;
    } catch (error) {
      if (!abort.signal.aborted) {
        this.message((error as Error).message, true);
      }
      return false;
    } finally {
      clearTimeout(timer);
      if (this.placementCheck === abort) {
        this.placementCheck = undefined;
        if (element('#status').textContent === '構造を確認中です…') {
          element('#status').textContent = '';
        }
      }
    }
  }

  /**
   * 図面変更・別ツールへの切替時に待機表示と選択要求を破棄する。
   * @param なし
   * @returns なし
   */
  private stopRangeCheck(): void {
    if (!this.rangeCheck) {
      return;
    }
    this.rangeCheck.abort.abort();
    clearTimeout(this.rangeCheck.timer);
    this.rangeCheck = undefined;
    this.floorplan.checkingBuildings = false;
    if (element('#status').textContent === '構造を確認中です…') {
      element('#status').textContent = '';
    }
  }

  /**
   * 建物選択中の未算出分を一度だけ開始する。
   * @param なし
   * @returns なし
   */
  private syncRangeCheck(): void {
    // 保存中は同じWorkerの結果を書き出し側で確定する。
    if (this.feedback.saving) {
      return;
    }
    const root =
      this.floorplan.tool === 'structure' && !this.floorplan.buildingReview && !this.switchingMode
        ? this.floorplan.facility()?.floorplan
        : undefined;
    const history = this.rangeHistory();
    if (!root || this.buildingUpdates.pending(history)?.id !== root.id) {
      this.stopRangeCheck();
      return;
    }
    if (root === this.rangeCheck?.root) {
      return;
    }
    this.stopRangeCheck();
    const abort = new AbortController();
    const timer = this.rangeTimer(abort.signal);
    this.rangeCheck = { root, abort, timer };
    this.floorplan.checkingBuildings = true;
    this.floorplan.selection = null;
    void this.checkBuildingRanges(history, abort.signal);
  }

  /**
   * 処理の完了前に選択を解除した場合は古い応答を反映しない。
   * @param history 編集履歴
   * @param signal 切替の寿命
   * @returns 完了
   */
  private async checkBuildingRanges(history: RangeHistory, signal: AbortSignal): Promise<void> {
    try {
      const result = await this.buildingUpdates.prepare(history, this.doc, signal);
      if (signal.aborted || this.feedback.saving) {
        return;
      }
      if (result.draft) {
        this.stopRangeCheck();
        await this.floorplan.repairFixtures(result.draft);
        return;
      }
      result.apply?.();
      invalidateFloorplanRendering();
    } catch (error) {
      if (signal.aborted) {
        return;
      }
      this.selectTool();
      this.message((error as Error).message, true);
    } finally {
      if (!signal.aborted) {
        this.stopRangeCheck();
        this.update();
      }
    }
  }

  /**
   * 描画と情報パネルを更新する。
   * @param なし
   * @returns なし
   */
  private update(): void {
    this.lineBrush.invalidateFill();
    this.mapFill = undefined;
    this.restoreReviewControls();
    this.regionPointer.hideDirectionTooltip();
    this.floorplan.reconcile();
    this.syncRangeCheck();
    const plan = this.floorplan.plan();
    const view = plan ?? this.doc;
    const crumbs = element('#map-name');
    const travel = this.session.worldEditor?.travelModes;
    this.railEditor.bind(this.session.workRegion && !plan ? this.doc : undefined, travel ?? []);
    if (travel && this.session.workRegion && !plan) {
      this.lines.bind({ routes: (this.doc.routes ??= []), modes: travel });
      this.route.book = this.lines.book;
    } else {
      this.lines.reset();
      this.route.book = undefined;
    }
    this.lights.sync(
      this.session.worldEditor?.mcpWork().id ?? '',
      (this.session.workRegion?.id ?? '') + '/' + this.measureView(),
    );
    if (this.session.worldEditor) {
      this.lights.presets = this.session.worldEditor.lightPresets;
    }
    const separator = document.createElement('span');
    separator.slot = 'separator';
    separator.className = 'breadcrumb-divider';
    separator.setAttribute('aria-hidden', 'true');
    crumbs.replaceChildren(separator);
    if (this.session.workRegion) {
      const crumb = document.createElement('wa-breadcrumb-item');
      const world = themedButton(this.session.workRegion.worldName);
      world.dataset.action = 'world-back';
      world.slot = 'start';
      crumb.append(world);
      crumbs.append(crumb);
    }
    const mapCrumb = document.createElement('wa-breadcrumb-item');
    const mapButton = themedButton(this.created ? this.doc.name : 'マップ未作成');
    mapButton.dataset.action = plan ? 'map-back' : 'rename';
    mapButton.slot = 'start';
    mapButton.disabled = !this.created;
    if (!plan) {
      mapCrumb.setAttribute('aria-current', 'page');
    }
    mapCrumb.append(mapButton);
    crumbs.append(mapCrumb);
    if (plan) {
      const facility = this.floorplan.facility()!;
      const location = document.createElement('wa-breadcrumb-item');
      const name = themedButton(facility.name);
      name.slot = 'start';
      name.dataset.action = 'rename';
      location.setAttribute('aria-current', 'page');
      location.append(name);
      crumbs.append(
        location,
        levelBreadcrumb(
          this.floorplan.buildingReview?.root ?? facility.floorplan!,
          plan.level,
          this.changeBreadcrumbFloor.bind(this),
        ),
      );
    }
    element('.workspace').classList.toggle('shape-editing', this.lineBrush.editingShape);
    element('#map-tools').hidden = !!plan;
    element('#plan-tools').hidden = !plan;
    element('#empty-map').hidden = this.created;
    element('.region-modified').hidden = !(this.session.worldEditor?.workHistory?.unsaved() ?? this.dirty);
    this.canvas.hidden = !this.created;
    element('.inspector').hidden = !this.created;
    const toolContext = this.toolPaletteContext(plan);
    updateToolPalette(element(plan ? '#plan-tools' : '#map-tools'), toolContext);
    for (const button of document.querySelectorAll<HTMLButtonElement>(
      '[data-action="save"], [data-action="save-as"], [data-action="export"], [data-action="zoom-in"], [data-action="zoom-out"], [data-action="zoom-fit"]',
    )) {
      button.disabled = !this.created;
    }
    if (!this.session.worldActive) {
      this.panels.attach(element('.workspace'), this.panelAvailable.bind(this));
    }
    this.syncCommandState();
    element<HTMLSelectElement>('#north').disabled = !this.created || !!plan || !!this.trackEdit;
    inspectorSize(element('#map-info'), view.cols, view.rows, view.cellMeters, 'm');
    element('#map-info').previousElementSibling!.textContent = plan ? '間取りサイズ' : '地域サイズ';
    this.canvas.setAttribute('aria-label', plan ? '間取り編集キャンバス' : '地域マップ編集キャンバス');
    const zoomInput = element<WaNumberInput>('#zoom');
    zoomInput.disabled = !this.created;
    displayZoom(zoomInput, this.zoom);
    element<HTMLSelectElement>('#north').value = this.doc.north;
    syncDropdown(element('#north'));
    element<HTMLButtonElement>('#undo').disabled = !this.created || !this.canReplay('undo');
    element<HTMLButtonElement>('#redo').disabled = !this.created || !this.canReplay('redo');
    for (const button of document.querySelectorAll<HTMLElement>('[data-tool]')) {
      button.classList.toggle('active', button.dataset.tool === this.tool && !this.commentTool);
    }
    inspectorDetail(element('#selection-details'), '');
    this.renderSelectionControls();
    this.rails.trackEditor.view(this.measureView());
    if (plan) {
      this.floorplan.update(!!toolContext.hasConnectionFloor);
    } else {
      this.inspector();
    }
    this.rails.trackInspector();
    this.rails.tunnelInspector();
    this.updateBrushControls();
    if (!this.lineBrush.editingShape) {
      this.lineBrush.controls(element('#selection-actions'));
    }
    renderPalette(element('#named-palette-panel'), this.selectedItems().length > 1 ? this.paletteTarget() : undefined);
    this.commentInspector();
    if (!plan) {
      this.lines.inspector(
        element('#selection-info'),
        element('#selection-actions'),
        this.dialog,
        this.update.bind(this),
        this.doc.cellMeters / this.doc.division,
        this.finishRoute.bind(this),
      );
      const station = this.tool === 'select' && !this.inspection && !this.commentTool ? this.selected() : undefined;
      this.railEditor.inspector(
        element('#selection-info'),
        element('#selection-actions'),
        station && 'origin' in station ? station : undefined,
      );
    }
    this.lockReviewControls();
    if (this.trackEdit && !this.lineBrush.editingShape) {
      this.trackControls(this.trackEdit);
    }
    this.lineBrush.shapeControls(element('#selection-actions'), this.update.bind(this));
    this.render();
    const palette = element(plan ? '#plan-tools' : '#map-tools');
    for (const button of palette.querySelectorAll<ReturnType<typeof themedButton>>(
      'wa-button:is([data-tool], [data-plan-tool], [data-action=light], [data-action=comment-tool], [data-action=measure], [data-action=pointing])',
    )) {
      if (button.dataset.action === 'light') {
        button.classList.toggle('active', this.lights.active);
      } else if (this.lights.active) {
        button.classList.remove('active');
      }
      const pressed = button.classList.contains('active');
      if (button.getAttribute('aria-pressed') !== String(pressed)) {
        pressButton(button, pressed);
      }
    }
    const activeTool = palette.querySelector(':is(button, wa-button).active');
    const toolName =
      plan && this.floorplan.tool === 'structure'
        ? '建物を選択'
        : (activeTool?.getAttribute('data-label') ?? activeTool?.getAttribute('aria-label'));
    element('#selection-tool').textContent = this.lineBrush.editingShape
      ? '形状変更'
      : this.inspection
        ? this.inspection === 'pointing'
          ? 'ポインティング'
          : '計測'
        : [activeTool?.closest('.section')?.querySelector('h3')?.textContent, toolName].filter(Boolean).join(' / ');
    this.updateMeasurementDetails();
    this.canvas.classList.toggle('light-cursor', this.lights.active || this.lights.pasting);
    this.lights.inspect(view, this.update.bind(this));
  }
  /**
   * パンくずの一覧から階を切り替える。
   * @param action 選択した階の操作ID
   * @returns 完了
   */
  private async changeBreadcrumbFloor(action: string): Promise<void> {
    this.lineBrush.closeShape();
    this.commentTool = false;
    this.selectedComment = null;
    this.resetInspection();
    this.rails.tunnelEditor.reset();
    this.rails.trackEditor.reset();
    this.clipboard.pastePending = false;
    await this.floorplan.action({ dataset: { action }, disabled: false, hidden: false });
    document.querySelector<HTMLElement>('.level-breadcrumb [slot=trigger]')?.focus();
  }
  /**
   * 地域・間取りで各パネルを利用できるか確認する。
   * @param id パネル
   * @returns 利用できるか
   */
  private panelAvailable(id: PanelId): boolean {
    if (!this.created) {
      return false;
    }
    if (id === 'draft-images') {
      return !!this.session.worldEditor;
    }
    if (id === 'travel-modes') {
      return !!this.session.worldEditor;
    }
    if (id === 'palette') {
      return true;
    }
    if (id === 'light-presets') {
      return true;
    }
    return id === 'fixture-presets' ? !!this.session.worldEditor : !!this.doc.workComments;
  }

  /**
   * 右端ボタンからパネルを開閉する。
   * @param id パネル
   * @returns なし
   */
  private togglePanel(id: PanelId): void {
    if (!this.panelInteractionAllowed(id)) {
      return;
    }
    void this.openPanel(id, true).catch(this.saveError.bind(this));
  }

  /**
   * 現在の図面に対応するパネルを開く。
   * @param id パネル
   * @param toggle 同じボタンで閉じるか
   * @param restoring 図面遷移後の再表示か
   * @returns パネルの処理完了
   */
  private async openPanel(id: PanelId, toggle = false, restoring = false): Promise<void> {
    if (!this.session.worldActive && !this.panelAvailable(id)) {
      return;
    }
    if (id === 'comments-list') {
      return this.panels.open(id, this.commentList.open.bind(this.commentList), toggle);
    }
    if (this.session.worldActive) {
      return this.session.worldEditor?.openPanel(id, toggle);
    }
    if (id === 'draft-images' && this.session.worldEditor && this.session.workRegion) {
      const world = this.session.worldEditor;
      const region = this.session.workRegion;
      return this.panels.open(
        id,
        world.draftImages.open.bind(
          world.draftImages,
          {
            name:
              /**
               * 現在の図面名を得る。
               * @param なし
               * @returns 施設名または地域名
               */
              () => (this.floorplan.plan() ? this.floorplan.facility()!.name : this.doc.name),
            target: this.draftTarget(),
            grid: this.floorplan.plan() ?? this.doc,
            canvas: this.canvas,
            stage: this.stage,
            scale: this.scale.bind(this),
            render: this.requestRender.bind(this),
            update: this.update.bind(this),
          },
          world.draftUsages.bind(world, { id: region.id, doc: this.doc }),
        ),
        toggle,
      );
    }
    if (id === 'travel-modes' && this.session.worldEditor && this.session.workRegion) {
      return this.session.worldEditor.travelPanel(
        toggle,
        { id: this.session.workRegion.id, doc: this.doc },
        this.update.bind(this),
      );
    }
    if (id === 'light-presets') {
      const world = this.session.worldEditor;
      if (world) {
        return this.panels.open(
          id,
          openLightPresets.bind(
            null,
            world.lightPresets,
            /**
             * 作品に反映し、開いている図面でも確定値を使う。
             * @param next 一覧
             * @returns なし
             */
            next => {
              world.setLightPresets(next);
              this.update();
            },
          ),
          toggle,
        );
      }
      return;
    }
    const start = id === 'fixture-presets' ? this.editFixturePresets : this.editScenario;
    return this.panels.open(
      id,
      id === 'palette'
        ? /**
           * 移動先のパレットを表示する。
           * @param mount 埋め込み先
           * @returns パネルの処理完了
           */
          mount => this.editPalettePanel(mount, restoring)
        : start.bind(this),
      toggle,
    );
  }

  /**
   * 展開中のパネルに現在の図面のデータを反映する。
   * @param なし
   * @returns パネルが開いていたか
   */
  private refreshPanel(): Promise<boolean> {
    return this.panels.refresh(this.reopenPanel.bind(this));
  }

  /**
   * 図面遷移後のパネル表示を開始する。
   * @param id パネル
   * @returns なし
   */
  private reopenPanel(id: PanelId): void {
    void this.openPanel(id, false, true).catch(this.saveError.bind(this));
  }

  /**
   * 画面遷移・確認中に使えるパネルか判定する。
   * @param id パネルの種類
   * @returns 操作できるか
   */
  private panelInteractionAllowed(id: PanelId): boolean {
    const presetReview = this.floorplan.fixtureReview && id === 'fixture-presets';
    return (
      !this.feedback.loading &&
      !this.feedback.saving &&
      (!!presetReview || (!this.switchingMode && !this.floorplan.buildingReview)) &&
      !this.workHistory.applyingWorkHistory &&
      !this.session.worldEditor?.isSaving() &&
      !document.querySelector('dialog[open]:modal')
    );
  }

  /**
   * 建具の選択ダイアログから、下書きを残したまま設定パネルへ移る。
   * @param なし
   * @returns なし
   */
  private openReviewPresets(): void {
    if (this.panelInteractionAllowed('fixture-presets')) {
      void this.openPanel('fixture-presets').catch(this.saveError.bind(this));
    }
  }

  /**
   * 退避を再開する前に、確認中に作成した未確定の入力を保護する。
   * @param なし
   * @returns 移動可能か
   */
  private async allowReviewFinish(): Promise<boolean> {
    return !this.switchingMode || !this.panels.blocksModelReplacement() || this.panels.allowModeChange();
  }

  /**
   * 作品の建具プリセットを開く。
   * @param mount 埋め込み先
   * @returns 編集完了
   */
  private async editFixturePresets(mount: MountPanel): Promise<void> {
    const presets = this.session.worldEditor?.fixturePresets();
    if (presets) {
      await this.fixturePresetEditor.open(
        presets,
        this.saveFixturePresets.bind(this),
        mount,
        this.floorplan.fixtureReview?.presetTarget,
      );
    }
  }

  /**
   * コメント用の層を設定しないままパネルを閉じた場合は配置を解除する。
   * @param なし
   * @returns パネルを閉じた後の状態更新の完了
   */
  private async configureCommentLayers(): Promise<void> {
    await this.panels.open('scenario-settings', this.editScenario.bind(this));
    if (this.commentTool && !this.doc.workComments?.layers.length) {
      this.commentTool = false;
      this.update();
    }
  }

  /**
   * シナリオ構成を開き、確定結果を図面へ反映する。
   * @param mount 埋め込み先
   * @returns 編集完了
   */
  private async editScenario(mount: MountPanel): Promise<void> {
    const work = this.doc.workComments;
    if (!work) {
      return;
    }
    await scenarioDialog(
      new InputDialog(),
      work.layers,
      this.message.bind(this),
      work.data,
      mount,
      this.applyScenario.bind(this),
    );
  }

  /**
   * 確定した構成を反映し、開いたままフォームを更新する。
   * @param layers シナリオ構成
   * @returns なし
   */
  private applyScenario(layers: NonNullable<MapDocument['workComments']>['layers']): void {
    const current = this.doc.workComments;
    if (!current) {
      return;
    }
    const before = editSnapshot(this.doc, this.floorplan.activeId ?? undefined);
    current.layers = layers;
    trimScenarioItems(current.data, layers.length);
    this.commit(before);
    queueMicrotask(
      /**
       * フォームの確定処理後に表示を更新する。
       * @param なし
       * @returns なし
       */
      () => {
        void this.refreshPanel();
      },
    );
  }
  /**
   * 編集中の作品から一覧状態を作る。
   * @param なし
   * @returns 一覧の状態
   */
  private commentListState(): CommentListState {
    const state = this.session.worldEditor?.commentsState() ?? {
      layers: [],
      data: { scenarioItems: [], comments: [] },
      locked: [],
    };
    if (!this.session.worldActive && this.doc.workComments) {
      state.layers = this.doc.workComments.layers;
      state.data = this.doc.workComments.data;
      state.locked = state.locked.filter(
        /**
         * 現在の地域は個別に検証する。
         * @param id コメントID
         * @returns ロックか
         */
        id =>
          state.data.comments.find(
            /**
             * コメントを探す。
             * @param item コメント
             * @returns 一致か
             */
            item => item.commentId === id,
          )?.regionId !== this.session.workRegion?.id,
      );
      for (const item of state.data.comments) {
        if (item.regionId === this.session.workRegion?.id && item.commentTarget === 'floorplan') {
          const facility = this.doc.facilities.find(
            /**
             * 間取りの施設を探す。
             * @param entry 施設
             * @returns 一致か
             */
            entry => entry.floorplanId === item.floorplanId,
          );
          if (!facility || (this.planValidation(facility) && this.planValidation(facility)!.status !== 'ready')) {
            state.locked.push(item.commentId);
          }
        }
      }
    }
    return state;
  }
  /**
   * 一覧から移動先を選択できた場合だけコメントを通常表示に戻す。
   * @param なし
   * @returns なし
   */
  private enableCommentForJump(): void {
    if (excluded.delete('comment')) {
      this.syncFilter(true);
    }
  }
  /**
   * 一覧の並べ替えと位置への移動を処理する。
   * @param action 操作
   * @returns 完了
   */
  private async commentListAction(action: CommentListAction): Promise<void> {
    if (
      document.querySelector('dialog[open]:not(.embedded-panel)') ||
      this.feedback.loading ||
      this.feedback.saving ||
      this.switchingMode ||
      this.floorplan.buildingReview
    ) {
      return;
    }
    const state = this.commentListState();
    if (action.kind === 'reorder') {
      if (!reorderCommentList(state.data, action)) {
        return;
      }
      this.session.worldEditor?.workHistory?.markOtherChange();
      if (this.session.worldActive) {
        this.session.worldEditor?.setCommentOrder(state.data);
      } else {
        this.doc.workComments!.data = state.data;
        this.dirty = true;
        this.update();
      }
      return;
    }
    const comment = state.data.comments.find(
      /**
       * 対象を探す。
       * @param item コメント
       * @returns 一致か
       */
      item => item.commentId === action.id,
    );
    if (!comment || state.locked.includes(comment.commentId)) {
      return;
    }
    if (comment.commentTarget === 'world') {
      if (!this.session.worldActive) {
        await this.session.returnToWorld();
      }
      if (this.session.worldActive) {
        this.feedback.clearStatus();
        this.enableCommentForJump();
        this.session.worldEditor?.jumpWorldComment(comment);
      }
      return;
    }
    if (!this.session.worldActive && this.session.workRegion?.id !== comment.regionId) {
      await this.session.returnToWorld();
    }
    if (this.session.worldActive && !(await this.session.worldEditor?.openCommentRegion(comment.regionId!))) {
      return;
    }
    if (this.session.workRegion?.id !== comment.regionId) {
      return;
    }
    if (this.floorplan.plan()) {
      const facility = this.floorplan.facility();
      if (comment.commentTarget !== 'floorplan' || facility?.floorplanId !== comment.floorplanId) {
        await this.returnToMap();
        if (this.floorplan.plan()) {
          return;
        }
      }
    }
    if (comment.commentTarget === 'floorplan') {
      const facility = this.doc.facilities.find(
        /**
         * 対象の施設を探す。
         * @param item 施設
         * @returns 一致か
         */
        item => item.floorplanId === comment.floorplanId,
      );
      if (!facility || !this.canOpenPackagePlan(facility)) {
        return;
      }
      if (!this.floorplan.plan()) {
        await this.openFloorplan(facility);
      }
      if (this.floorplan.facility()?.floorplanId !== comment.floorplanId) {
        return;
      }
      const floor = floorAt(facility.floorplan!, comment.floorId!);
      if (!floor) {
        return;
      }
      this.floorplan.activeLevel = floor.level;
      this.floorplan.tool = 'select';
    }
    this.feedback.clearStatus();
    this.resetInspection();
    this.tool = 'select';
    this.route.clear();
    this.enableCommentForJump();
    this.commentTool = false;
    this.selectedComment = comment.commentId;
    this.selection = null;
    this.floorplan.selection = null;
    this.update();
    const view = this.floorplan.plan() ?? this.doc;
    const p = position(comment.position, view.division);
    this.stage.scrollTo(
      CANVAS_METRICS.rulerPx + VIEW_MARGIN + ((p.x + 0.5) * this.scale()) / view.division - this.stage.clientWidth / 2,
      CANVAS_METRICS.rulerPx + VIEW_MARGIN + ((p.y + 0.5) * this.scale()) / view.division - this.stage.clientHeight / 2,
    );
    this.canvas.focus({ preventScroll: true });
    this.render();
  }
  /**
   * 現在の図面のコメントを返す。
   * @param なし
   * @returns コメント一覧
   */
  private localComments(): WorkComment[] {
    const work = this.doc.workComments;
    const plan = this.floorplan.plan();
    const facility = this.floorplan.facility();
    return (
      work?.data.comments.filter(
        /**
         * 図面への所属を確認する。
         * @param item コメント
         * @returns 一致か
         */
        item =>
          item.regionId === work.regionId &&
          (plan
            ? item.commentTarget === 'floorplan' &&
              item.floorplanId === facility?.floorplanId &&
              item.floorId === floorNumber(plan)
            : item.commentTarget === 'region'),
      ) ?? []
    );
  }
  /**
   * つかんだ位置から分割セルのずれを補正し、図面内の移動先を求める。
   * @param event ポインター位置
   * @param offset 記号までのずれ
   * @returns 移動先。見出し・図面外なら未定義
   */
  private commentTarget(event: PointerEvent, offset: Cell): Cell | undefined {
    const cursor = this.placementPoint(event);
    if (!cursor) {
      return;
    }
    const view = this.floorplan.plan() ?? this.doc;
    const x = Math.floor(cursor.x) + offset.x;
    const y = Math.floor(cursor.y) + offset.y;
    if (x >= 0 && y >= 0 && x < view.cols * view.division && y < view.rows * view.division) {
      return { x, y };
    }
  }
  /**
   * コメントの選択または配置を開始する。
   * @param event ポインタ
   * @param cursor 図面内の分割座標
   * @returns 処理したか
   */
  private commentDown(event: PointerEvent, cursor: Cell): boolean {
    if (!this.doc.workComments || excluded.has('comment')) {
      return false;
    }
    const plan = this.floorplan.plan();
    const view = plan ?? this.doc;
    const at = { x: Math.floor(cursor.x), y: Math.floor(cursor.y) };
    if (this.commentTool) {
      void this.editLocalComment(at).catch(this.saveError.bind(this));
      return true;
    }
    const selected = hitCommentMarker(
      this.localComments(),
      cursor,
      this.scale() / view.division,
      /**
       * コメントの位置を分割セルで返す。
       * @param comment コメント
       * @returns マーカーの位置
       */
      comment => position(comment.position, view.division),
    );
    this.selectedComment = selected?.commentId ?? null;
    if (!selected) {
      return false;
    }
    this.selection = null;
    this.floorplan.selection = null;
    this.canvas.focus();
    const from = position(selected.position, view.division);
    this.commentDrag = { id: selected.commentId, offset: { x: from.x - at.x, y: from.y - at.y } };
    this.canvas.setPointerCapture(event.pointerId);
    this.update();
    return true;
  }
  /**
   * 地域または間取りのコメントを編集する。
   * @param at 新規のセル、省略時は選択対象
   * @returns 完了
   */
  private async editLocalComment(at?: Cell): Promise<void> {
    const work = this.doc.workComments;
    if (!work) {
      return;
    }
    if (!work.layers.length) {
      void this.configureCommentLayers();
      return;
    }
    const original = at
      ? undefined
      : work.data.comments.find(
          /**
           * 編集対象を探す。
           * @param item コメント
           * @returns 一致か
           */
          item => item.commentId === this.selectedComment,
        );
    const input = await commentDialog(this.dialog, work.layers, work.data, original);
    if (!input) {
      return;
    }
    const before = editSnapshot(this.doc, this.floorplan.activeId ?? undefined);
    const plan = this.floorplan.plan();
    const facility = this.floorplan.facility();
    if (plan && facility && !facility.floorplanId) {
      facility.floorplanId = crypto.randomUUID();
    }
    const result = applyComment(
      work.data,
      input,
      original ?? {
        commentTarget: plan ? 'floorplan' : 'region',
        regionId: work.regionId,
        ...(plan ? { floorplanId: facility!.floorplanId, floorId: floorNumber(plan) } : {}),
        position: point(at!.x, at!.y, (plan ?? this.doc).division),
      },
      original,
    );
    this.selectedComment = result.commentId;
    this.commit(before);
  }
  /**
   * コメントのパレットと選択情報を表示する。
   * @param なし
   * @returns なし
   */
  private commentInspector(): void {
    this.commentList.update();
    for (const button of document.querySelectorAll('[data-action=comment-tool]')) {
      button.classList.toggle('active', this.commentTool);
    }
    if (this.commentTool) {
      for (const button of document.querySelectorAll<HTMLElement>('[data-tool], [data-plan-tool]')) {
        button.classList.remove('active');
      }
    }
    const comment = this.localComments().find(
      /**
       * 選択を探す。
       * @param item コメント
       * @returns 一致か
       */
      item => item.commentId === this.selectedComment,
    );
    if (!comment) {
      return;
    }
    element('#selection-controls').replaceChildren();
    const info = element('#selection-info');
    const actions = element('#selection-actions');
    inspectorSelection(info, 'コメント', scenarioPath(this.doc.workComments!.data, comment.scenarioItemId).join('/'));
    const memo = commentPreviewElement(comment.memo);
    if (memo) {
      info.append(memo);
    }
    actions.replaceChildren();
    for (const [action, name] of [
      ['comment-edit', 'コメントを編集'],
      ['comment-delete', 'コメントを削除'],
    ]) {
      this.actionButton(actions, action, name);
    }
  }
  /**
   * 消去対象に光源が含まれるか判定する。
   * @param なし
   * @returns 有効か
   */
  private erasingLights(): boolean {
    return this.floorplan.plan()
      ? this.floorplan.tool === 'erase' && this.floorplan.eraseTargets.has('lights')
      : this.tool === 'erase' && this.eraseTargets.has('lights');
  }
  /**
   * 現在図面のコメントを描画する。
   * @param ctx 描画先
   * @returns なし
   */
  private drawLocalComments(ctx: CanvasRenderingContext2D): void {
    const view = this.floorplan.plan() ?? this.doc;
    const scale = this.scale();
    const step = scale / view.division;
    const origin = canvasOrigin({ x: this.stage.scrollLeft, y: this.stage.scrollTop });
    const left = Math.max(CANVAS_METRICS.rulerPx, origin.x);
    const top = Math.max(CANVAS_METRICS.rulerPx, origin.y);
    ctx.save();
    ctx.beginPath();
    ctx.rect(
      left,
      top,
      Math.max(0, origin.x + view.cols * scale - left),
      Math.max(0, origin.y + view.rows * scale - top),
    );
    ctx.clip();
    this.lights.draw(ctx, origin, step, this.erasingLights());
    if (displayExcluded.has('comment')) {
      ctx.globalAlpha *= filteredOpacity;
    }
    for (const comment of this.localComments()) {
      const preview = this.commentDrag?.id === comment.commentId ? this.commentDrag.preview : undefined;
      drawCommentMarker(
        ctx,
        preview ?? position(comment.position, view.division),
        step,
        origin,
        comment.commentId === this.selectedComment,
      );
    }
    ctx.restore();
  }
  /**
   * 表示を左上の基準位置へ戻す。
   * @param なし
   * @returns なし
   */
  private resetView(): void {
    this.stage.scrollTo(VIEW_MARGIN, VIEW_MARGIN);
    this.render();
  }
  /**
   * 地域の表示状態を保持して間取りを開き、主入口へ表示を合わせる。
   * @param facility 開く施設
   * @returns 操作完了
   */
  private async openFloorplan(facility: Facility): Promise<void> {
    if (this.switchingMode || this.feedback.loading || this.feedback.saving) {
      return;
    }

    if (!this.canOpenPackagePlan(facility)) {
      return;
    }
    if (!(await this.panels.allowModeChange()) || !(await this.confirmModeChange('間取り'))) {
      return;
    }
    this.switchingMode = true;
    this.panels.setInert(true);
    try {
      this.cancelGesture();
      const view = { zoom: this.zoom, left: this.stage.scrollLeft, top: this.stage.scrollTop };
      this.modeHadFloorplan = !!facility.floorplan;
      if (facility.floorplanId && !facility.floorplan) {
        const deferred = this.session.worldEditor?.usesDrafts();
        const detail = '間取りを開く準備をしています';
        const indicator = deferred ? this.feedback.beginDeferredLoading(detail) : this.feedback.beginLoading(detail);
        try {
          if (!deferred) {
            await this.feedback.loadingPaint();
          }
          facility.floorplan = await this.session.readFloorplan(facility);
          tileDrawing(facility.floorplan);
        } finally {
          this.feedback.finishLoading(indicator);
        }
      }
      this.modeBaselineDirty = this.dirty;
      this.modeBaseline = this.floorplanSnapshot(facility);
      await this.floorplan.open(facility);
      const plan = this.floorplan.plan();
      if (!plan) {
        this.modeBaseline = null;
        return;
      }
      this.resetRegionTools();
      this.history.clear();
      this.prunePackageSources();
      this.mapView = view;
      this.zoom = 1;
      this.update();
      await this.refreshPanel();
      for (const entrance of plan.entrances) {
        if (entrance.number === 1 && entrance.x !== null && entrance.y !== null) {
          this.stage.scrollTo(
            VIEW_MARGIN + CANVAS_METRICS.rulerPx + entrance.x * this.scale() - this.stage.clientWidth / 2,
            VIEW_MARGIN + CANVAS_METRICS.rulerPx + entrance.y * this.scale() - this.stage.clientHeight / 2,
          );
          this.render();
          return;
        }
      }
      this.resetView();
    } finally {
      this.switchingMode = false;
      this.panels.setInert(this.session.stopped);
      this.syncCommandState();
    }
  }
  /**
   * 履歴復元直後は比較元がないため、現在の全階を確定してから離れる。
   * @param facility 退出する施設
   * @returns 更新の可能性があるか
   */
  private floorplanChanged(facility: Facility): boolean {
    return this.modeBaseline === null || this.floorplanSnapshot(facility) !== this.modeBaseline;
  }

  /**
   * 間取りの履歴から別の編集位置へ移る準備をする。
   * @param なし
   * @returns 復元元の地域
   */
  private async prepareFloorplanExit(): Promise<MapDocument> {
    const facility = this.floorplan.facility();
    return facility
      ? this.session.prepareFloorplanExit(this.floorplanChanged(facility) || (this.modeHadFloorplan && this.dirty))
      : this.doc;
  }

  /**
   * 間取りを閉じ、移動元の地域の倍率とスクロールを復元する。
   * @param なし
   * @returns なし
   */
  private async returnToMap(): Promise<void> {
    if (!this.floorplan.plan() || this.switchingMode || this.feedback.loading || this.feedback.saving) {
      return;
    }
    if (!(await this.panels.allowModeChange())) {
      return;
    }
    this.switchingMode = true;
    this.panels.setInert(true);
    try {
      this.cancelGesture();
      const facility = this.floorplan.facility()!;
      const changed = this.floorplanChanged(facility);
      if (changed && !(await this.session.checkBeforeLeaving())) {
        return;
      }
      const next = await this.session.prepareFloorplanExit(changed || (this.modeHadFloorplan && this.dirty));
      if (next === this.doc && this.buildingUpdates.pending(this.rangeHistory())) {
        (await this.prepareBuildings()).apply?.();
      }
      if (!changed && this.modeBaseline !== null) {
        this.dirty = this.modeBaselineDirty;
      }
      this.feedback.clearStatus();
      const view = this.mapView;
      this.floorplan.close();
      this.resetRegionTools();
      this.history.clear();
      if (next !== this.doc) {
        this.doc.facilities = next.facilities;
      } else if (
        this.session.packageStore &&
        facility.floorplanId &&
        !changed &&
        !this.modeHadFloorplan &&
        !this.dirty
      ) {
        delete facility.floorplan;
      }
      this.prunePackageSources();
      this.modeBaseline = null;
      this.clipboard.clear();
      invalidateFloorplanRendering();
      if (view) {
        this.zoom = view.zoom;
      }
      this.update();
      await this.refreshPanel();
      if (view) {
        this.stage.scrollTo(view.left, view.top);
        this.render();
      } else {
        this.resetView();
      }
      this.mapView = null;
    } finally {
      this.switchingMode = false;
      this.panels.setInert(this.session.stopped);
      this.syncRangeCheck();
      this.syncCommandState();
    }
  }
  /**
   * 作品履歴があれば履歴外の変更も含む編集通番で比較する。個別履歴だけの環境では内容を比較する。
   * @param facility 対象施設
   * @returns 入場時または保存時の比較基準
   */
  private floorplanSnapshot(facility: Facility): string | number {
    const history = this.session.worldEditor?.workHistory;
    if (history) {
      return history.editSequence;
    }
    const colors: [string, string | null, string | null][] = [];
    for (const item of [...this.doc.facilities, ...this.doc.labels]) {
      colors.push([item.id, item.paletteId ?? null, item.fillColor ?? null]);
    }
    return JSON.stringify({
      name: facility.name,
      workComments: this.doc.workComments,
      floorplan: facility.floorplan ?? null,
      palettes: this.doc.palettes,
      objectNames: this.doc.objectNames,
      objectColors: this.doc.objectColors,
      colors,
    });
  }
  /**
   * 間取りの実際の保存元ごとに検証結果を引き継ぎ、不要なWorkerを停止する。
   * @param verified ワールドで検証済みの保存元と間取りID
   * @returns なし
   */
  private refreshPackageValidation(verified?: { source: PackageStore; plans: readonly string[] }): void {
    if (verified) {
      this.verifiedPackagePlans.set(verified.source, new Set(verified.plans));
    }
    const sources = new Set(this.session.packageSources.values());
    for (const [source, validation] of this.packageValidation) {
      if (sources.has(source)) {
        continue;
      }
      this.verifiedPackagePlans.set(source, validation.verifiedIds());
      validation.dispose();
      this.packageValidation.delete(source);
    }
    for (const source of sources) {
      if (!this.packageValidation.has(source)) {
        this.packageValidation.set(
          source,
          new PackageValidation(source, this.validationChanged.bind(this), this.verifiedPackagePlans.get(source)),
        );
      }
    }
  }
  /**
   * Workerの結果をマップ・施設の操作欄・右クリックメニュー・コメント一覧へ反映する。
   * @param なし
   * @returns なし
   */
  private validationChanged(): void {
    for (const button of document.querySelectorAll<HTMLButtonElement>(
      '#selection-actions [data-action=floorplan], #context:not([hidden]) [data-action=floorplan]',
    )) {
      const facility = this.doc.facilities.find(
        /**
         * メニューを開いた施設を照合する。
         * @param item 施設
         * @returns 対象か
         */
        item => item.id === button.dataset.facilityId,
      );
      if (facility) {
        this.updatePlanAction(button, facility);
      }
    }
    this.commentList.update();
    this.requestRender();
  }
  /**
   * 未表示の保存済み間取りの検証状態を返す。
   * @param facility 施設
   * @returns 状態、検証不要ならnull
   */
  private planValidation(facility: Facility): ValidationState | null {
    if (!facility.floorplanId || facility.floorplan || this.session.hasDraftFloorplan(facility)) {
      return null;
    }
    const source = this.session.packageSources.get(facility.floorplanId);
    return source
      ? (this.packageValidation.get(source)?.state(facility.floorplanId) ?? { status: 'checking' })
      : { status: 'error', error: '間取りの保存元がありません。' };
  }
  /**
   * 間取りが検証済みか確認し、未完了・失敗時は遷移を止める。
   * @param facility 施設
   * @returns 開けるか
   */
  private canOpenPackagePlan(facility: Facility): boolean {
    const state = this.planValidation(facility);
    if (!state || state.status === 'ready') {
      return true;
    }
    this.message(
      state.status === 'checking' ? '間取りを検証中です。完了後に開けます。' : `間取りを開けません: ${state.error}`,
      true,
    );
    return false;
  }
  /**
   * 間取りボタンと検証状況を表示する。
   * @param parent 操作欄
   * @param facility 施設
   * @returns なし
   */
  private planAction(parent: HTMLElement, facility: Facility): void {
    const button = this.actionButton(parent, 'floorplan', '間取りを編集');
    button.dataset.facilityId = facility.id;
    this.updatePlanAction(button, facility);
  }
  /**
   * 間取りボタンと隣の状態表示を最新の検証結果に合わせる。
   * @param button 間取りボタン
   * @param facility 対象施設
   * @returns なし
   */
  private updatePlanAction(button: EditorButton, facility: Facility): void {
    const state = this.planValidation(facility);
    button.disabled = !!state && state.status !== 'ready';
    const hint = button.nextElementSibling?.matches('.plan-validation-hint') ? button.nextElementSibling : null;
    if (!state || state.status === 'ready') {
      hint?.remove();
      return;
    }
    const message = hint ?? document.createElement('p');
    message.className = 'hint plan-validation-hint';
    message.setAttribute('role', 'status');
    message.textContent = state.status === 'checking' ? '間取りを検証中…' : `⚠ 間取りを開けません: ${state.error}`;
    if (!hint) {
      button.after(message);
    }
  }
  /**
   * 履歴を破棄した境界で参照のなくなった保存元を解放する。
   * @param なし
   * @returns なし
   */
  private prunePackageSources(): void {
    if (this.session.workRegion && this.session.worldEditor?.workHistory) {
      this.session.worldEditor.rememberHistorySources(this.session.workRegion.id, this.session.packageSources);
    }
    const ids = new Set<string>();
    for (const facility of this.doc.facilities) {
      if (facility.floorplanId) {
        ids.add(facility.floorplanId);
      }
    }
    for (const id of this.session.packageSources.keys()) {
      if (!ids.has(id)) {
        this.session.packageSources.delete(id);
      }
    }
    this.refreshPackageValidation();
  }
  /**
   * 個別の履歴だけを持つ環境でモード切替を確認する。
   * @param destination 切替先の表示名
   * @returns 切替を続けるか
   */
  private async confirmModeChange(destination: string): Promise<boolean> {
    if (this.session.worldEditor?.workHistory || (!this.history.canUndo() && !this.history.canRedo())) {
      return true;
    }
    return !!(await this.dialog.open(
      'モードを切り替えますか？',
      [],
      `${destination}へ切り替えると、Undo／Redoの履歴は破棄されます。編集した内容は保持されます。`,
      undefined,
      '履歴を破棄して切り替える',
    ));
  }
  /**
   * 消去対象をモード別に保持する。
   * @param event チェック変更
   * @returns なし
   */
  private eraseChange(event: Event): void {
    const input = event.target as WaSwitch;
    const target = input.dataset.eraseTarget as EraseTarget;
    if (!target) {
      return;
    }
    const set = this.floorplan.plan() ? this.floorplan.eraseTargets : this.eraseTargets;
    if (input.checked) {
      set.add(target);
    } else {
      set.delete(target);
    }
    this.requestRender();
  }
  /**
   * ポインタを基準に倍率を変更する。
   * @param next 新倍率
   * @param x 画面内横位置
   * @param y 画面内縦位置
   * @returns なし
   */
  private setZoom(next: number, x = this.stage.clientWidth / 2, y = this.stage.clientHeight / 2): void {
    const zoom = Math.max(CANVAS_METRICS.zoom.min, Math.min(CANVAS_METRICS.zoom.max, next));
    const anchor = { x, y };
    const point = canvasToGrid(anchor, { x: this.stage.scrollLeft, y: this.stage.scrollTop }, this.scale(), 1);
    const scroll = canvasScrollAt(point, anchor, cellPixels(zoom));
    this.zoom = zoom;
    displayZoom(element<WaNumberInput>('#zoom'), this.zoom);
    this.updateExtent();
    this.stage.scrollTo(scroll.x, scroll.y);
    this.requestRender();
  }
  /**
   * 入力された倍率を反映し、空欄の場合は表示中の値を戻す。
   * @param ratio 入力倍率または空欄
   * @returns なし
   */
  private zoomInputChanged(ratio: number | null): void {
    if (this.created && ratio !== null) {
      this.setZoom(ratio);
    } else {
      displayZoom(element<WaNumberInput>('#zoom'), this.zoom);
    }
  }
  /**
   * 編集領域全体を表示する。
   * @param なし
   * @returns なし
   */
  private fitView(): void {
    if (!this.created) {
      return;
    }
    const view = this.floorplan.plan() ?? this.doc;
    this.setZoom(
      Math.min(
        (this.stage.clientWidth - 80) / (CANVAS_METRICS.baseCellPx * view.cols),
        (this.stage.clientHeight - 80) / (CANVAS_METRICS.baseCellPx * view.rows),
        CANVAS_METRICS.zoom.max,
      ),
    );
    const scroll = canvasScrollAt(
      { x: view.cols / 2, y: view.rows / 2 },
      { x: this.stage.clientWidth / 2, y: this.stage.clientHeight / 2 },
      this.scale(),
    );
    this.stage.scrollTo(Math.max(0, scroll.x), Math.max(0, scroll.y));
    this.requestRender();
  }
  /**
   * Command＋ホイールで表示倍率を変更する。
   * @param event ホイール入力
   * @returns なし
   */
  private wheel(event: WheelEvent): void {
    if (!this.created || !event.metaKey || document.querySelector('dialog:modal')) {
      return;
    }
    event.preventDefault();
    if (this.regionPointer.gesture || this.floorplan.gesture || this.pan || !event.deltaY) {
      return;
    }
    const box = this.canvas.getBoundingClientRect();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.stage.clientHeight : 1);
    this.setZoom(
      this.zoom * Math.exp(-Math.max(-200, Math.min(200, delta)) * 0.002),
      event.clientX - box.left,
      event.clientY - box.top,
    );
  }
  /**
   * 地域マップの北方向を変更し履歴へ保存する。
   * @param event 方位選択
   * @returns なし
   */
  private northChange(event: Event): void {
    if (!this.created || this.floorplan.plan()) {
      return;
    }
    const north = (event.target as HTMLSelectElement).value as Edge;
    if (north === this.doc.north) {
      return;
    }
    const before = editSnapshot(this.doc);
    this.doc.north = north;
    this.commit(before);
    this.message(`北の向きを${NORTH_DIRECTIONS[north].name}に設定しました。`);
  }
  /**
   * 通常ブラシの分割サイズを切り替える。
   * @param event スライダー入力
   * @returns なし
   */
  private brushSizeChange(event: Event): void {
    const requested = Math.max(1, Math.min(8, Math.round(Number((event.target as HTMLInputElement).value))));
    if (this.floorplan.plan()) {
      this.floorplan.brushSize = requested;
    } else {
      this.brushSize = requested;
    }
    this.updateBrushControls();
  }
  /**
   * マップの刻みに合わせてブラシサイズと説明を表示する。
   * @param なし
   * @returns なし
   */
  private updateBrushControls(): void {
    const plan = this.floorplan.plan();
    const tool = plan ? this.floorplan.tool : this.tool;
    const shape = this.lineBrush.editingShape || !!this.floorplan.editingFloor;
    const brush =
      shape ||
      isEnvironmentTool(tool) ||
      tool === 'stairs' ||
      tool === 'name-brush' ||
      tool === 'site' ||
      tool === 'dig' ||
      tool === 'fill' ||
      tool.startsWith('floor-');
    for (const button of document.querySelectorAll<HTMLElement>('[data-action=measure], [data-action=pointing]')) {
      button.classList.toggle('active', this.inspection === button.dataset.action);
    }
    if (this.inspection) {
      for (const button of document.querySelectorAll<HTMLElement>('[data-tool], [data-plan-tool]')) {
        button.classList.remove('active');
      }
    }
    element('#brush-controls').hidden = !this.created || !brush || !!this.inspection || this.commentTool;
    element('#size-controls').hidden = tool === 'stairs';
    element('#stairs-controls').hidden = tool !== 'stairs';
    element('#erase-controls').hidden = tool !== 'erase' || shape;
    const active = document.querySelector<HTMLButtonElement>(
      plan ? `[data-plan-tool="${tool}"]` : `[data-tool="${tool}"]`,
    );
    element('#active-tool-name').textContent = shape
      ? '形状ブラシ'
      : (active?.getAttribute('data-label') ?? active?.getAttribute('aria-label') ?? '');
    element('#erase-targets').innerHTML = eraserControls(
      plan
        ? plan.level !== '1階'
          ? plan.level !== '地下1階'
            ? ['lights', 'objects', 'floors', 'walls']
            : ['lights', 'objects', 'excavation', 'floors', 'walls']
          : [
              'lights',
              'objects',
              'terrain',
              'road',
              'street',
              'tracks',
              'stairs',
              'site',
              'floors',
              'walls',
              'entrances',
            ]
        : ['lights', 'terrain', 'road', 'street', 'directions', 'stairs'],
      plan ? this.floorplan.eraseTargets : this.eraseTargets,
    );
    const size = plan ? this.floorplan.brushSize : this.brushSize;
    const division = plan?.division ?? this.doc.division;
    const slider = element<HTMLInputElement>('#brush-size');
    slider.value = String(size);
    const description = `${size} × ${size} 分割セル（基準セルの${size / division}倍の幅）`;
    slider.setAttribute('aria-valuetext', description);
    element('#brush-size-info').textContent = description;
  }
  /**
   * Shiftクリック後の選択を件数に応じて設定する。
   * @param ids 選択ID
   * @returns なし
   */
  private selectMultiple(ids: string[]): void {
    if (ids.length > 1) {
      this.selection = { kind: 'multiple', ids };
    } else if (!ids.length) {
      this.selection = null;
    } else {
      const facility = this.doc.facilities.some(this.isObjectId.bind(this, ids[0]));
      this.selection = { kind: facility ? 'facility' : 'label', id: ids[0] };
    }
  }
  /**
   * オブジェクトのIDを照合する。
   * @param id 対象ID
   * @param item 要素
   * @returns 一致するか
   */
  private isObjectId(id: string, item: { id: string }): boolean {
    return item.id === id;
  }
  /**
   * 選択中の対象を返す。
   * @param なし
   * @returns 施設または名称
   */
  private selected(): Facility | NameRange | undefined {
    if (this.selection?.kind === 'facility') {
      return this.doc.facilities.find(this.matchesSelection.bind(this));
    }
    if (this.selection?.kind === 'label') {
      return this.doc.labels.find(this.matchesSelection.bind(this));
    }
    return undefined;
  }
  /**
   * 選択中の行き先を取得する。
   * @param なし
   * @returns 行き先、他の選択ならundefined
   */
  private selectedDirection(): DirectionMarker | undefined {
    return this.selection?.kind === 'direction'
      ? this.doc.directions.find(this.matchesSelection.bind(this))
      : undefined;
  }
  /** 行き先の座標・名称と表示設定を右ペインへ構成する。@param info 情報欄 @param actions 操作欄 @returns なし */
  /**
   * 地域マップモード用のホスト窓口を生成する。
   * @param なし
   * @returns 地域マップホスト
   */
  private createRegionHost(): RegionHost {
    return {
      doc: this.document.bind(this),
      scale: this.scale.bind(this),
      dialog: this.dialog,
      commit: this.commit.bind(this),
      message: this.message.bind(this),
      pointerPosition: this.pointerPosition.bind(this),
      selected: this.selected.bind(this),
      selectedDirection: this.selectedDirection.bind(this),
      setSelection: this.setRegionSelection.bind(this),
      setTool: this.setRegionTool.bind(this),
      clearNameCells: this.clearRegionNameCells.bind(this),
      nameCells: this.regionNameCells.bind(this),
      selection: this.regionSelection.bind(this),
      tool: this.regionTool.bind(this),
      route: this.regionRoute.bind(this),
      update: this.update.bind(this),
      planAction: this.planAction.bind(this),
      actionButton: this.actionButton.bind(this),
    };
  }
  /**
   * 地域マップの選択状態を設定する。
   * @param selection 選択
   * @returns なし
   */
  private setRegionSelection(selection: Selection): void {
    this.selection = selection;
  }
  /**
   * 地域マップのツールを設定する。
   * @param tool ツール
   * @returns なし
   */
  private setRegionTool(tool: Tool): void {
    this.tool = tool;
  }
  /**
   * 名称セル選択をクリアする。
   * @param なし
   * @returns なし
   */
  private clearRegionNameCells(): void {
    this.nameCells.clear();
  }
  /**
   * 名称セル選択を返す。
   * @param なし
   * @returns 名称セル集合
   */
  private regionNameCells(): Set<CellKey> {
    return this.nameCells;
  }
  /**
   * 地域マップの選択状態を返す。
   * @param なし
   * @returns 選択状態
   */
  private regionSelection(): Selection {
    return this.selection;
  }
  /**
   * 地域マップの現在のツールを返す。
   * @param なし
   * @returns ツール
   */
  private regionTool(): Tool {
    return this.tool;
  }
  /**
   * 地域マップのルート探索状態を返す。
   * @param なし
   * @returns ルート状態
   */
  private regionRoute(): RegionRoute {
    return this.route;
  }
  /**
   * 地域と間取りの定規・行列選択より手前に重ねる編集表示を、定規の内側に限る。
   * @param ctx 描画先
   * @param ox X原点
   * @param oy Y原点
   * @param plan 間取りのときの表示階
   * @returns なし
   */
  private drawLocalOverlays(ctx: CanvasRenderingContext2D, ox: number, oy: number, plan?: Floorplan): void {
    const scale = this.scale();
    const surface = plan ?? this.doc;
    const step = scale / surface.division;
    const ruler = CANVAS_METRICS.rulerPx;
    ctx.save();
    ctx.beginPath();
    ctx.rect(ruler, ruler, Math.max(0, ctx.canvas.clientWidth - ruler), Math.max(0, ctx.canvas.clientHeight - ruler));
    ctx.clip();
    if (!plan && this.trackEdit?.highlight) {
      drawTrackConnections(ctx, this.doc, step, ox, oy);
    }
    this.rails.trackEditor.draw(ctx, surface, scale, ox, oy);
    if (!plan) {
      this.railEditor.draw(ctx, step, ox, oy);
    }
    this.rails.tunnelEditor.draw(ctx, surface, scale, ox, oy);
    this.drawLocalComments(ctx);
    this.drawMeasurement(ctx);
    this.pointing.draw(ctx, { x: ox, y: oy }, scale);
    this.clipboard.drawPasteGuide(ctx);
    this.drawPlacementGuide(ctx, ox, oy);
    this.lineBrush.draw(ctx);
    ctx.restore();
  }
  /**
   * 地域の施設に登場状態のスイッチを表示する。
   * @param なし
   * @returns なし
   */
  private renderSelectionControls(): void {
    const host = element('#selection-controls');
    const object = this.selected();
    if (
      this.lineBrush.editingShape ||
      this.floorplan.plan() ||
      !object ||
      !('origin' in object) ||
      object.kind === 'station'
    ) {
      host.replaceChildren();
      return;
    }
    const existing = host.querySelector<WaSwitch>('wa-switch');
    if (existing?.dataset.facility === object.id) {
      existing.checked = object.appeared;
      return;
    }
    const control = themedSwitch('登場済み', object.appeared);
    control.dataset.facility = object.id;
    control.addEventListener(
      'change',
      /**
       * スイッチの値を反映する。
       * @param なし
       * @returns なし
       */
      () => this.changeFacilityAppearance(object.id, control.checked),
    );
    host.replaceChildren(control);
  }
  /**
   * 選択施設の登場状態を履歴へ記録する。
   * @param id 施設ID
   * @param appeared 変更後の登場状態
   * @returns なし
   */
  private changeFacilityAppearance(id: string, appeared: boolean): void {
    const facility = this.selected();
    if (
      !facility ||
      !('origin' in facility) ||
      facility.kind === 'station' ||
      facility.id !== id ||
      facility.appeared === appeared
    ) {
      return;
    }
    const before = editSnapshot(this.doc, undefined, id);
    facility.appeared = appeared;
    this.commit(before);
  }
  /**
   * IDが選択対象と一致するか判定する。
   * @param item 対象
   * @returns 一致可否
   */
  private matchesSelection(item: { id: string }): boolean {
    return this.selection !== null && 'id' in this.selection && item.id === this.selection.id;
  }
  /**
   * 右側の情報と操作を表示する。
   * @param なし
   * @returns なし
   */
  private inspector(): void {
    renderRegionInspector(this.regionHost, element('#selection-info'), element('#selection-actions'));
  }
  /**
   * 地域の探索開始・完了は行程と図面だけに反映する。
   * @param なし
   * @returns なし
   */
  private updateRoute(): void {
    if (this.tool === 'route' && !this.floorplan.plan()) {
      this.inspector();
      this.requestRender();
    }
  }
  /**
   * データ操作ボタンを作る。
   * @param parent 追加先
   * @param action 操作名
   * @param text 表示文
   * @param disabled 無効にするか
   * @returns 追加したボタン
   */
  private actionButton(parent: HTMLElement, action: string, text: string, disabled = false): EditorButton {
    const button = parent.closest('.inspector-edit') ? themedButton(text) : document.createElement('button');
    button.type = 'button';
    button.dataset.action = action;
    button.textContent = text;
    button.classList.add('side-action');
    button.disabled = disabled || this.conversionExcluded(action);
    parent.append(button);
    return button;
  }
  /**
   * 変換先が地域の選択対象外か調べる。
   * @param action 変換操作
   * @returns 操作を禁止するか
   */
  private conversionExcluded(action: string | undefined): boolean {
    return (
      (action === 'name-to-facility' && excluded.has('facility')) ||
      ((action === 'terrain-to-name' || action === 'plan-terrain-to-name') && excluded.has('name-place'))
    );
  }

  /**
   * 連続した表示変更を次のフレームの一回の描画へまとめる。
   * @param なし
   * @returns なし
   */
  private requestRender(): void {
    if (this.renderFrame === null) {
      this.renderFrame = requestAnimationFrame(this.render.bind(this));
    }
  }
  /**
   * 描画済みの位置・倍率・画面寸法を識別する。
   * @param なし
   * @returns 表示状態のキー
   */
  private viewportKey(): string {
    return [
      this.zoom,
      this.stage.scrollLeft,
      this.stage.scrollTop,
      this.stage.clientWidth,
      this.stage.clientHeight,
      window.devicePixelRatio,
    ].join(':');
  }
  /**
   * 遅れて届いた同じ位置のスクロール通知では描き直さない。
   * @param なし
   * @returns なし
   */
  private viewportChanged(): void {
    if (this.renderedViewport !== this.viewportKey()) {
      this.requestRender();
    }
  }
  /**
   * 倍率に応じたスクロール領域を先に確保する。文書や描画キャッシュは変更しない。
   * @param なし
   * @returns なし
   */
  private updateExtent(): void {
    const view = this.floorplan.plan() ?? this.doc;
    this.extent.style.width = `${Math.max(view.cols * this.scale(), this.stage.clientWidth) + CANVAS_METRICS.rulerPx * 2 + VIEW_MARGIN * 2}px`;
    this.extent.style.height = `${Math.max(view.rows * this.scale(), this.stage.clientHeight) + CANVAS_METRICS.rulerPx * 2 + VIEW_MARGIN * 2}px`;
  }
  /**
   * 設定画面の参照確認を現在の作品にも反映する。
   * @param なし
   * @returns 開いている作品の下書き管理
   */
  draftController() {
    return this.session.worldEditor?.draftImages;
  }

  /**
   * 間取り全階で同じIDを使う。
   * @param なし
   * @returns 編集中の図面
   */
  private draftTarget(): import('../features/draft-images/model.ts').DraftTarget {
    const planId = this.floorplan.plan() && this.floorplan.facility()?.floorplanId;
    return planId
      ? { target: 'floorplan', targetId: planId }
      : { target: 'region', targetId: this.session.workRegion!.id };
  }

  /**
   * 編集中の図面を描画する。
   * @param なし
   * @returns なし
   */
  private render(): void {
    this.syncFilter();
    if (this.renderFrame !== null) {
      cancelAnimationFrame(this.renderFrame);
      this.renderFrame = null;
    }
    const width = this.stage.clientWidth;
    const height = this.stage.clientHeight;
    if (!width || !height) {
      return;
    }
    if (!this.created) {
      this.extent.style.width = '100%';
      this.extent.style.height = '100%';
      return;
    }
    this.updateExtent();
    this.renderedViewport = this.viewportKey();
    const plan = this.floorplan.plan();
    this.rails.trackEditor.view(this.measureView());
    this.rails.tunnelEditor.view(this.measureView());
    element('#room-axis-message').hidden = !plan || !this.floorplan.choosingRoomAxis;
    const warnings = element('#site-warnings');
    const review = this.floorplan.fixtureReview;
    warnings.hidden = !!plan && !review;
    if (!review && warnings.querySelector('.fixture-warning')) {
      warnings.replaceChildren();
    }
    const sizeLabel = element('#resize-size');
    sizeLabel.hidden = true;
    const draft =
      this.session.workRegion && (!plan || this.floorplan.facility()?.floorplanId)
        ? this.session.worldEditor?.draftImages.layer(this.draftTarget(), this.requestRender.bind(this))
        : undefined;
    if (plan) {
      const buffer = canvasBufferSize(width, height, window.devicePixelRatio);
      const dpr = buffer.ratio;
      this.canvas.style.width = `${width}px`;
      this.canvas.style.height = `${height}px`;
      this.canvas.width = buffer.width;
      this.canvas.height = buffer.height;
      const ctx = this.context;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#202328';
      ctx.fillRect(0, 0, width, height);
      const displayed = review ? floorAt(review.root, floorNumber(plan))! : plan;
      drawFloorplanViewport(
        ctx,
        displayed,
        this.floorplan,
        this.scale(),
        {
          left: this.stage.scrollLeft,
          top: this.stage.scrollTop,
          width,
          height,
        },
        sizeLabel,
        undefined,
        this.lineBrush.shapeId,
        this.drawAllSelection.bind(this),
        this.lights.active,
        draft,
      );
      const { x: ox, y: oy } = canvasOrigin({ x: this.stage.scrollLeft, y: this.stage.scrollTop });
      review?.markers(warnings, this.scale(), ox, oy);
      this.drawLocalOverlays(ctx, ox, oy, plan);
      return;
    }
    const object = this.selected();
    renderRegion(this.context, this.canvas, warnings, sizeLabel, {
      draft,
      doc: this.doc,
      scale: this.scale(),
      scrollLeft: this.stage.scrollLeft,
      scrollTop: this.stage.scrollTop,
      width,
      height,
      dpr: canvasBufferSize(width, height, window.devicePixelRatio).ratio,
      tool: this.tool,
      selection: this.selection,
      nameCells: this.nameCells,
      gestureRange:
        this.regionPointer.gesture?.mode === 'range' || this.regionPointer.gesture?.mode === 'stairs-range'
          ? { start: this.regionPointer.gesture.start, last: this.regionPointer.gesture.last }
          : undefined,
      resizingFacilityBounds:
        this.regionPointer.gesture?.mode === 'resize' && object && 'origin' in object
          ? bounds(facilityCells(object, this.doc.division))
          : undefined,
      selected: this.lineBrush.editingShape ? undefined : object,
      hiddenShapeId: this.lineBrush.shapeId,
      selectedDirection: this.selectedDirection(),
      selectedItems: this.selectedItems(),
      highlightedStations: this.railEditor.highlightedStations(),
      lines: this.lines,
      route: this.route,
      tunnelHiddenId: this.rails.tunnelEditor.mountain.editingId,
      selectedTunnelId: this.tool === 'select' ? (this.rails.tunnelEditor.selected ?? undefined) : undefined,
      planValidation: this.planValidation.bind(this),
      drawExtra: this.drawLocalOverlays.bind(this),
      drawAllSelection: this.drawAllSelection.bind(this),
    });
  }
  /**
   * 地域・間取りで使う線路・トンネル操作を接続する。
   * @param なし
   * @returns 線路・トンネルツール
   */
  private createRailTools(): RailTools {
    const editor = this;
    return new RailTools({
      canvas: this.canvas,
      context: this.context,
      stage: this.stage,
      dialog: this.dialog,
      floorplan: this.floorplan,
      /**
       * 現在の地域を返す。
       * @param なし
       * @returns 編集モデル
       */
      get doc() {
        return editor.doc;
      },
      /**
       * 計測中か返す。
       * @param なし
       * @returns 計測中ならtrue
       */
      get measuring() {
        return !!editor.inspection;
      },
      /**
       * 地域の操作ツールを返す。
       * @param なし
       * @returns ツール
       */
      get tool() {
        return editor.tool;
      },
      /** 作品内の地域を編集中か返す。@param なし @returns 経路保存に対応するか */
      /**
       * 経路編集と選択を切り替える。
       * @param tool ツール
       * @returns なし
       */
      setTunnelTool(tool) {
        editor.tool = tool;
      },
      scale: this.scale.bind(this),
      measureView: this.measureView.bind(this),
      actionButton: this.actionButton.bind(this),
      message: this.message.bind(this),
      requestRender: this.requestRender.bind(this),
      update: this.update.bind(this),
      /**
       * 地域の線路を直接編集した場合は駅間の経路も見直す。
       * @param before 編集前の文書
       * @param trackId 編集した線分
       * @returns なし
       */
      commit(before, trackId) {
        editor.commit(before, false, undefined, trackId);
      },
      /**
       * 地域と間取りの選択を解除する。
       * @param なし
       * @returns なし
       */
      clearSelection() {
        editor.selection = null;
        editor.floorplan.selection = null;
      },
      /**
       * 検証で拒否した変更を取り消す。
       * @param doc 編集前のモデル
       * @returns なし
       */
      restoreDocument(doc) {
        editor.doc = doc;
      },
    });
  }
  /**
   * 計測対象の画面を識別する。
   * @param なし
   * @returns 地域または間取りの識別子
   */
  private measureView(): string {
    const plan = this.floorplan.plan();
    return plan ? `${plan.id}:${plan.level}` : 'map';
  }
  /**
   * ポインタを分割セルの交点へ揃える。
   * @param event ポインタ
   * @param clamp 範囲外を端へ制限するか
   * @returns 交点、開始位置が範囲外ならnull
   */
  private measurePoint(event: MouseEvent, clamp = false): Cell | null {
    const view = this.floorplan.plan() ?? this.doc;
    const rect = this.canvas.getBoundingClientRect();
    const p = canvasToGrid(
      { x: event.clientX - rect.left, y: event.clientY - rect.top },
      { x: this.stage.scrollLeft, y: this.stage.scrollTop },
      this.scale(),
      view.division,
    );
    const maxX = view.cols * view.division;
    const maxY = view.rows * view.division;
    if (
      !clamp &&
      (p.x < 0 ||
        p.y < 0 ||
        p.x > maxX ||
        p.y > maxY ||
        event.clientX - rect.left < CANVAS_METRICS.rulerPx ||
        event.clientY - rect.top < CANVAS_METRICS.rulerPx)
    ) {
      return null;
    }
    return { x: Math.max(0, Math.min(maxX, Math.round(p.x))), y: Math.max(0, Math.min(maxY, Math.round(p.y))) };
  }
  /**
   * 選択中の欄へ現在の計測結果を出す。
   * @param なし
   * @returns なし
   */
  private updateMeasurementDetails(): void {
    const view = this.floorplan.plan() ?? this.doc;
    const measurement = this.measurement;
    inspectorDetail(
      element('#selection-distance'),
      this.inspection === 'measure' && measurement?.view === this.measureView()
        ? formatMeasurement(measurement, '分割セル', view.cellMeters / view.division, 'm')
        : '',
    );
  }
  /**
   * 計測線と直線距離を表示する。
   * @param ctx 描画先
   * @returns なし
   */
  private drawMeasurement(ctx: CanvasRenderingContext2D): void {
    const measurement = this.measurement;
    if (this.inspection !== 'measure' || !measurement || measurement.view !== this.measureView()) {
      return;
    }
    const view = this.floorplan.plan() ?? this.doc;
    const origin = canvasOrigin({ x: this.stage.scrollLeft, y: this.stage.scrollTop });
    const label = formatMeasurement(measurement, '分割セル', view.cellMeters / view.division, 'm');
    drawMeasurementOverlay(ctx, measurement, origin, gridPixels(this.scale(), view.division), label, {
      color: '#e55229',
      outline: '#fff',
    });
  }
  /**
   * スクロール・ズームに追従する編集領域全体の選択を描く。
   * @param cols 列数
   * @param rows 行数
   * @param width 表示幅
   * @param height 表示高さ
   * @returns なし
   */
  private drawAllSelection(cols: number, rows: number, width: number, height: number): void {
    const ctx = this.context;
    const x = CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.stage.scrollLeft;
    const y = CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.stage.scrollTop;
    ctx.save();
    ctx.beginPath();
    ctx.rect(
      CANVAS_METRICS.rulerPx,
      CANVAS_METRICS.rulerPx,
      width - CANVAS_METRICS.rulerPx,
      height - CANVAS_METRICS.rulerPx,
    );
    ctx.clip();
    ctx.fillStyle = '#39724c33';
    ctx.fillRect(x, y, cols * this.scale(), rows * this.scale());
    ctx.strokeStyle = '#2c7653';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(x + 1, y + 1, cols * this.scale() - 2, rows * this.scale() - 2);
    ctx.restore();
  }
  /**
   * クリックされた操作を実行する。
   * @param event クリック
   * @returns 非同期操作の完了
   */
  private async click(event: MouseEvent): Promise<void> {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button, wa-button');
    element('#context').hidden = true;
    if (!button || button.disabled || button.closest('.extension-panel, .extension-panel-rail')) {
      return;
    }
    const palette = button.closest<HTMLElement>('#map-tools, #plan-tools');
    if (this.trackEdit) {
      const action = button.dataset.action;
      if (action === 'tracks-apply' || action === 'tracks-cancel') {
        try {
          await this.finishTrackEdit(action === 'tracks-apply');
        } catch (error) {
          this.message((error as Error).message, true);
        }
        focusToolCanvas(this.canvas);
        return;
      }
      if (this.rails.trackEditor.editing && button.dataset.tool === 'track') {
        this.trackMenu.display(false);
        this.message('入力中の線路が残っています。', true);
        focusToolCanvas(this.canvas);
        return;
      }
      if (
        (!this.lineBrush.editingShape || action === 'world-back') &&
        ((palette && button.dataset.tool !== 'track' && action !== 'track-connect') ||
          action === 'world-back' ||
          action === 'rename')
      ) {
        if (!(await this.leaveTrackEdit())) {
          return;
        }
      }
    }
    if (palette || button.dataset.action?.startsWith('plan-') || button.dataset.action === 'map-back') {
      if (this.placementWrite) {
        await this.placementWrite;
      }
      this.placementCheck?.abort();
    }
    if (palette && (this.session.worldActive || !canUsePaletteTool(palette, button, this.toolPaletteContext()))) {
      return;
    }
    try {
      if (
        this.lineBrush.editingShape &&
        (button.dataset.action === 'map-back' ||
          button.dataset.action === 'world-back' ||
          button.dataset.action?.startsWith('plan-level-'))
      ) {
        this.lineBrush.closeShape();
      }
      if (
        this.lineBrush.editingShape &&
        (button.dataset.tool ||
          button.dataset.planTool ||
          ['edit-menu', 'comment-tool', 'pointing'].includes(button.dataset.action ?? ''))
      ) {
        return;
      }
      if (button.dataset.tool === 'set-route' && this.routeMenu.rail && !this.railEditor.available()) {
        this.routeMenu.display(false);
        return;
      }
      if (palette || ['map-back', 'floorplan', 'world-back'].includes(button.dataset.action ?? '')) {
        this.lights.reset();
      }
      if (
        this.floorplan.tool === 'structure' &&
        ['comment-tool', 'measure', 'light'].includes(button.dataset.action ?? '')
      ) {
        this.selectTool();
      }
      if (button.dataset.action === 'light' && !this.lineBrush.editingShape) {
        this.cancelGesture();
        this.commentTool = false;
        this.selectedComment = null;
        this.resetInspection();
        this.tool = 'select';
        this.floorplan.tool = 'select';
        this.selection = null;
        this.floorplan.selection = null;
        this.lights.active = true;
        this.update();
        return;
      }
      if (button.dataset.action === 'comment-tool') {
        if (!this.doc.workComments) {
          return;
        }
        this.feedback.clearStatus();
        if (!this.doc.workComments.layers.length) {
          void this.configureCommentLayers();
        }
        this.lines.reset();
        this.railEditor.reset();
        this.commentTool = true;
        this.selectedComment = null;
        this.resetInspection();
        this.nameCells.clear();
        this.floorplan.editingFloor = null;
        this.rails.trackEditor.reset();
        this.rails.tunnelEditor.reset();
        this.update();
        return;
      }
      if (button.dataset.action === 'comment-edit') {
        await this.editLocalComment();
        return;
      }
      if (button.dataset.action === 'comment-delete') {
        const before = editSnapshot(this.doc, this.floorplan.activeId ?? undefined);
        this.doc.workComments!.data.comments = this.doc.workComments!.data.comments.filter(
          /**
           * 選択外を残す。
           * @param item コメント
           * @returns 残すか
           */
          item => item.commentId !== this.selectedComment,
        );
        this.selectedComment = null;
        this.commit(before);
        return;
      }
      if (
        button.dataset.tool ||
        button.dataset.planTool ||
        button.dataset.action === 'map-back' ||
        button.dataset.action === 'floorplan' ||
        button.dataset.action?.startsWith('plan-level-')
      ) {
        this.commentTool = false;
        this.selectedComment = null;
      }
      if (button.dataset.action === 'world-back') {
        await this.session.returnToWorld();
        return;
      }
      if (this.floorplan.buildingReview) {
        const action = button.dataset.action;
        if (
          !action ||
          !(
            action.startsWith('plan-level-') ||
            action.startsWith('plan-review-') ||
            ['plan-building-review-confirm', 'plan-building-review-cancel', 'zoom-in', 'zoom-out', 'zoom-fit'].includes(
              action,
            )
          )
        ) {
          return;
        }
      }
      if (button.dataset.action === 'track-connect' && this.created) {
        const plan = this.floorplan.plan();
        if (plan) {
          const before = editSnapshot(this.doc, this.floorplan.activeId ?? undefined);
          const count = connectTracks(plan);
          this.selectTool();
          focusToolCanvas(this.canvas);
          this.commit(before);
          this.message(`線路を接続しました（${count}区間を統合）。`);
          return;
        }
        if (this.trackEdit && this.rails.trackEditor.editing) {
          this.message('入力中の線路が残っています。', true);
          return;
        }
        let draft: ReturnType<typeof regionReconnection>;
        try {
          draft = regionReconnection(this.doc);
        } catch (error) {
          this.message((error as Error).message, true);
          focusToolCanvas(this.canvas);
          return;
        }
        if (!draft.connected && !draft.merged) {
          this.message('再接続できる端点や統合できる区間はありません。');
          focusToolCanvas(this.canvas);
          return;
        }
        const changes: string[] = [];
        if (draft.connected) {
          changes.push(`端点の接続　${draft.connected}か所`);
        }
        if (draft.merged) {
          changes.push(`直線区間の統合　${draft.merged}か所`);
        }
        if (!this.trackEdit) {
          this.beginTrackEdit();
        }
        this.rails.trackEditor.reset();
        this.doc.trackLines = draft.trackLines;
        this.trackEdit!.changed = true;
        this.update();
        this.message(`線路の再接続（${changes.join('、')}）`);
        focusToolCanvas(this.canvas);
        return;
      }
      if (button.dataset.action === 'tunnel-confirm') {
        this.rails.confirmPath();
        return;
      }
      if (button.dataset.action === 'tunnel-edit-path') {
        this.rails.editPath();
        return;
      }
      if (button.dataset.action === 'tunnel-cancel') {
        this.rails.cancelPath();
        this.canvas.focus();
        this.update();
        return;
      }
      if (button.dataset.action === 'tunnel-delete') {
        this.rails.deleteTunnel();
        return;
      }
      if (button.dataset.action === 'tunnel-settings') {
        await this.rails.editTunnel();
        return;
      }
      if (
        button.dataset.tool ||
        button.dataset.planTool ||
        button.dataset.action === 'map-back' ||
        button.dataset.action === 'floorplan' ||
        button.dataset.action?.startsWith('plan-level-')
      ) {
        this.rails.tunnelEditor.reset();
      }
      if (button.dataset.action === 'track-edit') {
        this.trackMenu.display(false);
        this.beginTrackEdit(this.rails.trackEditor.selected);
        return;
      }
      if (button.dataset.action === 'track-delete') {
        this.rails.deleteTrack();
        focusToolCanvas(this.canvas);
        return;
      }
      if (
        button.dataset.tool ||
        button.dataset.planTool ||
        button.dataset.action === 'map-back' ||
        button.dataset.action === 'floorplan' ||
        button.dataset.action?.startsWith('plan-level-')
      ) {
        this.rails.trackEditor.reset();
      }
      if (button.dataset.action === 'pointing' && this.created) {
        if (this.inspection !== 'pointing') {
          this.cancelGesture();
          this.lines.reset();
          this.selectTool();
          this.inspection = 'pointing';
          this.update();
        }
        focusToolCanvas(this.canvas);
        return;
      }
      if (button.dataset.action === 'measure' && this.created) {
        this.feedback.clearStatus();
        this.cancelGesture();
        this.commentTool = false;
        this.selectedComment = null;
        this.resetInspection();
        this.inspection = 'measure';
        this.update();
        return;
      }
      if (
        button.dataset.tool ||
        button.dataset.planTool ||
        button.dataset.action === 'map-back' ||
        button.dataset.action === 'floorplan' ||
        button.dataset.action?.startsWith('plan-level-')
      ) {
        this.resetInspection();
      }
      if (button.dataset.action === 'bulk-font') {
        await this.bulkFont();
        return;
      }
      if (button.dataset.action === 'palette-select') {
        await this.selectPaletteColor();
        return;
      }
      if (
        button.dataset.tool ||
        button.dataset.planTool ||
        button.dataset.action?.startsWith('plan-') ||
        button.dataset.action === 'map-back' ||
        button.dataset.action === 'floorplan'
      ) {
        this.clipboard.pastePending = false;
      }
      if (button.dataset.action === 'map-back') {
        await this.returnToMap();
        return;
      }
      if (button.dataset.action === 'edit-menu') {
        this.browserEditMenu(button);
        return;
      }
      if (!this.created && button.dataset.action !== 'new' && button.dataset.action !== 'open') {
        return;
      }
      if (['plan-object-shape', 'plan-station-shape', 'plan-edit-range'].includes(button.dataset.action ?? '')) {
        this.beginShape();
        return;
      }
      if (this.floorplan.plan() && button.dataset.action === 'plan-connect') {
        const result = await this.floorplan.reconnectWalls();
        if (result === 'cancelled') {
          return;
        }
        this.selectTool();
        this.update();
        focusToolCanvas(this.canvas);
        if (result === 'empty') {
          this.message('接続できる連続した塀・壁はありません。同じ種類の直線が対象です。');
        }
        return;
      }
      if (this.floorplan.plan() && button.dataset.planTool === 'structure') {
        this.selectTool(true);
        this.update();
        focusToolCanvas(this.canvas);
        return;
      }
      if (this.floorplan.plan() && (button.dataset.planTool || button.dataset.action?.startsWith('plan-'))) {
        await this.floorplan.action(button);
        if (button.dataset.action?.startsWith('plan-level-')) {
          document.querySelector<HTMLElement>('.level-breadcrumb [slot=trigger]')?.focus();
        }
        return;
      }
      if (button.dataset.action === 'floorplan-delete') {
        const facility = this.selected();
        if (facility && 'origin' in facility) {
          await this.floorplan.removeData(facility);
        }
        return;
      }
      if (button.dataset.action === 'floorplan') {
        const facility = this.selected();
        if (facility && 'origin' in facility) {
          await this.openFloorplan(facility);
        }
        return;
      }
      if (button.dataset.tool) {
        this.lines.reset();
        this.railEditor.reset();
        if (this.tool === button.dataset.tool) {
          this.feedback.clearStatus();
        }
        this.route.clear();
        if (button.dataset.tool !== 'name' && button.dataset.tool !== 'name-brush') {
          this.nameCells.clear();
        }
        if (button.dataset.tool === 'set-route' && this.routeMenu.rail) {
          this.railEditor.start();
          return;
        }
        if (button.dataset.tool === 'track') {
          this.beginTrackEdit();
          return;
        }
        this.tool = button.dataset.tool as Tool;
        this.selection = null;
        this.update();
        return;
      }
      const action = button.dataset.action;
      if (action === 'route-confirm' || action === 'route-edit') {
        if (action === 'route-confirm') {
          this.route.confirm(this.doc, this.update.bind(this));
        } else {
          this.route.edit(this.update.bind(this));
        }
        focusToolCanvas(this.canvas);
        return;
      }
      if (action === 'route-clear') {
        this.endRoute();
        return;
      }
      if (
        [...COMMANDS, ...EDGE_COMMANDS].some(
          /**
           * 共通操作に該当するか調べる。
           * @param command 操作定義
           * @returns 一致するか
           */
          command => command.id === action,
        ) ||
        action === 'palette' ||
        action === 'rename' ||
        action === 'select-all' ||
        action === 'copy' ||
        action === 'paste'
      ) {
        await this.runCommand(action as EditorCommand);
        return;
      }
      if (action === 'zoom-fit') {
        this.fitView();
      }
      if (action === 'zoom-in' || action === 'zoom-out') {
        this.setZoom(this.zoom * (action === 'zoom-in' ? 1.25 : 0.8));
      }
      if (action === 'clear-range') {
        this.nameCells.clear();
        this.update();
      }
      if (this.conversionExcluded(action)) {
        return;
      }
      if (action === 'name-to-facility' && this.selection?.kind === 'label') {
        const before = editSnapshot(this.doc);
        const facility = convertNameRangeToFacility(this.doc, this.selection.id);
        this.nameCells.clear();
        this.tool = 'select';
        this.selection = { kind: 'facility', id: facility.id };
        this.commit(before);
        return;
      }
      if (action === 'terrain-to-name') {
        await this.makeName(true);
        return;
      }
      if (action === 'make-name') {
        await this.makeName();
      }
      if (action === 'delete') {
        await this.removeSelected();
      }
      if (action === 'direction-name') {
        await this.region.editSelectedDirection();
      }
      if (action === 'center-name') {
        const item = this.selected();
        if (item) {
          const before = editSnapshot(this.doc);
          const cells = 'origin' in item ? facilityCells(item, this.doc.division) : item.cells;
          item.label = center(cells, this.doc.division);
          this.commit(before);
        }
        return;
      }
      if (action === 'object-name' || action === 'font') {
        await this.editObject(action);
      }
      if (action === 'shape' || action === 'edit-range') {
        this.beginShape();
      }
      if (action === 'toggle-appearance') {
        const facility = this.selected();
        if (facility && 'origin' in facility) {
          this.changeFacilityAppearance(facility.id, !facility.appeared);
        }
      }
      if (action === 'entrance-settings') {
        await this.region.editEntrances();
      }
    } catch (error) {
      this.message(error instanceof Error ? error.message : '操作を実行できませんでした。', true);
    }
  }
  /**
   * 端への追加数を入力する。
   * @param edge 追加側
   * @returns 操作完了
   */
  private async add(edge: Edge): Promise<void> {
    await this.region.addEdgeDialog(edge);
  }
  /**
   * 名称範囲を作成または更新し、必要なら地形塗りを変換する。
   * @param convertTerrain 地形選択を変換するか
   * @returns 操作完了
   */
  private async makeName(convertTerrain = false): Promise<void> {
    await this.region.makeNameRange(convertTerrain);
  }
  /**
   * 名称またはサイズを変更する。
   * @param action 操作種別
   * @returns 操作完了
   */
  private async editObject(action: string): Promise<void> {
    await this.region.editObject(action);
  }
  /**
   * 選択中の名称範囲または設置物を共通の下書きへ開く。
   * @param なし
   * @returns なし
   */
  private beginShape(): void {
    const plan = this.floorplan.plan();
    const item = plan ? this.floorplan.shapeTarget() : this.selected();
    if (!item) {
      return;
    }
    this.cancelGesture();
    if (plan) {
      this.floorplan.tool = 'select';
      this.floorplan.brushSize = plan.division;
    } else {
      this.tool = 'select';
      this.brushSize = this.doc.division;
    }
    this.lineBrush.beginShape(
      item.id,
      item.cells,
      'origin' in item ? position(item.origin, plan?.division ?? this.doc.division) : { x: 0, y: 0 },
      plan
        ? this.floorplan.applyShape.bind(this.floorplan, item)
        : this.applyRegionShape.bind(this, item as Facility | NameRange),
      this.shapeIssue.bind(this),
    );
    this.update();
  }

  /**
   * 地域の選択対象へ確定形状を反映する。
   * @param item 編集対象
   * @param cells 確定セル
   * @returns なし
   */
  private applyRegionShape(item: Facility | NameRange, cells: CellKey[]): void {
    if (this.selected() !== item) {
      throw new Error('形状編集の対象が切り替わりました。');
    }
    const before = editSnapshot(this.doc, undefined, item.id);
    if ('origin' in item) {
      const candidate = { ...item, cells };
      const issue = createPlacementCheck(this.doc, item)(candidate);
      if (issue) {
        throw new Error(issue);
      }
      refreshEntrances(candidate, this.doc.division);
      Object.assign(item, candidate);
    } else {
      applyNameRangeCells(item, new Set(cells), this.doc.division);
    }
    this.commit(before);
  }

  /**
   * 形状の確定を妨げる理由を表示する。
   * @param message 理由
   * @returns なし
   */
  private shapeIssue(message: string): void {
    this.message(message, true);
  }

  /**
   * 選択対象を削除し、内容を含む外周の切詰めは確認する。
   * @param なし
   * @returns 削除操作の完了
   */
  private async removeSelected(): Promise<void> {
    if (!this.selection) {
      return;
    }
    if (this.selection.kind === 'line') {
      const selected = this.selection;
      const range = lineRange(selected);
      const size = selected.axis === 'x' ? this.doc.cols : this.doc.rows;
      if (mapLinesOccupied(this.doc, selected.axis, range.start, range.end)) {
        if (range.start !== 0 && range.end !== size - 1) {
          throw new Error('内容を含む行・列の削除は、マップの端まで選択してください。');
        }
        checkRailCrop(this.doc, selected.axis, range.start, range.end);
        const confirmed = await this.dialog.open(
          '描画エリアを切り詰める',
          [],
          `${lineSelectionText(selected)}。選択範囲の地形・名称範囲・施設も削除します。戻す操作で復元できます。`,
          undefined,
          '内容ごと削除',
        );
        if (!confirmed) {
          return;
        }
        this.selection = selected;
      }
    }
    const before = cloneDrawing(this.doc);
    if (this.selection.kind === 'multiple') {
      const ids = new Set(this.selection.ids);
      this.doc.facilities = this.doc.facilities.filter(
        /**
         * 選択外の施設を残す。
         * @param item 施設
         * @returns 残すか
         */
        item => !ids.has(item.id),
      );
      this.doc.labels = this.doc.labels.filter(
        /**
         * 選択外の名称範囲を残す。
         * @param item 名称範囲
         * @returns 残すか
         */
        item => !ids.has(item.id),
      );
    } else if (this.selection.kind === 'all') {
      this.doc.paint = {};
      this.doc.stairs = {};
      this.doc.facilities = this.doc.facilities.filter(
        /**
         * 一括削除でも駅を残す。
         * @param item 施設
         * @returns 駅か
         */
        item => item.kind === 'station',
      );
      this.doc.labels = [];
      this.doc.directions = [];
    } else if (this.selection.kind === 'line') {
      const range = lineRange(this.selection);
      deleteMapLines(this.doc, this.selection.axis, range.start, range.end, true);
    } else if (this.selection.kind === 'terrain') {
      this.doc.paint = cloneDrawing(this.doc.paint);
      for (const at of this.selection.cells) {
        paintTerrain(this.doc, at);
      }
    } else if (this.selection.kind === 'direction') {
      this.doc.directions = this.doc.directions.filter(this.notSelected.bind(this));
    } else if (this.selection.kind === 'facility') {
      this.doc.facilities = this.doc.facilities.filter(this.notSelected.bind(this));
    } else {
      this.doc.labels = this.doc.labels.filter(this.notSelected.bind(this));
    }
    this.selection = null;
    this.nameCells.clear();
    this.commit(before);
  }
  /**
   * 選択されていない要素を判定する。
   * @param item 対象
   * @returns 非選択ならtrue
   */
  private notSelected(item: { id: string }): boolean {
    return !this.matchesSelection(item);
  }
  /**
   * 編集中の作品の建具プリセットを得る。
   * @param なし
   * @returns 一覧または未対応
   */
  private currentFixturePresets(): PresetCollection | undefined {
    return this.session.worldEditor?.fixturePresets();
  }
  /**
   * 共有の建具プリセットを作品の編集状態へ確定する。
   * @param presets 更新する一覧
   * @returns 確定成功か
   */
  private async saveFixturePresets(presets: PresetCollection): Promise<boolean> {
    const world = this.session.worldEditor;
    if (world && (world.usesDrafts() || this.floorplan.fixtureReview)) {
      return world.saveFixturePresets(presets, !!this.floorplan.fixtureReview);
    }
    return this.session.save('save', presets);
  }
  /**
   * 作品切替時に編集ツールを初期化する。
   * @param なし
   * @returns なし
   */
  private resetEditingTools(): void {
    document.title = documentTitle();
    element('#named-palette-panel').hidden = false;
    this.resetRegionTools();
  }
  /**
   * 図面の切替が確定したら地域のツールと一時入力を一緒に解除する。
   * @param なし
   * @returns なし
   */
  private resetRegionTools(): void {
    this.railEditor.reset();
    if (this.trackEdit) {
      this.trackEdit.release();
      this.panels.setInert(this.session.stopped || this.switchingMode);
    }
    this.trackEdit = undefined;
    this.trackMenu.display(false);
    this.routeMenu.display(false);
    this.tool = 'select';
    this.lines.reset();
    this.route.clear();
    this.resetInspection();
    this.clearCommentSelection();
    this.clearRegionSelection();
    this.rails.trackEditor.reset();
    this.rails.tunnelEditor.reset();
  }
  /**
   * 未保存の編集を閉じる前に確認する。
   * @param event 終了イベント
   * @returns なし
   */
  private beforeUnload(event: BeforeUnloadEvent): void {
    if (this.session.hasUnsavedWork()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
  /**
   * ショートカットキーを処理する。
   * @param event キー入力
   * @returns なし
   */
  private keyboard(event: KeyboardEvent): void {
    if (this.session.stopped) {
      return;
    }
    if ((event.target as Element).closest('wa-dropdown[open]')) {
      return;
    }
    if (this.session.worldActive) {
      return;
    }
    if (this.floorplan.buildingReview && !document.querySelector('dialog[open]:not(.embedded-panel)')) {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.floorplan.cancelBuildingReview();
        focusToolCanvas(this.canvas);
      } else if (event.metaKey || event.ctrlKey || event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
      }
      return;
    }
    if (document.querySelector('dialog[open]:not(.embedded-panel)')) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a' && !this.textFocused()) {
        event.preventDefault();
      }
      return;
    }
    if (event.metaKey || event.ctrlKey) {
      const key = event.key.toLowerCase();
      if ((key === 'c' || key === 'v') && this.textFocused()) {
        return;
      }
      const action =
        key === 'n'
          ? 'new'
          : key === 'o'
            ? 'open'
            : key === 's'
              ? event.shiftKey
                ? 'save-as'
                : 'save'
              : key === 'e' && event.shiftKey
                ? 'export'
                : key === 'z'
                  ? event.shiftKey
                    ? 'redo'
                    : 'undo'
                  : key === 'a'
                    ? 'select-all'
                    : key === 'c'
                      ? 'copy'
                      : key === 'v'
                        ? 'paste'
                        : undefined;
      if (action) {
        event.preventDefault();
        this.menuAction(action);
        return;
      }
    }

    if (
      !this.created ||
      isThemedTextInput(event.target as Element) ||
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLSelectElement ||
      event.target instanceof HTMLTextAreaElement
    ) {
      return;
    }
    try {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.cancelEditorStep();
        return;
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && this.lines.selected) {
        event.preventDefault();
        this.lines.remove();
        this.update();
        return;
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && this.lights.selected) {
        event.preventDefault();
        this.lights.remove();
        this.update();
        return;
      }
      if (this.lineBrush.editingShape) {
        if (event.key === 'Enter' && event.target === this.canvas) {
          event.preventDefault();
          this.lineBrush.confirmShape();
          this.update();
        }
        if (event.key === 'Delete' || event.key === 'Backspace') {
          event.preventDefault();
        }
        return;
      }
      if (event.key === 'Enter' && event.target === this.canvas && this.tool === 'route' && !this.floorplan.plan()) {
        event.preventDefault();
        this.route.confirm(this.doc, this.update.bind(this));
        return;
      }
      if (event.key === 'Enter' && (event.target as Element).closest('button, wa-button')) {
        return;
      }
      if (
        (event.key === 'Delete' || event.key === 'Backspace') &&
        this.rails.tunnelEditor.selection(this.rails.tunnelSurface())
      ) {
        event.preventDefault();
        this.rails.deleteTunnel();
        return;
      }
      if (event.key === 'Enter') {
        const result = this.rails.trackEditor.confirm(this.rails.trackSurface());
        if (result.handled) {
          event.preventDefault();
          if (result.issue) {
            this.message(result.issue, true);
          } else if (result.candidates && this.rails.applyTrackCandidates(result.candidates)) {
            this.rails.trackEditor.cancel();
            this.update();
          }
          return;
        }
      }
      if (
        (event.key === 'Delete' || event.key === 'Backspace') &&
        this.rails.trackEditor.selection(this.rails.trackSurface())
      ) {
        event.preventDefault();
        this.rails.deleteTrack();
        return;
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        if (this.floorplan.plan()) {
          void this.floorplan.remove().catch(this.saveError.bind(this));
        } else {
          void this.removeSelected().catch(this.saveError.bind(this));
        }
      }
    } catch (error) {
      this.message((error as Error).message, true);
    }
  }
  /**
   * 開いているメニューまたは図面の操作を一段階だけ取り消す。
   * @param なし
   * @returns なし
   */
  private cancelEditorStep(): void {
    if (this.placementCheck) {
      this.placementCheck.abort();
      this.clipboard.cancelDrag();
      this.clipboard.pastePending = false;
      this.lights.cancelPlacement();
      focusToolCanvas(this.canvas);
      this.update();
      return;
    }
    const menu = element('#context');
    if (!menu.hidden) {
      menu.hidden = true;
      const trigger =
        menu.dataset.openedBy &&
        document.querySelector<HTMLElement>(`.shell [data-action="${menu.dataset.openedBy}"]:not(#context *)`);
      if (trigger) {
        trigger.focus();
      } else {
        focusToolCanvas(this.canvas);
      }
      delete menu.dataset.openedBy;
      return;
    }
    if (this.trackEdit && !this.lineBrush.editingShape && !this.regionPointer.dragging() && !this.pan) {
      if (!this.rails.trackEditor.cancelPending()) {
        void this.finishTrackEdit(false);
      } else {
        this.update();
      }
      focusToolCanvas(this.canvas);
      return;
    }
    if (this.railEditor.cancel(true)) {
      return;
    }
    this.railEditor.reset();
    if (this.lines.cancel()) {
      this.feedback.clearStatus();
      this.update();
      focusToolCanvas(this.canvas);
      return;
    }
    this.lines.reset();
    if (this.lineBrush.editingShape) {
      this.feedback.clearStatus();
      this.lineBrush.closeShape();
    } else if (this.inspection === 'pointing' && this.pointing.clear()) {
      this.feedback.clearStatus();
    } else if (this.inspection === 'measure' && this.measurement) {
      this.measurement = null;
      this.feedback.clearStatus();
    } else if (this.lights.dragging || this.lights.pasting) {
      this.lights.cancelPlacement();
    } else if (
      this.clipboard.pastePending ||
      this.clipboard.dragging() ||
      this.pan ||
      this.commentDrag ||
      this.floorplan.gesture ||
      this.regionPointer.dragging()
    ) {
      this.cancelGesture();
    } else if (this.inspection || this.commentTool || this.lights.active) {
      this.selectTool();
    } else if (!this.rails.cancelPending() && !this.floorplan.cancelRangeEdit()) {
      if (this.floorplan.connectionPreview) {
        this.floorplan.connectionPreview = null;
      } else if (this.tool === 'route' && this.route.stops.length) {
        this.route.clear();
      } else {
        this.selectTool(this.floorplan.plan() && this.floorplan.tool === 'structure');
      }
    }
    focusToolCanvas(this.canvas);
    this.update();
  }

  /**
   * 計測とポインティングの結果をツールや図面の切替時に破棄する。
   * @param なし
   * @returns なし
   */
  private resetInspection(): void {
    this.inspection = null;
    this.measurement = null;
    this.pointing.clear();
  }

  /**
   * 図面上の選択・一時ツールを解除して選択待ちに戻す。
   * @param structure 構造選択を維持するか
   * @returns なし
   */
  private selectTool(structure = false): void {
    this.railEditor.reset();
    this.resetInspection();
    this.commentTool = false;
    this.selectedComment = null;
    this.route.clear();
    this.lights.reset();
    this.floorplan.cancel();
    this.floorplan.editingFloor = null;
    this.rails.cancelGesture();
    this.rails.tunnelEditor.reset();
    this.selection = null;
    this.floorplan.selection = null;
    this.tool = 'select';
    this.floorplan.tool = structure ? 'structure' : 'select';
    this.nameCells.clear();
    this.floorplan.nameCells.clear();
    this.clearPlacementGuide();
    this.feedback.clearStatus();
  }
  /**
   * 非同期保存の失敗を通知する。
   * @param error 保存エラー
   * @returns なし
   */
  private saveError(error: Error): void {
    if (!this.session.stopped) {
      this.message(error.message, true);
    }
  }
  /**
   * 一時探索を破棄して選択ツールへ戻る。
   * @param なし
   * @returns なし
   */
  private endRoute(): void {
    this.route.clear();
    this.tool = 'select';
    this.selection = null;
    this.update();
  }
  /**
   * ドラッグ操作を開始する。
   * @param event 開始イベント
   * @returns なし
   */
  private down(event: PointerEvent): void {
    if (!this.created) {
      return;
    }
    if (!event.altKey && this.railEditor.editing) {
      if (event.button === 0) {
        element('#context').hidden = true;
        focusToolCanvas(this.canvas);
        this.railEditor.click(this.placementPoint(event), false);
      }
      return;
    }
    if (event.button === 0 && !event.altKey) {
      this.railEditor.reset();
      if (this.placementWrite) {
        return;
      }
      if (!this.clipboard.pastePending) {
        this.placementCheck?.abort();
      }
    }
    if (
      !event.altKey &&
      event.button === 0 &&
      !this.lineBrush.editingShape &&
      !this.floorplan.buildingReview &&
      !this.inspection
    ) {
      const cursor = this.placementPoint(event);
      const lightTool = this.lights.active || this.lights.pasting;
      if (!cursor) {
        if (lightTool) {
          return;
        }
        if (this.lights.selected || this.selectedComment) {
          this.lights.selected = undefined;
          this.selectedComment = null;
          this.update();
        }
      } else {
        const plan = this.floorplan.plan();
        const pick = (plan ? this.floorplan.tool : this.tool) === 'select';
        if (!lightTool && (pick || this.commentTool)) {
          this.lights.selected = undefined;
          if (this.commentDown(event, cursor)) {
            return;
          }
        }
        const light =
          !this.commentTool &&
          this.lights.down(
            plan ?? this.doc,
            cursor,
            pick,
            this.erasingLights(),
            this.message.bind(this),
            this.update.bind(this),
          );
        if (light) {
          if (light instanceof Promise) {
            this.finishPlacement(light);
          }
          this.floorplan.selection = null;
          this.selection = null;
          this.selectedComment = null;
          this.canvas.focus();
          if (this.lights.dragging) {
            this.canvas.setPointerCapture(event.pointerId);
          }
          this.update();
          return;
        }
      }
    }
    if (event.altKey && event.button === 0) {
      this.pan = {
        x: event.clientX,
        y: event.clientY,
        left: this.stage.scrollLeft,
        top: this.stage.scrollTop,
        moved: false,
      };
      this.canvas.setPointerCapture(event.pointerId);
      this.canvas.style.cursor = 'grabbing';
      return;
    }
    if (this.inspection === 'pointing') {
      const at = this.placementPoint(event);
      if (event.button === 0 && at) {
        event.preventDefault();
        focusToolCanvas(this.canvas);
        if (!this.pointing.add(at, (this.floorplan.plan() ?? this.doc).division)) {
          this.message(pointingLimitMessage);
        }
        this.requestRender();
      }
      return;
    }
    if (this.inspection === 'measure' && event.button === 0) {
      const at = this.measurePoint(event);
      if (!at) {
        return;
      }
      this.measurement = { start: at, end: at, dragging: true, view: this.measureView() };
      this.updateMeasurementDetails();
      this.canvas.setPointerCapture(event.pointerId);
      this.requestRender();
      return;
    }
    if (this.clipboard.pastePending && event.button === 0) {
      this.finishPlacement(this.clipboard.pastePlaced(event));
      return;
    }
    const plan = this.floorplan.plan();
    if (this.lineBrush.editingShape) {
      return;
    }
    if (this.trackEdit && event.button === 0) {
      if (this.trackMenu.secondary) {
        this.rails.eraseTrack(event);
      } else {
        this.rails.trackDown(event);
      }
      return;
    }
    if (!plan && this.placingNew() && event.button === 0) {
      const at = this.placementPoint(event);
      if (at) {
        element('#context').hidden = true;
        this.canvas.focus();
        this.placementPointer = event;
        this.placementShift = event.shiftKey;
        this.render();
        void this.placeOnRegion(at, this.tool).catch(this.saveError.bind(this));
      }
      return;
    }
    if (plan && event.button === 0 && event.shiftKey && (event.metaKey || event.ctrlKey) && !this.inspection) {
      const rect = this.canvas.getBoundingClientRect();
      const at = canvasToGrid(
        { x: event.clientX - rect.left, y: event.clientY - rect.top },
        { x: this.stage.scrollLeft, y: this.stage.scrollTop },
        this.scale(),
        plan.division,
      );
      const item = this.floorplan.copyItemAt(at);
      if (item) {
        let anchor: Cell;
        let horizontal: boolean | undefined;
        if ('parentId' in item) {
          const wall = plan.walls.find(
            /**
             * 親壁を探す。
             * @param wall 壁
             * @returns 親か
             */
            wall => wall.id === item.parentId,
          )!;
          const a = position(wall.start, plan.division);
          const b = position(wall.end, plan.division);
          const start = position(item.start, plan.division);
          const end = position(item.end, plan.division);
          horizontal = a.y === b.y;
          anchor = { x: a.x + (start.x + end.x) / 2, y: a.y + (start.y + end.y) / 2 };
        } else {
          anchor = position(item.origin, plan.division);
        }
        this.clipboard.startDrag(event, item, horizontal, at, anchor, plan.division);
        return;
      }
    }
    if (
      !plan &&
      !excluded.has('set-route') &&
      event.button === 0 &&
      !event.shiftKey &&
      (this.tool === 'set-route' || this.tool === 'select')
    ) {
      const p = this.pointerPosition(event);
      const rect = this.canvas.getBoundingClientRect();
      const inside =
        this.inside(p) &&
        event.clientX - rect.left >= CANVAS_METRICS.rulerPx &&
        event.clientY - rect.top >= CANVAS_METRICS.rulerPx;
      if (
        inside &&
        this.tool === 'select' &&
        !event.metaKey &&
        !event.ctrlKey &&
        this.region.entranceAt(event, true)?.facility.kind === 'station'
      ) {
        this.lines.reset();
        this.rails.tunnelEditor.reset();
        this.rails.trackEditor.reset();
        this.regionPointer.down(event);
        return;
      }
      if (
        inside &&
        this.lines.down(
          this.routePoint(event),
          this.scale() / this.doc.division,
          this.tool === 'set-route',
          this.shapeIssue.bind(this),
        )
      ) {
        this.canvas.focus();
        this.canvas.setPointerCapture(event.pointerId);
        this.selection = null;
        this.selectedComment = null;
        this.rails.tunnelEditor.reset();
        this.rails.trackEditor.reset();
        this.update();
        return;
      }
    }
    if ((plan || !excluded.has('tunnel')) && this.rails.tunnelDown(event)) {
      return;
    }
    if (!excluded.has('track') && this.rails.trackDown(event)) {
      return;
    }

    if (plan && this.placingNew() && event.button === 0) {
      if (!this.placementPoint(event)) {
        return;
      }
      this.placementPointer = event;
      this.placementShift = event.shiftKey;
      this.render();
    }
    if (this.floorplan.plan()) {
      void this.floorplan.down(event).catch(this.saveError.bind(this));
      return;
    }
    this.regionPointer.down(event);
  }
  /**
   * ポインタの移動を編集へ反映する。
   * @param event 移動イベント
   * @returns なし
   */
  private move(event: PointerEvent): void {
    if (!this.created) {
      return;
    }
    if (!this.pan && this.railEditor.editing) {
      if (this.railEditor.move(this.placementPoint(event))) {
        this.requestRender();
      }
      return;
    }
    if (!this.pan && (this.lights.active || this.lights.dragging || this.lights.pasting)) {
      const cursor = this.placementPoint(event);
      this.lights.preview = cursor && this.lights.candidate(this.floorplan.plan() ?? this.doc, cursor);
      this.requestRender();
      return;
    }
    if (this.commentDrag) {
      this.commentDrag.preview = this.commentTarget(event, this.commentDrag.offset);
      this.requestRender();
      return;
    }
    if (this.clipboard.dragging()) {
      this.clipboard.moveCopyDrag(event);
      return;
    }
    if (this.inspection === 'measure' && this.measurement?.dragging) {
      const at = this.measurePoint(event, true);
      if (at) {
        this.measurement.end = at;
      }
      this.updateMeasurementDetails();
      this.requestRender();
      return;
    }
    this.clipboard.setPointer(event);
    if (this.clipboard.pastePending && !this.pan) {
      this.regionPointer.hideDirectionTooltip();
      this.requestRender();
      return;
    }
    if (this.pan) {
      const dx = event.clientX - this.pan.x;
      const dy = event.clientY - this.pan.y;
      this.pan.moved ||= Math.hypot(dx, dy) > 3;
      this.stage.scrollTo(this.pan.left - dx, this.pan.top - dy);
      this.render();
      return;
    }

    if (this.inspection === 'pointing') {
      return;
    }
    if (this.placingNew()) {
      this.placementPointer = event;
      this.placementShift = event.shiftKey;
      this.regionPointer.hideDirectionTooltip();
      this.requestRender();
      return;
    }
    if (this.lineBrush.editingShape) {
      return;
    }
    if (!this.floorplan.plan() && this.tool === 'route') {
      const point = this.pointerPosition(event);
      if (
        this.route.hover(
          this.inside(point) ? point : undefined,
          Math.min(0.8, (6 * this.doc.division) / this.scale()),
          this.doc,
        )
      ) {
        this.requestRender();
      }
      return;
    }
    if (
      !this.floorplan.plan() &&
      !excluded.has('set-route') &&
      this.inside(this.pointerPosition(event)) &&
      this.lines.move(
        this.lines.placing ? this.routePoint(event) : this.pointerPosition(event),
        this.scale() / this.doc.division,
      )
    ) {
      this.requestRender();
      return;
    }
    if (this.rails.tunnelMove(event)) {
      return;
    }
    if (this.trackEdit && this.trackMenu.secondary) {
      this.rails.previewErase(event);
      return;
    }
    if (this.rails.trackMove(event)) {
      return;
    }
    if (this.floorplan.plan()) {
      this.regionPointer.hideDirectionTooltip();
      this.floorplan.move(event);
      return;
    }
    this.regionPointer.move(event);
  }
  /**
   * ドラッグを確定する。
   * @param event 終了イベント
   * @returns なし
   */
  private up(event: PointerEvent): void {
    if (this.lights.dragging) {
      const cursor = this.placementPoint(event);
      if (cursor) {
        this.finishPlacement(this.lights.drop(this.floorplan.plan() ?? this.doc, cursor, this.message.bind(this)));
      } else {
        this.lights.cancelPlacement();
      }
      if (this.canvas.hasPointerCapture(event.pointerId)) {
        this.canvas.releasePointerCapture(event.pointerId);
      }
      this.update();
      return;
    }
    if (!this.pan && (this.lights.active || this.lights.pasting)) {
      return;
    }
    if (this.commentDrag) {
      const { id, offset } = this.commentDrag;
      this.commentDrag = null;
      if (this.canvas.hasPointerCapture(event.pointerId)) {
        this.canvas.releasePointerCapture(event.pointerId);
      }
      const target = this.commentTarget(event, offset);
      const comment = this.localComments().find(
        /**
         * 移動対象を探す。
         * @param item コメント
         * @returns 一致か
         */
        item => item.commentId === id,
      );
      if (!target || !comment) {
        this.update();
        return;
      }
      const division = (this.floorplan.plan() ?? this.doc).division;
      const from = position(comment.position, division);
      if (target.x === from.x && target.y === from.y) {
        this.update();
        return;
      }
      const before = editSnapshot(this.doc, this.floorplan.activeId ?? undefined);
      comment.position = point(target.x, target.y, division);
      this.commit(before);
      return;
    }
    if (this.clipboard.dragging()) {
      this.finishPlacement(this.clipboard.finishCopyDrag(event));
      return;
    }
    if (this.inspection === 'measure' && this.measurement?.dragging) {
      const at = this.measurePoint(event, true);
      if (at) {
        this.measurement.end = at;
      }
      this.measurement.dragging = false;
      this.updateMeasurementDetails();
      if (this.canvas.hasPointerCapture(event.pointerId)) {
        this.canvas.releasePointerCapture(event.pointerId);
      }
      this.requestRender();
      return;
    }
    if (this.pan) {
      const moved = this.pan.moved;
      this.pan = null;
      this.canvas.style.cursor = '';
      if (this.canvas.hasPointerCapture(event.pointerId)) {
        this.canvas.releasePointerCapture(event.pointerId);
      }
      if (!moved && !this.floorplan.plan() && (this.tool === 'name' || this.tool === 'name-brush')) {
        const p = this.at(event);
        if (this.inside(p)) {
          updateNameRangeCells(this.nameCells, connectedPaint(this.doc, key(p.x, p.y)), false);
        }
        this.update();
      }
      return;
    }

    if (this.inspection === 'pointing') {
      return;
    }
    if (this.railEditor.editing) {
      return;
    }
    if (this.lines.up(this.message.bind(this))) {
      this.update();
      return;
    }
    if (this.rails.tunnelUp(event)) {
      return;
    }
    if (this.rails.trackUp(event)) {
      return;
    }
    if (this.floorplan.plan()) {
      this.finishPlacement(this.floorplan.up(event));
      return;
    }
    this.regionPointer.up(event);
  }
  /**
   * 中断された編集を元へ戻す。
   * @param keepRouteDraft 保存時にルートの下書きを維持するか
   * @returns なし
   */
  private cancelGesture(keepRouteDraft = false): void {
    this.placementCheck?.abort();
    this.lines.cancel(keepRouteDraft);
    if (!keepRouteDraft) {
      if (this.railEditor.editing) {
        this.currentTool = 'select';
      }
      this.railEditor.reset();
    }
    this.commentDrag = null;
    if (this.lights.dragging) {
      this.lights.cancelPlacement();
    }
    if (!keepRouteDraft || !this.trackEdit) {
      this.rails.cancelGesture();
    }
    this.clipboard.cancelDrag();
    if (this.measurement?.dragging) {
      this.measurement = null;
    }
    this.lineBrush.cancel();
    this.clipboard.pastePending = false;
    this.pan = null;
    this.canvas.style.cursor = '';
    this.floorplan.cancel();
    this.regionPointer.cancel();
    this.update();
  }
  /**
   * 対象に合わせた右クリックメニューを開く。
   * @param event 右クリック
   * @returns なし
   */
  private contextMenu(event: MouseEvent): void {
    this.placementCheck?.abort();
    delete element('#context').dataset.openedBy;
    if (!this.floorplan.plan() && this.tool === 'route' && this.route.stops.length) {
      event.preventDefault();
      element('#context').hidden = true;
      focusToolCanvas(this.canvas);
      this.route.removeStop(this.pointerPosition(event), this.scale() / this.doc.division, this.update.bind(this));
      return;
    }
    if (this.railEditor.editing) {
      event.preventDefault();
      element('#context').hidden = true;
      focusToolCanvas(this.canvas);
      this.railEditor.click(this.placementPoint(event), true);
      return;
    }
    this.selectedComment = null;
    if (this.trackEdit && !this.lineBrush.editingShape) {
      event.preventDefault();
      element('#context').hidden = true;
      if (!this.rails.trackEditor.cancelPending() && !this.trackMenu.secondary) {
        this.rails.selectTrack(event);
      }
      this.update();
      focusToolCanvas(this.canvas);
      return;
    }
    if (!this.created || this.lineBrush.editingShape || this.placingNew()) {
      event.preventDefault();
      return;
    }
    if (
      !this.floorplan.plan() &&
      !excluded.has('set-route') &&
      this.lines.context(this.pointerPosition(event), this.scale() / this.doc.division, this.shapeIssue.bind(this))
    ) {
      event.preventDefault();
      this.update();
      return;
    }
    if (this.rails.draftContext(event) || this.rails.tunnelEditor.cancel()) {
      event.preventDefault();
      element('#context').hidden = true;
      this.update();
      return;
    }
    if (this.rails.trackEditor.cancelPending()) {
      event.preventDefault();
      element('#context').hidden = true;
      this.update();
      return;
    }
    this.lights.reset();
    if (this.floorplan.plan()) {
      this.floorplan.context(event);
      return;
    }
    if (
      this.tool === 'select' &&
      !this.inspection &&
      !this.commentTool &&
      !excluded.has('track') &&
      this.rails.selectTrack(event)
    ) {
      event.preventDefault();
      this.railEditor.reset();
      this.lines.reset();
      this.rails.tunnelEditor.reset();
      this.lights.selected = undefined;
      this.update();
      const menu = element('#context');
      menu.replaceChildren();
      this.rails.trackActions(menu);
      menu.hidden = false;
      menu.style.left = `${Math.max(0, Math.min(event.clientX, window.innerWidth - menu.offsetWidth))}px`;
      menu.style.top = `${Math.max(0, Math.min(event.clientY, window.innerHeight - menu.offsetHeight))}px`;
      return;
    }
    this.regionPointer.contextMenu(event);
  }
  /**
   * 施設・駅パレットのドラッグを開始する。
   * @param event ドラッグ
   * @returns なし
   */
  private dragStart(event: DragEvent): void {
    const button = event.currentTarget as HTMLElement;
    const palette = button.closest<HTMLElement>('[data-tool-palette]')!;
    if (this.session.worldActive || !canUsePaletteTool(palette, button, this.toolPaletteContext())) {
      event.preventDefault();
      return;
    }
    event.dataTransfer?.setData('text/plain', `storymap:${button.dataset.paletteTool}`);
  }
  /**
   * キャンバスへのドロップを受け付ける。
   * @param event ドラッグ
   * @returns なし
   */
  private dragOver(event: DragEvent): void {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
  }
  /**
   * 設置物の初期配置ツールを使っているか判定する。
   * @param なし
   * @returns 配置中か
   */
  private placingNew(): boolean {
    if (this.inspection || this.commentTool || this.clipboard.pastePending || this.lineBrush.editingShape) {
      return false;
    }
    return this.floorplan.plan()
      ? ['name-place', 'station', 'furniture', 'landscape'].includes(this.floorplan.tool)
      : ['name-place', 'station', 'facility'].includes(this.tool);
  }

  /**
   * ポインターを静止したまま配置候補を切り替える。
   * @param event 修飾キー
   * @returns なし
   */
  private placementModifier(event: KeyboardEvent): void {
    if (event.key !== 'Shift' || !this.placementPointer || this.session.worldActive) {
      return;
    }
    this.placementShift = event.shiftKey;
    this.requestRender();
  }

  /**
   * 定規や図面の外を除き、現在の表示位置から配置座標を求める。
   * @param event ポインター位置
   * @returns 分割座標
   */
  private placementPoint(event: MouseEvent): Cell | undefined {
    const view = this.floorplan.plan() ?? this.doc;
    const rect = this.canvas.getBoundingClientRect();
    const local = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    if (
      local.x < CANVAS_METRICS.rulerPx ||
      local.y < CANVAS_METRICS.rulerPx ||
      local.x >= rect.width ||
      local.y >= rect.height
    ) {
      return;
    }
    const at = canvasToGrid(local, { x: this.stage.scrollLeft, y: this.stage.scrollTop }, this.scale(), view.division);
    if (at.x >= 0 && at.y >= 0 && at.x < view.cols * view.division && at.y < view.rows * view.division) {
      return at;
    }
  }

  /**
   * ポインターが図面から離れたら配置ガイドを消す。
   * @param なし
   * @returns なし
   */
  private clearPlacementGuide(): void {
    this.placementPointer = null;
    this.requestRender();
  }

  /**
   * 地域で初期配置する範囲を求める。Shift配置は確定時まで横区間のまま保つ。
   * @param at 分割座標
   * @returns 初期形状の絶対セルまたは空白範囲
   */
  private regionPlacement(at: Cell): CellKey[] | FillArea | null {
    if (!this.placementShift) {
      return initialNameCells(at, this.doc.division);
    }
    return (this.mapFill ??= new MapFill(this.doc)).at(at);
  }

  /**
   * 地域で基準セルに揃えた施設・駅を仮配置する。
   * @param at 分割座標
   * @param tool 施設または駅
   * @param cells 初期形状
   * @returns 配置候補
   */
  private regionFacilityCandidate(at: Cell, tool: 'facility' | 'station', cells: CellKey[]): Facility {
    const n = this.doc.division;
    return initialFacility(n, Math.floor(at.x / n), Math.floor(at.y / n), tool, 'map', cells);
  }

  /**
   * 地域マップに名称範囲・施設・駅を作って選択する。
   * @param at 分割セル位置
   * @param tool 配置する種類
   * @returns 完了
   */
  private async placeOnRegion(at: Cell, tool: Tool): Promise<void> {
    const doc = this.doc;
    const area = this.regionPlacement(at);
    const cells = area instanceof FillArea ? area.cells() : area;
    if (!cells?.length) {
      return;
    }
    if (tool === 'name-place') {
      const label = await editNameRange(this.dialog, 'map', doc.palettes.map, cells, doc.division);
      if (!label) {
        return;
      }
      const before = editSnapshot(doc);
      doc.labels.push(label);
      this.selection = { kind: 'label', id: label.id };
      this.tool = 'select';
      this.commit(before);
    } else if (tool === 'station' || tool === 'facility') {
      const item = this.regionFacilityCandidate(at, tool, cells);
      const issue = createPlacementCheck(doc, item)(item);
      if (issue) {
        throw new Error(issue);
      }
      if (!(await nameFacilityPlacement(this.dialog, item))) {
        return;
      }
      const before = editSnapshot(doc);
      doc.facilities.push(item);
      this.selection = { kind: 'facility', id: item.id };
      this.tool = 'select';
      this.commit(before);
    }
  }

  /**
   * ポインターの位置に新規作成の候補を描く。
   * @param ctx 描画先
   * @param ox 横原点
   * @param oy 縦原点
   * @returns なし
   */
  private drawPlacementGuide(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
    if (!this.placingNew() || !this.placementPointer || this.pan) {
      return;
    }
    const at = this.placementPoint(this.placementPointer);
    if (!at) {
      return;
    }
    const plan = this.floorplan.plan();
    const view = plan ?? this.doc;
    let guide: PlacementGuide | FillArea | undefined;
    if (plan) {
      guide = this.floorplan.placementGuide(at, this.placementShift);
    } else {
      const area = this.regionPlacement(at);
      if (!area) {
        return;
      }
      // 空白範囲は図面内で、施設・駅と線路への接触を除いてある。坑口等の検査が必要な場合だけ仮配置も作る。
      if (area instanceof FillArea && (this.tool === 'name-place' || !this.doc.tunnels?.length)) {
        guide = area;
      } else {
        const cells = area instanceof FillArea ? area.cells() : area;
        if (this.tool === 'name-place') {
          guide = { origin: { x: 0, y: 0 }, cells };
        } else if (this.tool === 'facility' || this.tool === 'station') {
          const item = this.regionFacilityCandidate(at, this.tool, cells);
          const issue = createPlacementCheck(this.doc, item)(item);
          guide = area instanceof FillArea && !issue ? area : placedGuide(item, view, issue);
        }
      }
    }
    if (guide) {
      drawInitialPlacement(
        ctx,
        guide,
        this.scale() / view.division,
        ox,
        oy,
        this.canvas.clientWidth,
        this.canvas.clientHeight,
      );
    }
  }

  /**
   * 施設を指定セルへドロップする。
   * @param event ドロップ
   * @returns なし
   */
  private drop(event: DragEvent): void {
    if (this.lineBrush.editingShape) {
      event.preventDefault();
      return;
    }
    if (this.floorplan.buildingReview) {
      event.preventDefault();
      return;
    }
    event.preventDefault();
    if (!this.created) {
      return;
    }
    if (this.floorplan.plan()) {
      this.resetInspection();
      void this.floorplan.drop(event).catch(this.saveError.bind(this));
      return;
    }
    const data = event.dataTransfer?.getData('text/plain');
    if (data !== 'storymap:facility' && data !== 'storymap:station') {
      return;
    }
    if (this.trackEdit || excluded.has(data.slice('storymap:'.length))) {
      return;
    }
    const at = this.placementPoint(event);
    if (at) {
      this.resetInspection();
      this.tool = data === 'storymap:station' ? 'station' : 'facility';
      this.placementPointer = event;
      this.placementShift = event.shiftKey;
      this.render();
      void this.placeOnRegion(at, this.tool).catch(this.saveError.bind(this));
    }
  }
}
