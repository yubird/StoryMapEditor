/**
 * @file 作品の開閉、地域への入退場と編集セッションの状態を管理する。
 * @see [作品の編集と保存の全体設計](../../docs/specs/architecture.md)
 * @see [作業領域](../../docs/specs/L2/io.workspace.md)
 * @see [地域と間取りの入場制限](../../docs/specs/L4/ui.region-entry.md)
 */
import { difference } from '../features/history/history.ts';
import { cloneDrawing, tileDrawing } from '../models/tile-layer.ts';
import { resetSelectionFilter } from '../features/selection-filter/model.ts';
import type { Floorplan } from '../features/floorplan/model.ts';
import { exceedsCeiling } from '../modes/floorplan/fixture-review.ts';
import type { BuildingUpdates } from '../features/floorplan/building-updates.ts';
import { PlacementClipboard } from './placement-clipboard.ts';
import { ExtensionPanels } from './extension-panels.ts';
import { WorkHistoryController } from './work-history.ts';
import { RailTools } from './track-tunnel-tools.ts';
import { ProjectSave } from '../features/persistence/files.ts';
import { ProjectFiles, readProject } from './project-files.ts';
import { EditorFeedback } from './editor-feedback.ts';
import { element } from '../utils/element.ts';
import { createWorldDialog } from '../features/world/creation.ts';
import { prepareTerrainWork } from '../modes/world/work-storage.ts';
import { showWorld } from '../modes/world/view.ts';
import { facilityIndex } from '../features/persistence/work-session.ts';
import { readRegionFloorplan, type PreparedFloorplans, type RegionEntry } from '../features/persistence/region-read.ts';
import type { WorldEditor } from '../modes/world/editor.ts';
import { normalizeFurnitureNames } from '../features/placed-assets/furniture-name-history.ts';
import { RegionRoute } from '../features/routing/search-session.ts';
import { PaletteEditor } from '../features/palette/editor.ts';
import type { PresetCollection } from '../features/fixture-presets/model.ts';
import { BrushLineTool } from '../features/brush/drawing-tool.ts';
import { invalidateFloorplanRendering } from '../features/floorplan/render-cache.ts';
import { type EditorCommand } from '../models/commands.ts';
import { FloorplanEditor } from '../modes/floorplan/editor.ts';
import { InputDialog } from '../components/dialog.ts';
import { type Facility, type MapDocument } from '../models/map.ts';
import { createDocument } from '../features/map/document.ts';
import { History } from '../features/history/history.ts';
import { invalidateMapRendering } from '../features/canvas/render.ts';
import { PackageStore } from '../features/persistence/package-store.ts';
import { packageFloorplanIds, packageMapDocument } from '../features/persistence/package-file.ts';

interface SessionEditor {
  readonly panels: ExtensionPanels;
  readonly dialog: InputDialog;
  readonly route: RegionRoute;
  readonly rails: RailTools;
  readonly floorplan: FloorplanEditor;
  readonly history: History;
  prepareBuildings(): ReturnType<BuildingUpdates['prepare']>;
  readonly lineBrush: BrushLineTool;
  readonly feedback: EditorFeedback;
  readonly paletteEditor: PaletteEditor;
  readonly workHistory: WorkHistoryController;
  readonly stage: HTMLElement;
  readonly clipboard: PlacementClipboard;
  readonly files: ProjectFiles;
  doc: MapDocument;
  created: boolean;
  dirty: boolean;
  modeBaseline: string | number | null;
  modeBaselineDirty: boolean;
  mapView: MapDocument['viewport'] | null;
  zoom: number;
  switchingMode: boolean;
  brushSize: number;
  resetEditingTools(): void;
  resetRegionTools(): void;
  refreshPackageValidation(verified?: { source: PackageStore; plans: readonly string[] }): void;
  update(): void;
  menuAction(action: EditorCommand): void;
  refreshPanel(): Promise<boolean>;
  render(): void;
  resetView(): void;
  cancelGesture(keepRouteDraft?: boolean): void;
  syncCommandState(): void;
  message(message: string, error?: boolean): void;
  floorplanSnapshot(facility: Facility): string | number;
  clearCommentSelection(): void;
  clearRegionSelection(): void;
}

/** 作品ファイルとワールド・地域間の入退場を管理する。 */
export class EditorDocumentSession {
  worldActive = false;
  worldEditor: WorldEditor | null = null;
  workRegion: { id: string; worldName: string } | null = null;
  private preparedFloorplans?: PreparedFloorplans;
  packageStore: PackageStore | null = null;
  packageIds = new Map<string, string>();
  packageSources = new Map<string, PackageStore>();

  /**
   * 文書操作を編集画面につなぐ。
   * @param editor 編集画面との接続
   * @returns なし
   */
  constructor(private readonly editor: SessionEditor) {}

  /**
   * 入場・コピー・照会に必要な検証済みの間取りを読む。
   * @param facility 未展開の施設
   * @param other 照会対象が別地域の場合の読取元
   * @returns 間取り全階
   */
  async readFloorplan(
    facility: Facility,
    other?: { document: MapDocument; sources: ReadonlyMap<string, PackageStore> },
  ): Promise<Floorplan> {
    if (other) {
      return readRegionFloorplan(other.document, facility, other.sources, undefined, this.worldEditor?.workSession);
    }
    if (!this.packageStore) {
      throw new Error('間取りの保存元がありません。');
    }
    return readRegionFloorplan(
      this.editor.doc,
      facility,
      this.packageSources,
      this.preparedFloorplans,
      this.worldEditor?.workSession,
    );
  }

  /**
   * 未保存の全階を作業領域から復元できるか調べる。
   * @param facility 対象施設
   * @returns 退避済みか
   */
  hasDraftFloorplan(facility: Facility): boolean {
    return !!facility.floorplanId && !!this.worldEditor?.workSession?.hasFloorplan(facility.floorplanId);
  }

  /**
   * 画面はそのままに、離れる施設を索引に置き換えた地域を用意する。
   * @param needsWrite 退出前に編集内容の確定が必要か
   * @returns 退出成功後に使える地域
   */
  async prepareFloorplanExit(needsWrite: boolean): Promise<MapDocument> {
    const doc = this.editor.doc;
    const active = this.editor.floorplan.facility();
    if (!active?.floorplan || !this.worldEditor?.usesDrafts() || !this.workRegion) {
      return doc;
    }
    if (needsWrite) {
      await this.stageCurrentRegion(false);
    }
    const facilities = doc.facilities.slice();
    facilities[facilities.indexOf(active)] = facilityIndex(active);
    return { ...doc, facilities };
  }

  /**
   * この作品への入力と保存を許可できるか調べる。
   * @param なし
   * @returns 作業データの異常で停止中か
   */
  get stopped(): boolean {
    return !!this.worldEditor?.workSession?.stopped;
  }

  /**
   * 作品を開くごとに停止の通知を接続する。
   * @param なし
   * @returns なし
   */
  private watchSession(): void {
    const world = this.worldEditor;
    const session = world?.workSession;
    if (!world || !session) {
      return;
    }
    session.onStop =
      /**
       * 停止した作品だけをロックする。
       * @param error 最初の失敗
       * @returns なし
       */
      error => {
        if (this.worldEditor !== world) {
          return;
        }
        element<HTMLElement>('.shell').inert = true;
        world.setHistoryBusy(true);
        this.editor.panels.setInert(true);
        this.editor.message(error.message, true);
        this.editor.syncCommandState();
      };
  }

  /**
   * 作品と一緒に停止状態を解放する。
   * @param なし
   * @returns なし
   */
  private releaseWorld(): void {
    if (this.stopped) {
      element<HTMLElement>('.shell').inert = false;
      this.editor.panels.setInert(false);
    }
    this.worldEditor?.dispose();
    this.worldEditor = null;
  }

  /**
   * 全モードで作品の切替前に未保存の編集を確認し、必要なら保存する。
   * @param action 続ける操作
   * @param indicator 読込中だけ一時的に閉じる進捗画面
   * @returns 続行、保存後の続行、または操作の中止
   */
  private async confirmUnsaved(
    action: '作成' | '開く' | '閉じる',
    indicator?: HTMLDialogElement,
  ): Promise<'continue' | 'saved' | 'stop'> {
    if (!this.hasUnsavedWork()) {
      return 'continue';
    }
    if (indicator) {
      this.editor.feedback.finishLoading(indicator);
    }
    const title = { 作成: '新しい作品を作成', 開く: '作品を開く', 閉じる: '作品を閉じる' }[action];
    const answer = await this.editor.dialog.open(title, [], '現在の作品に保存していない編集があります。', undefined, {
      secondary: `保存せず${action}`,
      submit: this.worldEditor && !this.stopped ? `保存して${action}` : null,
    });
    if (!answer) {
      if (indicator) {
        this.editor.message('読み込みをキャンセルしました。');
      }
      return 'stop';
    }
    if (!answer.secondary) {
      const saved = this.worldActive ? await this.worldEditor!.save('save') : await this.save();
      if (!saved || this.hasUnsavedWork()) {
        return 'stop';
      }
    }
    if (indicator) {
      await this.editor.feedback.resumeLoading(indicator);
    }
    return answer.secondary ? 'continue' : 'saved';
  }

  /**
   * 新規マップの入力を受け付ける。
   * @param なし
   * @returns 操作完了
   */
  async newMap(): Promise<void> {
    if (!(await this.editor.panels.dismiss())) {
      return;
    }
    if (this.worldActive) {
      this.worldEditor!.cancelGesture();
    }
    if ((await this.confirmUnsaved('作成')) === 'stop') {
      return;
    }
    if (this.worldActive) {
      this.closeWorld();
    }
    const created = await createWorldDialog(prepareTerrainWork);
    if (!created) {
      return;
    }
    this.editor.feedback.clearStatus();
    this.editor.resetEditingTools();
    await window.desktop?.setProjectFile(null);
    this.releaseWorld();
    this.workRegion = null;
    this.preparedFloorplans = undefined;
    this.editor.route.clear();
    this.editor.rails.tunnelEditor.reset();
    this.editor.floorplan.close();
    this.editor.floorplan.activeId = null;
    this.packageStore = null;
    this.packageIds.clear();
    this.packageSources.clear();
    this.editor.refreshPackageValidation();
    invalidateMapRendering(this.editor.doc);
    this.editor.doc = createDocument();
    this.editor.created = false;
    this.editor.dirty = false;
    this.editor.modeBaseline = null;
    this.editor.mapView = null;
    this.editor.history.clear();
    this.editor.clearRegionSelection();
    this.editor.update();
    this.editor.lineBrush.cancel();
    this.worldActive = true;
    resetSelectionFilter();
    this.worldEditor = showWorld(
      created.prepared?.world ?? created.world,
      this.editor.feedback.withSaveProgress.bind(this.editor.feedback),
      created.prepared?.source,
      this.openWorkRegion.bind(this),
      this.editor.menuAction,
      this.editor.paletteEditor,
      this.editor.panels,
      false,
    );
    this.watchSession();
  }
  /**
   * 一時ワールドを閉じて元の画面に戻す。
   * @param なし
   * @returns なし
   */
  private closeWorld(): void {
    this.releaseWorld();
    if (this.worldActive) {
      document.querySelector<HTMLElement>('.shell')!.style.display = '';
    }
    resetSelectionFilter();
    window.desktop?.filterState?.(null);
    this.editor.feedback.clearStatus();
    this.worldActive = false;
    void window.desktop?.setProjectFile(null);
    this.editor.update();
  }
  /**
   * 全モードで作品を閉じ、未作成画面へ戻る。
   * @param なし
   * @returns 完了
   */
  async closeWork(): Promise<void> {
    if (!this.worldEditor || this.editor.feedback.loading || this.editor.feedback.saving || this.editor.switchingMode) {
      return;
    }
    if (!(await this.editor.panels.dismiss())) {
      return;
    }
    if (this.worldActive) {
      this.worldEditor.cancelGesture();
    }
    if ((await this.confirmUnsaved('閉じる')) === 'stop') {
      return;
    }
    if (!this.worldActive) {
      this.editor.route.clear();
      this.editor.floorplan.close();
      this.editor.floorplan.activeId = null;
      this.editor.history.clear();
      this.preparedFloorplans = undefined;
      this.packageStore = null;
      this.packageIds.clear();
      this.packageSources.clear();
      this.editor.refreshPackageValidation();
      invalidateMapRendering(this.editor.doc);
      this.editor.doc = createDocument();
      this.editor.created = false;
      this.editor.dirty = false;
      this.workRegion = null;
    }
    this.closeWorld();
  }
  /**
   * 作品内の地域を通常の編集画面へ読み込む。
   * @param id 地域ID
   * @param load 退避と読込を行う処理
   * @param worldName 作品名
   * @param verified 検証済み間取りID
   * @returns 完了
   */
  private async openWorkRegion(
    id: string,
    load: () => Promise<RegionEntry | undefined>,
    worldName: string,
    verified: readonly string[],
  ): Promise<void> {
    const editor = this.worldEditor;
    if (this.stopped || !editor || !(await this.editor.panels.allowModeChange())) {
      return;
    }
    const replay = this.editor.workHistory.historyRegionReplay;
    const indicator = replay
      ? this.editor.feedback.beginHistoryLoading()
      : this.editor.feedback.beginLoading('地域を開く準備をしています');
    try {
      if (!replay) {
        await this.editor.feedback.loadingPaint();
      }
      const loaded = await load();
      if (!loaded || this.worldEditor !== editor) {
        return;
      }
      const { draft, prepared } = loaded;
      if (prepared) {
        const grid = loaded.store.editGrid();
        if (grid) {
          loaded.document.editGrid = grid;
        }
      }
      tileDrawing(loaded.document);
      const originalPalette = JSON.stringify(loaded.document.palettes.floorplan);
      const shared = editor.commentsState();
      loaded.document.workComments = { regionId: id, layers: shared.layers, data: shared.data };
      loaded.document.name = editor.regionName(id) ?? loaded.document.name;
      editor.applyDraftPalettes(loaded.document);
      if (this.editor.workHistory.historyRegionReplay) {
        const sources = new Map(editor.historySources(id));
        for (const planId of packageFloorplanIds(loaded.store.region).values()) {
          sources.set(planId, loaded.store);
        }
        for (const [planId, store] of draft?.sources ?? []) {
          sources.set(planId, store);
        }
        const { edit, direction } = this.editor.workHistory.historyRegionReplay;
        loaded.document = await this.editor.workHistory.restoreRegionHistory(loaded.document, sources, edit, direction);
      }
      if (this.worldActive) {
        this.worldEditor!.suspend();
      }
      this.worldActive = false;
      this.workRegion = { id, worldName };
      this.editor.clearCommentSelection();
      this.installLoadedPackage(loaded.document, loaded.store);
      if (draft) {
        this.packageIds = new Map(draft.ids);
        for (const [planId, store] of draft.sources) {
          this.packageSources.set(planId, store);
        }
        this.editor.dirty = true;
      }
      this.preparedFloorplans = prepared
        ? { store: loaded.store, palette: originalPalette, region: prepared }
        : undefined;
      const retained = editor.historySources(id);
      if (retained) {
        for (const [planId, original] of retained) {
          if (!this.packageSources.has(planId)) {
            this.packageSources.set(planId, original);
          }
        }
      }
      editor.rememberHistorySources(id, this.packageSources);
      this.editor.refreshPackageValidation({ source: loaded.store, plans: verified });
      document.querySelector<HTMLElement>('.shell')!.style.display = '';
      this.editor.update();
      if (!this.editor.workHistory.applyingWorkHistory) {
        await this.editor.refreshPanel();
      }
      if (loaded.document.viewport) {
        this.editor.stage.scrollTo(loaded.document.viewport.left, loaded.document.viewport.top);
        this.editor.render();
      } else {
        this.editor.resetView();
      }
    } finally {
      this.editor.feedback.finishLoading(indicator);
    }
  }
  /**
   * 自動更新後と未登録部分の両方から、編集中の要修正図面を得る。
   * @param ranges 確定前の算出結果
   * @returns 修正対象。超過がなければ未定義
   */
  private heightDraft(ranges: Awaited<ReturnType<BuildingUpdates['prepare']>>): Floorplan | undefined {
    if (ranges.draft) {
      return ranges.draft;
    }
    const id = this.editor.floorplan.activeId;
    const root =
      id &&
      ranges.document.facilities.find(
        /**
         * 現在の間取りに対応する施設を取得する。
         * @param item 施設
         * @returns 編集対象か
         */
        item => item.id === id,
      )?.floorplan;
    return root && exceedsCeiling(root) ? root : undefined;
  }

  /**
   * プリセット履歴のために間取りを離れると建具修正が必要になるか調べる。
   * @param なし
   * @returns 退避できない状態か
   */
  async needsFixtureRepair(): Promise<boolean> {
    return !!this.editor.floorplan.plan() && !!this.heightDraft(await this.editor.prepareBuildings());
  }

  /**
   * 退避せずに間取りを閉じる場合も同じ高さ検証を行う。
   * @param なし
   * @returns 退避・移動を続けられるか
   */
  async checkBeforeLeaving(): Promise<boolean> {
    if (!this.editor.floorplan.plan()) {
      return true;
    }
    const draft = this.heightDraft(await this.editor.prepareBuildings());
    return !draft || this.editor.floorplan.repairFixtures(draft);
  }

  /**
   * 表示中の地域と未保存の間取りを作品の作業領域に退避する。
   * @param leavingRegion ワールドへ戻るか
   * @returns 完了
   */
  async stageCurrentRegion(leavingRegion: boolean): Promise<void> {
    const region = this.workRegion!;
    const editor = this.worldEditor!;
    const viewport =
      this.editor.floorplan.plan() && this.editor.mapView
        ? this.editor.mapView
        : { zoom: this.editor.zoom, left: this.editor.stage.scrollLeft, top: this.editor.stage.scrollTop };
    const ranges = await this.editor.prepareBuildings();
    await editor.stageRegion(
      region.id,
      { ...ranges.document, viewport },
      this.packageIds,
      this.packageSources,
      leavingRegion,
    );
    ranges.apply?.();
  }

  /**
   * 地域の変更を退避し、ワールド表示へ戻る。
   * @param prepare 遷移確定前に必要な処理、省略可能
   * @returns 完了
   */
  async returnToWorld(prepare?: () => Promise<void>): Promise<void> {
    if (
      this.stopped ||
      !this.workRegion ||
      !this.worldEditor ||
      this.editor.switchingMode ||
      this.editor.feedback.loading ||
      this.editor.feedback.saving
    ) {
      return;
    }
    if (!(await this.editor.panels.allowModeChange())) {
      return;
    }
    this.editor.switchingMode = true;
    this.editor.panels.setInert(true);
    try {
      this.editor.cancelGesture();
      if (this.editor.dirty) {
        if (!(await this.checkBeforeLeaving())) {
          return;
        }
        await this.stageCurrentRegion(true);
      }
      if (prepare) {
        await prepare();
      }
      this.editor.feedback.clearStatus();
      this.editor.resetRegionTools();
      this.editor.floorplan.close();
      this.editor.floorplan.activeId = null;
      this.editor.history.clear();
      this.preparedFloorplans = undefined;
      this.packageStore = null;
      this.packageSources.clear();
      this.packageIds.clear();
      this.editor.refreshPackageValidation();
      invalidateMapRendering(this.editor.doc);
      this.editor.doc = createDocument();
      this.editor.created = false;
      this.editor.dirty = false;
      this.workRegion = null;
      this.worldActive = true;
      this.worldEditor.resume();
      if (!this.editor.workHistory.applyingWorkHistory) {
        await this.editor.refreshPanel();
      }
    } finally {
      this.editor.switchingMode = false;
      this.editor.panels.setInert(this.stopped);
      this.editor.syncCommandState();
    }
  }

  /**
   * 地域と全間取りをパッケージへ書き出す。
   * @param mode 通常保存または別名保存
   * @param presets 更新する建具プリセット
   * @returns 保存成功か、取消ならfalse
   */
  async save(mode: 'save' | 'save-as' = 'save', presets?: PresetCollection): Promise<boolean> {
    if (this.stopped || !this.workRegion) {
      return false;
    }
    const target = new ProjectSave(this.workRegion.worldName, mode);
    let saved = false;
    try {
      for (;;) {
        let repair: Floorplan | undefined;
        saved = await this.editor.feedback.withSaveProgress(
          target,
          /**
           * 修正が必要なら保存中のダイアログを閉じてから確認に移る。
           * @param なし
           * @returns 書き出し成功か
           */
          async () => {
            this.editor.cancelGesture(true);
            normalizeFurnitureNames(this.editor.doc);
            const ranges = await this.editor.prepareBuildings();
            repair = this.heightDraft(ranges);
            return repair ? false : this.writeRegion(target, ranges, presets);
          },
        );
        if (!repair || !(await this.editor.floorplan.repairFixtures(repair))) {
          return saved;
        }
      }
    } finally {
      // 保存のために保留した建物表示を、取消・失敗時にも再開する。
      if (!saved && this.editor.floorplan.tool === 'structure') {
        this.editor.update();
      }
    }
  }
  /**
   * 編集中の地域と間取りを作品として保存する。
   * @param target 保存要求
   * @param ranges 検証済みの下書き
   * @param presets 更新する建具プリセット
   * @returns 保存成功か
   */
  private async writeRegion(
    target: ProjectSave,
    ranges: Awaited<ReturnType<BuildingUpdates['prepare']>>,
    presets?: PresetCollection,
  ): Promise<boolean> {
    const snapshot = cloneDrawing(this.editor.doc);
    const viewport =
      this.editor.floorplan.plan() && this.editor.mapView
        ? { ...this.editor.mapView }
        : { zoom: this.editor.zoom, left: this.editor.stage.scrollLeft, top: this.editor.stage.scrollTop };
    if (!this.workRegion || !this.worldEditor) {
      throw new Error('地域単体の保存は廃止されました。ワールドから作品として保存してください。');
    }
    const saved = await this.worldEditor.saveRegion(
      this.workRegion.id,
      { ...ranges.document, viewport },
      this.packageIds,
      this.packageSources,
      target,
      presets,
    );
    if (!saved) {
      return false;
    }
    const nextStore = saved.store;
    if (!difference(snapshot, this.editor.doc)) {
      ranges.apply?.();
      this.editor.dirty = false;
    }
    if (nextStore) {
      this.preparedFloorplans = undefined;
      this.packageStore = nextStore;
      this.packageIds = packageFloorplanIds(nextStore.region);
      for (const id of this.packageIds.values()) {
        this.packageSources.set(id, nextStore);
      }
      for (const facility of this.editor.doc.facilities) {
        const id = this.packageIds.get(facility.id);
        if (id) {
          facility.floorplanId = id;
          facility.floorplanFurnitureNames = nextStore.namesFor(id);
        }
      }
      this.editor.doc.objectNames = packageMapDocument(nextStore).objectNames;
      this.editor.refreshPackageValidation();
    }
    const active = this.editor.floorplan.facility();
    if (active) {
      this.editor.modeBaseline = this.editor.floorplanSnapshot(active);
      this.editor.modeBaselineDirty = this.editor.dirty;
    }
    this.editor.update();
    return true;
  }
  /**
   * 検証済みパッケージへ編集状態を切り替える。
   * @param next 次の地域モデル
   * @param store 次の保存元
   * @returns なし
   */
  private installLoadedPackage(next: MapDocument, store: PackageStore): void {
    this.editor.feedback.clearStatus();
    this.editor.rails.tunnelEditor.reset();
    this.editor.floorplan.close();
    this.editor.modeBaseline = null;
    this.editor.clipboard.clear();
    invalidateFloorplanRendering();
    invalidateMapRendering(this.editor.doc);
    this.preparedFloorplans = undefined;
    this.packageStore = store;
    this.packageIds = packageFloorplanIds(store.region);
    this.packageSources.clear();
    for (const id of this.packageIds.values()) {
      this.packageSources.set(id, store);
    }
    this.editor.floorplan.activeId = null;
    this.editor.mapView = null;
    this.editor.created = true;
    this.editor.doc = next;
    this.editor.brushSize = next.division;
    this.editor.history.clear();
    this.editor.clearRegionSelection();
    this.editor.dirty = false;
    this.editor.zoom = next.viewport?.zoom ?? 1;
  }
  /**
   * 指定ファイルを検証して読み込み、成功時だけ保存先を切り替える。
   * @param file 選択ファイル
   * @param nativePath OS選択時のパス
   * @param fileName Blob時のファイル名
   * @returns 操作完了
   */
  async loadFile(file: Blob, nativePath?: string, fileName?: string): Promise<void> {
    if (this.editor.feedback.loading || !(await this.editor.panels.dismiss())) {
      return;
    }
    const indicator = this.editor.feedback.beginLoading('マップを開く準備をしています');
    try {
      await this.editor.feedback.loadingPaint();
      const name = fileName ?? (file instanceof File ? file.name : '');
      if (!name.toLowerCase().endsWith('.smepkg')) {
        throw new Error('開ける保存形式は .smepkg のみです。');
      }
      let work = await readProject(file);
      let world = work.drawingBase(true);
      // File選択時もディスクを再読込せず、検証済みのスナップショットを照合元にする。
      const digest =
        window.desktop && file instanceof File
          ? new Uint8Array(await crypto.subtle.digest('SHA-256', await work.sourceBlob().arrayBuffer()))
          : undefined;
      const decision = await this.confirmUnsaved('開く', indicator);
      if (decision === 'stop') {
        return;
      }
      if (nativePath && (await window.desktop?.acceptProjectPath(nativePath, decision === 'saved'))) {
        // 読み込み後に上書きした作品は、保存時に検証済みの内容で開き直す。
        work = this.worldEditor!.savedWork();
        world = work.drawingBase(true);
      }
      this.releaseWorld();
      this.workRegion = null;
      this.editor.route.clear();
      this.editor.rails.tunnelEditor.reset();
      this.editor.floorplan.close();
      invalidateMapRendering(this.editor.doc);
      this.editor.history.clear();
      this.editor.lineBrush.cancel();
      this.editor.resetEditingTools();
      if (!nativePath) {
        await window.desktop?.setProjectFile(file instanceof File ? file : null, digest);
      }
      invalidateFloorplanRendering();
      this.editor.doc = createDocument();
      this.editor.modeBaseline = null;
      this.editor.mapView = null;
      this.packageStore = null;
      this.preparedFloorplans = undefined;
      this.packageIds.clear();
      this.packageSources.clear();
      this.editor.refreshPackageValidation();
      this.editor.created = false;
      this.editor.dirty = false;
      this.worldActive = true;
      resetSelectionFilter();
      this.worldEditor = showWorld(
        world,
        this.editor.feedback.withSaveProgress.bind(this.editor.feedback),
        work,
        this.openWorkRegion.bind(this),
        this.editor.menuAction,
        this.editor.paletteEditor,
        this.editor.panels,
      );
      this.watchSession();
      element('#status').textContent = '作品を読み込みました。';
    } catch (error) {
      this.editor.message(error instanceof Error ? error.message : 'ファイルを開けませんでした。', true);
    } finally {
      this.editor.feedback.finishLoading(indicator);
    }
  }

  /**
   * 作品の保存時点と編集状態を比較する。
   * @param なし
   * @returns 未保存ならtrue
   */
  hasUnsavedWork(): boolean {
    if (this.worldEditor?.workHistory) {
      return this.worldEditor.hasUnsavedChanges();
    }
    return this.editor.dirty || !!this.worldEditor?.hasUnsavedChanges();
  }
}
