/**
 * @file 間取りのブラシの入力を判定し、塗りと消去を適用する。
 * @see [ブラシ系共通仕様](../../../docs/specs/L5/editor.brush.md)
 */
import { eraseTrackCell } from '../../features/track/connection-edit.ts';
import { pillarCells } from '../../features/floorplan/pillars.ts';
import { floorplanFill } from '../../features/brush/fill.ts';
import { editSnapshot } from '../../features/history/edit-snapshot.ts';
import { enclosedFill, fillBoundary } from '../../features/brush/fill.ts';
import { floorplanSite, invalidateFloorplanBrush } from '../../features/floorplan/render-cache.ts';
import { updateNameRangeCells } from '../../features/labels/editor.ts';
import { type PlanObject } from '../../features/placed-assets/objects.ts';
import { floorConnections, syncUpperSites } from '../../features/floorplan/floors.ts';
import { initialExcavation, validateLevels } from '../../features/floorplan/levels.ts';
import type { EraseTarget } from '../../components/eraser-controls.ts';
import { eraseEnvironment, isEnvironmentTool, paintEnvironment } from '../../features/brush/environment.ts';
import { eraseTrackPoint } from '../../features/brush/tracks.ts';
import { stationsError } from '../../features/placed-assets/facility-placement.ts';
import { landscape } from '../../features/floorplan/environment.ts';
import { roomMatches } from '../../features/floorplan/rooms.ts';
import { eraseWallsInCells } from '../../features/floorplan/wall-erase.ts';
import type { Cell, CellKey, Facility, MapDocument } from '../../models/map.ts';
import { cell, key } from '../../utils/grid.ts';
import { FLOOR_MATERIALS, type FloorMaterial, type Floorplan } from '../../features/floorplan/model.ts';

import type { FloorplanEditor } from './editor.ts';

interface BrushContext {
  readonly activeId: string | null;
  readonly brushSize: number;
  readonly editingFloor: FloorplanEditor['editingFloor'];
  readonly eraseTargets: ReadonlySet<EraseTarget>;
  readonly floorEditCells: Set<CellKey>;
  readonly gesture: FloorplanEditor['gesture'];
  readonly tool: FloorplanEditor['tool'];
  nameCells: Set<CellKey>;
  selection: FloorplanEditor['selection'];
  plan(): Floorplan | undefined;
  facility(): Facility | undefined;
  document(): MapDocument;
  replace(doc: MapDocument): void;
  commit(before: MapDocument): void;
  refresh(): void;
  notify(message: string, error?: boolean): void;
  objectAt(at: Cell): PlanObject | undefined;
  floorAllowedAt(at: Cell): boolean;
}

/**
 * 床材を一括で設定できるか調べる。
 * @param view ブラシの編集状態
 * @param cells 対象セル
 * @returns 拒否理由
 */
export function floorBrushIssue(
  view: Pick<BrushContext, 'tool' | 'editingFloor' | 'plan' | 'floorAllowedAt'>,
  cells: CellKey[],
): string | undefined {
  const plan = view.plan();
  if (!plan || view.editingFloor) {
    return;
  }
  if (view.tool.startsWith('floor-')) {
    const site = floorplanSite(plan);
    for (const value of cells) {
      if (!site.has(value) || plan.floors[value] === 'hole' || !view.floorAllowedAt(cell(value))) {
        return '床材を塗れない敷地外・穴・階層接続が含まれています。';
      }
    }
  }
}

/**
 * 間取りのブラシで塗る予定のセルを列挙する。
 * @param view ブラシ状態
 * @param at 分割セル
 * @returns 予定範囲、未閉塞ならnull
 */
export function floorplanFillCells(view: BrushContext, at: Cell): CellKey[] | null {
  const plan = view.plan();
  if (!plan) {
    return null;
  }
  const source = view.tool === 'site' ? new Set(plan.site) : view.tool === 'name-brush' ? view.nameCells : undefined;
  const cells =
    !source && (view.tool.startsWith('floor-') || isEnvironmentTool(view.tool))
      ? floorplanFill(plan, at, view.tool)
      : enclosedFill(at, plan.cols * plan.division, plan.rows * plan.division, fillBoundary(view.tool, plan, source));
  if (!cells || !view.editingFloor) {
    return cells;
  }
  const selected = new Set(view.editingFloor.cells);
  const site = floorplanSite(plan);
  return cells.filter(
    /**
     * 編集中の床へ追加できるか調べる。
     * @param value 候補セル
     * @returns 追加可能か
     */
    value =>
      site.has(value) && view.floorAllowedAt(cell(value)) && (plan.floors[value] === undefined || selected.has(value)),
  );
}

/**
 * セル集合を一括で塗り、一つの履歴にする。
 * @param view 間取りのブラシ状態
 * @param cells 確定範囲
 * @returns なし
 */
export function fillFloorplanBrush(view: BrushContext, cells: CellKey[]): void {
  const plan = view.plan();
  if (!plan || !cells.length) {
    return;
  }
  const before = editSnapshot(view.document(), view.activeId!);
  const oldNames = new Set(view.nameCells);
  try {
    const brushIssue = floorBrushIssue(view, cells);
    if (brushIssue) {
      throw new Error(brushIssue);
    }
    if (view.tool === 'name-brush') {
      updateNameRangeCells(view.nameCells, cells, false);
    } else if (view.tool === 'site') {
      const site = new Set(plan.site);
      for (const value of cells) {
        site.add(value);
      }
      plan.site = [...site];
    } else if (view.editingFloor) {
      const selected = new Set(view.editingFloor.cells);
      const site = new Set(plan.site);
      for (const value of cells) {
        if (
          site.has(value) &&
          view.floorAllowedAt(cell(value)) &&
          (plan.floors[value] === undefined || selected.has(value))
        ) {
          plan.floors[value] = view.editingFloor.material;
          selected.add(value);
          view.floorEditCells.add(value);
        }
      }
      view.editingFloor.cells = [...selected];
      view.selection = view.editingFloor;
    } else if (view.tool.startsWith('floor-')) {
      for (const value of cells) {
        plan.floors[value] = view.tool.slice(6) as FloorMaterial;
      }
    } else if (isEnvironmentTool(view.tool)) {
      for (const value of cells) {
        paintEnvironment(plan, value, view.tool);
      }
    }
    syncUpperSites(view.facility()!.floorplan!);
    validateLevels(view.facility()!.floorplan!);
    const issue = stationsError(landscape(plan));
    if (issue) {
      throw new Error(issue);
    }
    if (JSON.stringify(before) !== JSON.stringify(view.document())) {
      view.commit(before);
    } else {
      view.refresh();
    }
  } catch (error) {
    view.nameCells = oldNames;
    view.replace(before);
    view.refresh();
    view.notify((error as Error).message, true);
  }
}
/**
 * 局所下地更新を使える通常ブラシか調べる。階層接続などは全体更新へ戻す。
 * @param tool 現在のツール
 * @param eraseTargets 消去対象
 * @returns 部分更新可能か
 */
export function usesLocalBrush(tool: BrushContext['tool'], eraseTargets: ReadonlySet<EraseTarget>): boolean {
  return (
    tool === 'site' ||
    tool === 'site-erase' ||
    tool.startsWith('floor-') ||
    (isEnvironmentTool(tool) && tool !== 'erase') ||
    (tool === 'erase' && !eraseTargets.has('excavation'))
  );
}
/**
 * 一地点に敷地または床ブラシを適用する。
 * @param view 間取りのブラシ状態
 * @param at セル
 * @returns なし
 */
export function applyFloorplanStroke(view: BrushContext, at: Cell): void {
  const plan = view.plan()!;
  const partial = usesLocalBrush(view.tool, view.eraseTargets);
  const changesSite =
    view.tool === 'site' || view.tool === 'site-erase' || (view.tool === 'erase' && view.eraseTargets.has('site'));
  const changed: CellKey[] = [];
  const size = view.gesture!.fine ? 1 : view.tool === 'stairs' ? plan.division : view.brushSize;
  const sx = view.tool === 'stairs' ? Math.floor(at.x / size) * size : at.x - Math.floor((size - 1) / 2);
  const sy = view.tool === 'stairs' ? Math.floor(at.y / size) * size : at.y - Math.floor((size - 1) / 2);
  const site = partial ? (changesSite ? new Set(floorplanSite(plan)) : floorplanSite(plan)) : new Set(plan.site);
  if (view.tool === 'fill') {
    const cells = new Set<import('../../models/map.ts').CellKey>();
    const protectedCells = new Set<import('../../models/map.ts').CellKey>();
    for (const connection of floorConnections(view.facility()!.floorplan!, 0)) {
      for (const value of initialExcavation(connection, plan.division)) {
        protectedCells.add(value);
      }
    }
    for (let y = sy; y < sy + size; y++) {
      for (let x = sx; x < sx + size; x++) {
        const value = key(x, y);
        if (site.has(value) && !protectedCells.has(value)) {
          cells.add(value);
        }
      }
    }
    if (!cells.size) {
      view.gesture!.notice = '階段・梯子と出口の範囲は埋められません。';
      return;
    }
    for (const value of cells) {
      site.delete(value);
      delete plan.floors[value];
    }
    plan.site = [...site];
    const candidate = eraseWallsInCells(plan, cells);
    plan.walls = candidate.walls;
    plan.fixtures = candidate.fixtures;
    plan.rooms = plan.rooms.filter(
      /**
       * 埋めた範囲や変更された境界を持つ部屋の設定を解除する。
       * @param room 部屋
       * @returns 残すか
       */
      room =>
        room.cells.every(
          /**
           * 埋められていないセルか調べる。
           * @param value セル
           * @returns 未消去か
           */
          value => !cells.has(value),
        ) && roomMatches(plan, room),
    );
    return;
  }
  const selectedFloor = view.editingFloor ? new Set(view.editingFloor.cells) : null;
  for (let y = sy; y < sy + size; y++) {
    for (let x = sx; x < sx + size; x++) {
      if (x < 0 || y < 0 || x >= plan.cols * plan.division || y >= plan.rows * plan.division) {
        continue;
      }
      const value = key(x, y);
      const oldPaint = plan.paint[value];
      const oldFloor = plan.floors[value];
      const oldSite = site.has(value);
      if (view.editingFloor) {
        const selected = selectedFloor!;
        if (view.gesture!.erase) {
          if (selected.has(value) && plan.floors[value] === view.editingFloor.material) {
            delete plan.floors[value];
            selected.delete(value);
          }
        } else if (
          site.has(value) &&
          view.floorAllowedAt({ x, y }) &&
          (plan.floors[value] === undefined || selected.has(value))
        ) {
          plan.floors[value] = view.editingFloor.material;
          selected.add(value);
          view.floorEditCells.add(value);
        }
      } else if (view.tool === 'name-brush') {
        updateNameRangeCells(view.nameCells, [value], !!view.gesture!.erase);
      } else if (view.tool === 'dig') {
        if (view.facility()!.floorplan!.site.includes(value)) {
          site.add(value);
        } else {
          view.gesture!.skipped = true;
        }
      } else if (view.tool === 'site') {
        site.add(value);
      } else if (view.tool === 'site-erase') {
        site.delete(value);
      } else if (view.tool === 'erase') {
        eraseEnvironment(plan, value, view.eraseTargets);
        if (view.eraseTargets.has('objects')) {
          const item = view.objectAt({ x, y });
          if (item) {
            const index = plan.objects.indexOf(item);
            plan.objects.splice(index, 1);
          }
        }
        if (view.eraseTargets.has('stairs') && plan.stairs) {
          delete plan.stairs[value];
        }
        if (view.eraseTargets.has('tracks')) {
          eraseTrackCell(plan, { x, y });
          delete plan.tracks[value];
        }
        if (view.eraseTargets.has('track-points')) {
          eraseTrackPoint(plan, value);
        }
        if (view.eraseTargets.has('floors') && plan.floors[value] !== 'hole') {
          delete plan.floors[value];
        }
        if (view.eraseTargets.has('site') || view.eraseTargets.has('excavation')) {
          site.delete(value);
        }
      } else if (isEnvironmentTool(view.tool)) {
        paintEnvironment(plan, value, view.tool);
      } else if (view.tool === 'floor-erase') {
        delete plan.floors[value];
      } else if (view.tool.startsWith('floor-') && Object.hasOwn(FLOOR_MATERIALS, view.tool.slice(6))) {
        if (site.has(value) && plan.floors[value] !== 'hole' && view.floorAllowedAt({ x, y })) {
          plan.floors[value] = view.tool.slice(6) as FloorMaterial;
        } else {
          view.gesture!.skipped = true;
        }
      }
      if (
        partial &&
        (oldPaint !== plan.paint[value] || oldFloor !== plan.floors[value] || oldSite !== site.has(value))
      ) {
        changed.push(value);
      }
    }
  }
  if (view.editingFloor && selectedFloor) {
    view.editingFloor.cells = [...selectedFloor];
    view.selection = view.editingFloor;
  }
  if (!partial || changesSite) {
    plan.site = [...site];
  }
  if (partial) {
    invalidateFloorplanBrush(plan, changed, site);
  }
  if (view.tool === 'erase' && view.eraseTargets.has('entrances')) {
    plan.entrances = plan.entrances.filter(
      /**
       * 塗った範囲の出入り口だけを削除する。
       * @param entrance 出入り口
       * @returns 残すか
       */
      entrance =>
        entrance.x === null ||
        entrance.y === null ||
        entrance.x * plan.division < sx ||
        entrance.x * plan.division > sx + size ||
        entrance.y * plan.division < sy ||
        entrance.y * plan.division > sy + size,
    );
  }

  if (view.tool === 'erase' && view.eraseTargets.has('walls')) {
    const cells = new Set<import('../../models/map.ts').CellKey>();
    for (let y = sy; y < sy + size; y++) {
      for (let x = sx; x < sx + size; x++) {
        if (x >= 0 && y >= 0 && x < plan.cols * plan.division && y < plan.rows * plan.division) {
          cells.add(key(x, y));
        }
      }
    }
    const candidate = eraseWallsInCells(plan, cells);
    plan.walls = candidate.walls;
    plan.fixtures = candidate.fixtures;
    if (plan.pillars) {
      plan.pillars = plan.pillars.filter(
        /**
         * ブラシに触れない柱を残す。
         * @param pillar 柱
         * @returns 残すか
         */
        pillar =>
          !pillarCells(pillar, plan.division).some(
            /**
             * 柱の一部が消去範囲か調べる。
             * @param value セル
             * @returns 接触するか
             */
            value => cells.has(value),
          ),
      );
    }
  }
}
