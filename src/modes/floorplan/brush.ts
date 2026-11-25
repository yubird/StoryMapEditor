import { eraseTrackCell } from '../../features/track/geometry.ts';
import { pillarCells } from '../../features/floorplan/pillars.ts';
import { objectOverlapsWall } from '../../features/placed-assets/object-wall-snap.ts';
import { floorplanFill } from '../../features/brush/fill.ts';
import { editSnapshot } from '../../features/history/edit-snapshot.ts';
import { enclosedFill, fillBoundary, filledShape } from '../../features/brush/fill.ts';
import { floorplanSite, invalidateFloorplanBrush } from '../../features/floorplan/render-cache.ts';
import { applyNameRangeCells, updateNameRangeCells } from '../../features/labels/editor.ts';
import { normalizeObject, type PlanObject } from '../../features/placed-assets/objects.ts';
import { supportsWalkable, addWalkable } from '../../features/floorplan/walkability.ts';
import { floorConnections, syncUpperSites } from '../../features/floorplan/floors.ts';
import { initialExcavation, validateLevels } from '../../features/floorplan/levels.ts';
import type { EraseTarget } from '../../components/eraser-controls.ts';
import { eraseEnvironment, isEnvironmentTool, paintEnvironment } from '../../features/brush/environment.ts';
import { eraseTrackPoint, stationsError, placementError } from '../../features/brush/tracks.ts';
import { facilityCells, recenterFacility } from '../../features/map/document.ts';
import { landscape } from '../../features/floorplan/environment.ts';
import { detectRoom, roomMatches } from '../../features/floorplan/rooms.ts';
import { eraseWallsInCells } from '../../features/floorplan/erase.ts';
import type { Cell, CellKey, Facility, MapDocument } from '../../models/map.ts';
import { cell, key, position } from '../../utils/grid.ts';
import { FLOOR_MATERIALS, type FloorMaterial, type Floorplan } from '../../features/floorplan/model.ts';

import type { FloorplanEditor } from './editor.ts';

interface BrushContext {
  readonly activeId: string | null;
  readonly brushSize: number;
  readonly editingFloor: FloorplanEditor['editingFloor'];
  readonly editingLabel: string | null;
  readonly editingObject: string | null;
  readonly editingStation: string | null;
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
  objectById(id: string): PlanObject | undefined;
  objectAt(at: Cell): PlanObject | undefined;
  stationById(id: string): Facility;
  objectPlacementIssue(plan: Floorplan, item: PlanObject): string | null;
  floorAllowedAt(at: Cell): boolean;
}

/** 同じブラシで閉じた範囲を一括で塗り、全体を一つの履歴にする。@param view 間取りのブラシ状態 @param at 内側の分割セル @param preset ペンから渡す確定セル集合 @returns なし */
export function fillFloorplanBrush(view: BrushContext, at: Cell, preset?: CellKey[]): void {
  const plan = view.plan(); if (!plan) return; const before = editSnapshot(view.document(), view.activeId!), oldNames = new Set(view.nameCells);
  try {
    const object = view.editingObject ? view.objectById(view.editingObject) : undefined, station = view.editingStation ? view.stationById(view.editingStation) : undefined;
    let source: Set<CellKey> | undefined;
    if (object) { const origin = position(object.origin, plan.division); source = new Set(); for (const value of object.cells) { const p = cell(value); source.add(key(p.x + Math.floor(origin.x), p.y + Math.floor(origin.y))); } }
    else if (station) source = new Set(facilityCells(station, plan.division));
    else if (view.tool === 'site') source = new Set(plan.site);
    else if (view.tool === 'walkable') source = new Set(plan.walkable);
    else if (view.tool === 'name-brush') { if (view.editingLabel && !view.nameCells.size) for (const label of plan.labels ?? []) if (label.id === view.editingLabel) view.nameCells = new Set(label.cells); source = view.nameCells; }
    const cells = preset ?? (view.tool === 'walkable' ? detectRoom(plan, at, false)?.cells ?? enclosedFill(at, plan.cols * plan.division, plan.rows * plan.division, fillBoundary(view.tool, plan, source)) : !source && (view.tool.startsWith('floor-') || isEnvironmentTool(view.tool)) ? floorplanFill(plan, at, view.tool) : enclosedFill(at, plan.cols * plan.division, plan.rows * plan.division, fillBoundary(view.tool, plan, source)));
    if (!cells) throw new Error('壁・塀や塗りの境界で閉じた範囲の内側をクリックしてください。'); if (!cells.length) return;
    if (object || station) {
      const item = object ?? station!, origin = position(item.origin, plan.division), gridOrigin = object ? { x: Math.floor(origin.x), y: Math.floor(origin.y) } : origin, candidate = { ...item, cells: filledShape(item.cells, gridOrigin, cells) };
      const issue = object ? view.objectPlacementIssue(plan, candidate as PlanObject) ?? (objectOverlapsWall(plan, candidate as PlanObject) ? '壁・塀と重なるため配置できません。' : null) : placementError(landscape(plan), candidate as Facility); if (issue) throw new Error(issue);
      item.cells = candidate.cells; if (object) normalizeObject(object, plan.division); else recenterFacility(station!, plan.division);
    } else if (view.tool === 'name-brush') {
      updateNameRangeCells(view.nameCells, cells, false);
      if (view.editingLabel) for (const label of plan.labels ?? []) if (label.id === view.editingLabel) applyNameRangeCells(label, view.nameCells, plan.division, 'floorplan');
    } else if (view.tool === 'site') { const site = new Set(plan.site); for (const value of cells) site.add(value); plan.site = [...site]; }
    else if (view.tool === 'walkable') { const walkable = new Set(plan.walkable), site = new Set(plan.site); for (const value of cells) { if (!site.has(value) || !supportsWalkable(plan, value)) throw new Error('通行可能域を設定できない下地が含まれています。'); walkable.add(value); } plan.walkable = [...walkable]; }
    else if (view.editingFloor) {
      const selected = new Set(view.editingFloor.cells), site = new Set(plan.site);
      for (const value of cells) if (site.has(value) && view.floorAllowedAt(cell(value)) && (plan.floors[value] === undefined || selected.has(value))) { plan.floors[value] = view.editingFloor.material; selected.add(value); view.floorEditCells.add(value); }
      view.editingFloor.cells = [...selected]; view.selection = view.editingFloor;
    }
    else if (view.tool.startsWith('floor-')) {
      const site = new Set(plan.site); for (const value of cells) { if (!site.has(value) || plan.floors[value] === 'hole' || !view.floorAllowedAt(cell(value))) throw new Error('床材を塗れない敷地外・穴・階層接続が含まれています。'); plan.floors[value] = view.tool.slice(6) as FloorMaterial; }
    } else if (isEnvironmentTool(view.tool)) for (const value of cells) paintEnvironment(plan, value, view.tool);
    if (view.tool === 'road' || view.tool === 'street') addWalkable(plan, cells);
    else if (view.tool === 'site') addWalkable(plan, cells.filter(/** 敷地内の道路を選ぶ。@param at セル @returns 道路か */ at => plan.paint[at] === 'road' || plan.paint[at] === 'street'));
    syncUpperSites(view.facility()!.floorplan!); validateLevels(view.facility()!.floorplan!); const issue = stationsError(landscape(plan)); if (issue) throw new Error(issue);
    if (JSON.stringify(before) !== JSON.stringify(view.document())) view.commit(before); else view.refresh();
  } catch (error) { view.nameCells = oldNames; view.replace(before); view.refresh(); view.notify((error as Error).message, true); }
}
/** 局所下地更新を使える通常ブラシか調べる。階層接続などは全体更新へ戻す。@param tool 現在のツール @param eraseTargets 消去対象 @returns 部分更新可能か */
export function usesLocalBrush(tool: BrushContext['tool'], eraseTargets: ReadonlySet<EraseTarget>): boolean { return tool === 'site' || tool === 'site-erase' || tool === 'walkable' || tool.startsWith('floor-') || (isEnvironmentTool(tool) && tool !== 'erase') || tool === 'erase' && !eraseTargets.has('excavation'); }
/** 一地点に敷地または床ブラシを適用する。@param view 間取りのブラシ状態 @param at セル @returns なし */
export function applyFloorplanStroke(view: BrushContext, at: Cell): void {
  const plan = view.plan()!, partial = usesLocalBrush(view.tool, view.eraseTargets), changesSite = view.tool === 'site' || view.tool === 'site-erase' || view.tool === 'erase' && view.eraseTargets.has('site'), changed: CellKey[] = [], size = view.gesture!.fine ? 1 : view.tool === 'stairs' ? plan.division : view.brushSize, sx = view.tool === 'stairs' ? Math.floor(at.x / size) * size : at.x - Math.floor((size - 1) / 2), sy = view.tool === 'stairs' ? Math.floor(at.y / size) * size : at.y - Math.floor((size - 1) / 2), site = partial ? changesSite ? new Set(floorplanSite(plan)) : floorplanSite(plan) : new Set(plan.site);
  if (view.tool === 'fill') {
    const cells = new Set<import('../../models/map.ts').CellKey>(), protectedCells = new Set<import('../../models/map.ts').CellKey>();
    for (const connection of floorConnections(view.facility()!.floorplan!, 0)) for (const value of initialExcavation(connection, plan.division)) protectedCells.add(value);
    for (let y = sy; y < sy + size; y++) for (let x = sx; x < sx + size; x++) { const value = key(x, y); if (site.has(value) && !protectedCells.has(value)) cells.add(value); }
    if (!cells.size) { view.gesture!.notice = '階段・梯子と出口の範囲は埋められません。'; return; }
    for (const value of cells) { site.delete(value); delete plan.floors[value]; }
    plan.site = [...site]; plan.walkable = plan.walkable.filter(
      /** 埋めた通行可能域を除く。@param value セル @returns 残すか */
      (value) => !cells.has(value));
    const candidate = eraseWallsInCells(plan, cells); plan.walls = candidate.walls; plan.fixtures = candidate.fixtures;
    plan.rooms = plan.rooms.filter(
      /** 埋めた範囲や変更された境界を持つ部屋の設定を解除する。@param room 部屋 @returns 残すか */
      (room) => room.cells.every(
        /** 埋められていないセルか調べる。@param value セル @returns 未消去か */
        (value) => !cells.has(value)) && roomMatches(plan, room));
    return;
  }
  const selectedFloor = view.editingFloor ? new Set(view.editingFloor.cells) : null;
  for (let y = sy; y < sy + size; y++) for (let x = sx; x < sx + size; x++) {
    if (x < 0 || y < 0 || x >= plan.cols * plan.division || y >= plan.rows * plan.division) continue;
    const value = key(x, y), oldPaint = plan.paint[value], oldFloor = plan.floors[value], oldSite = site.has(value);
    if (view.editingFloor) {
      const selected = selectedFloor!;
      if (view.gesture!.erase) { if (selected.has(value) && plan.floors[value] === view.editingFloor.material) { delete plan.floors[value]; selected.delete(value); } }
      else if (site.has(value) && view.floorAllowedAt({ x, y }) && (plan.floors[value] === undefined || selected.has(value))) { plan.floors[value] = view.editingFloor.material; selected.add(value); view.floorEditCells.add(value); }
    }
    else if (view.tool === 'name-brush') updateNameRangeCells(view.nameCells, [value], !!view.gesture!.erase);
    else if (view.tool === 'dig') { if (view.facility()!.floorplan!.site.includes(value)) site.add(value); else view.gesture!.skipped = true; }
    else if (view.tool === 'site') site.add(value); else if (view.tool === 'site-erase') site.delete(value);
    else if (view.tool === 'erase') {
      eraseEnvironment(plan, value, view.eraseTargets);
      if (view.eraseTargets.has('objects')) { const item = view.objectAt({ x, y }); if (item) { const index = plan.objects.indexOf(item); plan.objects.splice(index, 1); } }
      if (view.eraseTargets.has('stairs') && plan.stairs) delete plan.stairs[value];
      if (view.eraseTargets.has('tracks')) { eraseTrackCell(plan, { x, y }); delete plan.tracks[value]; }
      if (view.eraseTargets.has('track-points')) eraseTrackPoint(plan, value);
      if (view.eraseTargets.has('walkable')) { const index = plan.walkable.indexOf(value); if (index >= 0) plan.walkable.splice(index, 1); }
      if (view.eraseTargets.has('floors') && plan.floors[value] !== 'hole') delete plan.floors[value];
      if (view.eraseTargets.has('site') || view.eraseTargets.has('excavation')) site.delete(value);
    }
    else if (isEnvironmentTool(view.tool)) paintEnvironment(plan, value, view.tool);
    else if (view.tool === 'walkable') { if (!site.has(value)) view.gesture!.skipped = true; else if (supportsWalkable(plan, value)) { const walkable = view.gesture!.walkableSet ??= new Set(plan.walkable); if (!walkable.has(value)) { walkable.add(value); plan.walkable.push(value); } } else view.gesture!.notice = '上層の通行可能域は床材がある場所にだけ設定できます。'; }
    else if (view.tool === 'floor-erase') delete plan.floors[value]; else if (view.tool.startsWith('floor-') && Object.hasOwn(FLOOR_MATERIALS, view.tool.slice(6))) { if (site.has(value) && plan.floors[value] !== 'hole' && view.floorAllowedAt({ x, y })) plan.floors[value] = view.tool.slice(6) as FloorMaterial; else view.gesture!.skipped = true; }
    if ((view.tool === 'road' || view.tool === 'street' || view.tool === 'site' && !oldSite && (plan.paint[value] === 'road' || plan.paint[value] === 'street')) && site.has(value)) { const walkable = view.gesture!.walkableSet ??= new Set(plan.walkable); if (!walkable.has(value)) { walkable.add(value); plan.walkable.push(value); } }
    if (partial && (oldPaint !== plan.paint[value] || oldFloor !== plan.floors[value] || oldSite !== site.has(value))) changed.push(value);
  }
  if (view.editingFloor && selectedFloor) { view.editingFloor.cells = [...selectedFloor]; view.selection = view.editingFloor; }
  if (!partial || changesSite) plan.site = [...site];
  if (partial) invalidateFloorplanBrush(plan, changed, site);
  if (view.tool !== 'walkable') plan.walkable = plan.walkable.filter(
    /** 床を消した上層の通行指定を解除する。@param value セル @returns 下地があるか */
    (value) => supportsWalkable(plan, value));
  if (view.tool === 'erase') plan.entrances = plan.entrances.filter(
    /** チェックした主・副かつ塗った範囲の出入り口だけを削除する。@param entrance 出入り口 @returns 残すか */
    (entrance) => !view.eraseTargets.has(entrance.number === 1 ? 'entrance-main' : 'entrance-secondary') || entrance.x === null || entrance.y === null || entrance.x * plan.division < sx || entrance.x * plan.division > sx + size || entrance.y * plan.division < sy || entrance.y * plan.division > sy + size);

  if (view.tool === 'erase' && view.eraseTargets.has('walls')) {
    const cells = new Set<import('../../models/map.ts').CellKey>();
    for (let y = sy; y < sy + size; y++) for (let x = sx; x < sx + size; x++) if (x >= 0 && y >= 0 && x < plan.cols * plan.division && y < plan.rows * plan.division) cells.add(key(x, y));
    const candidate = eraseWallsInCells(plan, cells); plan.walls = candidate.walls; plan.fixtures = candidate.fixtures;
    if (plan.pillars) plan.pillars = plan.pillars.filter(/** ブラシに触れない柱を残す。@param pillar 柱 @returns 残すか */ pillar => !pillarCells(pillar, plan.division).some(/** 柱の一部が消去範囲か調べる。@param value セル @returns 接触するか */ value => cells.has(value)));
  }
}
