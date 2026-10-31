import { configureFixture } from './materials.ts';
import { PLAN_INITIAL_SIZE, PLAN_MIN_SIZE, PLAN_MAX_SIZE, PLAN_SITE_MARGIN } from './limits.ts';
import { objectCells } from '../placed-assets/objects.ts';
import { allFloors } from './floors.ts';
import { inheritPlanEntrances, refreshPlanEntrances } from './entrances.ts';
import { resample as resampleEnvironment, convertPoint, facilityCells } from '../map/document.ts';
import { refreshEntrances } from '../placed-assets/entrances.ts';
import type { Track } from '../../models/map.ts';
import { defaultMaterial, FIXTURE_MATERIALS } from './materials.ts';
import type { Cell, CellKey, Division, Edge, Facility, MapDocument } from '../../models/map.ts';
import { bounds, cell, columnName, key, point, position } from '../../utils/grid.ts';
import { roadPassable } from '../brush/tracks.ts';
import type { Floorplan, PlanFixture, PlanWall } from './model.ts';

/** 主出入り口のすぐ外にある通行可能な道を調べる。@param doc 地図 @param facility 施設 @returns 接続する道の種類、なければnull */
function connectedRoad(doc: MapDocument, facility: Facility): 'road' | 'street' | null {
  const e = facility.entrances[0]; if (!e) return null;
  const origin = position(facility.origin, doc.division), x = origin.x + e.x * doc.division, y = origin.y + e.y * doc.division;
  const dx = e.side === 'left' ? -1 : e.side === 'right' ? 1 : 0, dy = e.side === 'top' ? -1 : e.side === 'bottom' ? 1 : 0;
  for (const tangent of [-.0001, .0001]) {
    const at = key(Math.floor(x + dx * .0001 + dy * tangent), Math.floor(y + dy * .0001 + dx * tangent));
    if (roadPassable(doc, at)) return doc.paint[at] as 'road' | 'street';
  }
  return null;
}
/** 施設から空白または実寸を保った間取りを作る。@param doc 地図 @param facility 施設 @param inherit 引き継ぐか @param division 分割数 @returns 新しい1階 @throws 刻みや寸法の不適合 */
export function createFloorplan(doc: MapDocument, facility: Facility, inherit: boolean, division: Division = 4): Floorplan {
  const plan: Floorplan = { id: crypto.randomUUID(), level: '1階', cellMeters: 1, cols: PLAN_INITIAL_SIZE, rows: PLAN_INITIAL_SIZE, division, site: [], walkable: [], paint: {}, tracks: {}, stations: [], objects: [], floors: {}, rooms: [], walls: [], fixtures: [], entrances: [], inherited: inherit };
  if (!inherit) { plan.entrances = inheritPlanEntrances(plan, facility); return plan; }
  const b = bounds(facility.cells), meters = doc.cellMeters / doc.division, ratio = meters * division;
  const width = b.width * meters, height = b.height * meters;
  const margin = PLAN_SITE_MARGIN, cols = Math.ceil(width + margin * 2), rows = Math.ceil(height + margin * 2);
  if (cols > PLAN_MAX_SIZE || rows > PLAN_MAX_SIZE) throw new Error(`施設の実寸${width}m × ${height}mに四辺${margin}mの余白を加えると間取りの上限${PLAN_MAX_SIZE}m × ${PLAN_MAX_SIZE}mを超えます。引き継がない設定で作成してください。`);
  const road = connectedRoad(doc, facility), padX = margin, padY = margin;
  plan.cols = cols; plan.rows = rows;
  const source = new Set(facility.cells), site = new Set<CellKey>();
  for (const value of facility.cells) {
    const p = cell(value), x = (p.x - b.x) * ratio + padX * division, y = (p.y - b.y) * ratio + padY * division;
    if ((!source.has(key(p.x - 1, p.y)) && !Number.isInteger(x)) || (!source.has(key(p.x + 1, p.y)) && !Number.isInteger(x + ratio)) || (!source.has(key(p.x, p.y - 1)) && !Number.isInteger(y)) || (!source.has(key(p.x, p.y + 1)) && !Number.isInteger(y + ratio))) throw new Error('施設形状が選択した間取りの刻みに適合しません。4分割、または引き継がない設定で作成してください。');
    for (let ty = Math.floor(y); ty < Math.ceil(y + ratio); ty++) for (let tx = Math.floor(x); tx < Math.ceil(x + ratio); tx++) site.add(key(tx, ty));
  }
  plan.site = [...site];
  plan.entrances = inheritPlanEntrances(plan, facility);
  const entrance = facility.entrances[0]; if (!entrance) return plan;
  const x = (entrance.x - b.x / doc.division) * doc.cellMeters + padX, y = (entrance.y - b.y / doc.division) * doc.cellMeters + padY;
  paintInitialRoad(plan, { x, y, side: entrance.side, road }); return plan;
}
/** 壁の長さをサブガイド単位で返す。@param wall 壁 @param n 分割数 @returns 長さ */
export function wallLength(wall: PlanWall, n: number): number { const a = position(wall.start, n), b = position(wall.end, n); return Math.abs(b.x - a.x) + Math.abs(b.y - a.y); }
/** 親の始点からの建具の範囲を距離へ換算する。@param fixture 建具 @param n 分割数 @returns 始点と終点の距離 */
export function fixtureOffsets(fixture: PlanFixture, n: number): { start: number; end: number } {
  const a = position(fixture.start, n), b = position(fixture.end, n); return { start: Math.abs(a.x) + Math.abs(a.y), end: Math.abs(b.x) + Math.abs(b.y) };
}
/** 壁上の距離から相対座標の建具を作る。@param wall 親 @param n 分割数 @param kind 種類 @param offset 始点距離 @param length 幅 @returns 建具 */
export function makeFixture(wall: PlanWall, n: number, kind: PlanFixture['kind'], offset: number, length: number): PlanFixture {
  const a = position(wall.start, n), b = position(wall.end, n), dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y);
  const materialId = defaultMaterial(kind), material = FIXTURE_MATERIALS[materialId];
  return configureFixture({ id: crypto.randomUUID(), parentId: wall.id, kind, start: point(dx * offset, dy * offset, n), end: point(dx * (offset + length), dy * (offset + length), n), materialId, material: material.name, transparency: material.transparency, fixtureVersion: 1 }, materialId);
}
/** セル状態を損失なく別の分割へ展開する。@param source セル状態 @param oldN 元分割 @param newN 新分割 @returns セル状態 @throws 混在 */
function resample(source: Partial<Record<CellKey, string>>, oldN: number, newN: number): Partial<Record<CellKey, string>> {
  const result: Partial<Record<CellKey, string>> = {}, ratio = newN / oldN;
  for (const [value, state] of Object.entries(source)) {
    const p = cell(value as CellKey);
    if (ratio >= 1) { for (let y = 0; y < ratio; y++) for (let x = 0; x < ratio; x++) result[key(p.x * ratio + x, p.y * ratio + y)] = state; }
    else {
      const size = oldN / newN, x = Math.floor(p.x / size), y = Math.floor(p.y / size);
      for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) if (source[key(x * size + dx, y * size + dy)] !== state) throw new Error(`列${columnName(Math.floor(p.x / oldN))}、行${Math.floor(p.y / oldN) + 1}に再配置不可のアセットがあります。`);
      result[key(x, y)] = state;
    }
  }
  return result;
}
/** 間取りの分割を変更し、全形状・接続位置を保つ。@param plan 元間取り @param n 新分割 @returns 変更後の間取り */
export function changePlanDivision(plan: Floorplan, n: Division): Floorplan {
  for (const connection of plan.connections ?? []) if (connection.length!==undefined&&!Number.isInteger(connection.length*n)) throw new Error('階段の長さが変更先の分割に合わないため変更できません。');
  for (const connection of plan.connections ?? []) if (!Number.isInteger(connection.width*n)||!Number.isInteger(connection.origin.x*n)||!Number.isInteger(connection.origin.y*n)) throw new Error('半幅の階段・梯子があるため分割1に変更できません。');
  const next = structuredClone(plan), old = plan.division, site: Partial<Record<CellKey, string>> = {};
  for (const value of plan.site) site[value] = 'site';
  next.site = Object.keys(resample(site, old, n)) as CellKey[]; next.floors = resample(plan.floors, old, n) as Floorplan['floors'];
  const walkable: Partial<Record<CellKey, string>> = {}; for (const value of plan.walkable) walkable[value] = 'walkable';
  next.walkable = Object.keys(resample(walkable, old, n)) as CellKey[];
  next.paint = resampleEnvironment(plan.paint, old, n) as Floorplan['paint'];
  if (plan.stairs) next.stairs = resampleEnvironment(plan.stairs, old, n) as NonNullable<Floorplan['stairs']>;
  const tracks: Partial<Record<CellKey, string>> = {}; for (const [value, state] of Object.entries(plan.tracks)) tracks[value as CellKey] = JSON.stringify(state);
  next.tracks = {}; for (const [value, state] of Object.entries(resampleEnvironment(tracks, old, n))) next.tracks[value as CellKey] = JSON.parse(state!) as Track;
  for (const station of next.stations) {
    const cells: Partial<Record<CellKey, string>> = {}; for (const value of facilityCells(station, old)) cells[value] = 'station';
    const absolute = Object.keys(resampleEnvironment(cells, old, n)) as CellKey[]; station.origin = convertPoint(station.origin, old, n, true); const origin = position(station.origin, n); station.cells = [];
    for (const value of absolute) { const at = cell(value); station.cells.push(key(at.x - origin.x, at.y - origin.y)); }
    station.label = convertPoint(station.label, old, n, false); refreshEntrances(station, n);
  }
  for (const item of next.objects) {
    const cells: Partial<Record<CellKey, string>> = {}; for (const at of item.cells) cells[at] = 'object';
    item.cells = Object.keys(resample(cells, old, n)) as CellKey[];
    const origin = position(item.origin, old), label = position(item.label, old);
    item.origin = point(origin.x * n / old, origin.y * n / old, n); item.label = point(label.x * n / old, label.y * n / old, n);
  }
  for (const pillar of next.pillars ?? []) { const at = position(pillar.origin, old), ratio = n / old; if (![at.x * ratio, at.y * ratio, pillar.width * ratio, pillar.height * ratio].every(/** 刻みが適合するか確認する。@param value 変換値 @returns 半セル刻みか */ value => Number.isInteger(value * 2))) throw new Error('柱を新しい分割へ再配置できません。'); pillar.origin = point(at.x * ratio, at.y * ratio, n); pillar.width *= ratio; pillar.height *= ratio; }
  for (const room of next.rooms) { const cells: Partial<Record<CellKey, string>> = {}; for (const value of room.cells) cells[value] = 'room'; room.cells = Object.keys(resample(cells, old, n)) as CellKey[]; if (room.label) room.label = convertPoint(room.label, old, n, false); }
  for (const item of [...next.walls, ...next.fixtures]) for (const field of ['start', 'end'] as const) {
    const at = position(item[field], old), x = at.x * n / old, y = at.y * n / old;
    if (!Number.isInteger(x) || !Number.isInteger(y)) throw new Error(`列${columnName(Math.max(0, item[field].X))}、行${Math.max(0, item[field].Y) + 1}に再配置不可のアセットがあります。`);
    item[field] = point(x, y, n);
  }
  for (const connection of next.connections ?? []) connection.previousFloors = resample(connection.previousFloors, old, n) as typeof connection.previousFloors;
  for (const label of next.labels ?? []) { const cells: Partial<Record<CellKey, string>> = {}; for (const at of label.cells) cells[at] = 'label'; label.cells = Object.keys(resampleEnvironment(cells, old, n)) as CellKey[]; label.label = convertPoint(label.label, old, n, false); }
  if (plan.upperFloors) { next.upperFloors = []; for (const floor of plan.upperFloors) next.upperFloors.push(changePlanDivision(floor, n)); }
  if (plan.basement) next.basement = changePlanDivision(plan.basement, n);
  for(const building of next.buildings??[]){const ratio=n/old;building.anchor={x:building.anchor.x*ratio,y:building.anchor.y*ratio};building.label={x:building.label.x*ratio,y:building.label.y*ratio};building.needsReview=true;
    for(const part of Object.values(building.selection.levels))for(const kind of ['floors','site'] as const){const source:Partial<Record<CellKey,string>>={};for(const at of part[kind])source[at]='registered';part[kind]=Object.keys(resampleEnvironment(source,old,n)) as CellKey[];}
  }
  next.division = n; refreshPlanEntrances(next); return next;
}
/** 行列変更に合わせてセル・壁・接続位置を移す。@param plan 間取り @param axis 軸 @param threshold 移動開始m @param delta 移動量m @returns なし */
function shiftPlan(plan: Floorplan, axis: 'x' | 'y', threshold: number, delta: number): void {
  for(const building of plan.buildings??[]){for(const at of [building.anchor,building.label])if(at[axis]>=threshold*plan.division)at[axis]+=delta*plan.division;
    for(const part of Object.values(building.selection.levels))for(const kind of ['floors','site'] as const){const values:CellKey[]=[];for(const value of part[kind]){const at=cell(value);if(at[axis]>=threshold*plan.division)at[axis]+=delta*plan.division;values.push(key(at.x,at.y));}part[kind]=values;}
  }
  for (const floor of plan.upperFloors ?? []) shiftPlan(floor, axis, threshold, delta);
  for (const label of plan.labels ?? []) { const cells: CellKey[] = []; for (const value of label.cells) { const at = cell(value); if (at[axis] >= threshold * plan.division) at[axis] += delta * plan.division; cells.push(key(at.x, at.y)); } label.cells = cells; const at = position(label.label, plan.division); if (at[axis] >= threshold * plan.division) at[axis] += delta * plan.division; label.label = point(at.x, at.y, plan.division); }
  if (plan.basement) shiftPlan(plan.basement, axis, threshold, delta);
  for (const connection of plan.connections ?? []) {
    if (connection.origin[axis] >= threshold) connection.origin[axis] += delta;
    const saved: typeof connection.previousFloors = {};
    for (const [value, floor] of Object.entries(connection.previousFloors)) { const at = cell(value as CellKey); if (at[axis] >= threshold * plan.division) at[axis] += delta * plan.division; saved[key(at.x, at.y)] = floor; }
    connection.previousFloors = saved;
  }
  const site: CellKey[] = [], floors: Floorplan['floors'] = {};
  for (const value of plan.site) { const at = cell(value); if (at[axis] >= threshold * plan.division) at[axis] += delta * plan.division; site.push(key(at.x, at.y)); }
  for (const [value, state] of Object.entries(plan.floors)) { const at = cell(value as CellKey); if (at[axis] >= threshold * plan.division) at[axis] += delta * plan.division; floors[key(at.x, at.y)] = state; }
  const walkable: CellKey[] = []; for (const value of plan.walkable) { const at = cell(value); if (at[axis] >= threshold * plan.division) at[axis] += delta * plan.division; walkable.push(key(at.x, at.y)); }
  plan.walkable = walkable; plan.site = site; plan.floors = floors;
  const paint: Floorplan['paint'] = {}, tracks: Floorplan['tracks'] = {};
  for (const [value, state] of Object.entries(plan.paint)) { const at = cell(value as CellKey); if (at[axis] >= threshold * plan.division) at[axis] += delta * plan.division; paint[key(at.x, at.y)] = state; }
  for (const [value, state] of Object.entries(plan.tracks)) { const at = cell(value as CellKey); if (at[axis] >= threshold * plan.division) at[axis] += delta * plan.division; tracks[key(at.x, at.y)] = state; }
  const stairs: NonNullable<Floorplan['stairs']> = {};
  for (const [value, state] of Object.entries(plan.stairs ?? {})) { const at = cell(value as CellKey); if (at[axis] >= threshold * plan.division) at[axis] += delta * plan.division; stairs[key(at.x, at.y)] = state; }
  plan.paint = paint; plan.tracks = tracks; if (plan.stairs) plan.stairs = stairs;
  for (const station of plan.stations) for (const field of ['origin', 'label'] as const) { const at = position(station[field], plan.division); if (at[axis] >= threshold * plan.division) at[axis] += delta * plan.division; station[field] = point(at.x, at.y, plan.division); }
  for (const item of plan.objects) { const at = position(item.origin, plan.division); if (at[axis] >= threshold * plan.division) at[axis] += delta * plan.division; item.origin = point(at.x, at.y, plan.division); }
  for (const pillar of plan.pillars ?? []) { const at = position(pillar.origin, plan.division); if (at[axis] >= threshold * plan.division) at[axis] += delta * plan.division; pillar.origin = point(at.x, at.y, plan.division); }
  for (const room of plan.rooms) { const shifted: CellKey[] = []; for (const value of room.cells) { const at = cell(value); if (at[axis] >= threshold * plan.division) at[axis] += delta * plan.division; shifted.push(key(at.x, at.y)); } room.cells = shifted; if (room.label) { const at = position(room.label, plan.division); if (at[axis] >= threshold * plan.division) at[axis] += delta * plan.division; room.label = point(at.x, at.y, plan.division); } }
  for (const wall of plan.walls) for (const field of ['start', 'end'] as const) { const at = position(wall[field], plan.division); if (at[axis] >= threshold * plan.division) at[axis] += delta * plan.division; wall[field] = point(at.x, at.y, plan.division); }
  for (const entrance of plan.entrances) if (entrance[axis] !== null && entrance[axis]! >= threshold) entrance[axis]! += delta;
}
/** 間取りの端に空白行列を足す。@param plan 間取り @param edge 端 @param count 数 @returns なし */
export function addPlanEdge(plan: Floorplan, edge: Edge, count: number): void {
  const field = edge === 'left' || edge === 'right' ? 'cols' : 'rows';
  if (!Number.isInteger(count) || count < 1 || plan[field] + count > PLAN_MAX_SIZE) throw new Error(`行・列の上限は${PLAN_MAX_SIZE}です。`);
  if (edge === 'left' || edge === 'top') shiftPlan(plan, edge === 'left' ? 'x' : 'y', 0, count);
  for (const floor of allFloors(plan)) floor[field] += count;
}
/** 何も属していない行列を削除する。@param plan 間取り @param axis 軸 @param index 基準番号 @returns なし */
export function deletePlanLine(plan: Floorplan, axis: 'x' | 'y', index: number): void {
  const field = axis === 'x' ? 'cols' : 'rows', n = plan.division;
  if (index < 0 || index >= plan[field] || plan[field] <= PLAN_MIN_SIZE) throw new Error(`列数・行数は${PLAN_MIN_SIZE}未満にできません。`);
  for (const current of allFloors(plan)) {
    const plan = current;
    for (const value of [...plan.site, ...plan.walkable, ...Object.keys(plan.floors)] as CellKey[]) if (Math.floor(cell(value)[axis] / n) === index) throw new Error('敷地・床があるため削除できません。');
    const environment = [...Object.keys(plan.paint), ...Object.keys(plan.tracks)] as CellKey[]; for (const station of plan.stations) environment.push(...facilityCells(station, n));
    for (const item of plan.objects) environment.push(...objectCells(item, n));
    for (const value of environment) if (Math.floor(cell(value)[axis] / n) === index) throw new Error('地形・軌道・駅があるため削除できません。');
    for (const room of plan.rooms) for (const value of room.cells) if (Math.floor(cell(value)[axis] / n) === index) throw new Error('部屋範囲があるため削除できません。');
    for (const wall of plan.walls) {
      const a = position(wall.start, n)[axis] / n, b = position(wall.end, n)[axis] / n;
      if (Math.min(a, b) <= index + 1 && Math.max(a, b) >= index) throw new Error('壁・塀があるため削除できません。境界上の壁も隣接する行・列に属します。');
    }
    for (const entrance of plan.entrances) if (entrance[axis] !== null && entrance[axis]! >= index && entrance[axis]! <= index + 1) throw new Error('出入り口があるため削除できません。');
    for (const label of plan.labels ?? []) { for (const value of label.cells) if (Math.floor(cell(value)[axis] / n) === index) throw new Error('名称範囲があるため削除できません。'); if (Math.floor(position(label.label, n)[axis] / n) === index) throw new Error('名称の表示位置があるため削除できません。'); }
  }
  shiftPlan(plan, axis, index + 1, -1); for (const floor of allFloors(plan)) floor[field]--;
}
/** 空白の連続行列を原子的に削除する。どの階にも内容がない場合だけ適用する。@param plan 1階の間取り @param axis 軸 @param start 開始基準番号 @param end 終了基準番号 @returns なし。 */
export function deletePlanLines(plan: Floorplan, axis: 'x' | 'y', start: number, end: number): void {
  const field = axis === 'x' ? 'cols' : 'rows';
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end >= plan[field]) throw new Error('削除対象がありません。');
  if (plan[field] - (end - start + 1) < PLAN_MIN_SIZE) throw new Error(`列数・行数は${PLAN_MIN_SIZE}未満にできません。`);
  const next = structuredClone(plan);
  for (let index = end; index >= start; index--) deletePlanLine(next, axis, index);
  Object.assign(plan, next);
}
/** 壁への最近点と距離を求める。@param wall 壁 @param at 位置 @param n 分割数 @returns 最近点、始点からの距離、距離の二乗 */
export function projectWall(wall: PlanWall, at: Cell, n: number): { at: Cell; offset: number; distance: number } {
  const a = position(wall.start, n), b = position(wall.end, n), length = wallLength(wall, n), dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y);
  const offset = Math.max(0, Math.min(length, (at.x - a.x) * dx + (at.y - a.y) * dy)), p = { x: a.x + dx * offset, y: a.y + dy * offset };
  return { at: p, offset, distance: (at.x - p.x) ** 2 + (at.y - p.y) ** 2 };
}

/** 接続する道路を敷地外の1m幅の地形として初期描画する。@param plan 初期間取り @param connection 初回のみの道路接続位置 @returns なし */
function paintInitialRoad(plan: Floorplan, connection: { x: number; y: number; side: Edge; road: 'road' | 'street' | null }): void {
  if (!connection.road || !plan.site.length) return;
  const n = plan.division, b = bounds(plan.site), site = new Set(plan.site), horizontal = connection.side === 'top' || connection.side === 'bottom';
  const edge = Math.floor((horizontal ? connection.y : connection.x) * n), start = edge - (connection.side === 'top' || connection.side === 'left' ? n : 0);
  for (let tangent = horizontal ? b.x : b.y; tangent < (horizontal ? b.x + b.width : b.y + b.height); tangent++) for (let offset = start; offset < start + n; offset++) {
    const x = horizontal ? tangent : offset, y = horizontal ? offset : tangent, value = key(x, y);
    if (x < 0 || y < 0 || x >= plan.cols * n || y >= plan.rows * n) throw new Error('接続道路が描画領域に収まりません。引き継がない設定で作成してください。');
    if (!site.has(value)) plan.paint[value] = connection.road;
  }
}
