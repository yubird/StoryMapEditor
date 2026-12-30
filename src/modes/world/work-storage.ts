/**
 * @file ワールドの保存と地域の退避を管理し、入場・照会に必要な編集状態を返す。
 * @see [作品の編集と保存の全体設計](../../../docs/specs/architecture.md)
 * @see [作業領域](../../../docs/specs/L2/io.workspace.md)
 * @see [地域と間取りの入場制限](../../../docs/specs/L4/ui.region-entry.md)
 * @see [共有色の使用箇所](../../../docs/specs/L5/editor.brush-fill-and-palettes.md)
 * @see [ワールド地形生成](../../../docs/specs/L5/editor.world-terrain.md)
 */
import { saveRailRoutes, readRailRoutes, type SavedRailRoute } from '../../features/routing/rail-persistence.ts';
import { draftJSON } from '../../features/persistence/serialization.ts';
import { cloneDrawing, pixelView, tileLayer } from '../../models/tile-layer.ts';
import { walking } from '../../features/routing/travel-mode.ts';
import { validateRegionHeights } from '../../features/floorplan/persistence.ts';
import type { TravelReference } from '../../features/history/work-history.ts';
import { createDocument } from '../../features/map/document.ts';
import type { WorldPosition } from '../../features/world/position.ts';
import { regionThumbnail } from '../../features/world/thumbnail.ts';
import { PAINTS, type MapDocument } from '../../models/map.ts';
import type { PackageStore } from '../../features/persistence/package-store.ts';
import type { PresetCollection } from '../../features/fixture-presets/model.ts';
import { defaultPresets } from '../../features/fixture-presets/model.ts';
import {
  applyPaletteHistory,
  paletteTargets,
  type PaletteReferenceChange,
} from '../../features/palette/history-references.ts';
import { packageFloorplanIds } from '../../features/persistence/package-file.ts';
import { defaultPalettes, replacePalette } from '../../features/palette/palette.ts';
import { InputDialog } from '../../components/dialog.ts';
import { BrushLineTool } from '../../features/brush/drawing-tool.ts';
import { WorkHistory, type HistoryDirection, type WorkEdit } from '../../features/history/work-history.ts';
import { restore } from '../../features/history/history.ts';
import type { PlannedRegion } from '../../features/world/terrain/plan.ts';
import { TERRAIN_PALETTE } from '../../features/world/terrain/presets.ts';
import type { WorldDocument } from '../../features/world/model.ts';
import { worldState, hasNearbyWorldPoint, type WorldState } from '../../features/world/editing.ts';
import { encodeNewWork, WorkPackage, type WorkRegionUpdate } from '../../features/persistence/work-package.ts';
import {
  readRegionFloorplan,
  regionForSave,
  regionPaletteUsages,
  selectRegion,
  type RegionDraft,
  type RegionEntry,
} from '../../features/persistence/region-read.ts';
import { WorkSession } from '../../features/persistence/work-session.ts';
import { PreparedWork } from '../../features/persistence/prepared-work.ts';
import { WorldRegionValidation } from './region-validation.ts';
import { download, ProjectSave } from '../../features/persistence/files.ts';

// 一時比較用の番号。保存ファイルのパレット順には依存しない。
const snapshotMaterials = Object.keys(PAINTS);

/**
 * 未保存判定でタイルの分割やUndo後に残る未使用色を無視し、行ごとにセルの素材を比較する。
 * @param state 現在のワールド
 * @returns 削除確認と未保存判定に使う比較値
 */
function worldSnapshot(state: WorldState): string {
  const layer = tileLayer(state.drawing.paint);
  if (!layer) {
    return JSON.stringify(state);
  }
  const rows: Uint8Array[] = [];
  layer.visit(
    /**
     * 地形がある行だけ記録する。未設定のセルは0とする。
     * @param x 列
     * @param y 行
     * @param id 素材
     * @returns なし
     */
    (x, y, id) => {
      const row = (rows[y] ??= new Uint8Array(state.info.cols));
      row[x] = snapshotMaterials.indexOf(id) + 1;
    },
  );
  const paint = rows.map(
    /**
     * 1行を比較用の文字列にする。
     * @param row その行の素材番号
     * @returns 比較値
     */
    row => btoa(String.fromCharCode(...row)),
  );
  return JSON.stringify({ ...state, drawing: { ...state.drawing, paint } });
}

export type SaveProgress = (target: ProjectSave, save: (target: ProjectSave) => Promise<boolean>) => Promise<boolean>;

interface WorldStorageHost {
  readonly state: WorldState;
  readonly workHistory: WorkHistory | undefined;
  readonly worldHistory: WorkHistory;
  readonly worldActive: boolean;
  readonly validation: WorldRegionValidation;
  readonly dialog: InputDialog;
  readonly brush: BrushLineTool;
  readonly regionSummaries: Map<string, { name: string; cols: number; rows: number } | null>;
  readonly regionThumbnails: Map<string, string>;
  withSaveProgress: SaveProgress;
  stateWithViewport(): WorldState;
  loadRegionSummary(id: string): Promise<void>;
  update(): void;
  notify(text: string): void;
  syncCommands(): void;
  cancelGesture(): void;
}

/** ワールドの作品保存、地域の退避、履歴が参照する保存元を管理する。 */
export class WorldWorkStorage {
  private readonly area = window.desktop?.workspace ? new PreparedWork(window.desktop.workspace) : undefined;
  readonly drafts = this.area ? new WorkSession(this.area) : undefined;
  private readonly historicalSources = new Map<string, Map<string, PackageStore>>();
  private readonly paletteStageIds = new Map<string, string>();
  private readonly regionDrafts = new Map<
    string,
    { fileId?: string; document?: MapDocument; ids: Map<string, string>; sources: Map<string, PackageStore> }
  >();
  private draftPalettes?: MapDocument['palettes'];
  private draftPresets?: PresetCollection;
  // 未表示地域は図面全体を展開せず、読み込みと保存の両方に同じ割り当てを反映する。
  private readonly railAssignments = new Map<string, SavedRailRoute[]>();
  readonly routeAssignments = new Map<string, Map<string, string>>();
  regionArchive = new Map<string, WorkPackage>();
  saving = false;
  savedSnapshot: string | null = null;

  /**
   * 作品の保存元と画面の状態を受け取る。
   * @param host 画面との接続
   * @param source 初期の作品
   * @param saved 読取元が保存済みの作品か
   * @returns なし
   */
  constructor(
    private readonly host: WorldStorageHost,
    public source?: WorkPackage,
    saved = !!source,
  ) {
    if (source) {
      if (saved) {
        this.savedSnapshot = worldSnapshot(host.state);
      }
      for (const region of source.regions) {
        this.regionArchive.set(region.id, source);
      }
    }
  }

  /**
   * 空の地域を含む作品を検証してから、表示中のワールドと保存元をまとめて更新する。
   * @param position 配置位置
   * @param name 入力済みの地域名
   * @param cols 列数
   * @param rows 行数
   * @returns 作成した地域ID。作品を離れたときは未定義
   */
  async addRegion(position: WorldPosition, name: string, cols: number, rows: number): Promise<string | undefined> {
    const { state, worldHistory } = this.host;
    const sequence = worldHistory.editSequence;
    const original = this.source;
    const doc = createDocument(cols, rows);
    doc.name = name;
    const timestamp = new Date().toISOString();
    const next = cloneDrawing(state);
    const base = await this.worldBeforeDrafts(next, timestamp);
    doc.palettes = await base.sharedPalettes();
    const id = crypto.randomUUID();
    next.regions.push({ id, position });
    const blob = await base.encodeRegion(id, doc, new Map(), new Map(), await regionThumbnail(doc), timestamp, next);
    const source = await WorkPackage.open(blob);
    if (!this.host.worldActive || this.drafts?.stopped) {
      return;
    }
    if (
      this.saving ||
      this.source !== original ||
      this.host.state !== state ||
      worldHistory.editSequence !== sequence
    ) {
      throw new Error('作成中に作品が変更されたため、地域を追加できませんでした。');
    }
    // 新規地域は既存のルートや描画を変えず、地域一覧の差分だけを履歴に残す。
    worldHistory.record({ kind: 'world' }, { regions: state.regions }, { regions: next.regions });
    state.regions = next.regions;
    this.source = source;
    this.regionArchive.set(id, source);
    this.host.validation.states.set(id, { status: 'ready', routeModes: new Map(), railRoutes: [], name });
    this.host.validation.verifiedPlans.set(id, []);
    return id;
  }

  /**
   * デスクトップの作業領域でモード移動できるか返す。
   * @param なし
   * @returns 作業領域を使うならtrue
   */
  usesDrafts(): boolean {
    return !!this.drafts;
  }

  /**
   * 地域へ移る前にワールドと履歴を退避する。
   * @param なし
   * @returns 完了
   */
  async stageWorld(): Promise<void> {
    if (!this.drafts) {
      return;
    }
    await this.host.workHistory?.sync();
    await this.drafts.stage('world', draftJSON(this.host.stateWithViewport()));
  }

  /**
   * パレット画面で参照する最新の地域・間取り共有色を得る。
   * @param なし
   * @returns 退避済み・保存済み・初期の順に選んだ一覧
   */
  async sharedPalettes(): Promise<MapDocument['palettes']> {
    return this.draftPalettes ?? (this.source ? this.source.sharedPalettes() : defaultPalettes());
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
  async stageRegion(
    id: string,
    doc: MapDocument,
    ids: ReadonlyMap<string, string>,
    sources: ReadonlyMap<string, PackageStore>,
    leavingRegion: boolean,
  ): Promise<void> {
    await this.host.workHistory?.sync();
    validateRegionHeights(doc);
    if (this.drafts) {
      await this.drafts.stageRegion(id, doc);
    }
    this.regionDrafts.set(id, {
      document: this.drafts ? undefined : cloneDrawing(doc),
      ids: new Map(ids),
      sources: new Map(sources),
    });
    this.rememberTravelModes(id, doc);
    if (!leavingRegion) {
      return;
    }
    this.draftPalettes = structuredClone(doc.palettes);
    if (doc.workComments) {
      this.host.state.commentData = structuredClone(doc.workComments.data);
      this.host.state.scenarioLayers = structuredClone(doc.workComments.layers);
    }
    const region = this.host.state.regions.find(
      /**
       * 編集した地域を探す。
       * @param item 地域
       * @returns 対象ならtrue
       */
      item => item.id === id,
    );
    if (region) {
      region.name = doc.name;
    }
  }

  /**
   * 編集した地域から参照される移動手段を記録する。
   * @param id 地域ID
   * @param doc 退避または保存した地域
   * @returns なし
   */
  private rememberTravelModes(id: string, doc: MapDocument): void {
    const routeModes = new Map<string, string>();
    for (const line of doc.routes ?? []) {
      routeModes.set(line.id, line.travelModeId);
    }
    this.host.validation.states.set(id, {
      status: 'ready',
      routeModes,
      railRoutes: saveRailRoutes(doc.railRoutes ?? []),
      name: doc.name,
    });
    this.routeAssignments.delete(id);
    this.railAssignments.delete(id);
  }

  /**
   * 削除または履歴復元による変更だけを、地域ごとに次の保存まで保持する。
   * @param changes 削除前の地域別割り当て
   * @param undo 削除を取り消すか
   * @returns なし
   */
  changeTravelModes(changes: readonly TravelReference[], undo: boolean): void {
    const grouped = new Map<string, NonNullable<TravelReference['rail']>[]>();
    for (const { regionId, routeId, modeId, rail } of changes) {
      if (rail) {
        const group = grouped.get(regionId) ?? [];
        group.push(rail);
        grouped.set(regionId, group);
        continue;
      }
      const mode = undo ? modeId : walking.id;
      const routes = this.routeAssignments.get(regionId) ?? new Map<string, string>();
      routes.set(routeId, mode);
      this.routeAssignments.set(regionId, routes);
      this.host.validation.states.get(regionId)?.routeModes?.set(routeId, mode);
    }
    for (const [id, group] of grouped) {
      const state = this.host.validation.states.get(id)!;
      const routes = [...(state.railRoutes ?? [])];
      group.sort(
        /**
         * 複数手段の削除でも元の並び位置を保つ。
         * @param a 一方の変更
         * @param b 他方の変更
         * @returns 復元は昇順、削除は降順
         */
        (a, b) => (undo ? a.index - b.index : b.index - a.index),
      );
      for (const { index, route } of group) {
        if (undo) {
          routes.splice(index, 0, route);
        } else {
          routes.splice(index, 1);
        }
      }
      state.railRoutes = routes;
      this.railAssignments.set(id, routes);
    }
  }

  /**
   * 表示中の未退避のルートを移動手段変更時の基準にする。
   * @param id 地域ID
   * @param doc 表示中の地域
   * @returns なし
   */
  rememberActiveRailRoutes(id: string, doc: MapDocument): void {
    const state = this.host.validation.states.get(id);
    if (state) {
      state.railRoutes = saveRailRoutes(doc.railRoutes ?? []);
    }
    this.railAssignments.delete(id);
  }

  /**
   * 未保存の削除と履歴からの復元を読み込んだ地域に反映する。
   * @param id 地域ID
   * @param doc 対象地域
   * @returns なし
   */
  applyRailRoutes(id: string, doc: MapDocument): void {
    const routes = this.railAssignments.get(id);
    if (!routes) {
      return;
    }
    if (routes.length) {
      doc.railRoutes = readRailRoutes(routes, doc, this.host.state.travelModes);
    } else {
      delete doc.railRoutes;
    }
  }

  /**
   * 退避済みまたは保存済みの図面に、後から変えた割り当てを適用する。
   * @param id 地域ID
   * @param doc 読み込んだ図面
   * @returns なし
   */
  private applyTravelModes(id: string, doc: MapDocument): void {
    this.applyRailRoutes(id, doc);
    const changes = this.routeAssignments.get(id);
    if (!changes) {
      return;
    }
    for (const line of doc.routes ?? []) {
      line.travelModeId = changes.get(line.id) ?? line.travelModeId;
    }
  }

  /**
   * 履歴が参照する未展開間取りの元データを保持する。
   * @param regionId 地域ID
   * @param sources 間取りの保存元
   * @returns なし
   */
  rememberHistorySources(regionId: string, sources: ReadonlyMap<string, PackageStore>): void {
    if (!this.host.workHistory) {
      return;
    }
    const retained = this.historicalSources.get(regionId) ?? new Map<string, PackageStore>();
    for (const [id, source] of sources) {
      if (!retained.has(id)) {
        retained.set(id, source);
      }
    }
    this.historicalSources.set(regionId, retained);
  }

  /**
   * 現在の保存元にない間取りを履歴から復元するときに使用する。
   * @param regionId 地域ID
   * @returns 元データの対応
   */
  historySources(regionId: string): ReadonlyMap<string, PackageStore> | undefined {
    return this.historicalSources.get(regionId);
  }

  /**
   * 現在の作品にもUndo・Redoにも不要な保存元を解放する。
   * @param なし
   * @returns なし
   */
  pruneHistorySources(): void {
    if (!this.host.workHistory) {
      return;
    }
    const activeRegions = new Set(
      this.host.state.regions.map(
        /**
         * 現在の地域IDを得る。
         * @param region 地域
         * @returns ID
         */
        region => region.id,
      ),
    );
    const candidates = new Set<string>();
    for (const id of this.regionArchive.keys()) {
      if (!activeRegions.has(id)) {
        candidates.add(id);
      }
    }
    for (const sources of this.historicalSources.values()) {
      for (const id of sources.keys()) {
        candidates.add(id);
      }
    }
    const unused = this.host.workHistory.unreferenced(candidates);
    for (const [regionId, sources] of this.historicalSources) {
      for (const id of sources.keys()) {
        if (unused.has(id)) {
          sources.delete(id);
        }
      }
      if (!sources.size) {
        this.historicalSources.delete(regionId);
      }
    }
    for (const id of this.regionArchive.keys()) {
      if (unused.has(id)) {
        this.regionArchive.delete(id);
        this.host.validation.forget(id);
        this.routeAssignments.delete(id);
        this.railAssignments.delete(id);
        this.host.regionSummaries.delete(id);
        const thumbnail = this.host.regionThumbnails.get(id);
        if (thumbnail) {
          URL.revokeObjectURL(thumbnail);
        }
        this.host.regionThumbnails.delete(id);
        this.discardRegionDraft(id);
      }
    }
  }

  /**
   * 作品へ反映済みまたは参照されなくなった地域の退避を消す。
   * @param id 地域ID
   * @returns なし
   */
  private discardRegionDraft(id: string): void {
    this.regionDrafts.delete(id);
    this.area?.discard(`region-${id}`);
    const alternate = this.paletteStageIds.get(id);
    if (alternate) {
      this.area?.discard(`region-${alternate}`);
    }
    this.paletteStageIds.delete(id);
  }

  /**
   * 編集用の地域と参照先を取得する。
   * @param id 地域ID
   * @returns 退避した地域と参照先
   */
  private async stagedRegion(id: string): Promise<RegionDraft | undefined> {
    const references = this.regionDrafts.get(id);
    if (!references) {
      return undefined;
    }
    const document = references.document
      ? cloneDrawing(references.document)
      : await this.drafts!.draftRegion(references.fileId ?? id);
    this.applyTravelModes(id, document);
    return { ...references, document };
  }

  /**
   * 現在の作品から外れた地域は、履歴に残した保存元を参照する。
   * @param id 地域ID
   * @returns 対象地域を持つ作品
   */
  private regionSource(id: string): WorkPackage | undefined {
    return this.source?.floorplans.has(id) ? this.source : this.regionArchive.get(id);
  }

  /**
   * 概要と画像を同じ保存元に固定する。画像のデコード後にも有効性を確認できる。
   * @param id 地域ID
   * @returns 表示用の読取処理と有効性判定。保存元がなければ未定義
   */
  regionPreview(id: string) {
    const source = this.regionSource(id);
    if (!source) {
      return;
    }
    return {
      readSummary: source.regionSummary.bind(source, id),
      readThumbnail: source.thumbnailBytes.bind(source, id),
      /**
       * 保存や履歴整理で取得元が変わっていないか確認する。
       * @param なし
       * @returns 表示に使えるか
       */
      current: (): boolean => this.regionArchive.has(id) && this.regionSource(id) === source,
    };
  }

  /**
   * 下書きの使用先を確認する。未保存の地域は保存時の目録にない間取りも対象にする。
   * @param id 地域ID
   * @param plans 下書きを使う間取りID
   * @returns 対象地域の読取処理と、読めない場合の表示に使う間取りID
   */
  draftUsageSource(id: string, plans: ReadonlySet<string>) {
    const ids = this.regionSource(id)?.floorplans.get(id) ?? [];
    if (
      !this.regionDrafts.has(id) &&
      !ids.some(
        /**
         * 目録を照合する。
         * @param plan 間取りID
         * @returns 使用中か
         */
        plan => plans.has(plan),
      )
    ) {
      return;
    }
    return { ids, read: this.readRegion.bind(this, id, true) };
  }

  /**
   * 入場と照会で同じ順序で地域を読む。退避に含まれる参照先はそのまま保持する。
   * @param id 地域ID
   * @param usePrepared 検証済みのモデルを再利用するか
   * @returns 退避または保存元を伴う地域
   */
  private async regionContent(id: string, usePrepared: boolean): Promise<RegionDraft | RegionEntry> {
    const source = this.regionSource(id);
    const archived = this.regionArchive.get(id);
    const selected = await selectRegion(
      /**
       * 未保存の地域を優先する。
       * @param なし
       * @returns 退避した地域
       */
      () => this.stagedRegion(id),
      usePrepared && source
        ? /**
           * 保存元との一致を確認して読む。
           * @param なし
           * @returns 検証済み地域
           */
          () => this.host.validation.preparedRegion(id, source, archived)
        : undefined,
    );
    if (selected.kind === 'draft') {
      return selected.draft;
    }
    if (!source) {
      throw new Error('地域の保存元がありません。');
    }
    const loaded =
      selected.kind === 'prepared'
        ? {
            document: selected.prepared.document,
            prepared: selected.prepared,
            store: await source.regionStore(id, undefined, false),
          }
        : await source.loadRegion(id);
    this.applyTravelModes(id, loaded.document);
    return loaded;
  }

  /**
   * 地域編集に必要な保存元を補う。
   * @param id 地域ID
   * @returns 地域、保存元、退避または検証済みの参照
   */
  async regionForEntry(id: string): Promise<RegionEntry> {
    const loaded = await this.regionContent(id, true);
    if ('store' in loaded) {
      return loaded;
    }
    const source = this.regionSource(id);
    if (!source) {
      throw new Error('地域の保存元がありません。');
    }
    return { document: loaded.document, draft: loaded, store: await source.regionStore(id, undefined, false) };
  }

  /**
   * 地域の現在のモデルと未展開間取りの保存元を得る。
   * @param id 地域ID
   * @param usePrepared 検証済みのモデルを再利用するか
   * @returns 地域の編集データ
   */
  async readRegion(id: string, usePrepared = false): Promise<RegionDraft> {
    const loaded = await this.regionContent(id, usePrepared);
    if (!('store' in loaded)) {
      return loaded;
    }
    const ids = packageFloorplanIds(loaded.store.region);
    const sources = new Map<string, PackageStore>();
    for (const planId of ids.values()) {
      sources.set(planId, loaded.store);
    }
    return { document: loaded.document, ids, sources };
  }

  /**
   * 削除の確認に使う最新の使用箇所を、他地域、編集中の地域の順に返す。
   * @param scope パレット区分
   * @param paletteId 色ID
   * @param regionId 編集中の地域ID
   * @param current 編集中の地域
   * @param sources 編集中の間取りの保存元
   * @returns 使用箇所
   */
  async sharedPaletteUsages(
    scope: 'map' | 'floorplan',
    paletteId: string,
    regionId: string,
    current: MapDocument,
    sources: ReadonlyMap<string, PackageStore>,
  ): Promise<string[]> {
    const names: string[] = [];
    for (const region of this.host.state.regions) {
      if (region.id === regionId) {
        continue;
      }
      const draft = await this.stagedRegion(region.id);
      const usages = draft
        ? await regionPaletteUsages(draft.document, draft.sources, scope, paletteId, region.name, this.drafts)
        : await this.regionSource(region.id)?.regionPaletteUsages(region.id, scope, paletteId, region.name);
      if (!usages) {
        throw new Error('地域の保存元がありません。');
      }
      for (const name of usages) {
        names.push(name);
      }
    }
    return names.concat(await regionPaletteUsages(current, sources, scope, paletteId, current.name, this.drafts));
  }

  /**
   * 対象となる未展開間取りだけを読み込む。
   * @param doc 地域文書
   * @param sources 間取りの保存元
   * @param facilities 対象施設、省略時は全施設
   * @returns 完了
   */
  private async loadPalettePlans(
    doc: MapDocument,
    sources: ReadonlyMap<string, PackageStore>,
    facilities?: ReadonlySet<string>,
  ): Promise<void> {
    for (const facility of doc.facilities) {
      if (facility.floorplan || !facility.floorplanId || (facilities && !facilities.has(facility.id))) {
        continue;
      }
      facility.floorplan = await readRegionFloorplan(doc, facility, sources, undefined, this.drafts);
    }
  }

  /**
   * 削除直前の使用箇所を現在の退避データも含めて記録する。
   * @param regionId 編集中の地域
   * @param current 編集中の文書
   * @param sources 間取りの保存元
   * @param next 確定するパレット
   * @returns 削除される色の使用箇所
   */
  async paletteRemovalReferences(
    regionId: string,
    current: MapDocument,
    sources: ReadonlyMap<string, PackageStore>,
    next: MapDocument['palettes'],
  ): Promise<PaletteReferenceChange[]> {
    const removed = { map: new Set<string>(), floorplan: new Set<string>() };
    for (const scope of ['map', 'floorplan'] as const) {
      for (const color of current.palettes[scope]) {
        if (
          !next[scope].some(
            /**
             * 確定後にも色があるか調べる。
             * @param entry 色
             * @returns 一致するか
             */
            entry => entry.id === color.id,
          )
        ) {
          removed[scope].add(color.id);
        }
      }
    }
    if (!removed.map.size && !removed.floorplan.size) {
      return [];
    }
    const result: PaletteReferenceChange[] = [];
    for (const { id } of this.host.state.regions) {
      const active = id === regionId;
      const region = active ? { document: cloneDrawing(current), sources } : await this.readRegion(id);
      if (removed.floorplan.size) {
        await this.loadPalettePlans(region.document, region.sources);
      }
      for (const { facilityId, key, item } of paletteTargets(region.document)) {
        const scope = facilityId ? 'floorplan' : 'map';
        if (item.paletteId && removed[scope].has(item.paletteId)) {
          result.push({ regionId: id, facilityId, key, before: item.paletteId, after: next[scope][0].id });
        }
      }
    }
    return result;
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
  async replayPaletteReferences(
    regionId: string,
    current: MapDocument,
    sources: ReadonlyMap<string, PackageStore>,
    changes: readonly PaletteReferenceChange[],
    side: 'before' | 'after',
  ): Promise<void> {
    const grouped = new Map<string, PaletteReferenceChange[]>();
    for (const change of changes) {
      const group = grouped.get(change.regionId) ?? [];
      group.push(change);
      grouped.set(change.regionId, group);
    }
    const pending = new Map<string, { fileId: string; ids: Map<string, string>; sources: Map<string, PackageStore> }>();
    for (const [id, references] of grouped) {
      const facilities = new Set<string>();
      for (const change of references) {
        if (change.facilityId) {
          facilities.add(change.facilityId);
        }
      }
      if (id === regionId) {
        await this.loadPalettePlans(current, sources, facilities);
        applyPaletteHistory(current, references, side);
        continue;
      }
      const region = await this.readRegion(id);
      for (const scope of ['map', 'floorplan'] as const) {
        replacePalette(region.document, scope, current.palettes[scope]);
      }
      await this.loadPalettePlans(region.document, region.sources, facilities);
      applyPaletteHistory(region.document, references, side);
      const alternate = this.paletteStageIds.get(id) ?? crypto.randomUUID();
      this.paletteStageIds.set(id, alternate);
      const fileId = this.regionDrafts.get(id)?.fileId === alternate ? id : alternate;
      await this.drafts!.stageRegion(fileId, region.document);
      pending.set(id, { fileId, ids: region.ids, sources: region.sources });
    }
    for (const [id, draft] of pending) {
      this.regionDrafts.set(id, draft);
    }
    this.draftPalettes = structuredClone(current.palettes);
  }

  /**
   * 地域名の上書き値を取得する。
   * @param id 地域ID
   * @returns 編集中の地域名
   */
  regionName(id: string): string | undefined {
    return this.host.state.regions.find(
      /**
       * 対象の地域を探す。
       * @param region 地域
       * @returns 対象ならtrue
       */
      region => region.id === id,
    )?.name;
  }

  /**
   * 編集中の共有パレットを地域に反映する。
   * @param doc 地域モデル
   * @returns なし
   */
  applyDraftPalettes(doc: MapDocument): void {
    if (this.draftPalettes) {
      for (const scope of ['map', 'floorplan'] as const) {
        replacePalette(doc, scope, this.draftPalettes[scope]);
      }
    }
  }

  /**
   * 地域作成と明示保存の土台を組み立てる。退避地域のコメントは図面と一緒に後で反映する。
   * @param snapshot 編集中の状態から独立したワールド
   * @param timestamp 作成日時
   * @returns 退避地域の反映前の作品
   */
  private async worldBeforeDrafts(snapshot: WorldState, timestamp: string): Promise<WorkPackage> {
    if (!this.source) {
      return WorkPackage.open(await encodeNewWork(snapshot, timestamp));
    }
    snapshot.commentData.comments = snapshot.commentData.comments.filter(
      /**
       * ワールドと一緒に反映するコメントを選ぶ。
       * @param comment コメント
       * @returns 退避地域の対象外か
       */
      comment => !comment.regionId || !this.regionDrafts.has(comment.regionId),
    );
    return WorkPackage.open(
      await this.source.encodeWorld(
        snapshot,
        timestamp,
        this.regionArchive,
        this.routeAssignments,
        this.railAssignments,
      ),
    );
  }

  /**
   * 保存元に存在して確定後に消える共有色を調べる。
   * @param base 保存元
   * @param next 確定する共有色
   * @returns スコープごとの削除ID
   */
  private async removedPaletteIds(
    base: WorkPackage,
    next: MapDocument['palettes'],
  ): Promise<{ map: Set<string>; floorplan: Set<string> }> {
    const original = await base.sharedPalettes();
    const removed = { map: new Set<string>(), floorplan: new Set<string>() };
    for (const scope of ['map', 'floorplan'] as const) {
      const ids = new Set(
        next[scope].map(
          /**
           * 現在の色IDを取得する。
           * @param color 色
           * @returns 色ID
           */
          color => color.id,
        ),
      );
      for (const entry of original[scope]) {
        if (!ids.has(entry.id)) {
          removed[scope].add(entry.id);
        }
      }
    }
    return removed;
  }

  /**
   * 退避地域を保存順に読み込み、最後に表示中の地域を渡す。
   * @param base 保存候補
   * @param active 表示中の地域の更新
   * @returns 地域の更新一覧
   */
  private async *regionUpdates(base: WorkPackage, active?: WorkRegionUpdate): AsyncGenerator<WorkRegionUpdate> {
    let comments = base.commentData.comments;
    for (const id of this.regionDrafts.keys()) {
      if (id === active?.id || !base.floorplans.has(id)) {
        continue;
      }
      const draft = (await this.stagedRegion(id))!;
      const doc = draft.document;
      if (active) {
        for (const scope of ['map', 'floorplan'] as const) {
          replacePalette(doc, scope, active.doc.palettes[scope]);
        }
      } else {
        this.applyDraftPalettes(doc);
      }
      doc.name = this.regionName(id) ?? doc.name;
      const shared = active?.doc.workComments ?? {
        layers: this.host.state.scenarioLayers,
        data: this.host.state.commentData,
      };
      comments = comments.filter(
        /**
         * 今回書き換える地域以外を残す。
         * @param comment コメント
         * @returns 残すならtrue
         */
        comment => comment.regionId !== id,
      );
      comments.push(
        ...shared.data.comments.filter(
          /**
           * 今回書き換える地域のコメントを得る。
           * @param comment コメント
           * @returns 対象ならtrue
           */
          comment => comment.regionId === id,
        ),
      );
      doc.workComments = { regionId: id, layers: shared.layers, data: { ...shared.data, comments } };
      yield {
        id,
        doc: await regionForSave(doc, this.drafts),
        ids: draft.ids,
        sources: draft.sources,
        thumbnail: await regionThumbnail(doc),
      };
    }
    if (active) {
      yield { ...active, doc: await regionForSave(active.doc, this.drafts) };
    }
  }

  /**
   * 保存に成功した作品を基準にし、使用済みの未保存情報を整理する。
   * @param source 保存した作品
   * @returns なし
   */
  private acceptDrafts(source: WorkPackage): void {
    for (const id of new Set([...this.routeAssignments.keys(), ...this.railAssignments.keys()])) {
      if (source.floorplans.has(id)) {
        this.regionArchive.set(id, source);
        this.routeAssignments.delete(id);
        this.railAssignments.delete(id);
      }
    }
    for (const id of this.regionDrafts.keys()) {
      if (source.floorplans.has(id)) {
        this.regionArchive.set(id, source);
        this.host.validation.verifiedPlans.set(id, [...(source.floorplans.get(id) ?? [])]);
        const url = this.host.regionThumbnails.get(id);
        if (url) {
          URL.revokeObjectURL(url);
        }
        this.host.regionThumbnails.delete(id);
        this.host.regionSummaries.delete(id);
        void this.host.loadRegionSummary(id);
      }
    }
    for (const [id, plans] of source.floorplans) {
      this.drafts?.discardFloorplans(plans);
      this.discardRegionDraft(id);
    }
    this.pruneHistorySources();
    this.draftPalettes = undefined;
    this.draftPresets = undefined;
  }

  /**
   * 保存によって確定する地域削除を確認する。
   * @param なし
   * @returns 保存を続けるか
   */
  private async confirmDeletedRegions(): Promise<boolean> {
    if (!this.savedSnapshot) {
      return true;
    }
    const saved = JSON.parse(this.savedSnapshot) as WorldState;
    const current = new Set(
      this.host.state.regions.map(
        /**
         * 地域IDを得る。
         * @param region 地域
         * @returns ID
         */
        region => region.id,
      ),
    );
    const deleted = saved.regions.filter(
      /**
       * 削除された地域を得る。
       * @param region 地域
       * @returns 削除されたか
       */
      region => !current.has(region.id),
    );
    if (!deleted.length) {
      return true;
    }
    const names = deleted.map(
      /**
       * 削除対象の名称を得る。
       * @param region 地域
       * @returns 地域名
       */
      region => this.host.regionSummaries.get(region.id)?.name ?? region.id,
    );
    return !!(await this.host.dialog.open(
      '地域の削除を保存',
      [],
      `次の地域と配下の間取り・コメントを作品から削除します。\n${names.join('\n')}`,
      undefined,
      '削除して保存',
    ));
  }

  /**
   * 現在の作品の共有建具プリセットを返す。
   * @param なし
   * @returns 独立した一覧
   */
  fixturePresets(): PresetCollection {
    return structuredClone(this.draftPresets ?? this.source?.fixturePresets ?? defaultPresets());
  }
  /**
   * 履歴から建具プリセットを復元して作業領域へ確定する。
   * @param edit 履歴
   * @param direction 操作方向
   * @returns 完了
   */
  async applyPresetHistory(edit: WorkEdit, direction: HistoryDirection): Promise<void> {
    const presets = restore(
      this.fixturePresets(),
      edit.delta,
      direction === 'undo' ? 'before' : 'after',
    ) as PresetCollection;
    await this.drafts!.stage('shared', JSON.stringify(presets));
    this.draftPresets = presets;
  }

  /**
   * 編集中の作品へ共有プリセットを確定する。
   * @param presets 確定する一覧
   * @param deferSave 建具確認中は作業領域がなくても作品の保存を保留するか
   * @returns 確定できたか
   */
  async saveFixturePresets(presets: PresetCollection, deferSave = false): Promise<boolean> {
    if (this.usesDrafts() || deferSave) {
      const previous = this.fixturePresets();
      await this.drafts?.stage('shared', JSON.stringify(presets));
      this.host.workHistory?.record({ kind: 'presets' }, previous, presets);
      this.draftPresets = structuredClone(presets);
      this.host.notify('建具プリセットを更新しました。');
      this.host.update();
      return true;
    }
    return this.saveWithProgress('save', this.writeFixturePresets.bind(this, presets));
  }
  /**
   * ディスクに保存する共有プリセットを作品へ反映する。
   * @param presets 保存する一覧
   * @param target 保存要求
   * @returns 保存成功か
   */
  private async writeFixturePresets(presets: PresetCollection, target: ProjectSave): Promise<boolean> {
    const snapshot = this.host.stateWithViewport();
    const timestamp = new Date().toISOString();
    const base = await WorkPackage.open(
      this.source
        ? await this.source.encodeWorld(
            snapshot,
            timestamp,
            this.regionArchive,
            this.routeAssignments,
            this.railAssignments,
          )
        : await encodeNewWork(snapshot, timestamp),
    );
    const blob = await base.replaceFixturePresets(presets);
    const source = await WorkPackage.open(blob);
    if (this.drafts?.stopped || !(await download(blob, target))) {
      return false;
    }
    this.source = source;
    this.draftPresets = undefined;
    this.savedSnapshot = worldSnapshot(this.host.state);
    this.host.notify('作品を保存しました。');
    return true;
  }
  /**
   * 保存成功が確認できた場合だけ作品と履歴の保存位置を進める。
   * @param blob 保存する内容
   * @param target 保存要求
   * @param source 保存後に使う作品
   * @param regionId 表示中の地域
   * @returns 確定できたか
   */
  private async commitSave(blob: Blob, target: ProjectSave, source: WorkPackage, regionId?: string): Promise<boolean> {
    if (this.drafts?.stopped || !(await download(blob, target))) {
      return false;
    }
    this.host.state.commentData = structuredClone(source.commentData);
    if (regionId) {
      this.host.state.scenarioLayers = source.drawingBase(true).scenarioLayers;
    }
    this.source = source;
    this.acceptDrafts(source);
    if (regionId) {
      this.regionArchive.set(regionId, source);
      const region = this.host.state.regions.find(
        /**
         * 保存地域を探す。
         * @param item 地域
         * @returns 対象か
         */
        item => item.id === regionId,
      );
      if (region) {
        delete region.name;
      }
    }
    this.savedSnapshot = worldSnapshot(this.host.state);
    this.host.workHistory?.markSaved();
    return true;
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
  async saveRegion(
    id: string,
    doc: MapDocument,
    ids: ReadonlyMap<string, string>,
    sources: ReadonlyMap<string, PackageStore>,
    target: ProjectSave,
    presets?: PresetCollection,
  ): Promise<{ work: WorkPackage; store: PackageStore } | null> {
    if (!this.source || this.saving || this.drafts?.stopped) {
      return null;
    }
    if (!(await this.confirmDeletedRegions())) {
      return null;
    }
    this.saving = true;
    try {
      await this.host.workHistory?.sync();
      const timestamp = new Date().toISOString();
      let base = await this.worldBeforeDrafts(this.host.stateWithViewport(), timestamp);
      const removed = await this.removedPaletteIds(base, doc.palettes);
      if (removed.map.size || removed.floorplan.size) {
        base = await base.replaceSharedPalettes(doc.palettes, regionThumbnail);
      }
      const active = { id, doc, ids, sources, thumbnail: await regionThumbnail(doc) };
      let blob = await base.encodeRegions(
        this.regionUpdates(base, active),
        timestamp,
        removed.floorplan,
        undefined,
        this.host.state.draftImages,
      );
      const pendingPresets = presets ?? this.draftPresets;
      if (pendingPresets) {
        blob = await (await WorkPackage.open(blob)).replaceFixturePresets(pendingPresets);
      }
      const source = await WorkPackage.open(blob);
      const store = await source.regionStore(id);
      if (!(await this.commitSave(blob, target, source, id))) {
        return null;
      }
      const url = this.host.regionThumbnails.get(id);
      if (url) {
        URL.revokeObjectURL(url);
      }
      this.host.regionThumbnails.delete(id);
      this.host.regionSummaries.delete(id);
      void this.host.loadRegionSummary(id);
      this.host.validation.verifiedPlans.set(id, [...(source.floorplans.get(id) ?? [])]);
      this.rememberTravelModes(id, doc);
      return { work: source, store };
    } finally {
      this.saving = false;
    }
  }
  /**
   * 作品の全体を検証して保存する。
   * @param mode 保存方法
   * @returns 保存できたか
   */
  async save(mode: 'save' | 'save-as'): Promise<boolean> {
    return this.saveWithProgress(mode, this.writeWorld.bind(this));
  }
  /**
   * 削除を確認し、共通表示を使ってワールドの保存処理を実行する。
   * @param mode 保存方法
   * @param save 保存処理
   * @returns 保存成功か
   */
  private async saveWithProgress(
    mode: 'save' | 'save-as',
    save: (target: ProjectSave) => Promise<boolean>,
  ): Promise<boolean> {
    if (this.saving || this.drafts?.stopped) {
      return false;
    }
    this.saving = true;
    this.host.syncCommands();
    try {
      if (!(await this.confirmDeletedRegions())) {
        return false;
      }
      this.host.cancelGesture();
      this.host.brush.cancel();
      const target = new ProjectSave(this.host.state.info.name, mode);
      return await this.host.withSaveProgress(target, save);
    } finally {
      this.saving = false;
      this.host.syncCommands();
    }
  }
  /**
   * ワールドから作品全体をパッケージへ書き出す。
   * @param target 保存要求
   * @returns 保存成功か
   */
  private async writeWorld(target: ProjectSave): Promise<boolean> {
    await this.host.workHistory?.sync();
    const snapshot = this.host.stateWithViewport();
    const timestamp = new Date().toISOString();
    let base = await this.worldBeforeDrafts(snapshot, timestamp);
    const removed = this.draftPalettes && (await this.removedPaletteIds(base, this.draftPalettes));
    const activeDraft = base.regions.some(
      /**
       * 保存対象に退避地域があるか確認する。
       * @param region 地域
       * @returns 退避済みならtrue
       */
      region => this.regionDrafts.has(region.id),
    );
    if (this.draftPalettes && removed && (removed.map.size || removed.floorplan.size || !activeDraft)) {
      base = await base.replaceSharedPalettes(this.draftPalettes, regionThumbnail);
    }
    let blob = await base.encodeRegions(
      this.regionUpdates(base),
      timestamp,
      removed?.floorplan,
      undefined,
      snapshot.draftImages,
    );
    if (this.draftPresets) {
      blob = await (await WorkPackage.open(blob)).replaceFixturePresets(this.draftPresets);
    }
    const source = await WorkPackage.open(blob);
    if (!(await this.commitSave(blob, target, source))) {
      return false;
    }
    this.host.update();
    this.host.notify('作品を保存しました。');
    return true;
  }
  /**
   * 作品を保存中か確認する。
   * @param なし
   * @returns 保存中ならtrue
   */
  isSaving(): boolean {
    return this.saving;
  }
  /**
   * 最後に保存した状態との差分を調べる。
   * @param なし
   * @returns 未保存の変更があるか
   */
  hasUnsavedChanges(): boolean {
    return (
      this.host.workHistory?.unsaved() ??
      (!!this.draftPresets ||
        this.hasRegionDrafts() ||
        this.savedSnapshot === null ||
        this.savedSnapshot !== worldSnapshot(this.host.state))
    );
  }

  /**
   * 履歴の書き込みを止めてから編集用セッションを解放する。
   * @param なし
   * @returns 完了
   */
  async dispose(): Promise<void> {
    if (this.drafts) {
      this.drafts.onStop = undefined;
    }
    await this.host.workHistory?.dispose();
    await this.area?.dispose();
  }

  /**
   * 退避中の地域があるか返す。
   * @param なし
   * @returns 退避地域があるか
   */
  hasRegionDrafts(): boolean {
    for (const region of this.host.state.regions) {
      if (this.regionDrafts.has(region.id)) {
        return true;
      }
    }
    return false;
  }
}

/**
 * 生成画面の地形と空白地域を一括検証する。作業領域と履歴は切り替えまで変更しない。
 * @param info 新規作成の設定
 * @param cells 行優先の素材番号
 * @param regions 配置済みの地域
 * @param signal 確定の取消
 * @returns 検証済みの編集状態と地域の読取元
 */
export async function prepareTerrainWork(
  info: WorldDocument,
  cells: Uint8Array,
  regions: readonly PlannedRegion[],
  signal: AbortSignal,
): Promise<{ world: WorldState; source: WorkPackage }> {
  const state = worldState(info);
  const timestamp = new Date().toISOString();
  // 地域を追加する場合は最後の一括書き出しで地形も反映する。
  const base = regions.length ? await WorkPackage.open(await encodeNewWork(state, timestamp)) : undefined;
  signal.throwIfAborted();
  state.drawing.paint = pixelView({
    tiles: [{ x: 0, y: 0, width: info.cols, height: info.rows, pixels: cells }],
    palette: [...TERRAIN_PALETTE],
  }) as WorldState['drawing']['paint'];
  for (const { x, y } of regions) {
    const point = {
      id: crypto.randomUUID(),
      position: { X: Math.floor(x), Y: Math.floor(y), SX: 0, SY: 0, anchor: 'center' as const },
    };
    if (hasNearbyWorldPoint(state, point)) {
      throw new Error('地域の間隔が不足しています。');
    }
    state.regions.push(point);
  }
  /**
   * 大きな空白図面を同時に保持せず、配置順に組み立てる。
   * @param initial 地域追加前の作品
   * @returns 地域の図面とサムネイル
   */
  async function* updates(initial: WorkPackage): AsyncGenerator<WorkRegionUpdate> {
    const palettes = await initial.sharedPalettes();
    for (const [i, region] of regions.entries()) {
      signal.throwIfAborted();
      const doc = createDocument(region.cols, region.rows);
      doc.name = region.name;
      doc.palettes = palettes;
      const thumbnail = await regionThumbnail(doc);
      signal.throwIfAborted();
      yield { id: state.regions[i].id, doc, ids: new Map(), sources: new Map(), thumbnail };
    }
  }
  const blob = base
    ? await base.encodeRegions(updates(base), timestamp, new Set(), state)
    : await encodeNewWork(state, timestamp);
  signal.throwIfAborted();
  const source = await WorkPackage.open(blob);
  signal.throwIfAborted();
  return { world: source.drawingBase(true), source };
}
