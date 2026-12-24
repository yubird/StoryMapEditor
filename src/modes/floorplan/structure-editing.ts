import { cloneDrawing } from '../../models/tile-layer.ts';
import { ceilingHeight, MIN_CEILING_CM, MAX_CEILING_CM } from '../../features/fixture-presets/model.ts';
import { roomAt } from '../../features/floorplan/rooms.ts';
import {
  reconcileBuildingHeights,
  buildingLabelCenter,
  buildingAt,
  buildingSeed,
  confirmedBuildingSelection,
  validateBuildingOverlap,
  detectBuilding,
  connectsBuilding,
  updateBuilding,
  type PlanBuilding,
} from '../../features/floorplan/buildings.ts';
import { type FloorplanToolMenu } from '../../features/floorplan/tool-menu.ts';
import {
  selectStructure,
  structureLevels,
  type StructureSelection,
} from '../../features/floorplan/structure-selection.ts';
import { deleteBuildingLevel, deleteStructure } from '../../features/floorplan/structure-edit.ts';
import { pillarAt } from '../../features/floorplan/pillars.ts';
import { DEFAULT_FONT_SIZE } from '../../features/labels/defaults.ts';
import { editSnapshot } from '../../features/history/edit-snapshot.ts';
import { objectContains } from '../../features/placed-assets/objects.ts';
import { floorAt, floorNumber } from '../../features/floorplan/floors.ts';
import { InputDialog } from '../../components/dialog.ts';
import type { Cell, Facility, MapDocument } from '../../models/map.ts';
import { key } from '../../utils/grid.ts';
import { type Floorplan, type PlanWall } from '../../features/floorplan/model.ts';

import type { FloorplanEditor } from './editor.ts';

interface BuildingReview {
  root: Floorplan;
  buildingId: string;
  name: string;
  candidate: StructureSelection;
  merged: { id: string; name: string }[];
  previousLevel: Floorplan['level'];
}

/**
 * 画面要素を取得する。
 * @param selector セレクタ
 * @returns 要素
 */
function element<T extends HTMLElement>(selector: string): T {
  return document.querySelector<T>(selector)!;
}

interface StructureHost {
  readonly activeId: string | null;
  activeLevel: Floorplan['level'];
  selection: FloorplanEditor['selection'];
  readonly pillarTools: FloorplanToolMenu | undefined;
  readonly structureTools: FloorplanToolMenu | undefined;
  button(parent: HTMLElement, action: string, name: string): void;
  facility(): Facility | undefined;
  plan(): Floorplan | undefined;
  reviewFixtures(draft: Floorplan): Promise<boolean>;
  wallAt(at: Cell): PlanWall | undefined;
  connectionAt(at: Cell): { id: string } | undefined;
}

interface StructureDocumentHost {
  document(): MapDocument;
  commit(before: MapDocument): void;
  refresh(): void;
  notify(message: string, error?: boolean): void;
  dialog: InputDialog;
}

/** 構造の選択と建物範囲の確認を管理する。 */
export class FloorplanStructureEditing {
  structureSelection: StructureSelection | null = null;
  structureConfirmation: StructureSelection | null = null;
  buildingReview: BuildingReview | null = null;
  structurePreview: Floorplan | null = null;
  structureRoot: Floorplan | null = null;
  structureCopyName = '';
  structureOperation: '移動' | 'コピー' = '移動';

  /**
   * 間取りの状態と文書操作を受け取る。
   * @param editor 間取りの操作
   * @param host 文書の操作
   * @returns なし
   */
  constructor(
    private readonly editor: StructureHost,
    private readonly host: StructureDocumentHost,
  ) {}

  /**
   * 構造の選択と配置待ちを解除する。
   * @param なし
   * @returns なし
   */
  clearStructure(): void {
    this.structureSelection = null;
    this.structureConfirmation = null;
    this.structurePreview = null;
    this.structureRoot = null;
    if (this.editor.selection?.kind === 'structure') {
      this.editor.selection = null;
    }
  }
  /**
   * 登録された構造のどの部分からでも棟を特定する。
   * @param at 図面位置
   * @returns 登録済みの建物
   */
  registeredAt(at: Cell): PlanBuilding | undefined {
    const root = this.editor.facility()!.floorplan!;
    const plan = this.editor.plan()!;
    const level = floorNumber(plan);
    const direct = buildingAt(root, level, at, this.editor.wallAt(at)?.id);
    if (direct) {
      return direct;
    }
    const pillar = pillarAt(plan, at);
    const room = roomAt(plan, at);
    const connection = this.editor.connectionAt(at);
    for (const building of root.buildings ?? []) {
      const part = building.selection.levels[level];
      if (!part) {
        continue;
      }
      if (connection && building.selection.connections.includes(connection.id)) {
        return building;
      }
      if ((pillar && part.pillars.includes(pillar.id)) || (room && part.rooms.includes(room.id))) {
        return building;
      }
      for (const item of plan.objects) {
        if (part.objects.includes(item.id) && objectContains(item, at, plan.division)) {
          return building;
        }
      }
    }
    return undefined;
  }

  /**
   * 棟の選択か、未登録構造の探索と登録を行う。
   * @param at 選択地点
   * @returns 完了
   */
  async chooseStructure(at: Cell): Promise<void> {
    this.clearStructure();
    this.editor.selection = null;
    const root = this.editor.facility()!.floorplan!;
    const plan = this.editor.plan()!;
    const level = floorNumber(plan);
    const registered = this.registeredAt(at);
    if (registered) {
      this.editor.selection = { kind: 'building', id: registered.id };
      this.host.refresh();
      return;
    }
    const wall = this.editor.wallAt(at);
    const pillar = pillarAt(plan, at);
    if (
      (!wall || wall.kind === 'fence') &&
      !pillar &&
      !plan.floors[key(Math.floor(at.x), Math.floor(at.y))] &&
      level !== 0
    ) {
      this.host.refresh();
      return;
    }
    let detected: StructureSelection | null;
    try {
      detected = selectStructure(root, level, at, wall?.id, pillar?.id);
    } catch (error) {
      this.host.refresh();
      throw error;
    }
    if (!detected) {
      this.host.refresh();
      return;
    }
    for (const building of root.buildings ?? []) {
      if (!connectsBuilding(detected, building)) {
        continue;
      }
      this.editor.selection = { kind: 'building', id: building.id };
      this.host.refresh();
      return;
    }
    this.structureConfirmation = detected;
    this.host.refresh();
    try {
      const levels = structureLevels(detected);
      if (!levels.includes(1)) {
        const names = levels.map(
          /**
           * 削除対象の階名を返す。
           * @param level 階番号
           * @returns 階名
           */
          level => floorAt(root, level)!.level,
        );
        const answer = await this.host.dialog.open(
          '未登録の構造物',
          [],
          `1階の構造とつながっていないため、建物として登録できません。\n${names.join('・')}の選択範囲をまとめて削除しますか？`,
          undefined,
          '構造物を削除',
        );
        if (answer) {
          this.apply(deleteStructure(root, detected));
        }
        return;
      }
      const seed = buildingSeed(root, {
        selection: detected,
        anchor: at,
        anchorWallId: level === 1 ? wall?.id : undefined,
      });
      const values = await this.host.dialog.open('建物を登録', [
        { id: 'name', label: '建物名', type: 'text', value: '' },
        { id: 'subtitle', label: '補足', required: false, type: 'text', value: '' },
        {
          id: 'fontSize',
          label: '文字サイズ',
          type: 'number',
          value: String(DEFAULT_FONT_SIZE.floorplan),
          min: 4,
          max: 72,
        },
        {
          id: 'ceiling',
          label: '天井高（cm）',
          type: 'number',
          value: String(ceilingHeight(undefined)),
          min: MIN_CEILING_CM,
          max: MAX_CEILING_CM,
          step: 10,
        },
      ]);
      if (!values) {
        return;
      }
      const name = values.name.trim();
      const fontSize = Number(values.fontSize);
      const height = ceilingHeight(Number(values.ceiling));
      if (!name || name.length > 300) {
        throw new Error('建物名を1〜300文字で入力してください。');
      }
      if (!Number.isFinite(fontSize) || fontSize < 4 || fontSize > 72) {
        throw new Error('文字サイズは4〜72で指定してください。');
      }
      validateBuildingOverlap(root, detected);
      const next = cloneDrawing(root);
      const id = crypto.randomUUID();
      (next.buildings ??= []).push({
        name,
        subtitle: values.subtitle.trim(),
        fontSize,
        ceilingHeightCm: height,
        id,
        anchor: seed.at,
        ...(seed.wallId ? { anchorWallId: seed.wallId } : {}),
        selection: detected,
        needsReview: false,
        label: buildingLabelCenter(root, detected),
      });
      reconcileBuildingHeights(root, next, detected, 'register');
      this.editor.selection = { kind: 'building', id };
      this.apply(next);
    } finally {
      this.structureConfirmation = null;
      this.host.refresh();
    }
  }

  /**
   * 構造変更を一つの履歴にまとめる。
   * @param next 変更後の間取り
   * @returns なし
   */
  private apply(next: Floorplan): void {
    const before = editSnapshot(this.host.document(), this.editor.activeId!);
    this.editor.facility()!.floorplan = next;
    this.clearStructure();
    if (!floorAt(next, floorNumber({ level: this.editor.activeLevel }))) {
      this.editor.activeLevel = '1階';
    }
    this.host.commit(before);
  }

  /**
   * 対象の階を示して削除を確認する。
   * @param root 間取り
   * @param selection 接続範囲
   * @param building 登録棟
   * @returns 完了
   */
  private async removeSelection(root: Floorplan, selection: StructureSelection, building: PlanBuilding): Promise<void> {
    const levels = structureLevels(selection).map(
      /**
       * 階名を返す。
       * @param level 階番号
       * @returns 階名
       */
      level => floorAt(root, level)!.level,
    );
    const answer = await this.host.dialog.open(
      '選択した構造を削除',
      [],
      `建物「${building.name}」の${levels.join('・')}の壁・床材・柱・家具・建具・部屋と階段・梯子を削除します。地形は保持します。`,
      undefined,
      '削除',
    );
    if (answer) {
      this.apply(deleteStructure(root, selection));
    }
  }

  /**
   * 選択中の建物の操作を開始する。
   * @param action 操作名
   * @param building 対象の棟
   * @returns 完了
   */
  async buildingAction(action: string, building: PlanBuilding): Promise<void> {
    const root = this.editor.facility()!.floorplan!;
    const level = floorNumber(this.editor.plan()!);
    if (action === 'plan-building-settings') {
      const oldHeight = ceilingHeight(building.ceilingHeightCm);
      const values = await this.host.dialog.open('建物を設定', [
        {
          id: 'ceiling',
          label: '天井高（cm）',
          type: 'number',
          value: String(oldHeight),
          min: MIN_CEILING_CM,
          max: MAX_CEILING_CM,
          step: 10,
        },
      ]);
      if (!values) {
        return;
      }
      const height = ceilingHeight(Number(values.ceiling));
      if (height === oldHeight) {
        return;
      }
      const next = cloneDrawing(root);
      const edited = next.buildings!.find(
        /**
         * 対象棟を探す。
         * @param item 登録棟
         * @returns 同じ棟か
         */
        item => item.id === building.id,
      )!;
      edited.ceilingHeightCm = height;
      if (reconcileBuildingHeights(root, next, edited.selection, 'height')) {
        const answer = await this.host.dialog.open(
          '建具の高さを確認',
          [],
          `天井高を${oldHeight}cmから${height}cmに変更すると、追従がOFFの建具が天井を超えます。該当する建具の配置寸法を調整しますか？`,
          undefined,
          '天井高に合わせて更新',
        );
        if (!answer) {
          return;
        }
      }
      this.apply(next);
      return;
    }
    if (action === 'plan-building-review' && building.needsReview) {
      const candidate = detectBuilding(root, building);
      const merged: { id: string; name: string }[] = [];
      for (const other of root.buildings ?? []) {
        if (other.id !== building.id && connectsBuilding(candidate, other)) {
          merged.push({ id: other.id, name: other.name });
        }
      }
      this.clearStructure();
      this.editor.selection = null;
      this.editor.structureTools?.close();
      this.editor.pillarTools?.close();
      this.buildingReview = {
        root,
        buildingId: building.id,
        name: building.name,
        candidate,
        merged,
        previousLevel: this.editor.activeLevel,
      };
      this.structureConfirmation = candidate;
      element<HTMLCanvasElement>('#map-canvas').focus();
      this.host.refresh();
      element('.inspector').scrollTop = 0;
      this.host.notify('建物確認モード');
      return;
    }
    if (building.needsReview) {
      return;
    }
    const selection = confirmedBuildingSelection(building);
    if (action === 'plan-building-delete') {
      return this.removeSelection(root, selection, building);
    }
    if (action === 'plan-building-delete-level') {
      const next = deleteBuildingLevel(root, building.id, level);
      const answer = await this.host.dialog.open(
        '建物の上層を削除',
        [],
        `建物「${building.name}」の${level}階の構造を削除します。他の建物の構造は残ります。`,
        undefined,
        'この階の構造を削除',
      );
      if (answer) {
        this.apply(next);
      }
      return;
    }
    if (action !== 'plan-building-copy' && action !== 'plan-building-move') {
      return;
    }
    if (action === 'plan-building-copy') {
      const values = await this.host.dialog.open('建物のコピー', [
        { id: 'name', label: 'コピー先の建物名', type: 'text', value: `${building.name}（コピー）` },
      ]);
      if (!values) {
        return;
      }
      if (!values.name.trim()) {
        throw new Error('建物名を入力してください。');
      }
      this.structureCopyName = values.name.trim();
    }
    this.structureSelection = selection;
    this.structureRoot = root;
    this.editor.selection = { kind: 'structure' };
    this.structureOperation = action === 'plan-building-copy' ? 'コピー' : '移動';
    this.host.refresh();
    this.host.notify('構造の配置先を選択中');
  }
  /**
   * 建物確認モードを取消し、元の階へ戻す。
   * @param なし
   * @returns なし
   */
  cancelBuildingReview(): void {
    const review = this.buildingReview;
    if (!review) {
      return;
    }
    this.buildingReview = null;
    this.clearStructure();
    this.editor.selection = null;
    if (floorAt(this.editor.facility()!.floorplan!, floorNumber({ level: review.previousLevel }))) {
      this.editor.activeLevel = review.previousLevel;
    }
    this.host.refresh();
  }
  /**
   * 範囲候補の有無を判定する。
   * @param part 階ごとの構造範囲
   * @returns 構造を含むか
   */
  private hasReviewRange(part: StructureSelection['levels'][number] | undefined): boolean {
    return (
      !!part &&
      part.floors.length +
        part.walls.length +
        part.pillars.length +
        part.site.length +
        part.objects.length +
        part.rooms.length +
        part.labels.length >
        0
    );
  }
  /**
   * 各階を確認できる専用パネルを表示する。
   * @param actions 操作欄
   * @param info 説明欄
   * @returns なし
   */
  buildingReviewControls(actions: HTMLElement, info: HTMLElement): void {
    const review = this.buildingReview!;
    const part = review.candidate.levels[floorNumber(this.editor.plan()!)];
    info.textContent = `建物「${review.name}」の範囲を確認中\n緑：更新後の候補／色付き：現在の登録範囲\n現在の階：${this.editor.activeLevel}${this.hasReviewRange(part) ? ` · 床材${part.floors.length}セル／壁${part.walls.length}本` : '（範囲なし）'}`;
    info.style.whiteSpace = 'pre-line';
    const panel = document.createElement('section');
    panel.className = 'inspector-actions';
    panel.setAttribute('aria-label', '建物確認モード');
    actions.append(panel);
    const note = document.createElement('p');
    note.className = 'hint';
    note.textContent = review.merged.length
      ? `接続先：${review.merged
          .map(
            /**
             * 併合候補の名称を示す。
             * @param item 建物
             * @returns 名称
             */
            item => `「${item.name}」`,
          )
          .join('、')}`
      : '切り離された構造は未登録として残ります。';
    panel.append(note);
    this.editor.button(panel, 'plan-building-review-confirm', review.merged.length ? '併合して更新' : '範囲を更新');
    this.editor.button(panel, 'plan-building-review-cancel', '範囲更新をキャンセル');
  }
  /**
   * 確認した候補範囲を一度の履歴として確定する。
   * @param なし
   * @returns 完了
   */
  async confirmBuildingReview(): Promise<void> {
    const review = this.buildingReview;
    if (!review) {
      return;
    }
    if (this.editor.facility()?.floorplan !== review.root) {
      this.cancelBuildingReview();
      throw new Error('間取りが変更されたため、もう一度範囲を確認してください。');
    }
    if (review.merged.length) {
      const answer = await this.host.dialog.open(
        '建物を併合',
        [],
        `建物「${review.name}」に${review.merged
          .map(
            /**
             * 併合相手を説明する。
             * @param item 建物
             * @returns 名称
             */
            item => `「${item.name}」`,
          )
          .join('、')}を併合します。接続先の建物は独立管理されなくなり、名称と補足が失われます。`,
        undefined,
        '併合する',
      );
      if (!answer) {
        return;
      }
    }
    const next = cloneDrawing(review.root);
    updateBuilding(
      next,
      review.buildingId,
      review.merged.map(
        /**
         * 承認されたIDを得る。
         * @param item 建物
         * @returns ID
         */
        item => item.id,
      ),
      review.candidate,
    );
    reconcileBuildingHeights(review.root, next, review.candidate);
    if (!(await this.editor.reviewFixtures(next))) {
      this.cancelBuildingReview();
      return;
    }
    const before = editSnapshot(this.host.document(), this.editor.activeId!);
    this.editor.facility()!.floorplan = next;
    this.buildingReview = null;
    this.clearStructure();
    this.editor.selection = null;
    this.host.commit(before);
    this.host.notify('建物の範囲を更新しました。');
  }
  /**
   * 選択済み構造のクリック位置を確認する。
   * @param at 位置
   * @returns 構造内か
   */
  structureContains(at: Cell): boolean {
    const plan = this.editor.plan()!;
    const selected = this.structureSelection?.levels[floorNumber(plan)];
    if (!selected) {
      return false;
    }
    const value = key(Math.floor(at.x), Math.floor(at.y));
    const wall = this.editor.wallAt(at);
    if (
      selected.floors.includes(value) ||
      selected.site.includes(value) ||
      (wall && selected.walls.includes(wall.id))
    ) {
      return true;
    }
    const pillar = pillarAt(plan, at);
    if (pillar && selected.pillars.includes(pillar.id)) {
      return true;
    }
    for (const item of plan.objects) {
      if (selected.objects.includes(item.id) && objectContains(item, at, plan.division)) {
        return true;
      }
    }
    for (const room of plan.rooms) {
      if (selected.rooms.includes(room.id) && room.cells.includes(value)) {
        return true;
      }
    }
    return false;
  }
}
