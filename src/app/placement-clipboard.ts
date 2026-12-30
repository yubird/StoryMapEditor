/**
 * @file 配置物を複製し、施設の未展開の間取りもコピーに含める。
 * @see [作業領域](../../docs/specs/L2/io.workspace.md)
 */
import { cloneDrawing } from '../models/tile-layer.ts';
import { excluded, selectableFacility } from '../features/selection-filter/model.ts';
import { EditorFeedback } from './editor-feedback.ts';
import { element } from '../utils/element.ts';
import type { Floorplan, PlanFixture } from '../features/floorplan/model.ts';
import type { PlanPillar } from '../features/floorplan/pillars.ts';
import {
  objectPasteCandidate,
  objectPasteIssue,
  drawObjectPasteGuide,
  pillarPasteCandidate,
  pillarPasteIssue,
  drawPillarPasteGuide,
  drawFixturePasteGuide,
} from '../features/placed-assets/paste-preview.ts';
import { CANVAS_METRICS } from '../features/canvas/metrics.ts';
import { newlyExceedsSiteLimit } from '../features/floorplan/site-limits.ts';
import { landscape } from '../features/floorplan/environment.ts';
import { duplicatePlaced, duplicateInside } from '../features/placed-assets/duplicate.ts';
import { type PlanObject } from '../features/placed-assets/objects.ts';
import { validateLevels } from '../features/floorplan/levels.ts';
import { VIEW_MARGIN } from '../features/canvas/viewport.ts';
import { FloorplanEditor } from '../modes/floorplan/editor.ts';
import { type Cell, type Division, type Facility, type MapDocument, type Tool } from '../models/map.ts';
import { position } from '../utils/grid.ts';
import { facilityCells } from '../features/map/document.ts';
import { placementError } from '../features/placed-assets/facility-placement.ts';

import type { RegionSelection } from '../modes/region/editor.ts';

interface ClipboardHost {
  preparePlacement(): Promise<boolean> | undefined;
  readonly floorplan: FloorplanEditor;
  selection: RegionSelection;
  doc: MapDocument;
  readonly feedback: EditorFeedback;
  readonly canvas: HTMLCanvasElement;
  readonly stage: HTMLElement;
  readonly created: boolean;
  tool: Tool;
  cancelGesture(): void;
  canOpenPackagePlan(facility: Facility): boolean;
  readFloorplan(facility: Facility): Promise<Floorplan>;
  scale(): number;
  commit(before: MapDocument): void;
  message(message: string, error?: boolean): void;
  syncCommandState(): void;
  update(): void;
  requestRender(): void;
}

/** 施設と間取り内の設置物のコピー・貼り付けを管理する。 */
export class PlacementClipboard {
  private copied: {
    item: Facility | PlanObject | PlanPillar | PlanFixture;
    horizontal?: boolean;
    division: Division;
    meters: number;
    mode: 'map' | 'plan';
  } | null = null;
  private dragCopy: {
    previous: PlacementClipboard['copied'];
    x: number;
    y: number;
    shiftX: number;
    shiftY: number;
  } | null = null;
  pastePending = false;
  private preparing?: Promise<boolean>;

  /**
   * 建具の貼付先候補を調べる前に一度だけ所属を確認する。
   * @param なし
   * @returns なし
   */
  beginPaste(): void {
    this.pastePending = true;
    const ready = (this.preparing =
      this.copied && 'parentId' in this.copied.item ? this.host.preparePlacement() : undefined);
    if (ready) {
      void ready.then(
        /**
         * 取消後のガイドを復活させない。
         * @param ok 配置を続けるか
         * @returns なし
         */
        ok => {
          if (this.preparing !== ready) {
            return;
          }
          this.preparing = undefined;
          if (!ok) {
            this.cancelDrag();
            this.pastePending = false;
          }
          this.host.requestRender();
        },
      );
    }
  }
  private pasteGuidePointer: { clientX: number; clientY: number } | null = null;
  private pastePreview: { item: PlanObject | PlanPillar | PlanFixture; issue: string | null } | null = null;

  /**
   * 編集画面から図面操作を受け取る。
   * @param host 編集画面との接続
   * @returns なし
   */
  constructor(private readonly host: ClipboardHost) {}

  /**
   * 選択した家具・景観・施設・駅・柱をコピー対象として取得する。
   * @param なし
   * @returns 対象
   */
  copyTarget(): Facility | PlanObject | PlanPillar | PlanFixture | undefined {
    const plan = this.host.floorplan.plan();
    const selected = this.host.floorplan.selection;
    if (plan) {
      if (selected?.kind === 'fixture') {
        for (const item of plan.fixtures) {
          if (item.id === selected.id) {
            return item;
          }
        }
      }
      if (selected?.kind === 'pillar') {
        for (const item of plan.pillars ?? []) {
          if (item.id === selected.id) {
            return item;
          }
        }
      }
      if (selected?.kind === 'object') {
        for (const item of plan.objects) {
          if (item.id === selected.id) {
            return item;
          }
        }
      }
      if (selected?.kind === 'station') {
        for (const item of plan.stations) {
          if (item.id === selected.id) {
            return item;
          }
        }
      }
      return undefined;
    }
    if (this.host.selection?.kind === 'facility') {
      for (const item of this.host.doc.facilities) {
        if (item.id === this.host.selection.id) {
          return item;
        }
      }
    }
    return undefined;
  }
  /**
   * 対象を独立したクリップボードへ保存し、施設の間取りも必要時に取得する。
   * @param なし
   * @returns 完了
   */
  async copyPlaced(): Promise<void> {
    this.host.cancelGesture();
    const item = this.copyTarget();
    if (!item) {
      return;
    }
    const plan = this.host.floorplan.plan();
    const copy = cloneDrawing(item);
    if ('floorplanId' in copy && copy.floorplanId && !copy.floorplan) {
      if (!this.host.canOpenPackagePlan(copy)) {
        return;
      }
      const indicator = this.host.feedback.beginLoading('間取りをコピーする準備をしています');
      try {
        await this.host.feedback.loadingPaint();
        copy.floorplan = await this.host.readFloorplan(copy);
      } finally {
        this.host.feedback.finishLoading(indicator);
      }
    }
    const parent =
      plan && 'parentId' in copy
        ? plan.walls.find(
            /**
             * 親壁を探す。
             * @param wall 壁
             * @returns 親か
             */
            wall => wall.id === copy.parentId,
          )
        : undefined;
    this.copied = {
      item: copy,
      horizontal: parent
        ? position(parent.start, plan!.division).y === position(parent.end, plan!.division).y
        : undefined,
      division: plan?.division ?? this.host.doc.division,
      meters: plan ? 1 : this.host.doc.cellMeters,
      mode: plan ? 'plan' : 'map',
    };
    this.host.message(
      `「${'name' in item ? item.name : 'parentId' in item ? (item.kind === 'window' ? '窓' : '戸') : '柱'}」をコピーしました。ペーストで配置先を指定できます。`,
    );
    this.host.syncCommandState();
  }
  /**
   * 現在のモードと縮尺でコピー内容を貼り付けられるか調べる。
   * @param なし
   * @returns 貼付可能か
   */
  canPaste(): boolean {
    const plan = this.host.floorplan.plan();
    const copy = this.copied;
    if (!this.host.created || !copy || copy.mode !== (plan ? 'plan' : 'map')) {
      return false;
    }
    if (plan && excluded.has('kind' in copy.item ? copy.item.kind : 'pillar')) {
      return false;
    }
    if (!plan && 'kind' in copy.item && !selectableFacility(copy.item)) {
      return false;
    }
    return copy.meters === (plan ? 1 : this.host.doc.cellMeters);
  }
  /**
   * カーソル位置と同じ候補を作り配置可否を保持する。
   * @param event 最新のポインタ、省略時は保持位置
   * @returns なし
   */
  private updatePastePreview(event?: MouseEvent): void {
    if (event) {
      this.pasteGuidePointer = { clientX: event.clientX, clientY: event.clientY };
    }
    this.pastePreview = null;
    const pointer = this.pasteGuidePointer;
    const plan = this.host.floorplan.plan();
    const source = this.copied;
    if (
      !this.pastePending ||
      !pointer ||
      !plan ||
      !source ||
      !('color' in source.item || 'width' in source.item || 'parentId' in source.item) ||
      !this.canPaste()
    ) {
      return;
    }
    const rect = this.host.canvas.getBoundingClientRect();
    const x = pointer.clientX - rect.left;
    const y = pointer.clientY - rect.top;
    if (x < CANVAS_METRICS.rulerPx || y < CANVAS_METRICS.rulerPx || x >= rect.width || y >= rect.height) {
      return;
    }
    const step = this.host.scale() / plan.division;
    const at = {
      x: (x + this.host.stage.scrollLeft - VIEW_MARGIN - CANVAS_METRICS.rulerPx) / step,
      y: (y + this.host.stage.scrollTop - VIEW_MARGIN - CANVAS_METRICS.rulerPx) / step,
    };
    try {
      const root = this.host.floorplan.facility()!.floorplan!;
      if ('parentId' in source.item) {
        this.pastePreview = this.host.floorplan.fixturePaste(source.item, source.horizontal!, at);
      } else if ('width' in source.item) {
        const item = pillarPasteCandidate(source.item, source.division, plan, at);
        this.pastePreview = { item, issue: pillarPasteIssue(root, plan, item) };
      } else if ('color' in source.item) {
        const item = objectPasteCandidate(source.item, source.division, plan, at);
        this.pastePreview = { item, issue: objectPasteIssue(root, plan, item) };
      }
    } catch (error) {
      this.host.message((error as Error).message, true);
    }
  }
  /**
   * キャンバスから離れたガイドを消す。
   * @param なし
   * @returns なし
   */
  hidePasteGuide(): void {
    this.pasteGuidePointer = null;
    this.pastePreview = null;
    element('#paste-guide-status').hidden = true;
    if (this.pastePending) {
      this.host.requestRender();
    }
  }
  /**
   * ガイドと配置可否の案内を描く。
   * @param ctx 描画先
   * @returns なし
   */
  drawPasteGuide(ctx: CanvasRenderingContext2D): void {
    if (this.preparing) {
      element('#paste-guide-status').hidden = true;
      return;
    }
    this.updatePastePreview();
    const preview = this.pastePreview;
    const plan = this.host.floorplan.plan();
    const status = element('#paste-guide-status');
    status.hidden = !preview;
    if (!preview || !plan) {
      if (plan && this.pastePending && this.pasteGuidePointer && this.copied && 'parentId' in this.copied.item) {
        status.hidden = false;
        status.classList.add('invalid');
        status.dataset.valid = 'false';
        status.textContent = '同じ向きの設置可能な壁を選んでください。';
      }
      return;
    }
    if ('parentId' in preview.item) {
      const fixture = preview.item;
      const wall = plan.walls.find(
        /**
         * 親壁を照合する。
         * @param wall 壁
         * @returns 親か
         */
        wall => wall.id === fixture.parentId,
      );
      if (wall) {
        drawFixturePasteGuide(
          ctx,
          fixture,
          wall,
          plan.division,
          this.host.scale(),
          CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.host.stage.scrollLeft,
          CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.host.stage.scrollTop,
          !preview.issue,
        );
      }
    } else if ('width' in preview.item) {
      drawPillarPasteGuide(
        ctx,
        preview.item,
        plan.division,
        this.host.scale(),
        CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.host.stage.scrollLeft,
        CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.host.stage.scrollTop,
        !preview.issue,
      );
    } else {
      drawObjectPasteGuide(
        ctx,
        preview.item,
        plan.division,
        this.host.scale(),
        CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.host.stage.scrollLeft,
        CANVAS_METRICS.rulerPx + VIEW_MARGIN - this.host.stage.scrollTop,
        !preview.issue,
      );
    }
    const message = preview.issue
      ? `${/重な|塞|柱|出口/.test(preview.issue) ? '障害物があります。' : 'ここには配置できません。'}${preview.issue}`
      : `${'width' in preview.item ? '半分割セル' : '分割セル'}単位で配置`;
    if (status.textContent !== message) {
      status.textContent = message;
    }
    status.classList.toggle('invalid', !!preview.issue);
    status.dataset.valid = String(!preview.issue);
    if ('origin' in preview.item) {
      const origin = position(preview.item.origin, plan.division);
      status.dataset.origin = `${origin.x},${origin.y}`;
    }
  }
  /**
   * 表示中の候補を同じ位置のまま確定する。
   * @param event 配置クリック
   * @returns なし
   */
  private pasteObjectPreview(event: PointerEvent): void {
    this.updatePastePreview(event);
    const preview = this.pastePreview;
    const plan = this.host.floorplan.plan();
    if (!preview || !plan) {
      return;
    }
    if (preview.issue) {
      this.host.message(`${/重な|塞|柱|出口/.test(preview.issue) ? '障害物があります。' : ''}${preview.issue}`, true);
      this.host.requestRender();
      return;
    }
    const before = cloneDrawing(this.host.doc);
    const item = structuredClone(preview.item);
    try {
      if ('parentId' in item) {
        plan.fixtures.push(item);
        this.host.floorplan.selection = { kind: 'fixture', id: item.id };
      } else if ('width' in item) {
        plan.pillars ??= [];
        plan.pillars.push(item);
        this.host.floorplan.selection = { kind: 'pillar', id: item.id };
      } else {
        plan.objects.push(item);
        if (!this.host.doc.objectNames[item.kind].includes(item.name)) {
          this.host.doc.objectNames[item.kind].push(item.name);
        }
        this.host.floorplan.selection = { kind: 'object', id: item.id };
      }
      validateLevels(this.host.floorplan.facility()!.floorplan!);
      this.host.floorplan.tool = 'select';
      this.pastePending = false;
      this.pastePreview = null;
      this.host.canvas.focus();
      this.host.commit(before);
      this.host.message(
        `「${'name' in item ? item.name : 'parentId' in item ? (item.kind === 'window' ? '窓' : '戸') : '柱'}」を複製しました。`,
      );
    } catch (error) {
      this.host.doc = before;
      this.host.update();
      this.host.message((error as Error).message, true);
    }
  }
  /**
   * クリックした原点へコピーを配置し、制約と履歴を確定する。
   * @param event 配置クリック
   * @returns 貼り付け処理の完了
   */
  async pastePlaced(event: PointerEvent): Promise<void> {
    if (this.preparing && !(await this.preparing)) {
      return;
    }
    if (!this.pastePending) {
      return;
    }
    if (!this.canPaste() || !this.copied) {
      this.pastePending = false;
      return;
    }
    if (
      this.host.floorplan.plan() &&
      ('color' in this.copied.item || 'width' in this.copied.item || 'parentId' in this.copied.item)
    ) {
      this.pasteObjectPreview(event);
      return;
    }
    if ('parentId' in this.copied.item) {
      return;
    }
    if ('width' in this.copied.item) {
      return;
    }
    const plan = this.host.floorplan.plan();
    const view = plan ?? this.host.doc;
    const rect = this.host.canvas.getBoundingClientRect();
    const step = this.host.scale() / view.division;
    if (event.clientX - rect.left < CANVAS_METRICS.rulerPx || event.clientY - rect.top < CANVAS_METRICS.rulerPx) {
      return;
    }
    const at = {
      x: Math.floor(
        (event.clientX - rect.left + this.host.stage.scrollLeft - VIEW_MARGIN - CANVAS_METRICS.rulerPx) / step,
      ),
      y: Math.floor(
        (event.clientY - rect.top + this.host.stage.scrollTop - VIEW_MARGIN - CANVAS_METRICS.rulerPx) / step,
      ),
    };
    const snap = event.shiftKey ? 1 : view.division;
    const origin = { x: Math.floor(at.x / snap) * snap, y: Math.floor(at.y / snap) * snap };
    const before = cloneDrawing(this.host.doc);
    try {
      const item = duplicatePlaced(this.copied.item, this.copied.division, view.division, origin);
      if (!duplicateInside(item, view)) {
        throw new Error('描画領域内に貼り付けてください。');
      }
      if (plan) {
        if ('color' in item) {
          throw new Error('家具・景観は配置ガイドから貼り付けてください。');
        }
        const issue = placementError(landscape(plan), item);
        if (issue) {
          throw new Error(issue);
        }
        plan.stations.push(item);
        this.host.floorplan.selection = { kind: 'station', id: item.id };
        validateLevels(this.host.floorplan.facility()!.floorplan!);
        this.host.floorplan.tool = 'select';
      } else {
        if ('color' in item) {
          throw new Error('家具・景観は間取りへ貼り付けてください。');
        }
        const occupied = new Set(facilityCells(item, this.host.doc.division));
        for (const other of this.host.doc.facilities) {
          for (const at of facilityCells(other, this.host.doc.division)) {
            if (occupied.has(at)) {
              throw new Error('他の施設と重ならない場所へ貼り付けてください。');
            }
          }
        }
        const issue = placementError(this.host.doc, item);
        if (issue) {
          throw new Error(issue);
        }
        this.host.doc.facilities.push(item);
        this.host.selection = { kind: 'facility', id: item.id };
        this.host.tool = 'select';
      }
      this.pastePending = false;
      this.host.canvas.focus();
      this.host.commit(before);
      if (!newlyExceedsSiteLimit(before, this.host.doc)) {
        this.host.message(`「${item.name}」を複製しました。`);
      }
    } catch (error) {
      this.host.doc = before;
      this.host.update();
      this.host.message(`${(error as Error).message}`, true);
    }
  }
  /**
   * 複製ドラッグの保持点を考慮して配置候補を更新する。
   * @param event ポインタ
   * @returns なし
   */
  moveCopyDrag(event: PointerEvent): void {
    const drag = this.dragCopy;
    if (!drag) {
      return;
    }
    this.pasteGuidePointer = { clientX: event.clientX + drag.shiftX, clientY: event.clientY + drag.shiftY };
    this.host.requestRender();
  }
  /**
   * 複製ドラッグを終了して直前のクリップボードを復元する。
   * @param event 終了ポインタ
   * @returns 複製処理の完了
   */
  async finishCopyDrag(event: PointerEvent): Promise<void> {
    if (this.preparing && !(await this.preparing)) {
      return;
    }
    const drag = this.dragCopy;
    if (!drag) {
      return;
    }
    this.moveCopyDrag(event);
    this.updatePastePreview();
    if (
      Math.hypot(event.clientX - drag.x, event.clientY - drag.y) >= 4 &&
      this.pastePreview &&
      !this.pastePreview.issue
    ) {
      this.pasteObjectPreviewAtPointer();
    } else if (this.pastePreview?.issue) {
      this.host.message(this.pastePreview.issue, true);
    }
    this.dragCopy = null;
    this.copied = drag.previous;
    this.pastePending = false;
    this.pastePreview = null;
    this.hidePasteGuide();
    if (this.host.canvas.hasPointerCapture(event.pointerId)) {
      this.host.canvas.releasePointerCapture(event.pointerId);
    }
    this.host.update();
  }
  /**
   * 現在のガイド位置を確定処理へ渡す。
   * @param なし
   * @returns なし
   */
  private pasteObjectPreviewAtPointer(): void {
    const p = this.pasteGuidePointer;
    if (!p) {
      return;
    }
    this.pasteObjectPreview(new PointerEvent('pointerup', { clientX: p.clientX, clientY: p.clientY }));
  }
  /**
   * 複製ドラッグを開始する。
   * @param event ポインタ
   * @param item 設置物
   * @param horizontal 親壁が水平か
   * @param at ポインタ位置
   * @param anchor 設置物の保持点
   * @param division セル分割数
   * @returns なし
   */
  startDrag(
    event: PointerEvent,
    item: PlanPillar | PlanFixture,
    horizontal: boolean | undefined,
    at: Cell,
    anchor: Cell,
    division: Division,
  ): void {
    const step = this.host.scale() / division;
    this.dragCopy = {
      previous: this.copied,
      x: event.clientX,
      y: event.clientY,
      shiftX: (anchor.x - at.x) * step,
      shiftY: (anchor.y - at.y) * step,
    };
    this.copied = { item: cloneDrawing(item), horizontal, division, meters: 1, mode: 'plan' };
    this.beginPaste();
    this.host.canvas.setPointerCapture(event.pointerId);
    this.moveCopyDrag(event);
  }

  /**
   * 複製ドラッグを取り消す。
   * @param なし
   * @returns なし
   */
  cancelDrag(): void {
    if (!this.dragCopy) {
      return;
    }
    this.copied = this.dragCopy.previous;
    this.dragCopy = null;
    this.pastePreview = null;
    this.hidePasteGuide();
  }

  /**
   * 複製ドラッグの状態を返す。
   * @param なし
   * @returns ドラッグ中か
   */
  dragging(): boolean {
    return this.dragCopy !== null;
  }

  /**
   * 画面を切り替える際に保持していたコピーを消す。
   * @param なし
   * @returns なし
   */
  clear(): void {
    this.copied = null;
    this.pastePreview = null;
    this.hidePasteGuide();
  }

  /**
   * 貼付ガイドに現在のポインタを設定する。
   * @param event ポインタ
   * @returns なし
   */
  setPointer(event: PointerEvent): void {
    this.pasteGuidePointer = { clientX: event.clientX, clientY: event.clientY };
  }
}
