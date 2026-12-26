/**
 * @file 間取りで選択した対象の詳細を表示する。
 * @see [家具・景観・駅と光源](../../../docs/specs/L5/editor.placed-objects.md)
 */
import { ceilingHeight } from '../../features/fixture-presets/model.ts';
import { mountDropdown } from '../../components/themed-dropdown.ts';
import { themedButton } from '../../components/themed-button.ts';
import { inspectorSelection } from '../../components/inspector-details.ts';
import { type PlanBuilding } from '../../features/floorplan/buildings.ts';
import { lineSelectionText } from '../../features/canvas/line-selection.ts';
import { PAINTS } from '../../models/map.ts';
import { formatShapeMeasurements } from '../../features/canvas/area.ts';
import { OBJECT_NAMES } from '../../features/placed-assets/objects.ts';
import { MAX_FLOOR, floorNumber } from '../../features/floorplan/floors.ts';
import { formatRoomArea } from '../../features/floorplan/room-area.ts';
import { canPlaceConnection } from '../../features/floorplan/levels.ts';
import type { LevelConnection } from '../../features/floorplan/model.ts';
import type { CellKey } from '../../models/map.ts';
import { fixtureOffsets, wallLength } from '../../features/floorplan/document.ts';
import { FLOOR_MATERIALS, type Floorplan, type PlanFixture } from '../../features/floorplan/model.ts';

import type { FloorplanEditor } from './editor.ts';

interface InspectorState {
  lightConnectionIssue(connection: LevelConnection): string;
  plan: Floorplan;
  root: Floorplan;
  tool: FloorplanEditor['tool'];
  selection: FloorplanEditor['selection'];
  nameCells: ReadonlySet<CellKey>;
  connectionPreview: LevelConnection | null;
  connectionTravel: 'up' | 'down';
  ladderWidth: number;
  stairWidth: number;
  buildingReview: FloorplanEditor['buildingReview'];
  structureSelection: FloorplanEditor['structureSelection'];
  structureOperation: '移動' | 'コピー';
  choosingRoomAxis: boolean;
  roomRegionPreview: FloorplanEditor['roomRegionPreview'];
  roomDraftId: string | null;
  editingFloor: FloorplanEditor['editingFloor'];
  hasFixturePresets(): unknown;
  selected(): ReturnType<FloorplanEditor['selected']>;
  selectedBuilding(): PlanBuilding | undefined;
  selectedFixtures(): PlanFixture[];
  selectedRoomIds(): string[];
  matchesSelection(item: { id: string }): boolean;
  buildingReviewControls(actions: HTMLElement, info: HTMLElement): void;
  buildingControls(actions: HTMLElement): void;
  roomControls(actions: HTMLElement): void;
  changeConnectionWidth(event: Event): void;
}

/**
 * 画面要素を取得する。
 * @param selector セレクタ
 * @returns 要素
 */
function element<T extends HTMLElement>(selector: string): T {
  return document.querySelector<T>(selector)!;
}

/**
 * 操作ボタンを追加する。
 * @param parent 親要素
 * @param action 操作
 * @param label 表示
 * @returns なし
 */
function actionButton(parent: HTMLElement, action: string, label: string): void {
  const button = themedButton(label);
  button.dataset.action = action;
  button.classList.add('side-action');
  parent.append(button);
}

/**
 * 右ペインとツールの状態を更新する。
 * @param view 間取りの表示状態と操作
 * @returns なし
 */
export function renderFloorplanInspector(view: InspectorState): void {
  const { plan } = view;
  element('#map-canvas').style.cursor = view.choosingRoomAxis ? 'default' : '';
  const actions = element('#selection-actions');
  const info = element('#selection-info');
  actions.replaceChildren();
  for (const button of document.querySelectorAll<HTMLElement>('[data-plan-tool]')) {
    button.classList.toggle(
      'active',
      button.dataset.planTool === view.tool ||
        (!!button.closest('#plan-tools') &&
          ((view.tool === 'pillar' && button.dataset.planTool === 'wall') ||
            (view.tool === 'structure' && button.dataset.planTool === 'select'))),
    );
  }
  const underground = plan.level === '地下1階';
  const upper = floorNumber(plan) > 1;
  if (view.buildingReview) {
    view.buildingReviewControls(actions, info);
    return;
  }
  if (view.tool === 'level-stairs' || view.tool === 'ladder' || view.connectionPreview) {
    const block = document.createElement('section');
    block.className = 'connection-targets';
    block.setAttribute('aria-labelledby', 'connection-target-heading');
    const heading = document.createElement('h3');
    heading.id = 'connection-target-heading';
    heading.textContent = '接続先';
    block.append(heading);
    const travel = document.createElement('div');
    travel.className = 'connection-target-options';
    block.append(travel);
    actions.append(block);
    for (const [direction, name] of [
      ['up', '上層へ'],
      ['down', '下層へ'],
    ]) {
      actionButton(travel, `plan-travel-${direction}`, name);
      const button = travel.lastElementChild as HTMLButtonElement;
      button.disabled = direction === 'up' ? floorNumber(plan) >= MAX_FLOOR : floorNumber(plan) === 0;
      button.setAttribute('aria-pressed', String(view.connectionTravel === direction));
    }
  }
  if (view.tool === 'level-stairs' || view.tool === 'ladder' || view.connectionPreview) {
    const label = document.createElement('label');
    const select = document.createElement('select');
    const kind = view.connectionPreview?.kind ?? (view.tool === 'ladder' ? 'ladder' : 'stairs');
    const width = view.connectionPreview?.width ?? (kind === 'ladder' ? view.ladderWidth : view.stairWidth);
    label.textContent = '配置幅（m）';
    select.setAttribute('aria-label', '配置幅（m）');
    for (let i = 1; i <= plan.division * (kind === 'ladder' ? 1 : 2); i++) {
      const option = document.createElement('option');
      option.value = String(i / plan.division);
      option.textContent = option.value;
      select.append(option);
    }
    select.value = String(
      Math.min(
        kind === 'ladder' ? 1 : 2,
        Math.max(1 / plan.division, Math.round(width * plan.division) / plan.division),
      ),
    );
    select.addEventListener('change', view.changeConnectionWidth);
    label.append(select);
    actions.append(label);
    mountDropdown(select, '配置幅（m）');
    if (!view.connectionPreview) {
      inspectorSelection(info, '選択されていません');
    }
  }
  if (view.connectionPreview) {
    const preview = view.connectionPreview;
    const travel = view.connectionTravel === 'up' ? '上層へ接続' : '下層へ接続';
    const dimensions =
      preview.kind === 'stairs'
        ? `${preview.length ?? (preview.stairKind === 'standard' ? 3 : 2)}m × ${preview.width}m`
        : `幅 ${preview.width}m`;
    inspectorSelection(
      info,
      preview.kind === 'stairs' ? '階段' : '梯子',
      undefined,
      undefined,
      `${travel}\n${dimensions}`,
    );
    const issue = view.lightConnectionIssue(view.connectionPreview);
    const valid = !issue && canPlaceConnection(view.root, view.connectionPreview);
    const status = document.createElement('p');
    status.textContent = valid ? '設置できます' : issue || '設置できません';
    actions.append(status);
    actionButton(actions, 'plan-connection-confirm', '設置を確定');
    (actions.lastElementChild as HTMLButtonElement).disabled = !valid;
    actionButton(actions, 'plan-connection-cancel', 'キャンセル');
    return;
  }
  if (view.tool === 'structure') {
    const building = view.selectedBuilding();
    if (building) {
      inspectorSelection(
        info,
        '建物',
        building.name,
        building.subtitle,
        `天井高 ${ceilingHeight(building.ceilingHeightCm)}cm${building.needsReview ? ' · 要確認' : ''}`,
      );
      view.buildingControls(actions);
    } else {
      inspectorSelection(info, view.structureSelection ? `建物を${view.structureOperation}中` : '選択されていません');
    }
    return;
  }
  if (view.selection?.kind === 'connection') {
    const id = view.selection.id;
    const connection = view.root.connections?.find(
      /**
       * 選択した接続を探す。
       * @param item 接続
       * @returns 一致するか
       */
      item => item.id === id,
    );
    const name = connection?.kind === 'ladder' ? '梯子' : '階段';
    inspectorSelection(info, name);
    actionButton(actions, 'plan-delete', `${name}を削除`);
    return;
  }
  const object = view.selected();
  if (view.selection?.kind === 'rooms') {
    view.roomControls(actions);
    const names = plan.rooms
      .filter(
        /**
         * 選択部屋を絞る。
         * @param room 部屋
         * @returns 選択中か
         */
        room => view.selectedRoomIds().includes(room.id),
      )
      .map(
        /**
         * 部屋の名称を取得する。
         * @param room 部屋
         * @returns 名称
         */
        room => room.name,
      )
      .join('・');
    inspectorSelection(info, `${view.selection.ids.length}部屋`, undefined, undefined, names);
    return;
  }
  if (view.tool === 'room') {
    inspectorSelection(
      info,
      view.roomRegionPreview?.length ? '部屋の範囲' : '選択されていません',
      undefined,
      undefined,
      view.roomRegionPreview?.length ? formatRoomArea(view.roomRegionPreview.length, plan.division) : '',
    );
    if (view.roomRegionPreview?.length) {
      actionButton(actions, 'plan-room-save', view.roomDraftId ? '部屋の構成を確定' : '部屋として登録');
    }
    actionButton(actions, 'plan-room-cancel', '部屋の範囲選択を取消');
    info.style.whiteSpace = 'pre-line';
    return;
  }
  if (view.editingFloor) {
    inspectorSelection(
      info,
      FLOOR_MATERIALS[view.editingFloor.material].name,
      undefined,
      undefined,
      formatRoomArea(view.editingFloor.cells.length, plan.division),
    );
    actionButton(actions, 'plan-floor-finish', '形状編集を終了');
    return;
  }
  if (view.selection?.kind === 'pillar') {
    const pillar = plan.pillars?.find(view.matchesSelection);
    if (pillar) {
      inspectorSelection(
        info,
        '柱',
        undefined,
        undefined,
        `${pillar.width / plan.division}m × ${pillar.height / plan.division}m`,
      );
      actionButton(actions, 'plan-delete', '柱を削除');
      info.style.whiteSpace = 'pre-line';
      return;
    }
  }
  if (view.selection?.kind === 'floor') {
    inspectorSelection(
      info,
      FLOOR_MATERIALS[view.selection.material].name,
      undefined,
      undefined,
      formatRoomArea(view.selection.cells.length, plan.division),
    );
    actionButton(actions, 'plan-floor-shape', '形状を変更');
    actionButton(actions, 'plan-delete', '選択した床材を削除');
  } else if (view.selection?.kind === 'terrain') {
    inspectorSelection(
      info,
      PAINTS[view.selection.paint].name,
      undefined,
      undefined,
      formatShapeMeasurements(view.selection.cells, plan.division, 1),
    );
    actionButton(actions, 'plan-terrain-to-name', '名称範囲に変換');
    actionButton(actions, 'plan-delete', '地形を削除');
  } else if (view.selection?.kind === 'multiple') {
    const fixtures = view.selectedFixtures();
    if (
      fixtures.length === view.selection.ids.length &&
      fixtures.length &&
      fixtures.every(
        /**
         * 同種の建具か調べる。
         * @param item 建具
         * @returns 同種か
         */
        item => item.kind === fixtures[0].kind,
      )
    ) {
      info.textContent = `複数の${fixtures[0].kind === 'door' ? '戸' : '窓'}`;
      if (view.hasFixturePresets()) {
        actionButton(actions, 'plan-fixture-confirm', '建具を設定');
      }
    } else {
      info.textContent = `${view.selection.ids.length}件を選択`;
      actionButton(actions, 'bulk-font', '文字サイズを統一');
    }
    actionButton(actions, 'plan-delete', '選択した対象を削除');
  } else if (view.selection?.kind === 'all') {
    info.textContent = '編集領域内をすべて選択';
    actionButton(actions, 'plan-delete', '選択した対象を削除');
  } else if (view.selection?.kind === 'line') {
    info.textContent = lineSelectionText(view.selection, false);
    actionButton(actions, 'plan-delete', '選択行・列を削除');
  } else if (object && 'start' in object && !('parentId' in object)) {
    inspectorSelection(
      info,
      object.kind === 'wall' ? '壁' : '塀',
      undefined,
      undefined,
      `${wallLength(object, plan.division) / plan.division}m`,
    );
    actionButton(actions, 'plan-delete', object.kind === 'wall' ? '壁を削除' : '塀を削除');
  } else if (object && 'color' in object) {
    const name = OBJECT_NAMES[object.kind];
    inspectorSelection(
      info,
      name,
      object.name,
      undefined,
      formatShapeMeasurements(object.cells, plan.division, 1, false, object.rectTrim),
    );
    actionButton(actions, 'plan-object-shape', '形状を変更');
    actionButton(actions, 'plan-object-settings', '表示を設定');
    actionButton(actions, 'plan-object-center-name', '名称を中央に戻す');
    actionButton(actions, 'palette-select', '色を選択');
    actionButton(actions, 'plan-delete', `${name}を削除`);
  } else if (object && 'origin' in object) {
    inspectorSelection(
      info,
      '駅',
      object.name,
      object.subtitle,
      formatShapeMeasurements(object.cells, plan.division, 1, true),
    );
    actionButton(actions, 'plan-station-name', '表示を設定');
    actionButton(actions, 'plan-station-center', '名称を中央に戻す');
    actionButton(actions, 'palette-select', '色を選択');
    actionButton(actions, 'plan-station-shape', '形状を変更');
    actionButton(actions, 'plan-delete', '駅を削除');
  } else if (object && view.selection?.kind === 'label' && 'cells' in object) {
    inspectorSelection(
      info,
      '名称範囲',
      object.name,
      object.subtitle,
      formatShapeMeasurements(object.cells, plan.division, 1),
    );
    actionButton(actions, 'plan-edit-range', '形状を変更');
    actionButton(actions, 'plan-label-name', '表示を設定');
    actionButton(actions, 'plan-label-center', '名称を中央に戻す');
    actionButton(actions, 'palette-select', '色を選択');
    actionButton(actions, 'plan-delete', '名称範囲を削除');
  } else if (object && 'cells' in object) {
    inspectorSelection(info, '部屋', object.name, object.subtitle, formatRoomArea(object.cells.length, plan.division));
    actionButton(actions, 'plan-room-compose', '部屋を設定');
    actionButton(actions, 'plan-room-name', '表示を設定');
    actionButton(actions, 'plan-room-center-name', '名称を中央に戻す');
    view.roomControls(actions);
    actionButton(actions, 'plan-delete', '部屋の削除');
  } else if (object) {
    const offsets = fixtureOffsets(object, plan.division);
    inspectorSelection(
      info,
      object.kind === 'window' ? '窓' : '戸',
      undefined,
      undefined,
      `幅 ${(offsets.end - offsets.start) / plan.division}m`,
    );
    actionButton(actions, 'plan-fixture-confirm', '建具を設定');
    actionButton(actions, 'plan-delete', '建具を削除');
  } else {
    info.textContent = view.nameCells.size
      ? `${view.nameCells.size}サブガイドセルを名称範囲に選択`
      : `${underground ? '掘った空間' : '敷地'} ${plan.site.length / plan.division ** 2}m²\n${underground || upper ? '壁' : '壁・塀'} ${plan.walls.length}本\n部屋 ${plan.rooms.length}室`;
    if (!view.selection && !view.nameCells.size && view.tool === 'select' && !underground && !upper) {
      actionButton(actions, 'plan-entrances-import', '出入り口を再取得');
    }
  }
  info.style.whiteSpace = 'pre-line';
}
