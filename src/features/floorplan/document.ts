/**
 * @file 間取りを作成し、壁や建具と行列の変更を反映する。
 * @see [地域・間取りの基本編集](../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import { cloneDrawing } from '../../models/tile-layer.ts';
import { editDrawingGrid, extendDrawingGrid } from '../canvas/drawing-grid.ts';
import { shiftTunnels, tunnelIntersectsRange } from '../tunnel/grid.ts';
import { trackOccupiesAxis } from '../track/geometry.ts';
import { shiftTrackLines } from '../track/connection-edit.ts';
import { configureFixture } from './fixture-materials.ts';
import { PLAN_INITIAL_SIZE, PLAN_MIN_SIZE, PLAN_MAX_SIZE, PLAN_SITE_MARGIN } from './limits.ts';
import { objectCells } from '../placed-assets/objects.ts';
import { allFloors } from './floors.ts';
import { inheritPlanEntrances } from './entrances.ts';
import { facilityCells } from '../map/document.ts';
import { defaultMaterial, FIXTURE_MATERIALS } from './fixture-materials.ts';
import type { Cell, CellKey, Division, Edge, Facility, MapDocument } from '../../models/map.ts';
import { bounds, cell, key, point, position } from '../../utils/grid.ts';
import { roadPassable } from '../brush/tracks.ts';
import type { Floorplan, PlanFixture, PlanWall } from './model.ts';

/**
 * 主出入り口のすぐ外にある通行可能な道を調べる。
 * @param doc 地図
 * @param facility 施設
 * @returns 接続する道の種類、なければnull
 */
function connectedRoad(doc: MapDocument, facility: Facility): 'road' | 'street' | null {
  const e = facility.entrances[0];
  if (!e) {
    return null;
  }
  const origin = position(facility.origin, doc.division);
  const x = origin.x + e.x * doc.division;
  const y = origin.y + e.y * doc.division;
  const dx = e.side === 'left' ? -1 : e.side === 'right' ? 1 : 0;
  const dy = e.side === 'top' ? -1 : e.side === 'bottom' ? 1 : 0;
  for (const tangent of [-0.0001, 0.0001]) {
    const at = key(Math.floor(x + dx * 0.0001 + dy * tangent), Math.floor(y + dy * 0.0001 + dx * tangent));
    if (roadPassable(doc, at)) {
      return doc.paint[at] as 'road' | 'street';
    }
  }
  return null;
}
/**
 * 施設から空白または実寸を保った間取りを作る。
 * @param doc 地図
 * @param facility 施設
 * @param inherit 引き継ぐか
 * @param division 分割数
 * @returns 新しい1階
 * @throws 刻みや寸法の不適合
 */
export function createFloorplan(
  doc: MapDocument,
  facility: Facility,
  inherit: boolean,
  division: Division = 4,
): Floorplan {
  const plan: Floorplan = {
    id: crypto.randomUUID(),
    level: '1階',
    cellMeters: 1,
    cols: PLAN_INITIAL_SIZE,
    rows: PLAN_INITIAL_SIZE,
    division,
    site: [],
    paint: {},
    tracks: {},
    trackLines: [],
    stations: [],
    objects: [],
    floors: {},
    rooms: [],
    walls: [],
    fixtures: [],
    entrances: [],
    inherited: inherit,
  };
  if (!inherit) {
    plan.entrances = inheritPlanEntrances(plan, facility);
    return plan;
  }
  const b = bounds(facility.cells);
  const meters = doc.cellMeters / doc.division;
  const ratio = meters * division;
  const width = b.width * meters;
  const height = b.height * meters;
  const margin = PLAN_SITE_MARGIN;
  const cols = Math.ceil(width + margin * 2);
  const rows = Math.ceil(height + margin * 2);
  if (cols > PLAN_MAX_SIZE || rows > PLAN_MAX_SIZE) {
    throw new Error(
      `施設の実寸${width}m × ${height}mに四辺${margin}mの余白を加えると間取りの上限${PLAN_MAX_SIZE}m × ${PLAN_MAX_SIZE}mを超えます。引き継がない設定で作成してください。`,
    );
  }
  const road = connectedRoad(doc, facility);
  const padX = margin;
  const padY = margin;
  plan.cols = cols;
  plan.rows = rows;
  const source = new Set(facility.cells);
  const site = new Set<CellKey>();
  for (const value of facility.cells) {
    const p = cell(value);
    const x = (p.x - b.x) * ratio + padX * division;
    const y = (p.y - b.y) * ratio + padY * division;
    if (
      (!source.has(key(p.x - 1, p.y)) && !Number.isInteger(x)) ||
      (!source.has(key(p.x + 1, p.y)) && !Number.isInteger(x + ratio)) ||
      (!source.has(key(p.x, p.y - 1)) && !Number.isInteger(y)) ||
      (!source.has(key(p.x, p.y + 1)) && !Number.isInteger(y + ratio))
    ) {
      throw new Error(
        '施設形状が選択した間取りの刻みに適合しません。4分割、または引き継がない設定で作成してください。',
      );
    }
    for (let ty = Math.floor(y); ty < Math.ceil(y + ratio); ty++) {
      for (let tx = Math.floor(x); tx < Math.ceil(x + ratio); tx++) {
        site.add(key(tx, ty));
      }
    }
  }
  plan.site = [...site];
  plan.entrances = inheritPlanEntrances(plan, facility);
  const entrance = facility.entrances[0];
  if (!entrance) {
    return plan;
  }
  const x = (entrance.x - b.x / doc.division) * doc.cellMeters + padX;
  const y = (entrance.y - b.y / doc.division) * doc.cellMeters + padY;
  paintInitialRoad(plan, { x, y, side: entrance.side, road });
  return plan;
}
/**
 * 壁の長さをサブガイド単位で返す。
 * @param wall 壁
 * @param n 分割数
 * @returns 長さ
 */
export function wallLength(wall: PlanWall, n: number): number {
  const a = position(wall.start, n);
  const b = position(wall.end, n);
  return Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
}
/**
 * 親の始点からの建具の範囲を距離へ換算する。
 * @param fixture 建具
 * @param n 分割数
 * @returns 始点と終点の距離
 */
export function fixtureOffsets(fixture: PlanFixture, n: number): { start: number; end: number } {
  const a = position(fixture.start, n);
  const b = position(fixture.end, n);
  return { start: Math.abs(a.x) + Math.abs(a.y), end: Math.abs(b.x) + Math.abs(b.y) };
}
/**
 * 壁上の距離から相対座標の建具を作る。
 * @param wall 親
 * @param n 分割数
 * @param kind 種類
 * @param offset 始点距離
 * @param length 幅
 * @returns 建具
 */
export function makeFixture(
  wall: PlanWall,
  n: number,
  kind: PlanFixture['kind'],
  offset: number,
  length: number,
): PlanFixture {
  const a = position(wall.start, n);
  const b = position(wall.end, n);
  const dx = Math.sign(b.x - a.x);
  const dy = Math.sign(b.y - a.y);
  const materialId = defaultMaterial(kind);
  const material = FIXTURE_MATERIALS[materialId];
  return configureFixture(
    {
      id: crypto.randomUUID(),
      parentId: wall.id,
      kind,
      start: point(dx * offset, dy * offset, n),
      end: point(dx * (offset + length), dy * (offset + length), n),
      materialId,
      material: material.name,
      transparency: material.transparency,
    },
    materialId,
  );
}
/**
 * 行列変更に合わせてセル・壁・接続位置を移す。
 * @param plan 間取り
 * @param axis 軸
 * @param threshold 移動開始m
 * @param delta 移動量m
 * @returns なし
 */
function shiftPlan(plan: Floorplan, axis: 'x' | 'y', threshold: number, delta: number): void {
  for (const light of plan.lights ?? []) {
    if (light.cell[axis] >= threshold * plan.division) {
      light.cell[axis] += delta * plan.division;
      if (light.capCenter) {
        light.capCenter[axis] += delta * plan.division;
      }
    }
  }
  shiftTrackLines(plan, axis, threshold, delta);
  shiftTunnels(plan, axis, threshold * plan.division, delta * plan.division);
  for (const building of plan.buildings ?? []) {
    for (const at of [building.anchor, building.label]) {
      if (at[axis] >= threshold * plan.division) {
        at[axis] += delta * plan.division;
      }
    }
    for (const part of Object.values(building.selection.levels)) {
      for (const kind of ['floors', 'site'] as const) {
        const values: CellKey[] = [];
        for (const value of part[kind]) {
          const at = cell(value);
          if (at[axis] >= threshold * plan.division) {
            at[axis] += delta * plan.division;
          }
          values.push(key(at.x, at.y));
        }
        part[kind] = values;
      }
    }
  }
  for (const floor of plan.upperFloors ?? []) {
    shiftPlan(floor, axis, threshold, delta);
  }
  for (const label of plan.labels ?? []) {
    const cells: CellKey[] = [];
    for (const value of label.cells) {
      const at = cell(value);
      if (at[axis] >= threshold * plan.division) {
        at[axis] += delta * plan.division;
      }
      cells.push(key(at.x, at.y));
    }
    label.cells = cells;
    const at = position(label.label, plan.division);
    if (at[axis] >= threshold * plan.division) {
      at[axis] += delta * plan.division;
    }
    label.label = point(at.x, at.y, plan.division);
  }
  if (plan.basement) {
    shiftPlan(plan.basement, axis, threshold, delta);
  }
  for (const connection of plan.connections ?? []) {
    if (connection.origin[axis] >= threshold) {
      connection.origin[axis] += delta;
    }
    const saved: typeof connection.previousFloors = {};
    for (const [value, floor] of Object.entries(connection.previousFloors)) {
      const at = cell(value as CellKey);
      if (at[axis] >= threshold * plan.division) {
        at[axis] += delta * plan.division;
      }
      saved[key(at.x, at.y)] = floor;
    }
    connection.previousFloors = saved;
  }
  const site: CellKey[] = [];
  const floors: Floorplan['floors'] = {};
  for (const value of plan.site) {
    const at = cell(value);
    if (at[axis] >= threshold * plan.division) {
      at[axis] += delta * plan.division;
    }
    site.push(key(at.x, at.y));
  }
  for (const [value, state] of Object.entries(plan.floors)) {
    const at = cell(value as CellKey);
    if (at[axis] >= threshold * plan.division) {
      at[axis] += delta * plan.division;
    }
    floors[key(at.x, at.y)] = state;
  }
  plan.site = site;
  plan.floors = floors;
  const paint: Floorplan['paint'] = {};
  const tracks: Floorplan['tracks'] = {};
  for (const [value, state] of Object.entries(plan.paint)) {
    const at = cell(value as CellKey);
    if (at[axis] >= threshold * plan.division) {
      at[axis] += delta * plan.division;
    }
    paint[key(at.x, at.y)] = state;
  }
  for (const [value, state] of Object.entries(plan.tracks)) {
    const at = cell(value as CellKey);
    if (at[axis] >= threshold * plan.division) {
      at[axis] += delta * plan.division;
    }
    tracks[key(at.x, at.y)] = state;
  }
  const stairs: NonNullable<Floorplan['stairs']> = {};
  for (const [value, state] of Object.entries(plan.stairs ?? {})) {
    const at = cell(value as CellKey);
    if (at[axis] >= threshold * plan.division) {
      at[axis] += delta * plan.division;
    }
    stairs[key(at.x, at.y)] = state;
  }
  plan.paint = paint;
  plan.tracks = tracks;
  if (plan.stairs) {
    plan.stairs = stairs;
  }
  for (const station of plan.stations) {
    for (const field of ['origin', 'label'] as const) {
      const at = position(station[field], plan.division);
      if (at[axis] >= threshold * plan.division) {
        at[axis] += delta * plan.division;
      }
      station[field] = point(at.x, at.y, plan.division);
    }
  }
  for (const item of plan.objects) {
    const at = position(item.origin, plan.division);
    if (at[axis] >= threshold * plan.division) {
      at[axis] += delta * plan.division;
    }
    item.origin = point(at.x, at.y, plan.division);
  }
  for (const pillar of plan.pillars ?? []) {
    const at = position(pillar.origin, plan.division);
    if (at[axis] >= threshold * plan.division) {
      at[axis] += delta * plan.division;
    }
    pillar.origin = point(at.x, at.y, plan.division);
  }
  for (const room of plan.rooms) {
    const shifted: CellKey[] = [];
    for (const value of room.cells) {
      const at = cell(value);
      if (at[axis] >= threshold * plan.division) {
        at[axis] += delta * plan.division;
      }
      shifted.push(key(at.x, at.y));
    }
    room.cells = shifted;
    if (room.label) {
      const at = position(room.label, plan.division);
      if (at[axis] >= threshold * plan.division) {
        at[axis] += delta * plan.division;
      }
      room.label = point(at.x, at.y, plan.division);
    }
  }
  for (const wall of plan.walls) {
    for (const field of ['start', 'end'] as const) {
      const at = position(wall[field], plan.division);
      if (at[axis] >= threshold * plan.division) {
        at[axis] += delta * plan.division;
      }
      wall[field] = point(at.x, at.y, plan.division);
    }
  }
  for (const entrance of plan.entrances) {
    if (entrance[axis] !== null && entrance[axis]! >= threshold) {
      entrance[axis]! += delta;
    }
  }
}
/**
 * 間取りの端に空白行列を足す。
 * @param plan 間取り
 * @param edge 端
 * @param count 数
 * @returns なし
 */
export function addPlanEdge(plan: Floorplan, edge: Edge, count: number): void {
  const field = edge === 'left' || edge === 'right' ? 'cols' : 'rows';
  if (!Number.isInteger(count) || count < 1 || plan[field] + count > PLAN_MAX_SIZE) {
    throw new Error(`行・列の上限は${PLAN_MAX_SIZE}です。`);
  }
  if (edge === 'left' || edge === 'top') {
    shiftPlan(plan, edge === 'left' ? 'x' : 'y', 0, count);
  }
  extendDrawingGrid(plan, edge, count);
  for (const floor of allFloors(plan)) {
    floor[field] += count;
  }
}
/**
 * 何も属していない行列を削除する。
 * @param plan 間取り
 * @param axis 軸
 * @param index 基準番号
 * @returns なし
 */
export function deletePlanLine(plan: Floorplan, axis: 'x' | 'y', index: number): void {
  removePlanLine(plan, axis, index, true);
}

/**
 * 行列の内容を検証して消す。
 * @param plan 間取り
 * @param axis 軸
 * @param index 基準番号
 * @param trackGrid 座標の対応も更新するか
 * @returns なし
 */
function removePlanLine(plan: Floorplan, axis: 'x' | 'y', index: number, trackGrid: boolean): void {
  const field = axis === 'x' ? 'cols' : 'rows';
  const n = plan.division;
  if (index < 0 || index >= plan[field] || plan[field] <= PLAN_MIN_SIZE) {
    throw new Error(`列数・行数は${PLAN_MIN_SIZE}未満にできません。`);
  }
  for (const current of allFloors(plan)) {
    const plan = current;
    for (const light of plan.lights ?? []) {
      if (Math.floor(light.cell[axis] / n) === index) {
        throw new Error('光源があるため削除できません。');
      }
    }
    for (const value of [...plan.site, ...Object.keys(plan.floors)] as CellKey[]) {
      if (Math.floor(cell(value)[axis] / n) === index) {
        throw new Error('敷地・床があるため削除できません。');
      }
    }
    if (
      plan.tunnels?.some(
        /**
         * トンネルが対象にかかるか調べる。
         * @param tunnel トンネル
         * @returns かかるか
         */
        tunnel => tunnelIntersectsRange(tunnel, axis, index * n, (index + 1) * n),
      )
    ) {
      throw new Error('トンネルがあるため削除できません。');
    }
    if (trackOccupiesAxis(plan, axis, index)) {
      throw new Error('線路があるため削除できません。');
    }
    const environment = [...Object.keys(plan.paint), ...Object.keys(plan.tracks)] as CellKey[];
    for (const station of plan.stations) {
      environment.push(...facilityCells(station, n));
    }
    for (const item of plan.objects) {
      environment.push(...objectCells(item, n));
    }
    for (const value of environment) {
      if (Math.floor(cell(value)[axis] / n) === index) {
        throw new Error('地形・線路・駅があるため削除できません。');
      }
    }
    for (const room of plan.rooms) {
      for (const value of room.cells) {
        if (Math.floor(cell(value)[axis] / n) === index) {
          throw new Error('部屋範囲があるため削除できません。');
        }
      }
    }
    for (const wall of plan.walls) {
      const a = position(wall.start, n)[axis] / n;
      const b = position(wall.end, n)[axis] / n;
      if (Math.min(a, b) <= index + 1 && Math.max(a, b) >= index) {
        throw new Error('壁・塀があるため削除できません。境界上の壁も隣接する行・列に属します。');
      }
    }
    for (const entrance of plan.entrances) {
      if (entrance[axis] !== null && entrance[axis]! >= index && entrance[axis]! <= index + 1) {
        throw new Error('出入り口があるため削除できません。');
      }
    }
    for (const label of plan.labels ?? []) {
      for (const value of label.cells) {
        if (Math.floor(cell(value)[axis] / n) === index) {
          throw new Error('名称範囲があるため削除できません。');
        }
      }
      if (Math.floor(position(label.label, n)[axis] / n) === index) {
        throw new Error('名称の表示位置があるため削除できません。');
      }
    }
  }
  shiftPlan(plan, axis, index + 1, -1);
  if (trackGrid) {
    editDrawingGrid(plan, axis, index, 1);
  }
  for (const floor of allFloors(plan)) {
    floor[field]--;
  }
}
/**
 * 空白の連続行列を原子的に削除する。どの階にも内容がない場合だけ適用する。
 * @param plan 1階の間取り
 * @param axis 軸
 * @param start 開始基準番号
 * @param end 終了基準番号
 * @returns なし。
 */
export function deletePlanLines(plan: Floorplan, axis: 'x' | 'y', start: number, end: number): void {
  const field = axis === 'x' ? 'cols' : 'rows';
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end >= plan[field]) {
    throw new Error('削除対象がありません。');
  }
  if (plan[field] - (end - start + 1) < PLAN_MIN_SIZE) {
    throw new Error(`列数・行数は${PLAN_MIN_SIZE}未満にできません。`);
  }
  const next = cloneDrawing(plan);
  editDrawingGrid(next, axis, start, end - start + 1);
  for (let index = end; index >= start; index--) {
    removePlanLine(next, axis, index, false);
  }
  Object.assign(plan, next);
}
/**
 * 壁への最近点と距離を求める。
 * @param wall 壁
 * @param at 位置
 * @param n 分割数
 * @returns 最近点、始点からの距離、距離の二乗
 */
export function projectWall(wall: PlanWall, at: Cell, n: number): { at: Cell; offset: number; distance: number } {
  const a = position(wall.start, n);
  const b = position(wall.end, n);
  const length = wallLength(wall, n);
  const dx = Math.sign(b.x - a.x);
  const dy = Math.sign(b.y - a.y);
  const offset = Math.max(0, Math.min(length, (at.x - a.x) * dx + (at.y - a.y) * dy));
  const p = { x: a.x + dx * offset, y: a.y + dy * offset };
  return { at: p, offset, distance: (at.x - p.x) ** 2 + (at.y - p.y) ** 2 };
}

/**
 * 接続する道路を敷地外の1m幅の地形として初期描画する。
 * @param plan 初期間取り
 * @param connection 初回のみの道路接続位置
 * @returns なし
 */
function paintInitialRoad(
  plan: Floorplan,
  connection: { x: number; y: number; side: Edge; road: 'road' | 'street' | null },
): void {
  if (!connection.road || !plan.site.length) {
    return;
  }
  const n = plan.division;
  const b = bounds(plan.site);
  const site = new Set(plan.site);
  const horizontal = connection.side === 'top' || connection.side === 'bottom';
  const edge = Math.floor((horizontal ? connection.y : connection.x) * n);
  const start = edge - (connection.side === 'top' || connection.side === 'left' ? n : 0);
  for (let tangent = horizontal ? b.x : b.y; tangent < (horizontal ? b.x + b.width : b.y + b.height); tangent++) {
    for (let offset = start; offset < start + n; offset++) {
      const x = horizontal ? tangent : offset;
      const y = horizontal ? offset : tangent;
      const value = key(x, y);
      if (x < 0 || y < 0 || x >= plan.cols * n || y >= plan.rows * n) {
        throw new Error('接続道路が描画領域に収まりません。引き継がない設定で作成してください。');
      }
      if (!site.has(value)) {
        plan.paint[value] = connection.road;
      }
    }
  }
}
