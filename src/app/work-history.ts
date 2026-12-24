/**
 * @file 作品をまたがず、現在の作品内の履歴を復元して操作先の画面と同期する。
 * @see [作品の編集と保存の全体設計](../../docs/specs/architecture.md)
 * @see [作品内の履歴操作](../../docs/specs/L5/editor.work-history.md)
 */
import { cloneDrawing } from '../models/tile-layer.ts';
import { reuseMapRendering } from '../features/canvas/render.ts';
import { retainCommentOrder } from '../features/comments/editing.ts';
import { floorAt, floorNumber } from '../features/floorplan/floors.ts';
import { invalidateFloorplanRendering } from '../features/floorplan/render-cache.ts';
import { restore } from '../features/history/history.ts';
import type { HistoryDirection, WorkEdit } from '../features/history/work-history.ts';
import type { EditorDocumentSession } from './document-session.ts';
import type { PackageStore } from '../features/persistence/package-store.ts';
import type { MapDocument } from '../models/map.ts';
import type { FloorplanEditor } from '../modes/floorplan/editor.ts';
import type { WorldEditor } from '../modes/world/editor.ts';
import type { EditorFeedback } from './editor-feedback.ts';

interface WorkHistoryHost {
  readonly worldEditor: WorldEditor | null;
  readonly worldActive: boolean;
  readonly workRegion: { id: string } | null;
  readonly switchingMode: boolean;
  readonly floorplan: FloorplanEditor;
  readonly stage: HTMLElement;
  readonly readFloorplan: EditorDocumentSession['readFloorplan'];
  readonly packageSources: Map<string, PackageStore>;
  readonly feedback: EditorFeedback;
  doc: MapDocument;
  dirty: boolean;
  zoom: number;
  mapView: { zoom: number; left: number; top: number } | null;
  cancelGesture(): void;
  stageCurrentRegion(leavingRegion: boolean): Promise<void>;
  prepareFloorplanExit(): Promise<MapDocument>;
  needsFixtureRepair(): Promise<boolean>;
  refreshPackageValidation(): void;
  returnToWorld(prepare?: () => Promise<void>): Promise<void>;
  update(): void;
  syncCommandState(): void;
  saveError(error: Error): void;
  editColorPalette(): Promise<void>;
  refreshPanel(): Promise<boolean>;
  clearEditingSelection(): void;
  selectFacility(id: string): void;
  clearFloorplanBaseline(): void;
}

export class WorkHistoryController {
  applyingWorkHistory = false;
  historyRegionReplay?: { edit: WorkEdit; direction: HistoryDirection };

  /**
   * 編集画面と作品の履歴適用を接続する。
   * @param host 編集画面との接続
   * @returns なし
   */
  constructor(private readonly host: WorkHistoryHost) {}

  /**
   * 必要な図面を準備してから作品履歴を適用する。
   * @param direction 操作方向
   * @returns 完了
   */
  async replayWorkHistory(direction: HistoryDirection): Promise<void> {
    const editor = this.host.worldEditor;
    const history = editor?.workHistory;
    const edit = history?.peek(direction);
    if (
      !editor ||
      editor.workSession?.stopped ||
      !history ||
      !edit ||
      this.applyingWorkHistory ||
      this.host.feedback.loading ||
      this.host.feedback.saving ||
      this.host.switchingMode ||
      editor.isSaving() ||
      document.querySelector('dialog[open]:not(.embedded-panel)')
    ) {
      return;
    }
    this.applyingWorkHistory = true;
    editor.setHistoryBusy(true);
    const shell = document.querySelector<HTMLElement>('.shell')!;
    shell.inert = true;
    const target = edit.position;
    try {
      await history.sync();
      if (target.kind === 'draft') {
        editor.draftImages.replay(edit, direction);
      } else if (target.kind === 'region') {
        if (target.regionId !== this.host.workRegion?.id) {
          this.host.cancelGesture();
          if (this.host.workRegion && this.host.dirty) {
            await this.host.stageCurrentRegion(true);
          }
          this.historyRegionReplay = { edit, direction };
          await editor.openHistoryRegion(target.regionId);
          if (this.host.workRegion?.id !== target.regionId) {
            throw new Error('履歴の対象地域を開けません。');
          }
        } else {
          this.host.cancelGesture();
          const before = this.host.doc;
          const active = this.host.floorplan.activeId;
          const current =
            active && active !== target.floor?.facilityId ? await this.host.prepareFloorplanExit() : before;
          this.host.doc = await this.restoreRegionHistory(current, this.host.packageSources, edit, direction);
          reuseMapRendering(before, this.host.doc);
        }
        const next = this.host.doc;
        const retained = editor.historySources(target.regionId);
        for (const facility of next.facilities) {
          const id = facility.floorplanId;
          const source = id && retained?.get(id);
          if (id && source && !this.host.packageSources.has(id)) {
            this.host.packageSources.set(id, source);
          }
        }
        this.host.refreshPackageValidation();
        this.host.dirty = true;
        this.host.clearEditingSelection();
        const facility =
          target.floor &&
          next.facilities.find(
            /**
             * 復元された施設を探す。
             * @param item 施設
             * @returns 一致するか
             */
            item => item.id === target.floor!.facilityId,
          );
        if (facility?.floorplan && target.floor) {
          if (this.host.floorplan.activeId !== facility.id) {
            this.host.mapView ??= {
              zoom: this.host.zoom,
              left: this.host.stage.scrollLeft,
              top: this.host.stage.scrollTop,
            };
            await this.host.floorplan.open(facility);
          }
          const floor = floorAt(facility.floorplan, floorNumber(target.floor));
          this.host.floorplan.activeLevel = floor?.level ?? facility.floorplan.level;
        } else if (this.host.floorplan.plan() || this.host.floorplan.activeId) {
          this.host.floorplan.close();
          if (this.host.mapView) {
            this.host.zoom = this.host.mapView.zoom;
            this.host.stage.scrollTo(this.host.mapView.left, this.host.mapView.top);
          }
          this.host.mapView = null;
        }
        if (facility && !facility.floorplan) {
          this.host.selectFacility(facility.id);
        }
        this.host.clearFloorplanBaseline();
        invalidateFloorplanRendering();
      } else if (target.kind === 'presets' && this.host.workRegion && (await this.host.needsFixtureRepair())) {
        // 退避できない間取りは開いたままにし、原因の編集まで続けてUndoできるようにする。
        await editor.applyPresetHistory(edit, direction);
      } else {
        if (target.kind === 'presets') {
          if (this.host.workRegion) {
            await this.host.returnToWorld(editor.applyPresetHistory.bind(editor, edit, direction));
          } else {
            await editor.applyPresetHistory(edit, direction);
          }
        } else if (this.host.workRegion) {
          await this.host.returnToWorld();
        }
        if (!this.host.worldActive) {
          throw new Error('ワールドへ戻れません。');
        }
        if (target.kind === 'world') {
          editor.applyWorldHistory(direction, edit);
        }
      }
      history.move(direction);
      if (this.host.worldActive) {
        editor.refreshHistory();
      } else {
        this.host.update();
      }
    } finally {
      this.applyingWorkHistory = false;
      this.historyRegionReplay = undefined;
      editor.setHistoryBusy(false);
      shell.inert = !!editor.workSession?.stopped;
      this.host.syncCommandState();
    }
    if (await this.host.refreshPanel()) {
      return;
    }
    if (target.kind === 'world' && target.palette) {
      void editor.showHistoryPalette().catch(this.host.saveError);
    }
    if (target.kind === 'region' && target.palette) {
      void this.host.editColorPalette().catch(this.host.saveError);
    }
    if (target.kind === 'presets' && this.host.worldActive) {
      void editor.showFixturePresets().catch(this.host.saveError);
    }
  }

  /**
   * 地域を切り替える前に履歴の読み込みと書き込みを完了する。
   * @param current 地域モデル
   * @param sources 間取りの保存元
   * @param edit 適用する履歴
   * @param direction 操作方向
   * @returns 復元した地域モデル
   */
  async restoreRegionHistory(
    current: MapDocument,
    sources: ReadonlyMap<string, PackageStore>,
    edit: WorkEdit,
    direction: HistoryDirection,
  ): Promise<MapDocument> {
    const target = edit.position;
    if (target.kind !== 'region') {
      throw new Error('地域の履歴がありません。');
    }
    let before = current;
    if (target.floor) {
      const facility = current.facilities.find(
        /**
         * 履歴の対象施設を探す。
         * @param item 施設
         * @returns 一致するか
         */
        item => item.id === target.floor!.facilityId,
      );
      if (facility?.floorplanId && !facility.floorplan) {
        const floorplan = await this.host.readFloorplan(facility, { document: current, sources });
        before = {
          ...current,
          facilities: current.facilities.map(
            /**
             * 対象だけ読み込み済みにする。
             * @param item 施設
             * @returns 施設
             */
            item => (item === facility ? { ...facility, floorplan } : item),
          ),
        };
      }
    }
    const side = direction === 'undo' ? 'before' : 'after';
    let next = restore(before, edit.delta, side) as MapDocument;
    if (edit.paletteReferences?.length) {
      next = cloneDrawing(next);
      const update = this.host.worldEditor!.replayPaletteReferences.bind(
        this.host.worldEditor!,
        target.regionId,
        next,
        sources,
        edit.paletteReferences,
        side,
      );
      if (this.host.feedback.loading) {
        await update();
      } else {
        const indicator = this.host.feedback.beginLoading('パレットの使用箇所を更新しています', '処理しています…');
        try {
          await this.host.feedback.loadingPaint();
          await update();
        } finally {
          this.host.feedback.finishLoading(indicator);
        }
      }
    }
    retainCommentOrder(before.workComments?.data, next.workComments?.data);
    return next;
  }
}
