import { ExtensionPanels, type MountPanel, type PanelId } from './extension-panels.ts';
import { WorkHistoryController } from './work-history.ts';
import { RailTools } from './rail-tools.ts';
import { drawFloorplanViewport } from '../modes/floorplan/viewport.ts';
import { ProjectFiles, decodeBinary, readProject } from './project-files.ts';
import { exportEditorPNG } from '../features/export/editor-png.ts';
import { EditorFeedback } from './editor-feedback.ts';
import { element } from '../utils/element.ts';
import { groupTools } from '../components/tool-groups.ts';
import { CommentList, reorderCommentList, type CommentListAction, type CommentListState } from '../features/comments/list.ts';
import { commentDialog } from '../features/comments/dialog.ts';
import { scenarioDialog } from '../features/comments/scenario-dialog.ts';
import { applyComment, commentPreviewElement, scenarioPath, trimScenarioItems, retainCommentOrder } from '../features/comments/editing.ts';
import { pruneUnusedScenarioItems, type WorkComment } from '../features/comments/model.ts';
import { createWorldDialog } from '../features/world/creation.ts';
import { showWorld } from '../modes/world/view.ts';
import type { WorkPackage } from '../features/persistence/work-package.ts';
import type { WorldEditor } from '../modes/world/editor.ts';
import { cleanTrackConnections, connectTracks, syncStationConnections, eraseTrackCell } from '../features/track/geometry.ts';
import { PackageValidation, type ValidationState } from '../features/persistence/package-validation.ts';
import { renderPlanValidation } from '../features/map/plan-validation.ts';
import { validateFixedDivision } from '../features/persistence/files.ts';
import type {PlanFixture} from '../features/floorplan/model.ts';
import type {PlanPillar} from '../features/floorplan/pillars.ts';
import { normalizeFurnitureNames } from '../features/placed-assets/name-history.ts';
import { objectPasteCandidate, objectPasteIssue, drawObjectPasteGuide, pillarPasteCandidate, pillarPasteIssue, drawPillarPasteGuide, drawFixturePasteGuide } from '../features/placed-assets/paste-preview.ts';
import { reviewEditedBuildings } from '../features/floorplan/buildings.ts';
import { allFloors, floorAt, floorNumber } from '../features/floorplan/floors.ts';
import { CANVAS_METRICS, cellPixels, fontGridSize, canvasToGrid, canvasBufferSize, entranceMetrics, directionMetrics, handleMetrics, handleHit } from '../features/canvas/metrics.ts';
import { objectOverlapsWall } from '../features/placed-assets/object-wall-snap.ts';
import { deleteMapLines, mapLinesOccupied } from '../features/map/line-edit.ts';
import { selectLine, lineRange, lineContainsCell, lineSelectionText, type LineSelection } from '../features/canvas/line-selection.ts';
import { convertNameRangeToFacility } from '../features/placed-assets/convert-name-range.ts';
import { isBrushReplay } from '../features/brush/replay.ts';
import { selectTerrain, type TerrainSelection } from '../features/brush/terrain-selection.ts';
import { RegionRoute } from '../features/map/route.ts';
import { drawRoute } from '../features/routing/render.ts';
import { formatShapeMeasurements } from '../features/canvas/area.ts';
import { stationLabelAt, stationLabelOverlaps } from '../features/placed-assets/station-label.ts';
import { subtitleField } from '../features/labels/subtitle.ts';
import { MIN_FONT_SIZE, DEFAULT_FONT_SIZE } from '../features/labels/defaults.ts';
import { editSnapshot, regionFacilitySnapshot } from '../features/history/edit-snapshot.ts';
import { shapeAt } from '../features/canvas/shape-index.ts';
import { importPaletteSet } from '../features/palette/file.ts';
import { savedPaletteReferences } from '../features/palette/saved-references.ts';
import { PaletteEditor } from '../features/palette/editor.ts';
import { FixturePresetEditor } from '../features/fixture-presets/editor.ts';
import type { PresetCollection } from '../features/fixture-presets/model.ts';
import { enclosedFill, fillBoundary, filledShape, blankFillBoundary } from '../features/brush/fill.ts';
import { renderPalette } from '../features/palette/panel.ts';
import { applyPalette, replacePalette, paletteColor, paletteField, syncPaletteColors, type ColoredItem } from '../features/palette/palette.ts';
import { BrushLineTool, type LineBrushContext } from '../features/brush/line-tool.ts';
import { applyNameRangeCells, editNameRange, editNameRangeFont, nameRangeCenter, transformNameRange, updateNameRangeCells } from '../features/labels/editor.ts';
import { drawNameAnchor, rectangularName } from '../features/labels/resize.ts';
import { invalidateFloorplanRendering } from '../features/floorplan/render-cache.ts';
import { writingField, selectedWriting } from '../features/labels/writing.ts';
import { canPlaceDirection, directionAt, directionCell, moveDirection, refreshDirectionWarnings, snapDirection } from '../features/directions/markers.ts';
import { shapeStroke } from '../features/brush/shape.ts';
import { newlyExceedsSiteLimit, SITE_LIMIT_MESSAGE } from '../features/floorplan/site-limits.ts';
import { renderSiteWarnings } from '../features/map/site-warnings.ts';
import { invalidateMapCell } from '../features/canvas/map-blocks.ts';
import { MAP_MAX_SIZE } from '../features/map/limits.ts';
import { landscape } from '../features/floorplan/environment.ts';
import { duplicatePlaced, duplicateInside } from '../features/placed-assets/duplicate.ts';
import { type PlanObject } from '../features/placed-assets/objects.ts';
import { validateLevels } from '../features/floorplan/levels.ts';
import { COMMANDS, EDGE_COMMANDS, type EditorCommand } from '../models/commands.ts';
import { decorateTools } from '../components/tool-icons.ts';
import { eraserControls, type EraseTarget } from '../components/eraser-controls.ts';
import { VIEW_MARGIN } from '../features/canvas/viewport.ts';
import { eraseEnvironment, isEnvironmentTool, paintEnvironment } from '../features/brush/environment.ts';
import { FloorplanEditor } from '../modes/floorplan/editor.ts';
import { RegionEditor, type RegionHost } from '../modes/region/editor.ts';
import { InputDialog } from '../components/dialog.ts';
import { PAINTS, type Cell, type CellKey, type Division, type Edge, type DirectionMarker, type Facility, type MapDocument, type NameRange, type Tool } from '../models/map.ts';
import { bounds, cell, center, columnName, key, point, position, rectangle } from '../utils/grid.ts';
import { selectionLabel } from '../components/selection-label.ts';
import { addEdge, addFacility, connectedPaint, createDocument, facilityCells, recenterFacility } from '../features/map/document.ts';
import type { PaletteReferenceChange } from '../features/palette/history-references.ts';
import type { HistoryDirection, WorkPosition } from '../features/history/work-history.ts';
import { History, restore } from '../features/history/history.ts';
import { invalidateMapRendering, reuseMapRendering } from '../features/canvas/render.ts';
import { PackageStore } from '../features/persistence/package-store.ts';
import type { PreparedRegion } from '../features/persistence/prepared-work.ts';
import { encodePackage, loadPackageFloorplan, packageFloorplanIds, packageMapDocument, unloadPackageFloorplan } from '../features/persistence/package-file.ts';
import { addEntrance, nearestEntrance } from '../features/placed-assets/entrances.ts';
import { paintStairs } from '../features/brush/stairs.ts';
import { eraseTrackPoint, placementError, stationsError, createPlacementCheck, type PlacementCheck } from '../features/brush/tracks.ts';
import { NORTH_DIRECTIONS } from '../features/map/orientation.ts';

type Selection = TerrainSelection | { kind: 'multiple'; ids: string[] } | { kind: 'facility' | 'label' | 'direction'; id: string } | LineSelection | { kind: 'all' } | null;
type Gesture = { placement?: PlacementCheck; mode: 'paint' | 'range' | 'stairs-range' | 'move' | 'resize' | 'label' | 'name-move' | 'name-resize' | 'shape' | 'entrance' | 'direction'; start: Cell; last: Cell; before: MapDocument; target?: string; entranceIndex?: number; initial?: Facility | NameRange; invalid?: string; fine: boolean; erase: boolean };

export class Editor {
  doc = createDocument();
  private readonly standaloneViewer = new URLSearchParams(window.location.search).get('view') === 'readonly';
  private readOnly = this.standaloneViewer;
  private pendingOpenReadOnly = this.standaloneViewer;
  private hasProjectFile = false;
  private created = false;
  private worldActive = false;
  private worldEditor: WorldEditor | null = null;
  private panels = new ExtensionPanels(this.togglePanel.bind(this));
  private commentList = new CommentList(this.commentListState.bind(this), this.commentListAction.bind(this));
  private commentTool = false;
  private selectedComment: string | null = null;
  private commentDrag: { before: MapDocument; id: string } | null = null;
  private preparedFloorplans?: { store: PackageStore; palette: string; region: PreparedRegion };
  private workRegion: { id: string; worldName: string } | null = null;
  private route = new RegionRoute();
  private feedback = new EditorFeedback(this.syncCommandState.bind(this));
  private files = new ProjectFiles({
    busy: this.fileOpenBusy.bind(this),
    loading: this.isLoading.bind(this),
    standaloneViewer: this.standaloneViewer,
    load: this.loadFile.bind(this),
    syncCommands: this.syncCommandState.bind(this),
    notify: this.message.bind(this),
  });
  private packageStore: PackageStore | null = null;
  private packageValidation = new Map<PackageStore, PackageValidation>();
  private readonly verifiedPackagePlans = new WeakMap<PackageStore, ReadonlySet<string>>();
  private packageIds = new Map<string, string>();
  private packageSources = new Map<string, PackageStore>();
  private modeBaseline: string | null = null;
  private modeBaselineDirty = false;
  private modeHadFloorplan = false;
  private switchingMode = false;
  private canvas = element<HTMLCanvasElement>('#map-canvas');
  private stage = element('#stage');
  private extent = element('#extent');
  private context = this.canvas.getContext('2d')!;
  private dialog = new InputDialog();
  private paletteEditor = new PaletteEditor();
  private fixturePresetEditor = new FixturePresetEditor();
  private history = new History();
  private floorplan = new FloorplanEditor({ document: this.document.bind(this), replace: this.replace.bind(this), commit: this.commit.bind(this), refresh: this.refreshFloorplan.bind(this), notify: this.message.bind(this), dialog: this.dialog, scale: this.scale.bind(this), fixturePresets: this.currentFixturePresets.bind(this), readOnly: this.isReadOnly.bind(this) });
  private region = new RegionEditor(this.createRegionHost());
  private lineBrush = new BrushLineTool(this.canvas, this.lineBrushContext.bind(this), this.lineBrushEligible.bind(this), this.render.bind(this));
  private copied: { item: Facility | PlanObject | PlanPillar | PlanFixture; horizontal?: boolean; division: Division; meters: number; mode: 'map' | 'plan' } | null = null;
  private measuring = false;
  private measurement: { start: Cell; end: Cell; dragging: boolean; view: string } | null = null;
  private dragCopy: { previous: Editor['copied']; x: number; y: number; shiftX: number; shiftY: number } | null = null;
  private pastePending = false;
  private pasteGuidePointer:{clientX:number;clientY:number}|null=null;
  private pastePreview:{item:PlanObject|PlanPillar|PlanFixture;issue:string|null}|null=null;
  private rails = this.createRailTools();
  private workHistory = this.createWorkHistory();
  private tool: Tool = 'select';
  private brushSize = 4;
  private selection: Selection = null;
  private nameCells = new Set<CellKey>();
  private editingLabel: string | null = null;
  private editingFacility: string | null = null;
  private gesture: Gesture | null = null;
  private zoom = 1;
  private renderFrame: number | null = null;
  private renderedViewport = '';
  private mapView: { zoom: number; left: number; top: number } | null = null;
  private eraseTargets = new Set<EraseTarget>(['terrain', 'road', 'street']);
  private pan: { x: number; y: number; left: number; top: number; moved: boolean } | null = null;
  private dirty = false;

  private reviewDisabledControls=new Map<HTMLButtonElement|HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement,boolean>();
  /** 確認モードで変更した操作部品の有効状態を戻す。@param なし @returns なし */
  private restoreReviewControls():void{for(const [control,disabled]of this.reviewDisabledControls)control.disabled=disabled;this.reviewDisabledControls.clear();}
  /** 確認に必要な閲覧操作だけを残して編集部品を無効にする。@param なし @returns なし */
  private lockReviewControls():void{
    const reviewing=!!this.floorplan.buildingReview,palette=element('#plan-tools');palette.inert=reviewing;palette.classList.toggle('building-review-locked',reviewing);if(reviewing)palette.setAttribute('aria-disabled','true');else palette.removeAttribute('aria-disabled');
    element('.inspector').classList.toggle('building-review-active',reviewing);element('#selection-info').previousElementSibling!.textContent=reviewing?'建物確認モード':'選択中';
    if(!reviewing)return;
    for(const control of document.querySelectorAll<HTMLButtonElement|HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>('button, #plan-tools input, #plan-tools select, #plan-tools textarea')){
      if(control.closest('dialog'))continue;const action=control.dataset.action;
      if(action&&(action.startsWith('plan-level-')||['plan-building-review-confirm','plan-building-review-cancel','zoom-in','zoom-out','zoom-fit'].includes(action)))continue;
      this.reviewDisabledControls.set(control,control.disabled);control.disabled=true;
    }
  }
  /** 画面のイベントと初期表示を用意する。@param なし @returns 編集画面 */
  constructor() {
    window.addEventListener('work-history', this.onWorkHistory.bind(this));
    window.addEventListener('work-comments-change', this.commentList.update.bind(this.commentList));
    element<HTMLDialogElement>('#loading-dialog').addEventListener('cancel', this.feedback.preventLoadingCancel);
    document.addEventListener('pen-brush-change', this.refreshPen.bind(this));
    document.addEventListener('focusin', this.syncCommandState.bind(this)); document.addEventListener('focusout', this.syncCommandState.bind(this));
    document.addEventListener('click', this.click.bind(this)); document.addEventListener('keydown', this.keyboard.bind(this));
    this.canvas.addEventListener('pointerdown', this.down.bind(this)); this.canvas.addEventListener('pointermove', this.move.bind(this));
    this.canvas.addEventListener('pointerleave', this.hideDirectionTooltip.bind(this));this.canvas.addEventListener('pointerleave',this.hidePasteGuide.bind(this));
    this.canvas.addEventListener('pointerup', this.up.bind(this)); this.canvas.addEventListener('pointercancel', this.cancelGesture.bind(this));
    this.stage.addEventListener('wheel', this.wheel.bind(this), { passive: false });
    element('#erase-targets').addEventListener('change', this.eraseChange.bind(this));
    document.body.classList.toggle('read-only',this.readOnly); document.body.classList.toggle('standalone-viewer',this.standaloneViewer);
    if(this.readOnly){document.body.style.setProperty('--viewer-ruler-size',`${CANVAS_METRICS.rulerPx}px`);document.title='StoryMapEditor — 閲覧専用';element('#empty-map h2').textContent='閲覧する作品を開く';element('#empty-map p').textContent='作品データを開いてください。';}
    for (const id of ['map-tools', 'plan-tools']) { const button = document.createElement('button'); button.type = 'button'; button.className = 'tool'; button.dataset.action = 'comment-tool'; button.textContent = 'コメント'; element(`#${id}`).append(button); }
    groupTools(element('#map-tools'), 'map'); groupTools(element('#plan-tools'), 'plan'); decorateTools(); this.floorplan.setupTools();
    window.addEventListener('render-cache-ready', this.requestRender.bind(this));
    this.canvas.addEventListener('contextmenu', this.contextMenu.bind(this)); this.stage.addEventListener('scroll', this.viewportChanged.bind(this));
    this.canvas.addEventListener('dragover', this.dragOver.bind(this)); this.canvas.addEventListener('drop', this.drop.bind(this));
    element('#facility-palette').addEventListener('dragstart', this.dragStart.bind(this));
    element('#station-palette').addEventListener('dragstart', this.dragStart.bind(this));
    element('#plan-furniture-palette').addEventListener('dragstart', this.dragStart.bind(this));
    element('#plan-landscape-palette').addEventListener('dragstart', this.dragStart.bind(this));
    element('#plan-station-palette').addEventListener('dragstart', this.dragStart.bind(this));
    element('#selection-actions').addEventListener('change', this.directionDisplayChange.bind(this));
    element('#brush-size').addEventListener('input', this.brushSizeChange.bind(this));
    element('#north').addEventListener('change', this.northChange.bind(this));
    element('#map-name').addEventListener('contextmenu', this.breadcrumbMenu.bind(this));
    element('#file').addEventListener('change', this.files.loadSelection.bind(this.files)); new ResizeObserver(this.viewportChanged.bind(this)).observe(this.stage);
    window.addEventListener('beforeunload', this.beforeUnload.bind(this));
    window.desktop?.onAction(this.menuAction.bind(this));
    element('#browser-edit').hidden = !!window.desktop;
    this.update();
    window.desktop?.onExternalOpen(this.files.openExternal.bind(this.files));
  }
  /** ファイル選択と競合する操作を検出する。@param なし @returns 操作中か */
  private fileOpenBusy(): boolean {
    return this.feedback.saving || !!this.worldEditor?.isSaving() || this.feedback.loading || this.switchingMode || !!this.floorplan.buildingReview;
  }
  /** 処理中のダイアログが表示されているか返す。@param なし @returns 処理中か */
  private isLoading(): boolean { return this.feedback.loading; }
  /** 色を適用できる選択対象を取得する。@param なし @returns 名称範囲・家具・施設、未選択ならundefined */
  private paletteTarget(): ColoredItem | undefined {
    const objects = this.paletteTargets(); if (objects.length > 1) { const id = objects[0].paletteId; for (const item of objects) if (item.paletteId !== id) return {}; return { paletteId: id }; }
    const object = objects[0];
    return object && ('origin' in object || 'fontSize' in object && !('start' in object)) ? object as ColoredItem : undefined;
  }
  /** 一括編集できる選択対象を列挙する。@param なし @returns 名称範囲・家具・施設 */
  private paletteTargets(): (Facility | NameRange | PlanObject)[] {
    if (this.floorplan.plan()) return this.floorplan.selectedObjects();
    if (this.selection?.kind === 'multiple') { const ids = new Set(this.selection.ids), items: (Facility | NameRange)[] = []; for (const item of [...this.doc.facilities, ...this.doc.labels]) if (ids.has(item.id)) items.push(item); return items; }
    const item = this.selected(); return item ? [item] : [];
  }
  /** 選択対象の文字サイズをまとめて変更する。@param なし @returns 操作完了 */
  private async bulkFont(): Promise<void> {
    const items = this.paletteTargets(); if (items.length < 2) return;
    const minimum=this.floorplan.plan()?MIN_FONT_SIZE.floorplan:MIN_FONT_SIZE.map;
    const values = await this.dialog.open('文字サイズを統一', [{ id: 'size', label: `フォントサイズ（${minimum}〜72）`, value: String(items[0].fontSize), type: 'number', min: minimum, max: 72 }]); if (!values) return;
    const size = Number(values.size); if (!Number.isInteger(size) || size < minimum || size > 72) throw new Error(`文字サイズは${minimum}〜72の整数で設定してください。`);
    const before = structuredClone(this.doc); for (const item of items) item.fontSize = size; this.commit(before);
  }
  private async selectPaletteColor(): Promise<void> {
    const scope = this.floorplan.plan() ? 'floorplan' : 'map', targets = this.paletteTargets(); if (!targets.length) return;
    const values = await this.dialog.open('パレットから色を選択', [paletteField(this.doc, scope, this.paletteTarget()?.paletteId)]); if (!values) return;
    const before = structuredClone(this.doc); for (const target of targets) applyPalette(this.doc, scope, target, values.paletteId); this.commit(before);
  }
  /** 編集メニューや履歴から同じパレット一覧を開く。@param なし @returns 操作完了 */
  private editColorPalette(): Promise<void> { return this.panels.open('palette', this.editPalettePanel.bind(this)); }

  /** 現在のモードのパレット編集を処理する。@param mount 埋め込み先 @param restoring 遷移先で表示を継続するか @returns 編集完了 */
  private async editPalettePanel(mount: MountPanel, restoring = false): Promise<void> {
    if (!restoring && !this.readOnly && this.workRegion && this.worldEditor?.validatingRegions()) {
      this.message('地域・間取りを検証中のため、共有パレットは検証が終わってから編集してください。', true);
      return;
    }
    const scope = this.floorplan.plan() ? 'floorplan' : 'map';
    const world = this.workRegion && this.worldEditor ? { entries: this.worldEditor.worldPalette(), sharedUsages: this.sharedPaletteUsages.bind(this) } : undefined;
    const result = await this.paletteEditor.open(this.doc.palettes, scope, this.workRegion ? 40 : 20, world, this.readOnly, mount); if (!result) return;
    const removed = !!this.workRegion && (['map', 'floorplan'] as const).some(/** 削除色を調べる。@param kind パレット区分 @returns 削除があるか */ kind => this.doc.palettes[kind].some(/** 元の色を調べる。@param color 元の色 @returns 削除されたか */ color => !result.palettes[kind].some(/** IDを比較する。@param item 新しい色 @returns 一致するか */ item => item.id === color.id)));
    if (removed && !this.worldEditor?.usesDrafts()) {
      if (!await this.dialog.open('色の削除を保存', [], '作品全体を保存し、現在のUndo／Redo履歴を消去します。保存後は色の削除を取り消せません。', undefined, '保存する')) return;
      const before = this.doc, candidate = structuredClone(this.doc), wasDirty = this.dirty;
      if (result.imported) importPaletteSet(candidate, result.palettes, 40); else replacePalette(candidate, scope, result.palettes[scope], 40);
      this.doc = candidate;
      let saved = false;
      try { saved = await this.save(); }
      finally { if (!saved) { this.doc = before; this.dirty = wasDirty; this.update(); } }
      if (saved) { this.history.clear(); this.update(); }
      return;
    }
    const before = structuredClone(this.doc);
    let paletteReferences: PaletteReferenceChange[] | undefined;
    if (removed && this.workRegion && this.worldEditor) {
      const indicator = this.feedback.beginLoading('色の使用箇所を確認しています');
      try {
        paletteReferences = await this.worldEditor.paletteRemovalReferences(this.workRegion.id, before, this.packageSources, result.palettes);
      } finally { this.feedback.finishLoading(indicator); }
    }
    if (result.imported) importPaletteSet(this.doc, result.palettes, this.workRegion ? 40 : 20);
    else replacePalette(this.doc, scope, result.palettes[scope], this.workRegion ? 40 : 20);
    this.commit(before, false, paletteReferences);
  }
  /** 作品全体の指定色の使用箇所を取得する。@param scope パレット区分 @param id 色ID @returns 地域・施設と要素の名称 */
  private async sharedPaletteUsages(scope: 'map' | 'floorplan', id: string): Promise<string[]> {
    if (!this.workRegion || !this.worldEditor) return [];
    const names = await this.worldEditor.sharedPaletteUsages(scope, id, this.workRegion.id);
    if (scope === 'map') {
      for (const item of [...this.doc.facilities, ...this.doc.labels]) if (item.paletteId === id) names.push(`${this.doc.name}：${item.name}`);
    } else {
      for (const facility of this.doc.facilities) {
        const status = this.planValidation(facility); if (status && status.status !== 'ready') throw new Error('間取りの検証完了後に色を削除してください。');
        let plan: unknown = facility.floorplan;
        if (!plan && facility.floorplanId) { const source = this.packageSources.get(facility.floorplanId); if (!source) throw new Error('間取りの保存元がありません。'); plan = (await source.floorplan(facility.floorplanId, facility.id) as { floorplan: unknown }).floorplan; }
        if (plan) for (const item of savedPaletteReferences(plan, true)) if (item.paletteId === id) names.push(`${this.doc.name} ＞ ${facility.name}：${item.name}`);
      }
    }
    return names;
  }
  /** 選択ブラシの閉塞範囲を一操作で塗る。@param at 内側のセル @param preset ペンから渡す確定セル集合 @returns なし */
  private fillBrush(at: Cell, preset?: CellKey[]): void {
    if (this.floorplan.plan()) { this.floorplan.fillBrush(at, preset); return; }
    try {
      const object = this.editingFacility ? this.selected() as Facility : undefined;
      if (this.tool === 'name-brush' && this.editingLabel && !this.nameCells.size) for (const label of this.doc.labels) if (label.id === this.editingLabel) this.nameCells = new Set(label.cells);
      const source = object ? new Set(facilityCells(object, this.doc.division)) : this.tool === 'name-brush' ? new Set(this.nameCells) : undefined;
      let boundary = fillBoundary(this.tool, this.doc, source);
      if (!preset && !object && (this.tool === 'name-brush' || isEnvironmentTool(this.tool)) && !this.doc.paint[key(at.x, at.y)] && !this.doc.tracks[key(at.x, at.y)]) {
        const occupied = new Set(source);
        for (const facility of this.doc.facilities) for (const value of facilityCells(facility, this.doc.division)) occupied.add(value);
        for (const label of this.doc.labels) for (const value of label.cells) occupied.add(value);
        boundary = blankFillBoundary(this.doc, occupied);
      }
      const cells = preset ?? enclosedFill(at, this.doc.cols * this.doc.division, this.doc.rows * this.doc.division, boundary);
      if (!cells) { this.message('ブラシや施設・名称範囲で閉じた範囲の内側をクリックしてください。', true); return; } if (!cells.length) return;
      const before = structuredClone(this.doc);
      if (object) {
        const candidate = { ...object, cells: filledShape(object.cells, position(object.origin, this.doc.division), cells) }, issue = placementError(this.doc, candidate); if (issue) throw new Error(issue);
        object.cells = candidate.cells; recenterFacility(object, this.doc.division);
      } else if (this.tool === 'name-brush') { updateNameRangeCells(this.nameCells, cells, false); if (this.editingLabel) this.finishNameEdit(); }
      else if (isEnvironmentTool(this.tool)) for (const value of cells) paintEnvironment(this.doc, value, this.tool);
      if (JSON.stringify(before) !== JSON.stringify(this.doc)) this.commit(before); else this.update();
    } catch (error) { this.message((error as Error).message, true); }
  }
  /** ペン操作の右ペインとプレビューを更新する。@param なし @returns なし */
  private refreshPen(): void { if (!this.worldActive) this.update(); }
  /** ペンの確定セルを現在のブラシへまとめて反映する。@param cells 塗り範囲 @returns なし */
  private applyPen(cells: CellKey[]): void { this.fillBrush({x:0,y:0}, cells); }
  /** ブラシ系のパレットボタンか判定する。@param button ボタン @returns 長押しの対象か */
  private lineBrushEligible(button: HTMLButtonElement): boolean {
    const tool = button.dataset.planTool ?? button.dataset.tool;
    return !!tool && (isEnvironmentTool(tool) || ['stairs-erase', 'name-brush', 'site', 'site-erase', 'dig', 'fill', 'walkable'].includes(tool) || tool.startsWith('floor-') || tool === 'select' && !!(this.editingFacility || this.floorplan.editingObject || this.floorplan.editingStation));
  }
  /** 直線ブラシの対象とキャンバス表示情報を返す。@param なし @returns ブラシ情報、対象外ならnull */
  private lineBrushContext(): LineBrushContext | null {
    if (this.worldActive || !this.created || this.readOnly || this.measuring || this.commentTool || this.pastePending || !!this.floorplan.buildingReview || document.querySelector('dialog[open]:not(.embedded-panel)')) return null;
    const plan = this.floorplan.plan(), view = plan ?? this.doc, tool = plan ? this.floorplan.tool : this.tool;
    const shape = plan ? this.floorplan.editingObject ?? this.floorplan.editingStation ?? (this.floorplan.editingFloor ? 'floor' : null) : this.editingFacility;
    if (!(shape || isEnvironmentTool(tool) || ['stairs-erase', 'name-brush', 'site', 'site-erase', 'dig', 'fill', 'walkable'].includes(tool) || tool.startsWith('floor-'))) return null;
    const aligned = tool === 'stairs' || tool === 'stairs-erase';
    return { key: `${plan ? plan.id : 'map'}:${shape ? `shape:${shape}` : tool}`, size: aligned ? view.division : plan ? this.floorplan.brushSize : this.brushSize, cols: view.cols * view.division, rows: view.rows * view.division, step: this.scale() / view.division, ox: CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.stage.scrollLeft, oy: CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.stage.scrollTop, color: tool === 'erase' || tool.endsWith('-erase') || tool === 'fill' ? '#cf4e4e' : PAINTS[tool as keyof typeof PAINTS]?.color ?? '#479663', aligned, apply: shape || Object.hasOwn(PAINTS, tool) || ['track', 'track-double', 'site', 'walkable', 'name-brush'].includes(tool) || tool.startsWith('floor-') && tool !== 'floor-erase' ? this.applyPen.bind(this) : undefined, fill: shape || Object.hasOwn(PAINTS, tool) || ['track', 'track-double', 'site', 'walkable', 'name-brush'].includes(tool) || tool.startsWith('floor-') && tool !== 'floor-erase' ? this.fillBrush.bind(this) : undefined };
  }
  /** メニューとキー操作を共通の編集処理へ渡す。@param action 操作名 @returns なし */
  private menuAction(action: EditorCommand): void {
    if (this.workHistory.applyingWorkHistory || this.feedback.saving) return;
    const focused = document.activeElement;
    if ((action === 'copy' || action === 'paste') && this.textFocused()) { document.execCommand(action); return; }
    if (action === 'select-all' && this.textFocused()) { document.execCommand('selectAll'); return; }
    if ((action === 'undo' || action === 'redo') && (focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement)) { document.execCommand(action); return; }
    if (action === 'open' || action === 'open-readonly') { if (document.querySelector('dialog[open]:not(.embedded-panel)')) return; if (window.desktop) void this.files.openNative(action).catch(this.saveError.bind(this)); else void this.runCommand(action).catch(this.saveError.bind(this)); return; }
    if (this.worldActive && action !== 'reload') { void this.worldEditor?.command(action); return; }
    if (!document.querySelector('dialog[open]:not(.embedded-panel)')) void this.runCommand(action).catch(this.saveError.bind(this));
  }
  /** ワールドの履歴操作を作品の編集順へ接続する。@param event 操作方向の通知 @returns なし */
  private onWorkHistory(event: Event): void {
    void this.workHistory.replayWorkHistory((event as CustomEvent<HistoryDirection>).detail).catch(this.saveError.bind(this));
  }

  /** 現在の編集位置に関係なく履歴操作が可能か調べる。@param direction 操作方向 @returns 操作できるならtrue */
  private canReplay(direction: HistoryDirection): boolean {
    const history = this.worldEditor?.workHistory;
    return history ? !!history.peek(direction) : direction === 'undo' ? this.history.canUndo() : this.history.canRedo();
  }

  /** 現在の地域と間取りの位置を履歴用に得る。@param id 地域ID @param palette パレットが変わったか @returns 編集位置 */
  private regionHistoryPosition(id: string, palette: boolean): WorkPosition {
    const facility = this.floorplan.facility();
    return { kind: 'region', regionId: id, ...(palette ? { palette: true } : {}), ...(facility ? { floor: { facilityId: facility.id, level: this.floorplan.activeLevel } } : {}) };
  }

  /** 作品履歴の適用に必要な編集画面の状態を接続する。@param なし @returns 作品履歴の操作 */
  private createWorkHistory(): WorkHistoryController {
    const editor = this;
    return new WorkHistoryController({
      floorplan: this.floorplan, stage: this.stage, feedback: this.feedback,
      /** 表示中のワールドを返す。@param なし @returns ワールド編集 */
      get worldEditor() { return editor.worldEditor; },
      /** ワールド表示中か返す。@param なし @returns ワールド表示中ならtrue */
      get worldActive() { return editor.worldActive; },
      /** 編集中の地域を返す。@param なし @returns 地域 */
      get workRegion() { return editor.workRegion; },
      /** 遷移中か返す。@param なし @returns 遷移中ならtrue */
      get switchingMode() { return editor.switchingMode; },
      /** 未保存の変更があるか返す。@param なし @returns 未保存ならtrue */
      get dirty() { return editor.dirty; },
      /** 履歴適用後の編集状態を設定する。@param dirty 未保存か @returns なし */
      set dirty(dirty) { editor.dirty = dirty; },
      /** 編集モデルを返す。@param なし @returns 地域モデル */
      get doc() { return editor.doc; },
      /** 履歴から復元したモデルを設定する。@param doc 地域モデル @returns なし */
      set doc(doc) { editor.doc = doc; },
      /** 間取りの保存元を返す。@param なし @returns 保存元の対応表 */
      get packageSources() { return editor.packageSources; },
      /** 現在の倍率を返す。@param なし @returns 倍率 */
      get zoom() { return editor.zoom; },
      /** 遷移前の倍率を復元する。@param zoom 倍率 @returns なし */
      set zoom(zoom) { editor.zoom = zoom; },
      /** 地域の表示位置を返す。@param なし @returns 地域の表示位置 */
      get mapView() { return editor.mapView; },
      /** 地域の表示位置を保持する。@param view 地域の表示位置 @returns なし */
      set mapView(view) { editor.mapView = view; },
      cancelGesture: this.cancelGesture.bind(this), stageCurrentRegion: this.stageCurrentRegion.bind(this),
      refreshPackageValidation: this.refreshPackageValidation.bind(this), returnToWorld: this.returnToWorld.bind(this),
      update: this.update.bind(this), syncCommandState: this.syncCommandState.bind(this),
      saveError: this.saveError.bind(this), editColorPalette: this.editColorPalette.bind(this), refreshPanel: this.refreshPanel.bind(this),
      /** 履歴適用前の選択と範囲編集を解除する。@param なし @returns なし */
      clearEditingSelection() {
        editor.selection = null; editor.editingLabel = null; editor.editingFacility = null; editor.nameCells.clear();
        editor.floorplan.selection = null; editor.floorplan.nameCells.clear();
      },
      /** 間取りがなくなった施設を選択する。@param id 施設ID @returns なし */
      selectFacility(id) { editor.selection = { kind: 'facility', id }; },
      /** 間取りに入った時点の比較を破棄する。@param なし @returns なし */
      clearFloorplanBaseline() { editor.modeBaseline = null; },
    });
  }

  /** 文字編集のフォーカスか判定する。@param なし @returns 文字の選択・編集を優先するか */
  private textFocused(): boolean {
    const focused = document.activeElement;
    return focused instanceof HTMLTextAreaElement || focused instanceof HTMLElement && focused.isContentEditable || focused instanceof HTMLInputElement && !['range', 'checkbox', 'radio', 'file', 'button', 'submit', 'reset', 'color'].includes(focused.type);
  }
  /** 履歴と入力欄のフォーカスに合わせてMacメニューを更新する。@param なし @returns なし */
  private syncCommandState(): void {
    if (this.worldActive) { this.worldEditor?.syncCommands(); return; }
    const text = this.textFocused(), reviewing=!!this.floorplan.buildingReview, focused=document.activeElement;
    const cut = text && (!(focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement) || !focused.readOnly && !focused.disabled);
    const reload = element<HTMLButtonElement>('.header-actions [data-action=reload]'); reload.hidden = !this.readOnly; reload.disabled = !this.readOnly || !this.created || !this.hasProjectFile || this.feedback.loading || this.feedback.saving || this.switchingMode || this.files.choosing;
    document.title = `${this.created ? this.doc.name : 'マップ未作成'}${this.readOnly ? '（閲覧）' : ''} — StoryMapEditor`;
    window.desktop?.setCommandState({ created: this.created&&!reviewing, undo: !reviewing&&(text || this.created && this.canReplay('undo')), redo: !reviewing&&(text || this.created && this.canReplay('redo')), rename: !reviewing&&this.created && !this.floorplan.plan(), selectAll: !reviewing&&(this.created || text), copy: !reviewing&&(text || !!this.copyTarget()), paste: !reviewing&&(text || this.canPaste()), textEditing: !reviewing&&text, cut:!reviewing&&cut, adjacentWalls:this.floorplan.showAdjacentWalls,floorplanActive:!!this.floorplan.plan(),buildingNames:this.floorplan.showBuildingNames,buildingReview:reviewing, mapName:this.created ? this.doc.name : null, busy:this.feedback.loading||this.feedback.saving||this.switchingMode||this.files.choosing });
  }
  /** ファイル・編集の操作を一箇所で実行する。@param action 操作名 @returns 完了 */
  private async runCommand(action: EditorCommand): Promise<void> {
    if(this.readOnly && !['new','open','open-readonly','close-work','reload','adjacent-walls','building-names','palette'].includes(action))return;
    if(this.standaloneViewer && ['new','open-readonly'].includes(action))return;
    if(this.floorplan.buildingReview){this.syncCommandState();return;}
    if (this.tool === 'route' && ['undo','redo','paste','new','open'].includes(action)) this.endRoute();
    if (this.feedback.saving || this.feedback.loading || this.switchingMode) return;
    if (document.querySelector('dialog[open]:not(.embedded-panel)')) return;
    if(action==='adjacent-walls'){if(this.floorplan.plan()){this.floorplan.showAdjacentWalls=!this.floorplan.showAdjacentWalls;this.update();}return;}
    if(action==='building-names'){this.floorplan.showBuildingNames=!this.floorplan.showBuildingNames;this.update();return;}
    if (action === 'new') { await this.newMap(); return; }
    if (action === 'close-work') { await this.closeWork(); return; }
    if (action === 'open' || action === 'open-readonly') { if (window.desktop) { await this.files.openNative(action); return; } this.pendingOpenReadOnly = this.standaloneViewer || action === 'open-readonly'; element<HTMLInputElement>('#file').value = ''; element('#file').click(); return; }
    if (action === 'reload') { await this.reloadMap(); return; }
    if (!this.created) return;
    if (action === 'palette') { await this.editColorPalette(); return; }
    if ((action === 'undo' || action === 'redo') && this.panels.blocksModelReplacement()) return;
    if (action === 'copy') { await this.copyPlaced(); return; }
    if (action === 'paste') { if (!this.canPaste()) return; this.measuring = false; this.measurement = null; this.cancelGesture(); this.pastePending = true; this.canvas.focus(); this.message('貼り付け先をクリックしてください。Escapeで取消。'); this.syncCommandState();this.requestRender(); return; }
    if (action === 'select-all') {
      this.cancelGesture(); window.getSelection()?.removeAllRanges(); this.canvas.focus(); this.editingFacility = null; this.nameCells.clear(); this.selection = null;
      if (this.floorplan.plan()) { this.floorplan.nameCells.clear(); this.floorplan.tool = 'select'; this.floorplan.editingStation = null; this.floorplan.editingObject = null; this.floorplan.selection = { kind: 'all' }; }
      else { this.tool = 'select'; this.selection = { kind: 'all' }; }
      this.update(); return;
    }
    if (action === 'add-left' || action === 'add-right' || action === 'add-top' || action === 'add-bottom') {
      const edge = action.slice(4) as Edge;
      if (this.floorplan.plan()) await this.floorplan.add(edge); else await this.add(edge); return;
    }
    if (action === 'save' || action === 'save-as') await this.save(action);
    if (action === 'export') await exportEditorPNG(this.document.bind(this), this.floorplan, this.dialog, this.message.bind(this));
    if ((action === 'undo' || action === 'redo') && this.worldEditor?.workHistory) { await this.workHistory.replayWorkHistory(action); return; }
    if ((action === 'undo' && this.canReplay('undo')) || (action === 'redo' && this.canReplay('redo'))) {
      this.cancelGesture(); this.floorplan.nameCells.clear(); this.floorplan.selection = null; const before = this.doc; this.doc = action === 'undo' ? this.history.undo(this.doc) : this.history.redo(this.doc); retainCommentOrder(before.workComments?.data, this.doc.workComments?.data); reuseMapRendering(before,this.doc); this.editingLabel = null; this.selection = null; this.editingFacility = null; this.nameCells.clear(); this.dirty = true; this.update(); if (newlyExceedsSiteLimit(before, this.doc)) this.message(SITE_LIMIT_MESSAGE, true);
    }
    if (action === 'undo' || action === 'redo') await this.refreshPanel();
    if (action === 'rename' && !this.floorplan.plan()) {
      const values = await this.dialog.open('マップ名', [{ id: 'name', label: '名前', value: this.doc.name }]);
      if (values) { const before = editSnapshot(this.doc); this.doc.name = values.name; this.commit(before); }
    }
  }
  /** 選択した家具・景観・施設・駅・柱をコピー対象として取得する。@param なし @returns 対象 */
  private copyTarget(): Facility | PlanObject | PlanPillar | PlanFixture | undefined {
    const plan = this.floorplan.plan(), selected = this.floorplan.selection;
    if (plan) { if(selected?.kind==='fixture')for(const item of plan.fixtures)if(item.id===selected.id)return item; if(selected?.kind==='pillar')for(const item of plan.pillars??[])if(item.id===selected.id)return item; if (selected?.kind === 'object') for (const item of plan.objects) { if (item.id === selected.id) return item; } if (selected?.kind === 'station') for (const item of plan.stations) { if (item.id === selected.id) return item; } return undefined; }
    if (this.selection?.kind === 'facility') for (const item of this.doc.facilities) if (item.id === this.selection.id) return item; return undefined;
  }
  /** 対象を独立したクリップボードへ保存し、施設の間取りも必要時に取得する。@param なし @returns 完了 */
  private async copyPlaced(): Promise<void> {
    this.cancelGesture(); const item = this.copyTarget(); if (!item) return;
    const plan = this.floorplan.plan(), copy = structuredClone(item);
    if ('floorplanId' in copy && copy.floorplanId && !copy.floorplan && this.packageStore) {
      if (!this.canOpenPackagePlan(copy)) return;
      const indicator = this.feedback.beginLoading('間取りをコピーする準備をしています');
      try { await this.feedback.loadingPaint(); copy.floorplan = await loadPackageFloorplan(this.doc, copy, this.packageSource(copy), true); }
      finally { this.feedback.finishLoading(indicator); }
    }
    const parent = plan && 'parentId' in copy ? plan.walls.find(/** 親壁を探す。@param wall 壁 @returns 親か */ wall => wall.id === copy.parentId) : undefined;
    this.copied = { item: copy, horizontal: parent ? position(parent.start, plan!.division).y === position(parent.end, plan!.division).y : undefined, division: plan?.division ?? this.doc.division, meters: plan ? 1 : this.doc.cellMeters, mode: plan ? 'plan' : 'map' };
    this.message(`「${'name'in item?item.name:'parentId'in item?(item.kind==='window'?'窓':'戸'):'柱'}」をコピーしました。ペーストで配置先を指定できます。`); this.syncCommandState();
  }
  /** 現在のモードと縮尺でコピー内容を貼り付けられるか調べる。@param なし @returns 貼付可能か */
  private canPaste(): boolean { const plan = this.floorplan.plan(); return this.created && !!this.copied && this.copied.mode === (plan ? 'plan' : 'map') && this.copied.meters === (plan ? 1 : this.doc.cellMeters); }
  /** カーソル位置と同じ候補を作り配置可否を保持する。@param event 最新のポインタ、省略時は保持位置 @returns なし */
  private updatePastePreview(event?:MouseEvent):void{
    if(event)this.pasteGuidePointer={clientX:event.clientX,clientY:event.clientY};this.pastePreview=null;
    const pointer=this.pasteGuidePointer,plan=this.floorplan.plan(),source=this.copied;
    if(!this.pastePending||!pointer||!plan||!source||!('color'in source.item||'width'in source.item||'parentId'in source.item)||!this.canPaste())return;
    const rect=this.canvas.getBoundingClientRect(),x=pointer.clientX-rect.left,y=pointer.clientY-rect.top;if(x<CANVAS_METRICS.rulerPx||y<CANVAS_METRICS.rulerPx||x>=rect.width||y>=rect.height)return;
    const step=this.scale()/plan.division,at={x:(x+this.stage.scrollLeft-VIEW_MARGIN-CANVAS_METRICS.rulerPx)/step,y:(y+this.stage.scrollTop-VIEW_MARGIN-CANVAS_METRICS.rulerPx)/step};
    try{const root=this.floorplan.facility()!.floorplan!;if('parentId'in source.item){this.pastePreview=this.floorplan.fixturePaste(source.item,source.horizontal!,at);}else if('width'in source.item){const item=pillarPasteCandidate(source.item,source.division,plan,at);this.pastePreview={item,issue:pillarPasteIssue(root,plan,item)};}else if('color'in source.item){const item=objectPasteCandidate(source.item,source.division,plan,at);this.pastePreview={item,issue:objectPasteIssue(root,plan,item)};}}catch(error){this.message((error as Error).message,true);}
  }
  /** キャンバスから離れたガイドを消す。@param なし @returns なし */
  private hidePasteGuide():void{this.pasteGuidePointer=null;this.pastePreview=null;element('#paste-guide-status').hidden=true;if(this.pastePending)this.requestRender();}
  /** ガイドと配置可否の案内を描く。@param ctx 描画先 @returns なし */
  private drawPasteGuide(ctx:CanvasRenderingContext2D):void{
    this.updatePastePreview();const preview=this.pastePreview,plan=this.floorplan.plan(),status=element('#paste-guide-status');
    status.hidden=!preview;if(!preview||!plan){if(plan && this.pastePending && this.pasteGuidePointer && this.copied && 'parentId' in this.copied.item){status.hidden=false;status.classList.add('invalid');status.dataset.valid='false';status.textContent='同じ向きの設置可能な壁を選んでください。';}return;}
    if('parentId'in preview.item){const fixture=preview.item,wall=plan.walls.find(/** 親壁を照合する。@param wall 壁 @returns 親か */ wall=>wall.id===fixture.parentId);if(wall)drawFixturePasteGuide(ctx,fixture,wall,plan.division,this.scale(),CANVAS_METRICS.rulerPx+VIEW_MARGIN-this.stage.scrollLeft,CANVAS_METRICS.rulerPx+VIEW_MARGIN-this.stage.scrollTop,!preview.issue);}else if('width'in preview.item)drawPillarPasteGuide(ctx,preview.item,plan.division,this.scale(),CANVAS_METRICS.rulerPx+VIEW_MARGIN-this.stage.scrollLeft,CANVAS_METRICS.rulerPx+VIEW_MARGIN-this.stage.scrollTop,!preview.issue);else drawObjectPasteGuide(ctx,preview.item,plan.division,this.scale(),CANVAS_METRICS.rulerPx+VIEW_MARGIN-this.stage.scrollLeft,CANVAS_METRICS.rulerPx+VIEW_MARGIN-this.stage.scrollTop,!preview.issue);
    const message=preview.issue?`${/重な|塞|柱|出口/.test(preview.issue)?'障害物があります。':'ここには配置できません。'}${preview.issue}`:`${'width'in preview.item?'半分割セル':'分割セル'}単位で配置 · クリックで確定 · Escapeでキャンセル`;
    if(status.textContent!==message)status.textContent=message;status.classList.toggle('invalid',!!preview.issue);status.dataset.valid=String(!preview.issue);if('origin'in preview.item){const origin=position(preview.item.origin,plan.division);status.dataset.origin=`${origin.x},${origin.y}`;}
  }
  /** 表示中の候補を同じ位置のまま確定する。@param event 配置クリック @returns なし */
  private pasteObjectPreview(event:PointerEvent):void{
    this.updatePastePreview(event);const preview=this.pastePreview,plan=this.floorplan.plan();if(!preview||!plan)return;
    if(preview.issue){this.message(`${/重な|塞|柱|出口/.test(preview.issue)?'障害物があります。':''}${preview.issue} 別の貼り付け先をクリックするか、Escapeで取り消してください。`,true);this.requestRender();return;}
    const before=structuredClone(this.doc),item=structuredClone(preview.item);
    try{if('parentId'in item){plan.fixtures.push(item);this.floorplan.selection={kind:'fixture',id:item.id};}else if('width'in item){plan.pillars??=[];plan.pillars.push(item);this.floorplan.selection={kind:'pillar',id:item.id};}else{plan.objects.push(item);if(!this.doc.objectNames[item.kind].includes(item.name))this.doc.objectNames[item.kind].push(item.name);this.floorplan.selection={kind:'object',id:item.id};}validateLevels(this.floorplan.facility()!.floorplan!);this.floorplan.tool='select';this.pastePending=false;this.pastePreview=null;this.canvas.focus();this.commit(before);this.message(`「${'name'in item?item.name:'parentId'in item?(item.kind==='window'?'窓':'戸'):'柱'}」を複製しました。`);}catch(error){this.doc=before;this.update();this.message((error as Error).message,true);}
  }
  /** クリックした原点へコピーを配置し、制約と履歴を確定する。@param event 配置クリック @returns なし */
  private pastePlaced(event: PointerEvent): void {
    if (!this.canPaste() || !this.copied) { this.pastePending = false; return; }
    if(this.floorplan.plan()&&('color'in this.copied.item||'width'in this.copied.item||'parentId'in this.copied.item)){this.pasteObjectPreview(event);return;}
    if ('parentId' in this.copied.item) return;
    if('width'in this.copied.item)return;
    const plan = this.floorplan.plan(), view = plan ?? this.doc, rect = this.canvas.getBoundingClientRect(), step = this.scale() / view.division;
    if (event.clientX - rect.left < CANVAS_METRICS.rulerPx || event.clientY - rect.top < CANVAS_METRICS.rulerPx) return;
    const at = { x: Math.floor((event.clientX - rect.left + this.stage.scrollLeft - VIEW_MARGIN - CANVAS_METRICS.rulerPx) / step), y: Math.floor((event.clientY - rect.top + this.stage.scrollTop - VIEW_MARGIN - CANVAS_METRICS.rulerPx) / step) }, snap = event.shiftKey ? 1 : view.division, origin = { x: Math.floor(at.x / snap) * snap, y: Math.floor(at.y / snap) * snap };
    const before = structuredClone(this.doc);
    try {
      const item = duplicatePlaced(this.copied.item, this.copied.division, view.division, origin);
      if (!duplicateInside(item, view)) throw new Error('描画領域内に貼り付けてください。');
      if (plan) {
        if('color'in item)throw new Error('家具・景観は配置ガイドから貼り付けてください。');
        const issue = placementError(landscape(plan), item); if (issue) throw new Error(issue); plan.stations.push(item); this.floorplan.selection = { kind: 'station', id: item.id };
        validateLevels(this.floorplan.facility()!.floorplan!); this.floorplan.tool = 'select';
      } else {
        if ('color' in item) throw new Error('家具・景観は間取りへ貼り付けてください。');
        const occupied = new Set(facilityCells(item, this.doc.division)); for (const other of this.doc.facilities) for (const at of facilityCells(other, this.doc.division)) if (occupied.has(at)) throw new Error('他の施設と重ならない場所へ貼り付けてください。');
        const issue = placementError(this.doc, item); if (issue) throw new Error(issue); this.doc.facilities.push(item); this.selection = { kind: 'facility', id: item.id }; this.tool = 'select';
      }
      this.pastePending = false; this.canvas.focus(); this.commit(before); if (!newlyExceedsSiteLimit(before, this.doc)) this.message(`「${item.name}」を複製しました。`);
    } catch (error) { this.doc = before; this.update(); this.message(`${(error as Error).message} 別の貼り付け先をクリックするか、Escapeで取り消してください。`, true); }
  }
  /** ブラウザ確認環境に編集メニューの行・列追加を表示する。@param button メニューの入口 @returns なし */
  private browserEditMenu(button: HTMLButtonElement): void {
    const menu = element('#context'); menu.replaceChildren();
    this.actionButton(menu, 'copy', 'コピー', !this.copyTarget()); this.actionButton(menu, 'paste', 'ペースト', !this.canPaste());
    this.actionButton(menu, 'palette', 'カラーパレット', !this.created);
    this.actionButton(menu, 'select-all', 'すべて選択', !this.created);
    for (const command of EDGE_COMMANDS) this.actionButton(menu, command.id, command.name, !this.created);
    menu.hidden = false; const rect = button.getBoundingClientRect(); menu.style.left = `${rect.left}px`; menu.style.top = `${rect.bottom + 4}px`;
  }
  /** マップ名の右クリックに改名操作を表示する。@param event 右クリック @returns なし */
  private breadcrumbMenu(event: MouseEvent): void {
    event.preventDefault();
    if (!this.created || this.floorplan.plan() || !(event.target as HTMLElement).closest('[data-action="map-back"]')) return;
    const menu = element('#context'); menu.replaceChildren(); this.actionButton(menu, 'rename', '名前変更'); menu.hidden = false;
    menu.style.left = `${Math.max(0, Math.min(event.clientX, window.innerWidth - menu.offsetWidth))}px`; menu.style.top = `${Math.max(0, Math.min(event.clientY, window.innerHeight - menu.offsetHeight))}px`;
  }
  /** 施設と間取りを含む保存文書を返す。@param なし @returns 文書 */
  private document(): MapDocument { return this.doc; }
  /** 間取り操作の中断を復元し、変更していない地域の参照を保つ。@param doc 復元するスナップショット @returns なし */
  private replace(doc: MapDocument): void {
    if (this.floorplan.activeId && doc.facilities.length === this.doc.facilities.length) {
      const facilities: Facility[] = []; let same = true;
      for (let i = 0; i < this.doc.facilities.length; i++) {
        const current = this.doc.facilities[i], snapshot = doc.facilities[i]; if (current.id !== snapshot.id) { same = false; break; }
        const restored = { ...current }; if (snapshot.floorplan) restored.floorplan = snapshot.floorplan; else delete restored.floorplan; facilities.push(restored);
      }
      if (same) { const restored = { ...this.doc, workComments: doc.workComments, facilities, objectNames: doc.objectNames, objectColors: doc.objectColors, palettes: doc.palettes }; reuseMapRendering(this.doc,restored); this.doc = restored; return; }
    }
    reuseMapRendering(this.doc,doc); this.doc = doc;
  }
  /** 表示上のセルサイズを返す。@param なし @returns 基準セルの画素数 */
  private scale(): number { return cellPixels(this.zoom); }
  /** イベント位置をサブガイドセルに変換する。@param event ポインタイベント @returns セル位置 */
  private at(event: MouseEvent): Cell {
    const p = this.pointerPosition(event); return { x: Math.floor(p.x), y: Math.floor(p.y) };
  }
  /** ポインタ位置を小数を保持したサブガイド座標へ変換する。@param event ポインタイベント @returns 位置 */
  private pointerPosition(event: MouseEvent): Cell {
    const rect = this.canvas.getBoundingClientRect();
    return canvasToGrid({ x: event.clientX - rect.left, y: event.clientY - rect.top }, { x: this.stage.scrollLeft, y: this.stage.scrollTop }, this.scale(), this.doc.division);
  }
  /** セルがマップ内か判定する。@param p セル位置 @returns 内側ならtrue */
  private inside(p: Cell): boolean { return p.x >= 0 && p.y >= 0 && p.x < this.doc.cols * this.doc.division && p.y < this.doc.rows * this.doc.division; }
  /** セル位置をマップ内に収める。@param p 位置 @returns 範囲内の位置 */
  private clamp(p: Cell): Cell { return { x: Math.max(0, Math.min(this.doc.cols * this.doc.division - 1, p.x)), y: Math.max(0, Math.min(this.doc.rows * this.doc.division - 1, p.y)) }; }
  /** 編集前の文書を履歴へ保存する。@param before 編集前 @param brush ブラシの下地更新を通知済みか @param paletteReferences 色削除に伴う参照差分 @returns なし */
  private commit(before: MapDocument, brush = false, paletteReferences?: PaletteReferenceChange[]): void { if (this.doc.workComments) { const data = this.doc.workComments.data, removed = new Set<string>(); for (const old of before.facilities) if (old.floorplanId) { const next = this.doc.facilities.find(/** 保存先施設を探す。@param item 施設 @returns 一致か */ item => item.id === old.id); if (!next || !next.floorplan && !next.floorplanId) removed.add(old.floorplanId); else if (old.floorplan && next.floorplan) { const deleted = allFloors(old.floorplan).filter(/** 削除された階を探す。@param floor 階 @returns 削除済みか */ floor => !floorAt(next.floorplan!, floorNumber(floor))).map(/** 階番号を取る。@param floor 階 @returns 番号 */ floor => floorNumber(floor)); data.comments = data.comments.filter(/** 削除階以外を残す。@param item コメント @returns 残すか */ item => item.floorplanId !== old.floorplanId || !deleted.includes(item.floorId!)); } } data.comments = data.comments.filter(/** 削除した配置先のコメントを除く。@param item コメント @returns 残すか */ item => !item.floorplanId || !removed.has(item.floorplanId)); if (data.comments.length < (before.workComments?.data.comments.length ?? 0)) pruneUnusedScenarioItems(data); } const tunnelIssue = this.rails.reconcileTunnelEdit(before); if (tunnelIssue) { this.doc = before; invalidateFloorplanRendering(); this.update(); this.message(tunnelIssue, true); return; } const active = this.floorplan.plan(), previousRoot = active ? before.facilities.find(this.matchesActiveTrackFacility.bind(this))?.floorplan : undefined, previous = active && previousRoot ? floorAt(previousRoot, floorNumber(active)) : before; if (previous) syncStationConnections(previous, this.rails.trackSurface()); else cleanTrackConnections(this.rails.trackSurface()); normalizeFurnitureNames(this.doc); const review = reviewEditedBuildings(before, this.doc); if(review)this.message('登録済みの構造が変更されました。編集が終わったら、構造を選択から範囲を更新してください。'); if(!this.floorplan.plan())refreshDirectionWarnings(this.doc); const history = this.worldEditor?.workHistory;
    const changed = history && this.workRegion
      ? history.record(this.regionHistoryPosition(this.workRegion.id, JSON.stringify(before.palettes) !== JSON.stringify(this.doc.palettes)), before, this.doc, paletteReferences)
      : this.history.record(before, this.doc);
    if (!changed) { this.update(brush); return; } this.dirty = true; invalidateFloorplanRendering(brush); this.update(brush); if (newlyExceedsSiteLimit(before, this.doc)) this.message(SITE_LIMIT_MESSAGE, true); }
  /** 現在の間取りに対応する編集前の施設か調べる。@param facility 施設 @returns 対象ならtrue */
  private matchesActiveTrackFacility(facility: Facility): boolean { return facility.id === this.floorplan.activeId; }
  /** エラーまたは通知を表示する。@param message 内容 @param error エラー状態 @returns なし */
  private message(message: string, error = false): void {
    if (error && this.worldActive) this.worldEditor?.notify(message);
    this.feedback.message(message, error);
  }
  /** UI更新だけで間取りの画像を破棄せず、通知のないブラシ変更時だけ無効化する。@param brush 部分更新済みか @returns なし */
  private refreshFloorplan(brush = false): void {
    if (brush && this.floorplan.gesture?.mode === 'paint' && this.floorplan.tool === 'walkable') { this.requestRender(); return; }
    if (this.floorplan.gesture?.mode === 'paint' && !brush) invalidateFloorplanRendering();
    this.update(brush);
  }
  /** 描画と情報パネルを更新する。@param brush ブラシの下地更新を通知済みか @returns なし */
  private update(brush = false): void {
    this.restoreReviewControls();
    this.hideDirectionTooltip();
    this.floorplan.reconcile();
    const plan = this.floorplan.plan(), view = plan ?? this.doc, crumbs = element('#map-name'); crumbs.replaceChildren();
    if (this.workRegion) { const world = document.createElement('button'); world.dataset.action = 'world-back'; world.textContent = this.workRegion.worldName; crumbs.append(world, ' > '); }
    const mapButton = document.createElement('button'); mapButton.dataset.action = 'map-back'; mapButton.textContent = this.created ? this.doc.name : 'マップ未作成'; mapButton.disabled = !this.created; crumbs.append(mapButton);
    if (plan) { const facility = document.createElement('span'); facility.textContent = ` > ${this.floorplan.facility()!.name} > ${plan.level}`; crumbs.append(facility); }
    if (this.worldEditor?.workHistory?.unsaved() ?? this.dirty) crumbs.append(' •');
    element('#map-tools').hidden = !!plan; element('#plan-tools').hidden = !plan; element('#empty-map').hidden = this.created;
    this.canvas.hidden = !this.created;
    element('.inspector').hidden = !this.created;
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-tool], [data-plan-tool]')) button.disabled = !this.created;
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-action="save"], [data-action="save-as"], [data-action="export"], [data-action="zoom-in"], [data-action="zoom-out"], [data-action="zoom-fit"]')) button.disabled = !this.created;
    if (!this.worldActive) this.panels.attach(element('.workspace'), this.panelAvailable.bind(this));
    this.syncCommandState();
    element<HTMLSelectElement>('#north').disabled = !this.created || !!plan;
    element('#map-info').textContent = this.created ? `${view.cols}列 × ${view.rows}行\n${view.cellMeters}m / 基準セル\n${view.cols * view.cellMeters}m × ${view.rows * view.cellMeters}m\n編集刻み ${view.cellMeters / view.division}m` : '「新規マップ」で地域マップを作成してください。';
    element('#map-info').style.whiteSpace = 'pre-line'; element('#map-info').previousElementSibling!.textContent = plan ? '間取り' : 'マップ';
    this.canvas.setAttribute('aria-label', plan ? '間取り編集キャンバス' : '地域マップ編集キャンバス');
    element('#zoom').textContent = `${Number((this.zoom * 100).toFixed(1))}%`;
    element<HTMLSelectElement>('#north').value = this.doc.north;
    element<HTMLButtonElement>('#undo').disabled = !this.created || !this.canReplay('undo'); element<HTMLButtonElement>('#redo').disabled = !this.created || !this.canReplay('redo');
    for (const button of document.querySelectorAll<HTMLElement>('[data-tool]')) button.classList.toggle('active', button.dataset.tool === this.tool && !this.editingFacility && !this.commentTool);
    this.rails.trackEditor.view(this.measureView()); if (plan) this.floorplan.update(); else this.inspector(); this.rails.trackInspector(); this.rails.tunnelInspector(); this.updateBrushControls(); this.lineBrush.controls(element('#selection-actions')); renderPalette(element('#named-palette-panel'), this.doc, plan ? 'floorplan' : 'map', this.paletteTarget());this.commentInspector(); this.lockReviewControls(); if(this.readOnly)this.updateReadOnly(); this.render();
  }
  /** 地域・間取りで各パネルを利用できるか確認する。@param id パネル @returns 利用できるか */
  private panelAvailable(id: PanelId): boolean {
    if (!this.created) return false;
    if (id === 'palette') return true;
    return id === 'fixture-presets' ? !!this.worldEditor : !!this.doc.workComments;
  }

  /** 右端ボタンからパネルを開閉する。@param id パネル @returns なし */
  private togglePanel(id: PanelId): void {
    if (!this.panelInteractionAllowed()) return;
    void this.openPanel(id, true).catch(this.saveError.bind(this));
  }

  /** 現在の図面に対応するパネルを開く。@param id パネル @param toggle 同じボタンで閉じるか @param restoring 図面遷移後の再表示か @returns パネルの処理完了 */
  private async openPanel(id: PanelId, toggle = false, restoring = false): Promise<void> {
    if (!this.worldActive && !this.panelAvailable(id)) return;
    if (id === 'comments-list') return this.panels.open(id, this.commentList.open.bind(this.commentList), toggle);
    if (this.worldActive) return this.worldEditor?.openPanel(id, toggle);
    const start = id === 'fixture-presets' ? this.editFixturePresets : this.editScenario;
    return this.panels.open(id, id === 'palette'
      ? /** 移動先のパレットを表示する。@param mount 埋め込み先 @returns パネルの処理完了 */ mount => this.editPalettePanel(mount, restoring)
      : start.bind(this), toggle);
  }

  /** 展開中のパネルに現在の図面のデータを反映する。@param なし @returns パネルが開いていたか */
  private refreshPanel(): Promise<boolean> { return this.panels.refresh(this.reopenPanel.bind(this)); }

  /** 図面遷移後のパネル表示を開始する。@param id パネル @returns なし */
  private reopenPanel(id: PanelId): void { void this.openPanel(id, false, true).catch(this.saveError.bind(this)); }

  /** 画面遷移やモーダルの表示中か確認する。@param なし @returns パネルを操作できるか */
  private panelInteractionAllowed(): boolean {
    return !this.feedback.loading && !this.feedback.saving && !this.switchingMode && !this.floorplan.buildingReview &&
      !this.workHistory.applyingWorkHistory && !this.worldEditor?.isSaving() && !document.querySelector('dialog[open]:modal');
  }

  /** 作品の建具プリセットを開く。@param mount 埋め込み先 @returns 編集完了 */
  private async editFixturePresets(mount: MountPanel): Promise<void> {
    const presets = this.worldEditor?.fixturePresets();
    if (presets) await this.fixturePresetEditor.open(presets, this.readOnly ? undefined : this.saveFixturePresets.bind(this), mount);
  }

  /** シナリオ構成を開き、確定結果を図面へ反映する。@param mount 埋め込み先 @returns 編集完了 */
  private async editScenario(mount: MountPanel): Promise<void> {
    const work = this.doc.workComments;
    if (!work) return;
    const layers = await scenarioDialog(new InputDialog(), work.layers, this.message.bind(this), work.data, mount, this.readOnly);
    const current = this.doc.workComments;
    if (!layers || !current) return;
    const before = editSnapshot(this.doc, this.floorplan.activeId ?? undefined);
    current.layers = layers;
    trimScenarioItems(current.data, layers.length);
    this.commit(before);
  }
  /** 編集中の作品から一覧状態を作る。@param なし @returns 一覧の状態 */
  private commentListState(): CommentListState { const state = this.worldEditor?.commentsState() ?? { layers: [], data: { scenarioItems: [], comments: [] }, locked: [] }; if (!this.worldActive && this.doc.workComments) { state.layers = this.doc.workComments.layers; state.data = this.doc.workComments.data; state.locked = state.locked.filter(/** 現在の地域は個別に検証する。@param id コメントID @returns ロックか */ id => state.data.comments.find(/** コメントを探す。@param item コメント @returns 一致か */ item => item.commentId === id)?.regionId !== this.workRegion?.id); for (const item of state.data.comments) if (item.regionId === this.workRegion?.id && item.commentTarget === 'floorplan') { const facility = this.doc.facilities.find(/** 間取りの施設を探す。@param entry 施設 @returns 一致か */ entry => entry.floorplanId === item.floorplanId); if (!facility || this.planValidation(facility) && this.planValidation(facility)!.status !== 'ready') state.locked.push(item.commentId); } } return { ...state, readOnly: this.readOnly }; }
  /** 一覧の並べ替えと位置への移動を処理する。@param action 操作 @returns 完了 */
  private async commentListAction(action: CommentListAction): Promise<void> {
    if (document.querySelector('dialog[open]:not(.embedded-panel)') || this.feedback.loading || this.feedback.saving || this.switchingMode || this.floorplan.buildingReview) return;
    const state = this.commentListState();
    if (action.kind === 'reorder') { if (this.readOnly || !reorderCommentList(state.data, action)) return; this.worldEditor?.workHistory?.markOtherChange(); if (this.worldActive) this.worldEditor?.setCommentOrder(state.data); else { this.doc.workComments!.data = state.data; this.dirty = true; this.update(); } return; }
    const comment = state.data.comments.find(/** 対象を探す。@param item コメント @returns 一致か */ item => item.commentId === action.id); if (!comment || state.locked.includes(comment.commentId)) return;
    if (comment.commentTarget === 'world') { if (!this.worldActive) await this.returnToWorld(); if (this.worldActive) this.worldEditor?.jumpWorldComment(comment); return; }
    if (!this.worldActive && this.workRegion?.id !== comment.regionId) await this.returnToWorld();
    if (this.worldActive && !await this.worldEditor?.openCommentRegion(comment.regionId!)) return;
    if (this.workRegion?.id !== comment.regionId) return;
    if (this.floorplan.plan()) { const facility = this.floorplan.facility(); if (comment.commentTarget !== 'floorplan' || facility?.floorplanId !== comment.floorplanId) { await this.returnToMap(); if (this.floorplan.plan()) return; } }
    if (comment.commentTarget === 'floorplan') { const facility = this.doc.facilities.find(/** 対象の施設を探す。@param item 施設 @returns 一致か */ item => item.floorplanId === comment.floorplanId); if (!facility || !this.canOpenPackagePlan(facility)) return; if (!this.floorplan.plan()) await this.openFloorplan(facility); if (this.floorplan.facility()?.floorplanId !== comment.floorplanId) return; const floor = floorAt(facility.floorplan!, comment.floorId!); if (!floor) return; this.floorplan.activeLevel = floor.level; this.floorplan.tool = 'select'; } else this.tool = 'select';
    this.commentTool = false; this.selectedComment = comment.commentId; this.selection = null; this.floorplan.selection = null; this.update(); const view = this.floorplan.plan() ?? this.doc, p = position(comment.position, view.division); this.stage.scrollTo(CANVAS_METRICS.rulerPx + VIEW_MARGIN + (p.x + .5) * this.scale() / view.division - this.stage.clientWidth / 2, CANVAS_METRICS.rulerPx + VIEW_MARGIN + (p.y + .5) * this.scale() / view.division - this.stage.clientHeight / 2); this.render();
  }
  /** 現在の図面のコメントを返す。@param なし @returns コメント一覧 */
  private localComments(): WorkComment[] { const work = this.doc.workComments, plan = this.floorplan.plan(), facility = this.floorplan.facility(); return work?.data.comments.filter(/** 図面への所属を確認する。@param item コメント @returns 一致か */ item => item.regionId === work.regionId && (plan ? item.commentTarget === 'floorplan' && item.floorplanId === facility?.floorplanId && item.floorId === floorNumber(plan) : item.commentTarget === 'region')) ?? []; }
  /** コメント用のセル位置を取得する。@param event ポインタ @returns 分割セル */
  private commentPoint(event: PointerEvent): Cell { const view = this.floorplan.plan() ?? this.doc, rect = this.canvas.getBoundingClientRect(), at = canvasToGrid({ x: event.clientX - rect.left, y: event.clientY - rect.top }, { x: this.stage.scrollLeft, y: this.stage.scrollTop }, this.scale(), view.division); return { x: Math.floor(at.x), y: Math.floor(at.y) }; }
  /** コメントの選択または配置を開始する。@param event ポインタ @returns 処理したか */
  private commentDown(event: PointerEvent): boolean {
    if (!this.doc.workComments || this.readOnly || this.measuring) return false;
    const view = this.floorplan.plan() ?? this.doc, at = this.commentPoint(event), selected = this.localComments().find(/** セルのコメントを探す。@param item コメント @returns 一致か */ item => { const p = position(item.position, view.division); return p.x === at.x && p.y === at.y; });
    if (at.x < 0 || at.y < 0 || at.x >= view.cols * view.division || at.y >= view.rows * view.division) return false;
    if (this.commentTool) { void this.editLocalComment(at).catch(this.saveError.bind(this)); return true; }
    if ((this.floorplan.plan() ? this.floorplan.tool : this.tool) !== 'select') return false;
    this.selectedComment = selected?.commentId ?? null;
    if (!selected) return false;
    this.selection = null; this.floorplan.selection = null; this.commentDrag = { before: editSnapshot(this.doc, this.floorplan.activeId ?? undefined), id: selected.commentId }; this.canvas.setPointerCapture(event.pointerId); this.update(); return true;
  }
  /** 地域または間取りのコメントを編集する。@param at 新規のセル、省略時は選択対象 @returns 完了 */
  private async editLocalComment(at?: Cell): Promise<void> {
    const work = this.doc.workComments; if (!work) return;
    const original = at ? undefined : work.data.comments.find(/** 編集対象を探す。@param item コメント @returns 一致か */ item => item.commentId === this.selectedComment);
    const input = await commentDialog(this.dialog, work.layers, work.data, original); if (!input) return;
    const before = editSnapshot(this.doc, this.floorplan.activeId ?? undefined), plan = this.floorplan.plan(), facility = this.floorplan.facility();
    if (plan && facility && !facility.floorplanId) facility.floorplanId = crypto.randomUUID();
    const result = applyComment(work.data, input, original ?? { commentTarget: plan ? 'floorplan' : 'region', regionId: work.regionId, ...(plan ? { floorplanId: facility!.floorplanId, floorId: floorNumber(plan) } : {}), position: point(at!.x, at!.y, (plan ?? this.doc).division) }, original);
    this.selectedComment = result.commentId; this.commit(before);
  }
  /** コメントのパレットと選択情報を表示する。@param なし @returns なし */
  private commentInspector(): void {
    this.commentList.update();
    for (const id of ['map-tools', 'plan-tools']) { let button = document.querySelector<HTMLButtonElement>(`#${id} [data-action=comment-tool]`); if (!button) { button = document.createElement('button'); button.type = 'button'; button.className = 'tool'; button.dataset.action = 'comment-tool'; button.textContent = 'コメントを置く'; element(`#${id}`).append(button); } button.hidden = !this.doc.workComments; button.disabled = this.readOnly; button.classList.toggle('active', this.commentTool); }
    if (this.commentTool) for (const button of document.querySelectorAll<HTMLElement>('[data-tool], [data-plan-tool]')) button.classList.remove('active');
    const comment = this.localComments().find(/** 選択を探す。@param item コメント @returns 一致か */ item => item.commentId === this.selectedComment); if (!comment) return;
    const info = element('#selection-info'), actions = element('#selection-actions'); info.textContent = `コメント：${scenarioPath(this.doc.workComments!.data, comment.scenarioItemId).join('/')}`; const memo = commentPreviewElement(comment.memo); if (memo) info.append(memo); actions.replaceChildren();
    for (const [action, name] of [['comment-edit', 'コメントを編集'], ['comment-delete', '選択したコメントを削除']]) { const button = document.createElement('button'); button.type = 'button'; button.dataset.action = action; button.textContent = name; actions.append(button); }
  }
  /** 現在図面のコメントを描画する。@param ctx 描画先 @returns なし */
  private drawLocalComments(ctx: CanvasRenderingContext2D): void { const view = this.floorplan.plan() ?? this.doc, step = this.scale() / view.division; for (const comment of this.localComments()) { const at = position(comment.position, view.division); ctx.fillStyle = comment.commentId === this.selectedComment ? '#d95225' : '#f3bc36'; ctx.strokeStyle = '#46361c'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.stage.scrollLeft + (at.x + .5) * step, CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.stage.scrollTop + (at.y + .5) * step, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); } }
  /** 表示を左上の基準位置へ戻す。@param なし @returns なし */
  private resetView(): void { this.stage.scrollTo(VIEW_MARGIN, VIEW_MARGIN); this.render(); }
  /** 地域の表示状態を保持して間取りを開き、主入口へ表示を合わせる。@param facility 開く施設 @returns 操作完了 */
  private async openFloorplan(facility: Facility): Promise<void> {
    if (this.switchingMode || this.feedback.loading || this.feedback.saving) return;
    if (this.readOnly && !facility.floorplan && !facility.floorplanId) { this.message('この施設に間取りはありません。',true); return; }
    if (!this.canOpenPackagePlan(facility)) return;
    if (!await this.panels.allowModeChange() || !await this.confirmModeChange('間取り')) return;
    this.switchingMode = true; this.panels.setInert(true);
    try {
    this.cancelGesture();
    const view = { zoom: this.zoom, left: this.stage.scrollLeft, top: this.stage.scrollTop };
    this.modeHadFloorplan = !!facility.floorplan;
    if (facility.floorplanId && !facility.floorplan) {
      if (!this.packageStore) throw new Error('間取りの保存元がありません。');
      const indicator = this.feedback.beginLoading('間取りを開く準備をしています');
      try {
        await this.feedback.loadingPaint();
        const store = this.packageSource(facility), prepared = this.preparedFloorplans;
        facility.floorplan = prepared?.store === store && prepared.palette === JSON.stringify(this.doc.palettes.floorplan)
          ? await prepared.region.readFloorplan(facility.floorplanId)
          : await loadPackageFloorplan(this.doc, facility, store, true, this.workRegion ? 40 : 20);
      }
      finally { this.feedback.finishLoading(indicator); }
    }
    this.modeBaselineDirty = this.dirty; this.modeBaseline = this.floorplanSnapshot(facility);
    this.editingFacility = null; await this.floorplan.open(facility);
    const plan = this.floorplan.plan(); if (!plan) { this.modeBaseline = null; return; }
    this.history.clear(); this.prunePackageSources(); this.mapView = view; this.zoom = 1; this.update();
    await this.refreshPanel();
    for (const entrance of plan.entrances) if (entrance.number === 1 && entrance.x !== null && entrance.y !== null) {
      this.stage.scrollTo(VIEW_MARGIN + CANVAS_METRICS.rulerPx + entrance.x * this.scale() - this.stage.clientWidth / 2, VIEW_MARGIN + CANVAS_METRICS.rulerPx + entrance.y * this.scale() - this.stage.clientHeight / 2); this.render(); return;
    }
    this.resetView();
    } finally { this.switchingMode = false; this.panels.setInert(false); this.syncCommandState(); }
  }
  /** 間取りを閉じ、移動元の地域の倍率とスクロールを復元する。@param なし @returns なし */
  private async returnToMap(): Promise<void> {
    if (!this.floorplan.plan() || this.switchingMode || this.feedback.loading || this.feedback.saving) return;
    if (!await this.panels.allowModeChange()) return;
    this.switchingMode = true; this.panels.setInert(true);
    try {
    this.cancelGesture();
    const facility = this.floorplan.facility()!;
    const changed = this.modeBaseline !== null && this.floorplanSnapshot(facility) !== this.modeBaseline;
    const drafts = this.worldEditor?.usesDrafts() && this.workRegion;
    if (drafts) {
      if (changed) await this.stageCurrentRegion(false);
      else if (this.modeBaseline !== null) this.dirty = this.modeBaselineDirty;
    } else if (changed) {
      const choice = await this.dialog.open('間取りの編集を保存しますか？', [{ id: 'choice', label: '地域マップへ戻る前の操作', type: 'select', value: '保存して戻る', options: ['保存して戻る', '変更を破棄して戻る'] }], '保存すると地域マップを含むファイル全体を保存します。破棄すると、この間取りを開いてからの未保存の編集とパレット・名称履歴の変更を取り消します。キャンセルすると間取りに残ります。', undefined, '実行');
      if (!choice) return;
      if (choice.choice === '保存して戻る') { if (!await this.save()) return; }
      else if (choice.choice === '変更を破棄して戻る') this.restoreFloorplanSnapshot(facility);
    } else if (this.modeBaseline !== null) this.dirty = this.modeBaselineDirty;
    const view = this.mapView; this.rails.tunnelEditor.reset(); this.floorplan.close(); this.history.clear(); this.selection = null;
    if (this.packageStore && facility.floorplanId && (!drafts || !changed && !this.modeHadFloorplan && !this.dirty)) unloadPackageFloorplan(facility);
    this.prunePackageSources();
    this.modeBaseline = null; this.copied = null; this.pastePreview = null; this.hidePasteGuide(); invalidateFloorplanRendering();
    if (view) this.zoom = view.zoom;
    this.update();
    await this.refreshPanel();
    if (view) { this.stage.scrollTo(view.left, view.top); this.render(); } else this.resetView();
    this.mapView = null;
    } finally { this.switchingMode = false; this.panels.setInert(false); this.syncCommandState(); }
  }
  /** 閲覧に必要な選択情報と階切替だけを残す。@param なし @returns なし */
  private updateReadOnly(): void {
    element('#named-palette-panel').hidden=true;element<HTMLSelectElement>('#north').disabled=true;
    const openPlan=element('#selection-actions').querySelector<HTMLButtonElement>('[data-action=floorplan]');if(openPlan){const facility=this.selected();const available=!!facility && 'origin' in facility && !!(facility.floorplan || facility.floorplanId);openPlan.textContent=available?'間取りを閲覧':'間取りなし';if(!available)openPlan.disabled=true;}
    for(const control of element('#selection-actions').querySelectorAll<HTMLElement>('button, input, select, textarea, p, section')) {
      if(control instanceof HTMLParagraphElement && control.getAttribute('role')==='status')continue;
      if(control instanceof HTMLButtonElement && (control.dataset.action==='floorplan' || control.dataset.action==='plan-fixture-confirm' || control.dataset.action?.startsWith('plan-level-') || control.dataset.action==='route-waypoint' || control.dataset.action==='route-clear'))continue;
      control.hidden=true;
    }
  }
  /** 間取りと共有編集項目を文字列で保持する。@param facility 対象施設 @returns 比較・復元用スナップショット */
  private floorplanSnapshot(facility: Facility): string {
    const colors: [string, string | null, string | null][] = [];
    for (const item of [...this.doc.facilities, ...this.doc.labels]) colors.push([item.id, item.paletteId ?? null, item.fillColor ?? null]);
    return JSON.stringify({ workComments: this.doc.workComments, floorplan: facility.floorplan ?? null, palettes: this.doc.palettes, objectNames: this.doc.objectNames, objectColors: this.doc.objectColors, colors });
  }
  /** 今回の間取りの未保存変更を取り消す。@param facility 対象施設 @returns なし */
  private restoreFloorplanSnapshot(facility: Facility): void {
    if (!this.modeBaseline) return;
    const saved = JSON.parse(this.modeBaseline); if (saved.floorplan) facility.floorplan = saved.floorplan; else delete facility.floorplan;
    this.doc.workComments = saved.workComments;
    this.doc.palettes = saved.palettes; this.doc.objectNames = saved.objectNames; this.doc.objectColors = saved.objectColors;
    const colors = new Map<string, [string, string | null, string | null]>(); for (const value of saved.colors) colors.set(value[0], value);
    for (const item of [...this.doc.facilities, ...this.doc.labels]) {
      const color = colors.get(item.id); if (!color) continue;
      if (color[1] === null) delete item.paletteId; else item.paletteId = color[1];
      if (color[2] === null) delete item.fillColor; else item.fillColor = color[2];
    }
    syncPaletteColors(this.doc);
    this.dirty = this.modeBaselineDirty;
  }
  /** 間取りの実際の保存元ごとに検証結果を引き継ぎ、不要なWorkerを停止する。@param verified ワールドで検証済みの保存元と間取りID @returns なし */
  private refreshPackageValidation(verified?: { source: PackageStore; plans: readonly string[] }): void {
    if (verified) this.verifiedPackagePlans.set(verified.source, new Set(verified.plans));
    const sources = new Set(this.packageSources.values());
    for (const [source, validation] of this.packageValidation) {
      if (sources.has(source)) continue;
      this.verifiedPackagePlans.set(source, validation.verifiedIds());
      validation.dispose();
      this.packageValidation.delete(source);
    }
    for (const source of sources) {
      if (!this.packageValidation.has(source)) {
        this.packageValidation.set(source, new PackageValidation(source, this.validationChanged.bind(this), this.verifiedPackagePlans.get(source)));
      }
    }
  }
  /** Workerの結果をマップ・施設の操作欄・コメント一覧へ反映する。@param なし @returns なし */
  private validationChanged(): void {
    if (!this.floorplan.plan() && !this.selectedComment) this.inspector();
    this.commentList.update();
    this.requestRender();
  }
  /** 未表示の保存済み間取りの検証状態を返す。@param facility 施設 @returns 状態、検証不要ならnull */
  private planValidation(facility: Facility): ValidationState | null {
    if (!facility.floorplanId || facility.floorplan) return null;
    const source = this.packageSources.get(facility.floorplanId);
    return source ? this.packageValidation.get(source)?.state(facility.floorplanId) ?? { status: 'checking' } : { status: 'error', error: '間取りの保存元がありません。' };
  }
  /** 間取りが検証済みか確認し、未完了・失敗時は遷移を止める。@param facility 施設 @returns 開けるか */
  private canOpenPackagePlan(facility: Facility): boolean {
    const state = this.planValidation(facility);
    if (!state || state.status === 'ready') return true;
    this.message(state.status === 'checking' ? '間取りを検証中です。完了後に開けます。' : `間取りを開けません: ${state.error}`, true); return false;
  }
  /** 間取りボタンと検証状況を表示する。@param parent 操作欄 @param facility 施設 @returns なし */
  private planAction(parent: HTMLElement, facility: Facility): void {
    const state = this.planValidation(facility);
    this.actionButton(parent, 'floorplan', '間取りの編集', !!state && state.status !== 'ready');
    if (state && state.status !== 'ready') {
      const hint = document.createElement('p'); hint.className = 'hint'; hint.setAttribute('role', 'status');
      hint.textContent = state.status === 'checking' ? '間取りを検証中…' : `⚠ 間取りを開けません: ${state.error}`; parent.append(hint);
    }
  }
  /** 間取りの保存元を取得する。削除のUndoに必要な旧保存元も利用する。@param facility 対象施設 @returns 保存元 */
  private packageSource(facility: Facility): PackageStore {
    const source = facility.floorplanId ? this.packageSources.get(facility.floorplanId) : undefined;
    if (!source) throw new Error('間取りの保存元がありません。'); return source;
  }
  /** 履歴を破棄した境界で参照のなくなった保存元を解放する。@param なし @returns なし */
  private prunePackageSources(): void {
    if (this.workRegion && this.worldEditor?.workHistory) this.worldEditor.rememberHistorySources(this.workRegion.id, this.packageSources);
    const ids = new Set<string>(); for (const facility of this.doc.facilities) if (facility.floorplanId) ids.add(facility.floorplanId);
    for (const id of this.packageSources.keys()) if (!ids.has(id)) this.packageSources.delete(id);
    this.refreshPackageValidation();
  }
  /** 個別の履歴だけを持つ環境でモード切替を確認する。@param destination 切替先の表示名 @returns 切替を続けるか */
  private async confirmModeChange(destination: string): Promise<boolean> {
    if (this.worldEditor?.workHistory || !this.history.canUndo() && !this.history.canRedo()) return true;
    return !!await this.dialog.open('モードを切り替えますか？', [], `${destination}へ切り替えると、Undo／Redoの履歴は破棄されます。編集した内容は保持されます。`, undefined, '履歴を破棄して切り替える');
  }
  /** 消去対象をモード別に保持する。@param event チェック変更 @returns なし */
  private eraseChange(event: Event): void { const input = event.target as HTMLInputElement, target = input.dataset.eraseTarget as EraseTarget; if (!target) return; const set = this.floorplan.plan() ? this.floorplan.eraseTargets : this.eraseTargets; if (input.checked) set.add(target); else set.delete(target); if (this.floorplan.plan() && this.floorplan.tool === 'erase' && target === 'walkable') this.requestRender(); }
  /** ポインタを基準に倍率を変更する。@param next 新倍率 @param x 画面内横位置 @param y 画面内縦位置 @returns なし */
  private setZoom(next: number, x = this.stage.clientWidth / 2, y = this.stage.clientHeight / 2): void {
    const zoom = Math.max(CANVAS_METRICS.zoom.min, Math.min(CANVAS_METRICS.zoom.max, next)), ratio = zoom / this.zoom;
    const left = (this.stage.scrollLeft + x - VIEW_MARGIN - CANVAS_METRICS.rulerPx) * ratio + VIEW_MARGIN + CANVAS_METRICS.rulerPx - x;
    const top = (this.stage.scrollTop + y - VIEW_MARGIN - CANVAS_METRICS.rulerPx) * ratio + VIEW_MARGIN + CANVAS_METRICS.rulerPx - y;
    this.zoom = zoom; element('#zoom').textContent = `${Number((this.zoom * 100).toFixed(1))}%`;
    this.updateExtent(); this.stage.scrollTo(left, top); this.requestRender();
  }
  /** 編集領域全体を表示する。@param なし @returns なし */
  private fitView(): void {
    if (!this.created) return;
    const view = this.floorplan.plan() ?? this.doc;
    this.setZoom(Math.min((this.stage.clientWidth - 80) / (CANVAS_METRICS.baseCellPx * view.cols), (this.stage.clientHeight - 80) / (CANVAS_METRICS.baseCellPx * view.rows), CANVAS_METRICS.zoom.max));
    this.stage.scrollTo(Math.max(0, VIEW_MARGIN + CANVAS_METRICS.rulerPx - (this.stage.clientWidth - view.cols * this.scale()) / 2), Math.max(0, VIEW_MARGIN + CANVAS_METRICS.rulerPx - (this.stage.clientHeight - view.rows * this.scale()) / 2)); this.requestRender();
  }
  /** Command＋ホイールで表示倍率を変更する。@param event ホイール入力 @returns なし */
  private wheel(event: WheelEvent): void {
    if (!this.created || !event.metaKey || document.querySelector('dialog:modal')) return;
    event.preventDefault(); if (this.gesture || this.floorplan.gesture || this.pan || !event.deltaY) return;
    const box = this.canvas.getBoundingClientRect(), delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.stage.clientHeight : 1);
    this.setZoom(this.zoom * Math.exp(-Math.max(-200, Math.min(200, delta)) * .002), event.clientX - box.left, event.clientY - box.top);
  }
  /** 地域マップの北方向を変更し履歴へ保存する。@param event 方位選択 @returns なし */
  private northChange(event: Event): void {
    if (!this.created || this.floorplan.plan()) return;
    const north = (event.target as HTMLSelectElement).value as Edge; if (north === this.doc.north) return;
    const before = editSnapshot(this.doc); this.doc.north = north; this.commit(before);
    this.message(`北の向きを${NORTH_DIRECTIONS[north].name}に設定しました。`);
  }
  /** 通常ブラシの分割サイズを切り替える。@param event スライダー入力 @returns なし */
  private brushSizeChange(event: Event): void {
    const requested = Math.max(1, Math.min(8, Math.round(Number((event.target as HTMLInputElement).value))));
    if (this.floorplan.plan()) this.floorplan.brushSize = requested;
    else this.brushSize = requested;
    this.updateBrushControls();
  }
  /** マップの刻みに合わせてブラシサイズと説明を表示する。@param なし @returns なし */
  private updateBrushControls(): void {
    const plan = this.floorplan.plan(), tool = plan ? this.floorplan.tool : this.tool;
    const shape = !!this.editingFacility || !!this.floorplan.editingStation || !!this.floorplan.editingObject || !!this.floorplan.editingFloor;
    const brush = shape || isEnvironmentTool(tool) || tool === 'stairs' || tool === 'name-brush' || tool === 'site' || tool === 'dig' || tool === 'fill' || tool === 'walkable' || tool.startsWith('floor-');
    for (const button of document.querySelectorAll<HTMLElement>('[data-action=measure]')) button.classList.toggle('active', this.measuring);
    if (this.measuring) for (const button of document.querySelectorAll<HTMLElement>('[data-tool], [data-plan-tool]')) button.classList.remove('active');
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-action=track-connect]')) { button.disabled = !this.created || !!plan && plan.level !== '1階'; button.hidden = !!button.closest('#plan-tools') && !!plan && plan.level !== '1階'; }
    element('#brush-controls').hidden = !this.created || !brush || this.measuring || this.commentTool;
    element('#size-controls').hidden = tool === 'stairs';
    element('#stairs-controls').hidden = tool !== 'stairs';
    element('#erase-controls').hidden = tool !== 'erase' || shape;
    const active = document.querySelector<HTMLButtonElement>(plan ? `[data-plan-tool="${tool}"]` : `[data-tool="${tool}"]`);
    element('#active-tool-name').textContent = shape ? '形状ブラシ（Shiftで消去）' : active?.getAttribute('aria-label') ?? '';
    element('#erase-targets').innerHTML = eraserControls(plan ? plan.level !== '1階' ? plan.level !== '地下1階' ? ['objects', 'floors', 'walkable', 'walls'] : ['objects', 'excavation', 'floors', 'walkable', 'walls'] : ['objects', 'terrain', 'road', 'street', 'tracks', 'stairs', 'site', 'floors', 'walkable', 'walls', 'entrance-main', 'entrance-secondary'] : ['terrain', 'road', 'street', 'tracks', 'directions', 'stairs'], plan ? this.floorplan.eraseTargets : this.eraseTargets);
    const size = plan ? this.floorplan.brushSize : this.brushSize, division = plan?.division ?? this.doc.division;
    const slider = element<HTMLInputElement>('#brush-size'); slider.value = String(size);
    const description = `${size} × ${size} 分割セル（基準セルの${size / division}倍の幅）`;
    slider.setAttribute('aria-valuetext', description);
    element('#brush-size-info').textContent = `${description}。ツールを長押しでフリー／直線／塗りつぶしを選択。カーソルの分割セルが中心（偶数幅は右・下に1セル多く配置）。${shape ? 'Shiftで選択サイズを消去。' : plan ? '' : 'Shiftで最小サイズ。'}`;
  }
  /** Shiftクリック後の選択を件数に応じて設定する。@param ids 選択ID @returns なし */
  private selectMultiple(ids: string[]): void {
    if (ids.length > 1) this.selection = { kind: 'multiple', ids };
    else if (!ids.length) this.selection = null;
    else { const facility = this.doc.facilities.some(this.isObjectId.bind(this, ids[0])); this.selection = { kind: facility ? 'facility' : 'label', id: ids[0] }; }
  }
  /** オブジェクトのIDを照合する。@param id 対象ID @param item 要素 @returns 一致するか */
  private isObjectId(id: string, item: { id: string }): boolean { return item.id === id; }
  /** 選択中の対象を返す。@param なし @returns 施設または名称 */
  private selected(): Facility | NameRange | undefined {
    if (this.selection?.kind === 'facility') return this.doc.facilities.find(this.matchesSelection.bind(this));
    if (this.selection?.kind === 'label') return this.doc.labels.find(this.matchesSelection.bind(this)); return undefined;
  }
  /** 選択中の行き先を取得する。@param なし @returns 行き先、他の選択ならundefined */
  private selectedDirection(): DirectionMarker | undefined { return this.selection?.kind === 'direction' ? this.doc.directions.find(this.matchesSelection.bind(this)) : undefined; }
  /** 行き先の座標・名称と表示設定を右ペインへ構成する。@param info 情報欄 @param actions 操作欄 @returns なし */
  /** 地域マップモード用のホスト窓口を生成する。@param なし @returns 地域マップホスト */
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
      setEditingLabel: this.setRegionEditingLabel.bind(this),
      clearNameCells: this.clearRegionNameCells.bind(this),
      nameCells: this.regionNameCells.bind(this),
      editingLabel: this.regionEditingLabel.bind(this),
      editingFacility: this.regionEditingFacility.bind(this),
      selection: this.regionSelection.bind(this),
      tool: this.regionTool.bind(this),
      route: this.regionRoute.bind(this),
      planAction: this.planAction.bind(this),
      actionButton: this.actionButton.bind(this),
    };
  }
  /** 地域マップの選択状態を設定する。@param selection 選択 @returns なし */
  private setRegionSelection(selection: Selection): void { this.selection = selection; }
  /** 地域マップのツールを設定する。@param tool ツール @returns なし */
  private setRegionTool(tool: Tool): void { this.tool = tool; }
  /** 編集中ラベルIDを設定する。@param id ラベルID @returns なし */
  private setRegionEditingLabel(id: string | null): void { this.editingLabel = id; }
  /** 名称セル選択をクリアする。@param なし @returns なし */
  private clearRegionNameCells(): void { this.nameCells.clear(); }
  /** 名称セル選択を返す。@param なし @returns 名称セル集合 */
  private regionNameCells(): Set<CellKey> { return this.nameCells; }
  /** 編集中ラベルIDを返す。@param なし @returns ラベルID */
  private regionEditingLabel(): string | null { return this.editingLabel; }
  /** 編集中施設IDを返す。@param なし @returns 施設ID */
  private regionEditingFacility(): string | null { return this.editingFacility; }
  /** 地域マップの選択状態を返す。@param なし @returns 選択状態 */
  private regionSelection(): Selection { return this.selection; }
  /** 地域マップの現在のツールを返す。@param なし @returns ツール */
  private regionTool(): Tool { return this.tool; }
  /** 地域マップのルート探索状態を返す。@param なし @returns ルート状態 */
  private regionRoute(): RegionRoute { return this.route; }
  /** 地域マップのオーバーレイ要素を描画する。@param ctx 描画先 @param ox X原点 @param oy Y原点 @returns なし */
  private drawRegionExtra(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
    this.rails.trackEditor.draw(ctx, this.doc, this.scale(), ox, oy);
    this.rails.tunnelEditor.draw(ctx, this.doc, this.scale(), ox, oy);
    this.drawLocalComments(ctx);
    this.drawMeasurement(ctx);
    this.drawPasteGuide(ctx);
    this.lineBrush.draw(ctx);
  }
  /** 行き先ラベルの常時表示・位置変更を履歴に記録する。@param event 設定変更 @returns なし */
  private directionDisplayChange(event: Event): void {
    const control = event.target as HTMLInputElement | HTMLSelectElement, marker = this.selectedDirection(); if (!marker || !control.dataset.directionSetting) return;
    const before = editSnapshot(this.doc);
    if (control.dataset.directionSetting === 'showLabel') marker.showLabel = (control as HTMLInputElement).checked;
    else if (control.dataset.directionSetting === 'writing') marker.writing = control.value === 'vertical' ? 'vertical' : 'horizontal';
    else marker.labelSide = control.value as Edge;
    this.commit(before);
  }
  /** 選択行き先の名称または文字サイズを変更する。@param action 操作名 @returns 完了 */
  private async editSelectedDirection(action: string): Promise<void> { await this.region.editSelectedDirection(action); }
  /** IDが選択対象と一致するか判定する。@param item 対象 @returns 一致可否 */
  private matchesSelection(item: { id: string }): boolean { return this.selection !== null && 'id' in this.selection && item.id === this.selection.id; }
  /** 右側の情報と操作を表示する。@param なし @returns なし */
  private inspector(): void { this.region.inspector(element('#selection-info'), element('#selection-actions')); }
  /** データ操作ボタンを作る。@param parent 追加先 @param action 操作名 @param text 表示文 @param disabled 無効にするか @returns なし */
  private actionButton(parent: HTMLElement, action: string, text: string, disabled = false): void { const button = document.createElement('button'); button.dataset.action = action; button.textContent = text; button.className = 'side-action'; button.disabled = disabled; parent.append(button); }
  /** 連続した表示変更を次のフレームの一回の描画へまとめる。@param なし @returns なし */
  private requestRender(): void { if (this.renderFrame === null) this.renderFrame = requestAnimationFrame(this.render.bind(this)); }
  /** 描画済みの位置・倍率・画面寸法を識別する。@param なし @returns 表示状態のキー */
  private viewportKey(): string { return [this.zoom, this.stage.scrollLeft, this.stage.scrollTop, this.stage.clientWidth, this.stage.clientHeight, window.devicePixelRatio].join(':'); }
  /** 遅れて届いた同じ位置のスクロール通知では描き直さない。@param なし @returns なし */
  private viewportChanged(): void { if (this.renderedViewport !== this.viewportKey()) this.requestRender(); }
  /** 倍率に応じたスクロール領域を先に確保する。文書や描画キャッシュは変更しない。@param なし @returns なし */
  private updateExtent(): void {
    const view = this.floorplan.plan() ?? this.doc;
    this.extent.style.width = `${Math.max(view.cols * this.scale(), this.stage.clientWidth) + CANVAS_METRICS.rulerPx * 2 + VIEW_MARGIN * 2}px`;
    this.extent.style.height = `${Math.max(view.rows * this.scale(), this.stage.clientHeight) + CANVAS_METRICS.rulerPx * 2 + VIEW_MARGIN * 2}px`;
  }
  /** 見えている領域だけのキャンバスを描く。@param なし @returns なし */
  private render(): void {
    if (this.renderFrame !== null) { cancelAnimationFrame(this.renderFrame); this.renderFrame = null; }
    const width = this.stage.clientWidth, height = this.stage.clientHeight; if (!width || !height) return;
    if (!this.created) { this.extent.style.width = '100%'; this.extent.style.height = '100%'; return; }
    this.updateExtent();
    this.renderedViewport = this.viewportKey();
    const plan = this.floorplan.plan();
    this.rails.trackEditor.view(this.measureView());
    this.rails.tunnelEditor.view(this.measureView());
    element('#room-axis-message').hidden = !plan || !this.floorplan.choosingRoomAxis;
    const warnings = element('#site-warnings'); warnings.hidden = !!plan;
    const sizeLabel = element('#resize-size'); sizeLabel.hidden = true;
    if (plan) {
      const buffer = canvasBufferSize(width, height, window.devicePixelRatio), dpr = buffer.ratio;
      this.canvas.style.width = `${width}px`; this.canvas.style.height = `${height}px`; this.canvas.width = buffer.width; this.canvas.height = buffer.height;
      const ctx = this.context; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#202328'; ctx.fillRect(0, 0, width, height);
      drawFloorplanViewport(ctx, plan, this.floorplan, this.scale(), {
        left: this.stage.scrollLeft, top: this.stage.scrollTop, width, height,
      }, sizeLabel, this.rails.tunnelEditor.hiddenId(), this.drawAllSelection.bind(this));
      this.rails.trackEditor.draw(ctx, plan, this.scale(), CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.stage.scrollLeft, CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.stage.scrollTop);
      this.rails.tunnelEditor.draw(ctx, plan, this.scale(), CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.stage.scrollLeft, CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.stage.scrollTop);
      this.drawLocalComments(ctx); this.drawMeasurement(ctx);this.drawPasteGuide(ctx);this.lineBrush.draw(ctx); return;
    }
    const object = this.selected();
    this.region.render(this.context, this.canvas, warnings, sizeLabel, {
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
      gestureRange: this.gesture?.mode === 'range' || this.gesture?.mode === 'stairs-range' ? { start: this.gesture.start, last: this.gesture.last } : undefined,
      resizingFacilityBounds: this.gesture?.mode === 'resize' && object && 'origin' in object ? bounds(facilityCells(object, this.doc.division)) : undefined,
      selected: object,
      selectedDirection: this.selectedDirection(),
      paletteTargets: this.paletteTargets(),
      route: this.route,
      tunnelHiddenId: this.rails.tunnelEditor.hiddenId(),
      planValidation: this.planValidation.bind(this),
      drawExtra: this.drawRegionExtra.bind(this),
      drawAllSelection: this.drawAllSelection.bind(this),
    });
  }
  /** 地域・間取りで使う軌道・隧道操作を接続する。@param なし @returns 軌道・隧道ツール */
  private createRailTools(): RailTools {
    const editor = this;
    return new RailTools({
      canvas: this.canvas, context: this.context, stage: this.stage, dialog: this.dialog, floorplan: this.floorplan,
      /** 現在の地域を返す。@param なし @returns 編集モデル */
      get doc() { return editor.doc; },
      /** 閲覧専用か返す。@param なし @returns 閲覧専用ならtrue */
      get readOnly() { return editor.readOnly; },
      /** 計測中か返す。@param なし @returns 計測中ならtrue */
      get measuring() { return editor.measuring; },
      /** 地域の操作ツールを返す。@param なし @returns ツール */
      get tool() { return editor.tool; },
      /** 施設の形状を編集中か返す。@param なし @returns 編集中ならtrue */
      get editingFacility() { return !!editor.editingFacility; },
      scale: this.scale.bind(this), measureView: this.measureView.bind(this),
      actionButton: this.actionButton.bind(this), message: this.message.bind(this),
      requestRender: this.requestRender.bind(this), update: this.update.bind(this), commit: this.commit.bind(this),
      /** 地域と間取りの選択を解除する。@param なし @returns なし */
      clearSelection() { editor.selection = null; editor.floorplan.selection = null; },
      /** 検証で拒否した変更を取り消す。@param doc 編集前のモデル @returns なし */
      restoreDocument(doc) { editor.doc = doc; },
    });
  }
  /** 計測対象の画面を識別する。@param なし @returns 地域または間取りの識別子 */
  private measureView(): string { const plan = this.floorplan.plan(); return plan ? `${plan.id}:${plan.level}` : 'map'; }
  /** ポインタを分割セルの交点へ揃える。@param event ポインタ @param clamp 範囲外を端へ制限するか @returns 交点、開始位置が範囲外ならnull */
  private measurePoint(event: MouseEvent, clamp = false): Cell | null {
    const view = this.floorplan.plan() ?? this.doc, rect = this.canvas.getBoundingClientRect();
    const p = canvasToGrid({x:event.clientX-rect.left,y:event.clientY-rect.top},{x:this.stage.scrollLeft,y:this.stage.scrollTop},this.scale(),view.division);
    const maxX=view.cols*view.division,maxY=view.rows*view.division;
    if (!clamp && (p.x < 0 || p.y < 0 || p.x > maxX || p.y > maxY || event.clientX-rect.left < CANVAS_METRICS.rulerPx || event.clientY-rect.top < CANVAS_METRICS.rulerPx)) return null;
    return {x:Math.max(0,Math.min(maxX,Math.round(p.x))),y:Math.max(0,Math.min(maxY,Math.round(p.y)))};
  }
  /** 計測線と直線距離を表示する。@param ctx 描画先 @returns なし */
  private drawMeasurement(ctx: CanvasRenderingContext2D): void {
    const m=this.measurement, view=this.floorplan.plan() ?? this.doc; if (!this.measuring || !m || m.view !== this.measureView()) return;
    const step=this.scale()/view.division, ox=CANVAS_METRICS.rulerPx+VIEW_MARGIN-this.stage.scrollLeft, oy=CANVAS_METRICS.rulerPx+VIEW_MARGIN-this.stage.scrollTop;
    const x=ox+m.start.x*step,y=oy+m.start.y*step,ex=ox+m.end.x*step,ey=oy+m.end.y*step, cells=Math.hypot(m.end.x-m.start.x,m.end.y-m.start.y), meters=cells*view.cellMeters/view.division;
    const label=`${Number(cells.toFixed(2))} 分割セル / ${Number(meters.toFixed(2))} m`;
    ctx.save();ctx.strokeStyle='#e55229';ctx.fillStyle='#e55229';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(ex,ey);ctx.stroke();for(const p of [m.start,m.end]){ctx.beginPath();ctx.arc(ox+p.x*step,oy+p.y*step,4,0,Math.PI*2);ctx.fill();}ctx.font='bold 13px sans-serif';const tx=(x+ex)/2,ty=(y+ey)/2-10;ctx.lineWidth=4;ctx.strokeStyle='#fff';ctx.strokeText(label,tx,ty);ctx.fillText(label,tx,ty);ctx.restore();
  }
  /** スクロール・ズームに追従する編集領域全体の選択を描く。@param cols 列数 @param rows 行数 @param width 表示幅 @param height 表示高さ @returns なし */
  private drawAllSelection(cols: number, rows: number, width: number, height: number): void {
    const ctx = this.context, x = CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.stage.scrollLeft, y = CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.stage.scrollTop;
    ctx.save(); ctx.beginPath(); ctx.rect(CANVAS_METRICS.rulerPx, CANVAS_METRICS.rulerPx, width - CANVAS_METRICS.rulerPx, height - CANVAS_METRICS.rulerPx); ctx.clip();
    ctx.fillStyle = '#39724c33'; ctx.fillRect(x, y, cols * this.scale(), rows * this.scale());
    ctx.strokeStyle = '#2c7653'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.strokeRect(x + 1, y + 1, cols * this.scale() - 2, rows * this.scale() - 2); ctx.restore();
  }
  /** クリックされた操作を実行する。@param event クリック @returns 非同期操作の完了 */
  private async click(event: MouseEvent): Promise<void> {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button'); element('#context').hidden = true; if (!button || button.disabled || button.closest('.extension-panel, .extension-panel-rail')) return;
    try {
      if (button.dataset.action === 'comment-tool' && !this.readOnly) {
        if (!this.doc.workComments) return;
        if (!this.doc.workComments.layers.length) {
          await this.panels.open('scenario-settings', this.editScenario.bind(this));
          if (!this.doc.workComments?.layers.length) return;
        }
        this.commentTool = true; this.selectedComment = null; this.measuring = false; this.editingFacility = null; this.editingLabel = null; this.nameCells.clear(); this.floorplan.editingObject = null; this.floorplan.editingStation = null; this.floorplan.editingFloor = null; this.rails.trackEditor.reset(); this.rails.tunnelEditor.reset(); this.update(); return;
      }
      if (button.dataset.action === 'comment-edit') { await this.editLocalComment(); return; }
      if (button.dataset.action === 'comment-delete') { const before = editSnapshot(this.doc, this.floorplan.activeId ?? undefined); this.doc.workComments!.data.comments = this.doc.workComments!.data.comments.filter(/** 選択外を残す。@param item コメント @returns 残すか */ item => item.commentId !== this.selectedComment); this.selectedComment = null; this.commit(before); return; }
      if (button.dataset.tool || button.dataset.planTool || button.dataset.action === 'map-back' || button.dataset.action === 'floorplan' || button.dataset.action?.startsWith('plan-level-')) { this.commentTool = false; this.selectedComment = null; }
      if (button.dataset.action === 'world-back') { await this.returnToWorld(); return; }
      if(this.readOnly){const action=button.dataset.action,tool=button.dataset.tool,planTool=button.dataset.planTool;if(!(action==='new'||action==='open'||action==='open-readonly'||action==='reload'||action==='measure'||action==='map-back'||action==='floorplan'||action==='plan-fixture-confirm'||action==='zoom-in'||action==='zoom-out'||action==='zoom-fit'||action==='route-waypoint'||action==='route-clear'||action==='palette'||action?.startsWith('plan-level-')||tool==='select'||tool==='route'||planTool==='select'))return;}
      if(this.floorplan.buildingReview){const action=button.dataset.action;if(!action||!(action.startsWith('plan-level-')||['plan-building-review-confirm','plan-building-review-cancel','zoom-in','zoom-out','zoom-fit'].includes(action)))return;}
      if (button.dataset.action === 'track-connect' && this.created) { const before = editSnapshot(this.doc, this.floorplan.activeId ?? undefined), count = connectTracks(this.rails.trackSurface()); this.rails.trackEditor.reset(); this.commit(before); this.message(`軌道を接続しました（${count}区間を統合）。`); return; }
      if (button.dataset.action === 'tunnel-delete') { this.rails.deleteTunnel(); return; }
      if (button.dataset.action === 'tunnel-settings') { await this.rails.editTunnel(); return; }
      if (button.dataset.action === 'tunnel-confirm') { this.rails.confirmTunnel(); return; }
      if (button.dataset.action === 'tunnel-cancel') { this.rails.tunnelEditor.cancel(); this.update(); return; }
      if (button.dataset.tool || button.dataset.planTool || button.dataset.action === 'map-back' || button.dataset.action === 'floorplan' || button.dataset.action?.startsWith('plan-level-')) this.rails.tunnelEditor.reset();
      if (button.dataset.action === 'track-delete') { this.rails.deleteTrack(); return; }
      if (button.dataset.tool || button.dataset.planTool || button.dataset.action === 'map-back' || button.dataset.action === 'floorplan' || button.dataset.action?.startsWith('plan-level-')) this.rails.trackEditor.reset();
      if (button.dataset.action === 'measure' && this.created) { this.cancelGesture(); this.commentTool = false; this.measuring = true; this.measurement = null; this.update(); return; }
      if (button.dataset.tool || button.dataset.planTool || button.dataset.action === 'map-back' || button.dataset.action === 'floorplan' || button.dataset.action?.startsWith('plan-level-')) { this.measuring = false; this.measurement = null; }
      if (button.dataset.action === 'bulk-font') { await this.bulkFont(); return; }
      if (button.dataset.action === 'palette-select') { await this.selectPaletteColor(); return; }
      if (button.dataset.tool || button.dataset.planTool || button.dataset.action?.startsWith('plan-') || button.dataset.action === 'map-back' || button.dataset.action === 'floorplan') this.pastePending = false;
      if (button.dataset.action === 'map-back') { await this.returnToMap(); return; }
      if (button.dataset.action === 'edit-menu') { this.browserEditMenu(button); return; }
      if (!this.created && button.dataset.action !== 'new' && button.dataset.action !== 'open' && button.dataset.action !== 'open-readonly') return;
      if (this.floorplan.plan() && (button.dataset.planTool || button.dataset.action?.startsWith('plan-'))) { await this.floorplan.action(button); return; }
      if (button.dataset.action === 'floorplan-delete') { const facility = this.selected(); if (facility && 'origin' in facility) await this.floorplan.removeData(facility); return; }
      if (button.dataset.action === 'floorplan') { const facility = this.selected(); if (facility && 'origin' in facility) { await this.openFloorplan(facility); } return; }
      if (button.dataset.tool) { this.route.clear(); if (button.dataset.tool !== 'name' && button.dataset.tool !== 'name-brush') { this.nameCells.clear(); this.editingLabel = null; } this.tool = button.dataset.tool as Tool; this.editingFacility = null; this.selection = null; this.update(); return; }
      const action = button.dataset.action;
      if (action === 'route-waypoint') { this.route.beginWaypoint(); this.update(); return; }
      if (action === 'route-clear') { this.endRoute(); return; }
      if ([...COMMANDS, ...EDGE_COMMANDS].some(
        /** 共通操作に該当するか調べる。@param command 操作定義 @returns 一致するか */
        (command) => command.id === action
      ) || action === 'palette' || action === 'rename' || action === 'select-all' || action === 'copy' || action === 'paste') { await this.runCommand(action as EditorCommand); return; }
      if (action === 'zoom-fit') this.fitView();
      if (action === 'zoom-in' || action === 'zoom-out') { this.setZoom(this.zoom * (action === 'zoom-in' ? 1.25 : .8)); }
      if (action === 'finish-range') { const id = this.editingLabel; this.editingLabel = null; this.nameCells.clear(); this.selection = id ? { kind: 'label', id } : null; this.tool = 'select'; this.update(); }
      if (action === 'clear-range') { this.editingLabel = null; this.nameCells.clear(); this.update(); }
      if (action === 'name-to-facility' && this.selection?.kind === 'label') {
        const before = editSnapshot(this.doc), facility = convertNameRangeToFacility(this.doc, this.selection.id);
        this.nameCells.clear(); this.editingLabel = null; this.editingFacility = null; this.tool = 'select'; this.selection = { kind: 'facility', id: facility.id }; this.commit(before); return;
      }
      if (action === 'terrain-to-name') { await this.makeName(true); return; }
      if (action === 'make-name') await this.makeName();
      if (action === 'delete') await this.removeSelected();
      if (action === 'direction-name' || action === 'direction-font') await this.editSelectedDirection(action);
      if (action === 'object-name' || action === 'font') await this.editObject(action);
      if (action === 'color') { const object = this.selected(); if (object && 'appeared' in object) { const before = editSnapshot(this.doc, undefined, object.id); object.appeared = !object.appeared; this.commit(before); } }
      if (action === 'shape') await this.beginShape();
      if (action === 'finish-shape') { this.editingFacility = null; this.update(); }
      if (action === 'add-entrance' || action?.startsWith('remove-entrance:')) {
        const object = this.selected(); if (object && 'origin' in object) {
          const before = editSnapshot(this.doc, undefined, object.id);
          if (action === 'add-entrance') addEntrance(object, this.doc.division); else object.entrances.splice(Number(action!.split(':')[1]), 1);
          this.commit(before);
        }
      }
      if (action === 'edit-range') { const object = this.selected(); if (object && !('origin' in object)) { this.editingLabel = object.id; this.nameCells.clear(); this.tool = 'name'; this.message('既存範囲を編集：四角形・ブラシで追加、Shiftで消去。変更は操作ごとに反映されます。'); this.update(); } }
    } catch (error) { this.message(error instanceof Error ? error.message : '操作を実行できませんでした。', true); }
  }
  /** 新規マップの入力を受け付ける。@param なし @returns 操作完了 */
  private async newMap(): Promise<void> {
    if (!await this.panels.dismiss()) return;
    if (this.hasUnsavedWork()) {
      const choice = await this.dialog.open('新しい作品を作成', [{ id: 'choice', label: '現在の編集', value: 'キャンセル', type: 'select', options: ['キャンセル', '保存して作成', '編集を破棄して作成'] }]);
      if (!choice || choice.choice === 'キャンセル') return;
      if (choice.choice === '保存して作成' && !(this.worldActive ? await this.worldEditor!.save('save') : await this.save())) return;
    }
    const world = await createWorldDialog(); if (!world) return;
    await this.setViewMode(false); await window.desktop?.setProjectFile(null); this.hasProjectFile = false;
    this.worldEditor?.dispose(); this.worldEditor = null; this.workRegion = null; this.preparedFloorplans = undefined;
    this.route.clear(); this.rails.tunnelEditor.reset(); this.floorplan.close(); this.floorplan.activeId = null;
    this.packageStore = null; this.packageIds.clear(); this.packageSources.clear(); this.refreshPackageValidation();
    invalidateMapRendering(this.doc);
    this.doc = createDocument(); this.created = false; this.dirty = false; this.modeBaseline = null; this.mapView = null;
    this.history.clear(); this.selection = null; this.nameCells.clear(); this.editingLabel = null; this.editingFacility = null; this.update();
    this.lineBrush.cancel(); this.worldActive = true; document.title = `${world.name} — StoryMapEditor`;
    this.worldEditor = showWorld(world, this.closeWorld.bind(this), this.feedback.withSaveProgress.bind(this.feedback), undefined, this.openWorkRegion.bind(this), this.menuAction.bind(this), this.paletteEditor, false, false, this.panels);
  }
  /** 一時ワールドを閉じて元の画面に戻す。@param なし @returns なし */
  private closeWorld(): void { this.worldEditor = null; this.worldActive = false; this.hasProjectFile = false; void window.desktop?.setProjectFile(null); this.update(); }
  /** 地域・間取りの未保存編集を確認して作品を閉じる。@param なし @returns 完了 */
  private async closeWork(): Promise<void> {
    if (!this.worldEditor || !this.workRegion || this.feedback.loading || this.feedback.saving || this.switchingMode) return;
    if (!await this.panels.dismiss()) return;
    if (!this.readOnly && (this.hasUnsavedWork())) {
      const values = await this.dialog.open('作品の編集を保存しますか？', [{ id: 'choice', label: '閉じる前の操作', type: 'select', value: '保存して閉じる', options: ['保存して閉じる', '変更を破棄して閉じる'] }], 'キャンセルすると編集中の画面に残ります。', undefined, '実行');
      if (!values || values.choice === '保存して閉じる' && !await this.save()) return;
    }
    this.route.clear(); this.floorplan.close(); this.floorplan.activeId = null; this.history.clear(); this.preparedFloorplans = undefined; this.packageStore = null; this.packageSources.clear(); this.packageIds.clear(); this.refreshPackageValidation();
    invalidateMapRendering(this.doc);
    this.doc = createDocument(); this.created = false; this.dirty = false; this.workRegion = null; this.worldEditor.dispose(); this.closeWorld();
  }
  /** 作品内の地域を通常の編集画面へ読み込む。@param id 地域ID @param prepareSource 作品の保存元を準備する処理 @param worldName 作品名 @param verified 検証済み間取りID @param prepared 確定済み編集モデル @returns 完了 */
  private async openWorkRegion(id: string, prepareSource: () => Promise<WorkPackage>, worldName: string, verified: readonly string[], prepared?: PreparedRegion): Promise<void> {
    if (!await this.panels.allowModeChange()) return;
    const indicator = this.feedback.beginLoading('地域を開く準備をしています');
    try {
    await this.feedback.loadingPaint();
    const source = await prepareSource();
    const editor = this.worldEditor!;
    const draft = await editor.stagedRegion(id);
    const model = draft?.document ?? prepared?.document;
    const loaded = model ? { document: model, store: await source.regionStore(id) } : await source.loadRegion(id);
    const originalPalette = JSON.stringify(loaded.document.palettes.floorplan);
    if (editor.usesDrafts()) {
      const shared = editor.commentsState();
      loaded.document.workComments = { regionId: id, layers: shared.layers, data: shared.data };
      loaded.document.name = editor.regionName(id) ?? loaded.document.name;
      editor.applyDraftPalettes(loaded.document);
    } else loaded.document.workComments = { regionId: id, layers: source.drawingBase().scenarioLayers, data: structuredClone(source.commentData) };
    if (this.workHistory.historyRegionReplay) {
      const sources = new Map(editor.historySources(id));
      for (const planId of packageFloorplanIds(loaded.store.region).values()) sources.set(planId, loaded.store);
      for (const [planId, store] of draft?.sources ?? []) sources.set(planId, store);
      const { edit, direction } = this.workHistory.historyRegionReplay;
      loaded.document = await this.workHistory.restoreRegionHistory(loaded.document, sources, edit, direction);
    }
    if (this.worldActive) this.worldEditor!.suspend();
    this.worldActive = false; this.workRegion = { id, worldName };
    this.commentTool = false; this.selectedComment = null;
    this.installLoadedPackage(loaded.document, loaded.store);
    if (draft) {
      this.packageIds = new Map(draft.ids);
      for (const [planId, store] of draft.sources) this.packageSources.set(planId, store);
      this.dirty = true;
    }
    this.preparedFloorplans = prepared && !draft ? { store: loaded.store, palette: originalPalette, region: prepared } : undefined;
    const retained = editor.historySources(id);
    if (retained) for (const [planId, original] of retained) if (!this.packageSources.has(planId)) this.packageSources.set(planId, original);
    editor.rememberHistorySources(id, this.packageSources);
    this.refreshPackageValidation({ source: loaded.store, plans: verified });
    document.querySelector<HTMLElement>('.shell')!.style.display = ''; this.update();
    if (!this.workHistory.applyingWorkHistory) await this.refreshPanel();
    if (loaded.document.viewport) { this.stage.scrollTo(loaded.document.viewport.left, loaded.document.viewport.top); this.render(); } else this.resetView();
    } finally { this.feedback.finishLoading(indicator); }
  }
  /** 表示中の地域と未保存の間取りを作品の作業領域に退避する。@param leavingRegion ワールドへ戻るか @returns 完了 */
  private async stageCurrentRegion(leavingRegion: boolean): Promise<void> {
    const region = this.workRegion!, editor = this.worldEditor!;
    const viewport = this.floorplan.plan() && this.mapView ? this.mapView : { zoom: this.zoom, left: this.stage.scrollLeft, top: this.stage.scrollTop };
    await editor.stageRegion(region.id, { ...this.doc, viewport }, this.packageIds, this.packageSources, leavingRegion);
  }

  /** 地域の変更を退避し、ワールド表示へ戻る。@param prepare 遷移確定前に必要な処理、省略可能 @returns 完了 */
  private async returnToWorld(prepare?: () => Promise<void>): Promise<void> {
    if (!this.workRegion || !this.worldEditor || this.switchingMode || this.feedback.loading || this.feedback.saving) return;
    if (!await this.panels.allowModeChange()) return;
    this.switchingMode = true; this.panels.setInert(true);
    try {
      if (this.worldEditor.usesDrafts()) {
        this.cancelGesture();
        if (this.dirty) await this.stageCurrentRegion(true);
      } else if (!this.readOnly && this.dirty) {
        const choice = await this.dialog.open('ワールドへ戻る', [{ id: 'choice', label: '地域の変更', type: 'select', value: '保存して戻る', options: ['保存して戻る', '変更を破棄して戻る'] }], '保存すると作品全体を保存します。キャンセルすると地域に残ります。', undefined, '実行');
        if (!choice || choice.choice === '保存して戻る' && !await this.save()) return;
      }
      if (prepare) await prepare();
      this.route.clear(); this.floorplan.close(); this.floorplan.activeId = null; this.history.clear(); this.preparedFloorplans = undefined; this.packageStore = null; this.packageSources.clear(); this.packageIds.clear(); this.refreshPackageValidation();
      invalidateMapRendering(this.doc);
      this.doc = createDocument(); this.created = false; this.dirty = false; this.workRegion = null; this.worldActive = true; this.worldEditor.resume();
      if (!this.workHistory.applyingWorkHistory) await this.refreshPanel();
    } finally { this.switchingMode = false; this.panels.setInert(false); this.syncCommandState(); }
  }
  /** 端への追加数を入力する。@param edge 追加側 @returns 操作完了 */
  private async add(edge: Edge): Promise<void> { await this.region.addEdgeDialog(edge); }
  /** 名称範囲を作成または更新し、必要なら地形塗りを変換する。@param convertTerrain 地形選択を変換するか @returns 操作完了 */
  private async makeName(convertTerrain = false): Promise<void> { await this.region.makeNameRange(convertTerrain); }
  /** 名称またはサイズを変更する。@param action 操作種別 @returns 操作完了 */
  private async editObject(action: string): Promise<void> { await this.region.editObject(action); }
  /** 多角形編集へ切り替える。@param なし @returns 操作完了 */
  private async beginShape(): Promise<void> {
    const object = this.selected(); if (!object || !('origin' in object)) return;
    this.editingFacility = object.id; this.brushSize = this.doc.division; this.update();
  }
  /** 選択対象を削除し、内容を含む外周の切詰めは確認する。@param なし @returns 削除操作の完了 */
  private async removeSelected(): Promise<void> {
    if (!this.selection || this.selection.kind === 'terrain') return;
    if (this.selection.kind === 'line') {
      const selected = this.selection, range = lineRange(selected), size = selected.axis === 'x' ? this.doc.cols : this.doc.rows;
      if (mapLinesOccupied(this.doc, selected.axis, range.start, range.end)) {
        if (range.start !== 0 && range.end !== size - 1) throw new Error('内容を含む行・列の削除は、マップの端まで選択してください。');
        const confirmed = await this.dialog.open('描画エリアを切り詰める', [], `${lineSelectionText(selected)}。選択範囲の地形・名称範囲・施設も削除します。戻す操作で復元できます。`, undefined, '内容ごと削除');
        if (!confirmed) return;
        this.selection = selected;
      }
    }
    const before = structuredClone(this.doc);
    if (this.selection.kind === 'multiple') { const ids = new Set(this.selection.ids); this.doc.facilities = this.doc.facilities.filter(
      /** 選択外の施設を残す。@param item 施設 @returns 残すか */
      (item) => !ids.has(item.id)); this.doc.labels = this.doc.labels.filter(
      /** 選択外の名称範囲を残す。@param item 名称範囲 @returns 残すか */
      (item) => !ids.has(item.id)); }
    else if (this.selection.kind === 'all') { this.doc.paint = {}; this.doc.trackLines = []; this.doc.tracks = {}; this.doc.stairs = {}; this.doc.facilities = []; this.doc.labels = []; this.doc.directions = []; }
    else if (this.selection.kind === 'line') { const range = lineRange(this.selection); deleteMapLines(this.doc, this.selection.axis, range.start, range.end, true); }
    else if (this.selection.kind === 'direction') this.doc.directions = this.doc.directions.filter(this.notSelected.bind(this));
    else if (this.selection.kind === 'facility') this.doc.facilities = this.doc.facilities.filter(this.notSelected.bind(this));
    else this.doc.labels = this.doc.labels.filter(this.notSelected.bind(this));
    this.editingLabel = null; this.selection = null; this.editingFacility = null; this.nameCells.clear(); this.commit(before);
  }
  /** 選択されていない要素を判定する。@param item 対象 @returns 非選択ならtrue */
  private notSelected(item: { id: string }): boolean { return !this.matchesSelection(item); }
  /** 編集中の作品の建具プリセットを得る。@param なし @returns 一覧または未対応 */
  private currentFixturePresets(): PresetCollection | undefined { return this.worldEditor?.fixturePresets(); }
  /** 現在の画面が閲覧専用か返す。@param なし @returns 閲覧専用か */
  private isReadOnly(): boolean { return this.readOnly; }
  /** 共有の建具プリセットを作品の編集状態へ確定する。@param presets 更新する一覧 @returns 確定成功か */
  private async saveFixturePresets(presets: PresetCollection): Promise<boolean> { return this.worldEditor?.usesDrafts() ? this.worldEditor.saveFixturePresets(presets) : this.save('save', presets); }
  /** 地域と全間取りをパッケージへ書き出す。@param mode 通常保存または別名保存 @param presets 更新する建具プリセット @returns 保存成功か、取消ならfalse */
  private async save(mode: 'save' | 'save-as' = 'save', presets?: PresetCollection): Promise<boolean> {
    if (this.rails.tunnelEditor.confirming()) { this.message('隧道のガイドを確定するかキャンセルしてください。', true); return false; }
    return this.feedback.withSaveProgress(this.writeRegion.bind(this, mode, presets));
  }
  /** 編集中の地域と間取りを作品として保存する。@param mode 保存方法 @param presets 更新する建具プリセット @returns 保存成功か */
  private async writeRegion(mode: 'save' | 'save-as', presets?: PresetCollection): Promise<boolean> {
    this.cancelGesture();
    normalizeFurnitureNames(this.doc);
    const snapshot = JSON.stringify(this.doc);
    const viewport = this.floorplan.plan() && this.mapView ? { ...this.mapView } : { zoom: this.zoom, left: this.stage.scrollLeft, top: this.stage.scrollTop };
    if (!this.workRegion || !this.worldEditor) throw new Error('地域単体の保存は廃止されました。ワールドから作品として保存してください。');
    const saved = await this.worldEditor.saveRegion(this.workRegion.id, { ...this.doc, viewport }, this.packageIds, this.packageSources, mode, presets);
    if (!saved) return false;
    const nextStore = saved.store;
    if (window.desktop) this.hasProjectFile = true;
    if (JSON.stringify(this.doc) === snapshot) this.dirty = false;
    if (nextStore) {
      this.preparedFloorplans = undefined; this.packageStore = nextStore; this.packageIds = packageFloorplanIds(nextStore.region);
      for (const id of this.packageIds.values()) this.packageSources.set(id, nextStore);
      for (const facility of this.doc.facilities) { const id = this.packageIds.get(facility.id); if (id) { facility.floorplanId = id; facility.floorplanFurnitureNames = nextStore.namesFor(id); } }
      this.doc.objectNames = packageMapDocument(nextStore, 40).objectNames;
      this.refreshPackageValidation();
    }
    const active = this.floorplan.facility(); if (active) { this.modeBaseline = this.floorplanSnapshot(active); this.modeBaselineDirty = this.dirty; }
    this.update(); return true;
  }
  /** 検証済みパッケージへ編集状態を切り替える。@param next 次の地域モデル @param store 次の保存元 @returns なし */
  private installLoadedPackage(next: MapDocument, store: PackageStore): void {
    this.rails.tunnelEditor.reset();
    this.floorplan.close(); this.modeBaseline = null; this.copied = null; this.pastePreview = null; this.hidePasteGuide(); invalidateFloorplanRendering(); invalidateMapRendering(this.doc);
    this.preparedFloorplans = undefined; this.packageStore = store; this.packageIds = packageFloorplanIds(store.region); this.packageSources.clear();
    for (const id of this.packageIds.values()) this.packageSources.set(id, store);
    this.floorplan.activeId = null; this.mapView = null; this.created = true; this.doc = next; this.brushSize = next.division;
    this.history.clear(); this.editingLabel = null; this.selection = null; this.editingFacility = null; this.nameCells.clear(); this.dirty = false; this.zoom = next.viewport?.zoom ?? 1;
  }
  /** 閲覧ファイルの最新内容を検証し、表示中の間取りと表示位置を可能な範囲で維持する。@param なし @returns 再読み込み完了 */
  private async reloadMap(): Promise<void> {
    if (!this.readOnly || !this.created && !this.worldActive || !this.hasProjectFile || !window.desktop || this.feedback.loading || this.feedback.saving || this.switchingMode || this.files.choosing) return;
    const regionId = this.workRegion?.id, view = { zoom: this.zoom, left: this.stage.scrollLeft, top: this.stage.scrollTop }, mapView = this.mapView;
    const activeId = this.floorplan.activeId, activeLevel = this.floorplan.activeLevel;
    const indicator = this.feedback.beginLoading('閲覧中のファイルを再読み込みしています');
    try {
      if (!await this.panels.dismiss()) return;
      await this.feedback.loadingPaint();
      const file = await window.desktop.reloadProjectFile(); if ('error' in file) { this.message(file.error, true); return; }
      const bytes = decodeBinary(file.content);
      const work = await readProject(new Blob([bytes])), world = work.drawingBase();
      const loaded = regionId && world.regions.some(/** 同じ地域が残っているか調べる。@param region 地域 @returns 一致するか */ region => region.id === regionId) ? await work.loadRegion(regionId) : null;
      const next = loaded?.document, store = loaded?.store;
      const facility = next?.facilities.find(/** 閲覧中だった施設を探す。@param item 施設 @returns 同一施設か */ item => item.id === activeId);
      if (next && store && facility?.floorplanId) facility.floorplan = await loadPackageFloorplan(next, facility, store, true, 40);
      await this.setViewMode(true);
      this.worldEditor?.dispose();
      this.worldEditor = showWorld(world, this.closeWorld.bind(this), this.feedback.withSaveProgress.bind(this.feedback), work, this.openWorkRegion.bind(this), this.menuAction.bind(this), this.paletteEditor, true, this.hasProjectFile, this.panels);
      if (regionId && next && store) {
        this.worldEditor.suspend(); this.worldActive = false; this.workRegion = { id: regionId, worldName: world.info.name };
        next.workComments = { regionId, layers: world.scenarioLayers, data: structuredClone(work.commentData) };
        this.installLoadedPackage(next, store);
        const restored = facility?.floorplan;
        if (facility && restored) {
          this.floorplan.activeId = facility.id; this.floorplan.activeLevel = floorAt(restored, floorNumber({ level: activeLevel })) ? activeLevel : '1階';
          this.floorplan.brushSize = restored.division; this.mapView = mapView; this.modeBaselineDirty = false; this.modeBaseline = this.floorplanSnapshot(facility);
        }
        document.querySelector<HTMLElement>('.shell')!.style.display = '';
        const viewport = activeId && !restored ? mapView ?? next.viewport : view;
        this.zoom = viewport?.zoom ?? 1; this.update();
        if (viewport) { this.stage.scrollTo(viewport.left, viewport.top); this.render(); } else this.resetView();
        this.refreshPackageValidation();
      } else {
        this.floorplan.close(); invalidateFloorplanRendering(); invalidateMapRendering(this.doc);
        this.doc = createDocument(); this.modeBaseline = null; this.mapView = null;
        this.packageStore = null; this.preparedFloorplans = undefined; this.packageIds.clear(); this.packageSources.clear(); this.refreshPackageValidation();
        this.workRegion = null; this.created = false; this.dirty = false; this.worldActive = true;
      }
      this.message('作品を再読み込みしました。');
    } catch (error) { this.message(error instanceof Error ? error.message : '作品を再読み込みできませんでした。', true); }
    finally { this.feedback.finishLoading(indicator); }
  }
  /** 指定ファイルを検証して読み込み、成功時だけ保存先を切り替える。@param file 選択ファイル @param readOnly ファイル選択時に指定したモード @param nativePath OS選択時のパス @param fileName Blob時のファイル名 @returns 操作完了 */
  private async loadFile(file: Blob, readOnly?: boolean, nativePath?: string, fileName?: string): Promise<void> {
    if (readOnly !== undefined) this.pendingOpenReadOnly = readOnly;
    if (this.feedback.loading || !await this.panels.dismiss()) return;
    const indicator = this.feedback.beginLoading('マップを開く準備をしています');
    try {
      await this.feedback.loadingPaint();
      const name = fileName ?? (file instanceof File ? file.name : '');
      if (!name.toLowerCase().endsWith('.smepkg')) throw new Error('開ける保存形式は .smepkg のみです。');
      const work = await readProject(file), world = work.drawingBase();
      if (!this.readOnly && (this.hasUnsavedWork())) {
        this.feedback.finishLoading(indicator); const values = await this.dialog.open('保存していない編集があります', [{ id: 'choice', label: '現在の編集', type: 'select', value: 'キャンセル', options: this.worldEditor ? ['キャンセル', '保存して開く', '破棄して開く'] : ['キャンセル', '破棄して開く'] }]);
        if (!values || values.choice === 'キャンセル') { this.message('読み込みをキャンセルしました。'); return; }
        if (values.choice === '保存して開く' && !(this.worldActive ? await this.worldEditor!.save('save') : await this.save())) return;
        await this.feedback.resumeLoading(indicator);
      }
      this.worldEditor?.dispose(); this.worldEditor = null; this.workRegion = null;
      this.route.clear(); this.rails.tunnelEditor.reset(); this.floorplan.close(); invalidateMapRendering(this.doc); this.history.clear(); this.lineBrush.cancel();
      await this.setViewMode(this.pendingOpenReadOnly);
      if (nativePath) { await window.desktop?.acceptProjectPath(nativePath); this.hasProjectFile = true; } else this.hasProjectFile = await window.desktop?.setProjectFile(file instanceof File ? file : null) ?? false;
      invalidateFloorplanRendering();
      this.doc = createDocument(); this.modeBaseline = null; this.mapView = null;
      this.packageStore = null; this.preparedFloorplans = undefined; this.packageIds.clear(); this.packageSources.clear(); this.refreshPackageValidation();
      this.created = false; this.dirty = false; this.worldActive = true; this.worldEditor = showWorld(world, this.closeWorld.bind(this), this.feedback.withSaveProgress.bind(this.feedback), work, this.openWorkRegion.bind(this), this.menuAction.bind(this), this.paletteEditor, this.pendingOpenReadOnly, this.hasProjectFile, this.panels);
      element('#status').textContent = '作品を読み込みました。';
    } catch (error) { this.message(error instanceof Error ? error.message : 'ファイルを開けませんでした。', true); }
    finally { this.feedback.finishLoading(indicator); }
  }
  /** 文書の閲覧・編集モードを画面とデスクトップ側へ反映する。@param value 閲覧専用か @returns 反映完了 */
  private async setViewMode(value:boolean):Promise<void>{
    const readOnly=this.standaloneViewer||value;await window.desktop?.setReadOnly(readOnly);this.readOnly=readOnly;this.pendingOpenReadOnly=readOnly;
    document.body.classList.toggle('read-only',readOnly);document.body.style.setProperty('--viewer-ruler-size',`${CANVAS_METRICS.rulerPx}px`);
    document.title=readOnly?'StoryMapEditor — 閲覧専用':'StoryMapEditor';element('#named-palette-panel').hidden=false;
    this.rails.trackEditor.reset();this.measuring=false;this.measurement=null;this.tool='select';this.route.clear();
  }
  /** 作品の保存時点と編集状態を比較する。@param なし @returns 未保存ならtrue */
  private hasUnsavedWork(): boolean {
    if (this.worldEditor?.workHistory) return this.worldEditor.hasUnsavedChanges();
    return this.dirty || !!this.worldEditor?.hasUnsavedChanges();
  }
  /** 未保存の編集を閉じる前に確認する。@param event 終了イベント @returns なし */
  private beforeUnload(event: BeforeUnloadEvent): void { if (this.hasUnsavedWork()) { event.preventDefault(); event.returnValue = ''; } }
  /** ショートカットキーを処理する。@param event キー入力 @returns なし */
  private keyboard(event: KeyboardEvent): void {
    if (this.worldActive) return;
    if(this.floorplan.buildingReview&&!document.querySelector('dialog[open]:not(.embedded-panel)')){if(event.key==='Escape'){event.preventDefault();this.floorplan.cancelBuildingReview();}else if(event.metaKey||event.ctrlKey||event.key==='Delete'||event.key==='Backspace')event.preventDefault();return;}
    if (document.querySelector('dialog[open]:not(.embedded-panel)')) { if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a' && !this.textFocused()) event.preventDefault(); return; }
    if (event.metaKey || event.ctrlKey) {
      const key = event.key.toLowerCase(); if ((key === 'c' || key === 'v') && this.textFocused()) return; const action = key === 'n' ? 'new' : key === 'o' ? 'open' : key === 's' ? event.shiftKey ? 'save-as' : 'save' : key === 'e' && event.shiftKey ? 'export' : key === 'z' ? event.shiftKey ? 'redo' : 'undo' : key === 'a' ? 'select-all' : key === 'c' ? 'copy' : key === 'v' ? 'paste' : undefined;
      if (action) { event.preventDefault(); this.menuAction(action); return; }
    }
    if (this.readOnly && (event.key === 'Delete' || event.key === 'Backspace')) { event.preventDefault(); return; }
    if (!this.created || event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.target instanceof HTMLTextAreaElement) return;
    try {
      if ((event.key === 'Delete' || event.key === 'Backspace') && this.rails.tunnelEditor.selection(this.rails.tunnelSurface())) { event.preventDefault(); this.rails.deleteTunnel(); return; }
      if (event.key === 'Enter' && !this.readOnly) { const result = this.rails.trackEditor.confirm(this.rails.trackSurface()); if (result.handled) { event.preventDefault(); if (result.issue) this.message(result.issue, true); else if (result.candidates && this.rails.applyTrackCandidates(result.candidates)) { this.rails.trackEditor.cancel(); this.update(); } return; } }
      if ((event.key === 'Delete' || event.key === 'Backspace') && this.rails.trackEditor.selection(this.rails.trackSurface())) { event.preventDefault(); this.rails.deleteTrack(); return; }
      if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); if (this.floorplan.plan()) void this.floorplan.remove().catch(this.saveError.bind(this)); else void this.removeSelected().catch(this.saveError.bind(this)); }
      if (event.key === 'Escape') { this.rails.tunnelEditor.reset(); this.rails.trackEditor.cancel(); if (this.commentTool) { this.commentTool = false; this.selectedComment = null; this.update(); return; } if (this.measuring) { this.measuring = false; this.measurement = null; this.update(); return; } if (this.tool === 'route') { this.endRoute(); return; } this.floorplan.cancel(); this.cancelGesture(); this.nameCells.clear(); this.editingLabel = null; this.floorplan.nameCells.clear(); this.floorplan.clearNameEdit(); this.floorplan.selection = null; this.editingFacility = null; this.selection = null; element('#context').hidden = true; this.update(); }
    } catch (error) { this.message((error as Error).message, true); }
  }
  /** 非同期保存の失敗を通知する。@param error 保存エラー @returns なし */
  private saveError(error: Error): void { this.message(error.message, true); }
  /** 一時探索を破棄して選択ツールへ戻る。@param なし @returns なし */
  private endRoute(): void { this.route.clear(); this.tool = 'select'; this.selection = null; this.update(); }
  /** ラベルをクリックで見つける。@param p セル @returns ラベルの選択情報 */
  private labelAt(p: Cell): Selection { return this.region.labelAt(p); }
  /** 指定地形の同種連続範囲を取得する。既存オブジェクトより選択優先度を下げる。@param p 分割セル @returns 地形選択、対象外ならnull */
  private terrainAt(p: Cell): Selection { return this.region.terrainAt(p); }
  /** 名称範囲のセルから対象を探す。@param p セル @returns 選択情報 */
  private nameRangeAt(p: Cell): Selection { return this.region.nameRangeAt(p); }
  /** セルの施設を上から見つける。@param p セル @returns 施設 */
  private facilityAt(p: Cell): Facility | undefined { return this.region.facilityAt(p); }
  /** ポインタが指す出入り口を表示上の大きさで探す。@param event ポインタイベント @returns 施設と出入り口番号 */
  private entranceAt(event: MouseEvent): { facility: Facility; index: number } | undefined { return this.region.entranceAt(event); }
  /** 行き先の名称を入力し、新規設置または改名する。@param at 設置セル @param id 既存行き先ID、省略なら新規 @returns 完了 */
  private async editDirection(at: Cell, id?: string): Promise<void> { await this.region.editDirection(at, id); }
  /** 行き先のホバー表示を閉じる。@param なし @returns なし */
  private hideDirectionTooltip(): void { element('#direction-tooltip').hidden = true; }
  /** 行き先名と警告理由をテキストとして表示する。@param event ポインタ @returns なし */
  private showDirectionTooltip(event: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect(), tooltip = element('#direction-tooltip');
    const marker = event.clientX - rect.left >= CANVAS_METRICS.rulerPx && event.clientY - rect.top >= CANVAS_METRICS.rulerPx ? directionAt(this.doc, this.pointerPosition(event), this.scale()) : undefined;
    if (!marker || this.gesture) { tooltip.hidden = true; return; }
    tooltip.textContent = marker.name + (marker.warning ? ' — ⚠️ 行き先の設置箇所の塗りが変更されたか、施設が重なっています。選択・編集で有効な場所へ移動すると解除します。' : '');
    tooltip.style.left = `${Math.max(8, Math.min(event.clientX + 12, window.innerWidth - 300))}px`; tooltip.style.top = `${Math.min(event.clientY + 16, window.innerHeight - 100)}px`; tooltip.hidden = false;
  }
  /** ドラッグ操作を開始する。@param event 開始イベント @returns なし */
  private down(event: PointerEvent): void {
    if (!this.created) return;
    if (!event.altKey && event.button === 0 && this.commentDown(event)) return;
    if (event.altKey && event.button === 0) { this.pan = { x: event.clientX, y: event.clientY, left: this.stage.scrollLeft, top: this.stage.scrollTop, moved: false }; this.canvas.setPointerCapture(event.pointerId); this.canvas.style.cursor = 'grabbing'; return; }
    if (this.measuring && event.button === 0) { const at = this.measurePoint(event); if (!at) return; this.measurement = { start: at, end: at, dragging: true, view: this.measureView() }; this.canvas.setPointerCapture(event.pointerId); this.requestRender(); return; }
    if (this.pastePending && event.button === 0) { this.pastePlaced(event); return; }
    const plan = this.floorplan.plan();
    if (!this.readOnly && plan && event.button === 0 && event.shiftKey && (event.metaKey || event.ctrlKey) && !this.measuring) {
      const rect=this.canvas.getBoundingClientRect(), at=canvasToGrid({x:event.clientX-rect.left,y:event.clientY-rect.top},{x:this.stage.scrollLeft,y:this.stage.scrollTop},this.scale(),plan.division), item=this.floorplan.copyItemAt(at);
      if (item) {
        let anchor: Cell, horizontal: boolean | undefined;
        if ('parentId' in item) { const wall=plan.walls.find(/** 親壁を探す。@param wall 壁 @returns 親か */ wall=>wall.id===item.parentId)!; const a=position(wall.start,plan.division),b=position(wall.end,plan.division),start=position(item.start,plan.division),end=position(item.end,plan.division);horizontal=a.y===b.y;anchor={x:a.x+(start.x+end.x)/2,y:a.y+(start.y+end.y)/2}; }
        else anchor=position(item.origin,plan.division);
        const step=this.scale()/plan.division;this.dragCopy={previous:this.copied,x:event.clientX,y:event.clientY,shiftX:(anchor.x-at.x)*step,shiftY:(anchor.y-at.y)*step};
        this.copied={item:structuredClone(item),horizontal,division:plan.division,meters:1,mode:'plan'};this.pastePending=true;this.canvas.setPointerCapture(event.pointerId);this.moveCopyDrag(event);return;
      }
    }
    if (this.rails.tunnelDown(event)) return;
    if (this.rails.trackDown(event)) return;
    if (this.readOnly && this.floorplan.plan()) { this.floorplan.selectReadOnly(event); return; }
    if (this.readOnly && this.tool !== 'route') { if(event.button===0){const p=this.at(event);if(this.inside(p)){const facility=this.facilityAt(p);this.selection=facility?{kind:'facility',id:facility.id}:this.labelAt(p)??this.nameRangeAt(p)??this.terrainAt(p);this.update();}} return; }
    if (this.floorplan.plan()) { void this.floorplan.down(event).catch(this.saveError.bind(this)); return; }
    if (event.button !== 0) return; element('#context').hidden = true; this.canvas.focus();
    const p = this.at(event), rect = this.canvas.getBoundingClientRect(), localX = event.clientX - rect.left, localY = event.clientY - rect.top;
    this.hideDirectionTooltip();
    if (this.tool === 'route') { if (localX >= CANVAS_METRICS.rulerPx && localY >= CANVAS_METRICS.rulerPx && this.inside(p)) this.route.click(this.doc, key(p.x,p.y), this.update.bind(this)); return; }
    if (this.tool === 'select' && event.shiftKey && !event.metaKey && !event.ctrlKey && !this.editingFacility && localX >= CANVAS_METRICS.rulerPx && localY >= CANVAS_METRICS.rulerPx && this.inside(p)) {
      const facility = this.facilityAt(p), hit = this.labelAt(p) ?? (facility ? { kind: 'facility' as const, id: facility.id } : this.nameRangeAt(p));
      if (hit && 'id' in hit) { const ids = new Set(this.selection?.kind === 'multiple' ? this.selection.ids : this.selection && 'id' in this.selection && this.selection.kind !== 'direction' ? [this.selection.id] : []); if (ids.has(hit.id)) ids.delete(hit.id); else ids.add(hit.id); this.selectMultiple([...ids]); this.update(); return; }
    }
    const marker = !this.editingFacility && localX >= CANVAS_METRICS.rulerPx && localY >= CANVAS_METRICS.rulerPx ? directionAt(this.doc, this.pointerPosition(event), this.scale()) : undefined;
    if (!this.editingFacility && localX >= CANVAS_METRICS.rulerPx && localY >= CANVAS_METRICS.rulerPx && this.inside(p) && this.tool === 'direction') { void this.editDirection(this.pointerPosition(event), marker?.id).catch(this.saveError.bind(this)); return; }
    if (marker && this.tool === 'select') {
      this.selection = { kind: 'direction', id: marker.id }; this.gesture = { mode: 'direction', start: p, last: p, before: editSnapshot(this.doc), target: marker.id, fine: true, erase: false };
      this.canvas.setPointerCapture(event.pointerId); this.update(); return;
    }
    const erasingMarker = marker && this.tool === 'erase' && this.eraseTargets.has('directions');
    const entrance = !erasingMarker && this.tool !== 'track-point' && !this.editingFacility && !event.metaKey && !event.ctrlKey ? this.entranceAt(event) : undefined;
    if (entrance) {
      this.selection = { kind: 'facility', id: entrance.facility.id }; this.tool = 'select';
      this.gesture = { mode: 'entrance', start: p, last: p, before: editSnapshot(this.doc), target: entrance.facility.id, entranceIndex: entrance.index, fine: true, erase: false };
      this.canvas.setPointerCapture(event.pointerId); this.update(); return;
    }
    if (!isBrushReplay(event) && localY < CANVAS_METRICS.rulerPx && localX > CANVAS_METRICS.rulerPx && p.x >= 0 && p.x < this.doc.cols * this.doc.division) { this.selection = selectLine(this.selection?.kind === 'line' ? this.selection : null, 'x', Math.floor(p.x / this.doc.division), event.shiftKey); this.editingFacility = null; this.update(); return; }
    if (!isBrushReplay(event) && localX < CANVAS_METRICS.rulerPx && localY > CANVAS_METRICS.rulerPx && p.y >= 0 && p.y < this.doc.rows * this.doc.division) { this.selection = selectLine(this.selection?.kind === 'line' ? this.selection : null, 'y', Math.floor(p.y / this.doc.division), event.shiftKey); this.editingFacility = null; this.update(); return; }
    if (!this.inside(p)) return;
    if (this.selection?.kind === 'all') this.selection = null;
    const before = this.tool === 'select' || this.editingFacility ? this.doc : editSnapshot(this.doc), n = this.doc.division;
    if (this.editingFacility) this.gesture = { mode: 'shape', start: p, last: p, before, target: this.editingFacility, fine: true, erase: event.shiftKey };
    else if (this.tool === 'facility' || this.tool === 'station') {
      try { const facility = addFacility(this.doc, Math.floor(p.x / n), Math.floor(p.y / n), this.tool); this.selection = { kind: 'facility', id: facility.id }; this.tool = 'select'; this.commit(before); }
      catch (error) { this.message((error as Error).message, true); } return;
    }
    else if (this.tool === 'stairs') this.gesture = { mode: 'stairs-range', start: p, last: p, before, fine: true, erase: false };
    else if (this.tool === 'name' || this.tool === 'name-brush') {
      for (const label of this.doc.labels) if (label.id === this.editingLabel) this.nameCells = new Set(label.cells);
      if (event.altKey) { updateNameRangeCells(this.nameCells, connectedPaint(this.doc, key(p.x, p.y)), false); this.update(); return; }
      this.gesture = { mode: this.tool === 'name' ? 'range' : 'paint', start: p, last: p, before, fine: false, erase: event.shiftKey };
    } else if (this.tool !== 'select') this.gesture = { mode: 'paint', start: p, last: p, before, fine: false, erase: false };
    else {
      const selected = this.selected();
      if (selected && !('origin' in selected) && rectangularName(selected.cells) && !event.metaKey && !event.ctrlKey) {
        const b = bounds(selected.cells), at = this.pointerPosition(event), step = this.scale() / n;
        if (handleHit((at.x - b.x - b.width) * step, (at.y - b.y - b.height) * step)) this.gesture = { mode: 'name-resize', start: p, last: p, before, initial: structuredClone(selected), fine: true, erase: false };
      }
      if (selected && 'origin' in selected && rectangularName(selected.cells) && !event.metaKey && !event.ctrlKey) {
        const b = bounds(facilityCells(selected, n)), at = this.pointerPosition(event), step = this.scale() / n;
        if (handleHit((at.x - b.x - b.width) * step, (at.y - b.y - b.height) * step)) this.gesture = { mode: 'resize', start: p, last: p, before, target: selected.id, initial: regionFacilitySnapshot(selected), fine: event.shiftKey, erase: false };
      }
      if (!this.gesture) {
        const facility = this.facilityAt(p), textLabel = this.labelAt(p), label = textLabel ?? this.nameRangeAt(p), modifying = event.metaKey || event.ctrlKey;
        const prefersRange = label?.kind === 'label' && (textLabel?.kind === 'label' || this.selection?.kind === 'label' && this.selection.id === label.id);
        if (facility && !modifying && !prefersRange) {
          this.selection = { kind: 'facility', id: facility.id };
          this.gesture = { mode: 'move', start: p, last: p, before, target: facility.id, initial: regionFacilitySnapshot(facility), fine: event.shiftKey, erase: false };
        } else if (modifying && !prefersRange && (facility || label?.kind === 'facility')) {
          const target = label?.kind === 'facility' ? label.id : facility!.id;
          this.selection = { kind: 'facility', id: target };
          this.gesture = { mode: 'label', start: p, last: p, before, target, initial: this.selected() && 'origin' in this.selected()! ? regionFacilitySnapshot(this.selected() as Facility) : structuredClone(this.selected()), fine: true, erase: false };
        } else if (label && label.kind !== 'facility') { this.selection = label; this.gesture = { mode: modifying ? 'label' : 'name-move', start: p, last: p, before, target: 'id' in label ? label.id : undefined, initial: this.selected() && 'origin' in this.selected()! ? regionFacilitySnapshot(this.selected() as Facility) : structuredClone(this.selected()), fine: modifying || event.shiftKey, erase: false }; }
        else { const facility = this.facilityAt(p); this.selection = facility ? { kind: 'facility', id: facility.id } : this.terrainAt(p); }
      }
    }
    if (this.gesture) {
      if (before === this.doc) this.gesture.before = editSnapshot(this.doc, undefined, this.gesture.target ?? (this.selection && 'id' in this.selection ? this.selection.id : undefined));
      if (this.gesture.target && ['shape', 'resize', 'move'].includes(this.gesture.mode)) { const target = this.doc.facilities.find(this.matchesGesture.bind(this)); if (target) this.gesture.placement = createPlacementCheck(this.doc, target); }
      this.canvas.setPointerCapture(event.pointerId); this.applyStroke(p);
    }
    this.update();
  }
  /** ホバー対象の名称範囲を照合する。@param id 対象ID @param label 名称範囲 @returns 一致するか */
  private hoverLabel(id: string, label: NameRange): boolean { return label.id === id; }
  /** ポインタの移動を編集へ反映する。@param event 移動イベント @returns なし */
  private move(event: PointerEvent): void {
    if (!this.created) return;
    if (this.commentDrag) { const view = this.floorplan.plan() ?? this.doc, at = this.commentPoint(event); if (at.x >= 0 && at.y >= 0 && at.x < view.cols * view.division && at.y < view.rows * view.division) { const comment = this.doc.workComments!.data.comments.find(/** 移動対象を探す。@param item コメント @returns 一致か */ item => item.commentId === this.commentDrag!.id)!; comment.position = point(at.x, at.y, view.division); this.update(); } return; }
    if (this.dragCopy) { this.moveCopyDrag(event); return; }
    if (this.measuring && this.measurement?.dragging) { const at = this.measurePoint(event, true); if (at) this.measurement.end = at; this.requestRender(); return; }
    this.pasteGuidePointer={clientX:event.clientX,clientY:event.clientY};if(this.pastePending&&!this.pan){this.hideDirectionTooltip();this.requestRender();return;}
    if (this.pan) { const dx = event.clientX - this.pan.x, dy = event.clientY - this.pan.y; this.pan.moved ||= Math.hypot(dx, dy) > 3; this.stage.scrollTo(this.pan.left - dx, this.pan.top - dy); this.render(); return; }
    if (this.readOnly) return;
    if (this.rails.tunnelMove(event)) return;
    if (this.rails.trackMove(event)) return;
    if (this.floorplan.plan()) { this.hideDirectionTooltip(); this.floorplan.move(event); return; }
    this.showDirectionTooltip(event);
    const hoverCell = this.at(event), hoverFacility = this.facilityAt(hoverCell), hoverRange = this.nameRangeAt(hoverCell), hoverItem = hoverFacility ?? (hoverRange && 'id' in hoverRange ? this.doc.labels.find(this.hoverLabel.bind(this, hoverRange.id)) : undefined);
    this.canvas.title = hoverItem?.paletteId ? paletteColor(this.doc, 'map', hoverItem.paletteId).name : '';
    this.canvas.style.cursor = event.altKey ? 'grab' : this.gesture?.mode === 'entrance' ? 'grabbing' : !this.editingFacility && this.entranceAt(event) ? 'grab' : '';
    const raw = this.at(event); if (this.inside(raw)) { const p = point(raw.x, raw.y, this.doc.division); element('#coordinates').textContent = `列${columnName(p.X)} · 行${p.Y + 1} / X=${p.X} SX=${p.SX} Y=${p.Y} SY=${p.SY}`; }
    if (!this.gesture) return; const p = this.clamp(raw), g = this.gesture;
    if (g.mode === 'direction') {
      this.hideDirectionTooltip();
      const marker = this.doc.directions.find(this.matchesGesture.bind(this));
      if (marker) {
        if (!this.inside(raw) || !moveDirection(this.doc, marker, this.pointerPosition(event))) g.invalid = '行き先の丸が、施設・水域を除く塗りのある場所に重なる位置へ移動してください。';
        else g.invalid = undefined;
      }
      this.inspector();
    } else if (g.mode === 'entrance') {
      const facility = this.doc.facilities.find(this.matchesGesture.bind(this));
      if (facility && g.entranceIndex !== undefined) {
        const at = this.pointerPosition(event), origin = position(facility.origin, this.doc.division), previous = facility.entrances[g.entranceIndex];
        facility.entrances[g.entranceIndex] = nearestEntrance(facility, this.doc.division, { x: (at.x - origin.x) / this.doc.division, y: (at.y - origin.y) / this.doc.division }, previous.side);
      }
    } else if (g.mode === 'paint' || g.mode === 'shape') {
      const dx = p.x - g.last.x, dy = p.y - g.last.y, count = Math.max(Math.abs(dx), Math.abs(dy));
      const facility = g.mode === 'shape' ? this.doc.facilities.find(this.matchesGesture.bind(this)) : undefined, previous = facility?.cells;
      for (let i = 1; i <= count; i++) this.applyStroke({ x: Math.round(g.last.x + dx * i / count), y: Math.round(g.last.y + dy * i / count) }, false);
      if (facility && facility.cells !== previous) recenterFacility(facility, this.doc.division);
    } else if (g.mode === 'move' && g.initial && 'origin' in g.initial) {
      const facility = this.doc.facilities.find(this.matchesGesture.bind(this)); if (facility) {
        const origin = position(g.initial.origin, this.doc.division), b = bounds(g.initial.cells), step = 1;
        const x = Math.round((origin.x + p.x - g.start.x) / step) * step, y = Math.round((origin.y + p.y - g.start.y) / step) * step;
        g.invalid = undefined;
        if (x + b.x >= 0 && y + b.y >= 0 && x + b.x + b.width <= this.doc.cols * this.doc.division && y + b.y + b.height <= this.doc.rows * this.doc.division) {
          const candidate = { ...facility, origin: point(x, y, this.doc.division) }; g.invalid = g.placement!(candidate);
          if (!g.invalid) { facility.origin = candidate.origin; const label = position(g.initial.label, this.doc.division), target = this.clamp({ x: label.x + x - origin.x, y: label.y + y - origin.y }); facility.label = point(target.x, target.y, this.doc.division); }
        } else g.invalid = 'マップの範囲外に出るため、移動を取り消しました。';
      }
    } else if (g.mode === 'resize' && g.initial && 'origin' in g.initial) {
      const facility = this.doc.facilities.find(this.matchesGesture.bind(this)); if (facility) {
        const origin = position(facility.origin, this.doc.division), b = bounds(g.initial.cells), cells = rectangle({ x: b.x, y: b.y }, { x: Math.max(b.x, p.x - origin.x), y: Math.max(b.y, p.y - origin.y) });
        g.invalid = g.placement!({ ...facility, cells }); if (!g.invalid) { facility.cells = cells; recenterFacility(facility, this.doc.division); }
      }
    } else if (g.mode === 'name-resize' && g.initial && !('origin' in g.initial)) {
      const target = this.selected(); if (target && !('origin' in target)) Object.assign(target, transformNameRange(g.initial, 'resize', p, g.start, this.doc, 'map'));
    } else if (g.mode === 'name-move' && g.initial && !('origin' in g.initial)) {
      const target = this.selected(); if (target && !('origin' in target)) { try { Object.assign(target, transformNameRange(g.initial, 'move', p, g.start, this.doc, 'map')); g.invalid = undefined; } catch (error) { g.invalid = (error as Error).message; } }
    } else if (g.mode === 'label' && g.initial) {
      const object = this.selected(); if (object) { if (!('origin' in object) && !('origin' in g.initial)) Object.assign(object, transformNameRange(g.initial, 'label', p, g.start, this.doc, 'map')); else { const at = position(g.initial.label, this.doc.division); const target = this.clamp({ x: at.x + p.x - g.start.x, y: at.y + p.y - g.start.y }); if (!('kind' in object) || object.kind !== 'station' || stationLabelOverlaps(object, this.doc.division, target)) object.label = point(target.x, target.y, this.doc.division); } }
    }
    g.last = p; this.render();
  }
  /** ドラッグ対象のIDを判定する。@param item 対象 @returns 一致可否 */
  private matchesGesture(item: { id: string }): boolean { return item.id === this.gesture?.target; }
  /** ブラシの一地点を適用する。@param p セル位置 @param finalize 名称と出入り口も更新するか @returns なし */
  private applyStroke(p: Cell, finalize = true): void {
    const g = this.gesture; if (!g) return;
    if (g.mode === 'shape') {
      const facility = this.doc.facilities.find(this.matchesGesture.bind(this)); if (!facility) return;
      const origin = position(facility.origin, this.doc.division), cells = shapeStroke(facility.cells, origin, p, this.doc.division, this.brushSize, g.erase, this.doc.cols, this.doc.rows);
      if (cells === facility.cells) { g.invalid = undefined; return; }
      g.invalid = g.placement!({ ...facility, cells });
      if (!g.invalid) { facility.cells = cells; if (finalize) recenterFacility(facility, this.doc.division); } return;
    }
    if (g.mode !== 'paint') return;
    const size = g.fine ? 1 : this.tool === 'stairs' || this.tool === 'stairs-erase' ? this.doc.division : this.brushSize;
    const stairs = this.tool === 'stairs' || this.tool === 'stairs-erase';
    const start = stairs ? { x: Math.floor(p.x / size) * size, y: Math.floor(p.y / size) * size } : { x: p.x - Math.floor((size - 1) / 2), y: p.y - Math.floor((size - 1) / 2) };
    for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) {
      if (!this.inside({ x: start.x + dx, y: start.y + dy })) continue;
      const value = key(start.x + dx, start.y + dy);
      if (this.tool === 'name-brush') updateNameRangeCells(this.nameCells, [value], g.erase);
      else if (this.tool === 'erase') {
        eraseEnvironment(this.doc, value, this.eraseTargets);
        if (this.eraseTargets.has('tracks')) eraseTrackCell(this.doc, cell(value));
        if (this.eraseTargets.has('tracks')) delete this.doc.tracks[value];
        if (this.eraseTargets.has('track-points')) eraseTrackPoint(this.doc, value);
        if (this.eraseTargets.has('directions')) {
          const remaining = [];
          for (const marker of this.doc.directions) if (directionCell(marker, this.doc.division) !== value) remaining.push(marker);
          this.doc.directions = remaining;
        }
        if (this.eraseTargets.has('stairs')) delete this.doc.stairs[value];
      }
      else if (isEnvironmentTool(this.tool)) paintEnvironment(this.doc, value, this.tool);
      else if (this.tool === 'stairs') paintStairs(this.doc, value, element<HTMLSelectElement>('#stairs-direction').value === 'vertical' ? 'vertical' : 'horizontal');
      else if (this.tool === 'stairs-erase') delete this.doc.stairs[value];
      if (this.tool === 'erase' || this.tool === 'stairs-erase') invalidateMapCell(this.doc, value);

    }
  }
  /** 既存名称の範囲編集を反映し、一時表示を解消する。@param なし @returns なし */
  private finishNameEdit(): void {
    for (const label of this.doc.labels) if (label.id === this.editingLabel) {
      if (!applyNameRangeCells(label, this.nameCells, this.doc.division, 'map')) this.message('名称範囲をすべて消去することはできません。削除は対象の削除操作を使用してください。', true);
    }
    this.nameCells.clear();
  }
  /** 複製ドラッグの保持点を考慮して配置候補を更新する。@param event ポインタ @returns なし */
  private moveCopyDrag(event: PointerEvent): void {
    const drag=this.dragCopy; if(!drag)return;
    this.pasteGuidePointer={clientX:event.clientX+drag.shiftX,clientY:event.clientY+drag.shiftY};this.requestRender();
  }
  /** 複製ドラッグを終了して直前のクリップボードを復元する。@param event 終了ポインタ @returns なし */
  private finishCopyDrag(event: PointerEvent): void {
    const drag=this.dragCopy; if(!drag)return;this.moveCopyDrag(event);this.updatePastePreview();
    if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)>=4 && this.pastePreview && !this.pastePreview.issue) this.pasteObjectPreviewAtPointer();
    else if(this.pastePreview?.issue) this.message(this.pastePreview.issue,true);
    this.dragCopy=null;this.copied=drag.previous;this.pastePending=false;this.pastePreview=null;this.hidePasteGuide();if(this.canvas.hasPointerCapture(event.pointerId))this.canvas.releasePointerCapture(event.pointerId);this.update();
  }
  /** 現在のガイド位置を確定処理へ渡す。@param なし @returns なし */
  private pasteObjectPreviewAtPointer(): void {
    const p=this.pasteGuidePointer;if(!p)return;this.pasteObjectPreview(new PointerEvent('pointerup',{clientX:p.clientX,clientY:p.clientY}));
  }
  /** ドラッグを確定する。@param event 終了イベント @returns なし */
  private up(event: PointerEvent): void {
    if (this.commentDrag) { const before = this.commentDrag.before; this.commentDrag = null; if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId); this.commit(before); return; }
    if (this.dragCopy) { this.finishCopyDrag(event); return; }
    if (this.measuring && this.measurement?.dragging) { const at = this.measurePoint(event, true); if (at) this.measurement.end = at; this.measurement.dragging = false; if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId); this.requestRender(); return; }
    if (this.pan) { const moved = this.pan.moved; this.pan = null; this.canvas.style.cursor = ''; if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
      if (!moved && !this.floorplan.plan() && (this.tool === 'name' || this.tool === 'name-brush')) { const p = this.at(event); if (this.inside(p)) updateNameRangeCells(this.nameCells, connectedPaint(this.doc, key(p.x, p.y)), false); this.update(); } return; }
    if (this.readOnly) return;
    if (this.rails.tunnelUp(event)) return;
    if (this.rails.trackUp(event)) return;
    if (this.floorplan.plan()) { void this.floorplan.up(event).catch(this.saveError.bind(this)); return; }
    if (!this.gesture) return; const g = this.gesture;
    if (g.mode === 'stairs-range') for (const value of rectangle(g.start, this.clamp(this.at(event)))) paintStairs(this.doc, value, element<HTMLSelectElement>('#stairs-direction').value === 'vertical' ? 'vertical' : 'horizontal');
    if (g.mode === 'range') updateNameRangeCells(this.nameCells, rectangle(g.start, this.clamp(this.at(event))), g.erase);
    if ((g.mode === 'range' || g.mode === 'paint' && this.tool === 'name-brush') && this.editingLabel) this.finishNameEdit();
    this.gesture = null; if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
    // 通常の塗りは施設や軌道の配置に触れない。軌道を消した場合は残った線分も検証する。
    const needsPlacementCheck = g.mode !== 'paint' || (this.doc.trackLines?.length ?? 0) !== (g.before.trackLines?.length ?? 0);
    const invalid = g.invalid ?? (needsPlacementCheck ? stationsError(this.doc) : undefined);
    if (invalid) { this.doc = g.before; this.update(); this.message(invalid, true); return; }
    this.commit(g.before);
  }
  /** 中断された編集を元へ戻す。@param なし @returns なし */
  private cancelGesture(): void { if (this.commentDrag) { this.doc = this.commentDrag.before; this.commentDrag = null; } this.rails.cancelGesture(); if(this.dragCopy){this.copied=this.dragCopy.previous;this.dragCopy=null;this.pastePreview=null;this.hidePasteGuide();} if (this.measurement?.dragging) this.measurement = null; this.lineBrush.cancel(); this.pastePending = false; this.pan = null; this.canvas.style.cursor = '';  this.floorplan.cancel(); if (this.gesture) this.doc = this.gesture.before; this.gesture = null; this.update(); }
  /** 対象に合わせた右クリックメニューを開く。@param event 右クリック @returns なし */
  private contextMenu(event: MouseEvent): void {
    this.selectedComment = null;
    if(this.readOnly){event.preventDefault();return;}
    if (!this.created) { event.preventDefault(); return; }
    if (this.rails.tunnelEditor.cancel()) { event.preventDefault(); element('#context').hidden = true; this.update(); return; }
    if (this.rails.trackEditor.cancelPending()) { event.preventDefault(); element('#context').hidden = true; this.update(); return; }
    if (this.floorplan.plan()) { this.floorplan.context(event); return; }
    event.preventDefault(); const rect = this.canvas.getBoundingClientRect(), p = this.at(event), menu = element('#context');
    if (event.clientY - rect.top < CANVAS_METRICS.rulerPx) this.selection = selectLine(this.selection?.kind === 'line' ? this.selection : null, 'x', Math.floor(p.x / this.doc.division), event.shiftKey, true);
    else if (event.clientX - rect.left < CANVAS_METRICS.rulerPx) this.selection = selectLine(this.selection?.kind === 'line' ? this.selection : null, 'y', Math.floor(p.y / this.doc.division), event.shiftKey, true);
    else if (this.selection?.kind !== 'multiple' && !(this.selection?.kind === 'line' && lineContainsCell(this.selection, p, this.doc.division))) { const marker = directionAt(this.doc, this.pointerPosition(event), this.scale()), facility = this.entranceAt(event)?.facility ?? this.facilityAt(p); if (marker) this.selection = { kind: 'direction', id: marker.id }; else if (facility) this.selection = { kind: 'facility', id: facility.id }; else this.selection = this.labelAt(p) ?? this.nameRangeAt(p) ?? this.terrainAt(p); }
    this.update(); menu.replaceChildren();
    if (this.selection?.kind === 'line') this.actionButton(menu, 'delete', this.selection.axis === 'x' ? '列を削除' : '行を削除');
    else if (this.selection?.kind === 'multiple') { this.actionButton(menu, 'bulk-font', '文字サイズを統一'); this.actionButton(menu, 'palette-select', 'パレットから色を選択'); this.actionButton(menu, 'delete', '選択した対象を削除'); }
    else if (this.selection?.kind === 'direction') { this.actionButton(menu, 'direction-name', '文字を変更'); if (this.selectedDirection()?.showLabel) this.actionButton(menu, 'direction-font', 'フォントサイズ'); this.actionButton(menu, 'delete', '削除'); }
    else if (this.selection?.kind === 'terrain') this.actionButton(menu, 'terrain-to-name', '名称範囲に変換');
    else if (this.selection) { this.actionButton(menu, 'object-name', '名称を設定'); this.actionButton(menu, 'font', 'フォントサイズ'); if (this.selection.kind === 'facility') {
      const target = this.selected(); if (target && 'origin' in target) this.planAction(menu, target);
      this.actionButton(menu, 'shape', 'ブラシで形状を変更');
      const object = this.selected(); if (object && 'origin' in object && (object.floorplan || object.floorplanId)) this.actionButton(menu, 'floorplan-delete', '間取りデータを削除');
      if (object && 'origin' in object && object.kind !== 'station') this.actionButton(menu, 'color', '登場／未登場を切替');
      this.actionButton(menu, 'add-entrance', object && 'origin' in object && !object.entrances.length ? 'メインの出入り口を追加' : '追加の出入り口を追加', !!object && 'origin' in object && object.entrances.length >= 4);
    } else if (this.selection.kind === 'label') this.actionButton(menu, 'edit-range', '名称範囲を編集'); this.actionButton(menu, 'delete', '削除'); }
    this.actionButton(menu, 'copy', 'コピー', !this.copyTarget()); this.actionButton(menu, 'paste', 'ペースト', !this.canPaste());
    if (!menu.children.length) return; menu.hidden = false;
    menu.style.left = `${Math.max(0, Math.min(event.clientX, window.innerWidth - menu.offsetWidth))}px`; menu.style.top = `${Math.max(0, Math.min(event.clientY, window.innerHeight - menu.offsetHeight))}px`;
  }
  /** 施設・駅パレットのドラッグを開始する。@param event ドラッグ @returns なし */
  private dragStart(event: DragEvent): void { event.dataTransfer?.setData('text/plain', `storymap:${((event.currentTarget as HTMLElement).dataset.tool ?? (event.currentTarget as HTMLElement).dataset.planTool)}`); }
  /** キャンバスへのドロップを受け付ける。@param event ドラッグ @returns なし */
  private dragOver(event: DragEvent): void { if(this.readOnly){event.preventDefault();return;} event.preventDefault(); if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'; }
  /** 施設を指定セルへドロップする。@param event ドロップ @returns なし */
  private drop(event: DragEvent): void { if(this.readOnly){event.preventDefault();return;}
    if(this.floorplan.buildingReview){event.preventDefault();return;}
    event.preventDefault(); if (!this.created) return; if (this.floorplan.plan()) { void this.floorplan.drop(event).catch(this.saveError.bind(this)); return; } const data = event.dataTransfer?.getData('text/plain'); if (data !== 'storymap:facility' && data !== 'storymap:station') return;
    const p = this.at(event); if (!this.inside(p)) return; const before = editSnapshot(this.doc);
    try { const facility = addFacility(this.doc, Math.floor(p.x / this.doc.division), Math.floor(p.y / this.doc.division), data === 'storymap:station' ? 'station' : 'facility');
      this.selection = { kind: 'facility', id: facility.id }; this.tool = 'select'; this.commit(before);
    } catch (error) { this.message((error as Error).message, true); }
  }
}
