import { hasTrackCell } from '../track/geometry.ts';
import { fixturesBlockCells } from './fixture-collision.ts';
import { legacyConnectionCells } from './connection-compat.ts';
import { layoutCells, layoutLevelCells, canInstallLayout, installLayout, removeLayout, validateLayouts, validLayout, attachedLadder } from './connection-layout.ts';
import { pillarCells, validatePillars } from './pillars.ts';
import { objectCells, validateObjects } from '../placed-assets/objects.ts';
import { supportsWalkable } from './walkability.ts';
import { MAX_FLOOR, floorAt, floorNumber, connectionLevels, allFloors, emptyFloor, floorConnections as floorConnectionsForMove } from './floors.ts';
import type { Cell, CellKey, Edge } from '../../models/map.ts';
import { cell, key, position } from '../../utils/grid.ts';
import type { Floorplan, LevelConnection } from './model.ts';
import { lineInsideSite } from './site.ts';

/** 選択した矢印の平面方向を返す。階層間の下りとは別に扱う。@param direction 矢印 @returns 単位ベクトル */
export function connectionVector(direction: Edge): Cell {
  return { x: direction === 'left' ? -1 : direction === 'right' ? 1 : 0, y: direction === 'top' ? -1 : direction === 'bottom' ? 1 : 0 };
}
/** 接続が占有する基準セルを分割セルへ展開する。@param connection 接続 @param division 分割数 @returns 占有セル */
export function connectionCells(connection: LevelConnection, division: number): CellKey[] {
  if (connection.layoutVersion === 2) return layoutCells(connection, division);
  return legacyConnectionCells(connection,division);
}
/** 地下階段の占有範囲とその先の出口1m空間を返す。梯子は同座標1mだけ掘る。@param connection 接続 @param division 分割数 @returns 初期掘削セル */
export function initialExcavation(connection: LevelConnection, division: number): CellKey[] {
  if (connection.layoutVersion === 2) return layoutCells(connection, division, connection.target === 0);
  const occupied = connectionCells(connection, division);
  if (connection.kind === 'ladder') return occupied;
  const d = connectionVector(connection.direction), count = connection.stairKind === 'standard' ? 3 : 2;
  const exit = { ...connection, kind: 'ladder' as const, origin: { x: connection.origin.x + d.x * count, y: connection.origin.y + d.y * count } };
  return [...occupied, ...connectionCells(exit, division)];
}
/** 地下側で接続先として予約される出口セルを返す。@param connection 接続 @param division 分割数 @returns 出口セル */
export function basementExitCells(connection: LevelConnection, division: number): CellKey[] {
  if (connection.target !== 0) return [];
  if (connection.layoutVersion === 2) return layoutLevelCells(connection, 0, division);
  if (connection.kind === 'ladder') return connectionCells(connection, division);
  const body = new Set(connectionCells(connection, division));
  return initialExcavation(connection, division).filter(/** 階段本体を除く。@param at セル @returns 出口か */ at => !body.has(at));
}
/** 地下出口の内部を壁や設置物が塞がないか調べる。外周の壁と床材は許可する。@param root 1階 @param only 指定接続のみ検証する場合のID @returns なし */
export function validateBasementExits(root: Floorplan, only?: ReadonlySet<string>): void {
  const plan = root.basement; if (!plan) return;
  for (const connection of root.connections ?? []) {
    if (only && !only.has(connection.id)) continue;
    const cells = basementExitCells(connection, root.division); if (!cells.length) continue;
    const reserved = new Set(cells);
    if (wallsCrossCells(plan, reserved)) throw new Error('地下の階段・梯子の出口内には壁を置けません。');
    for (const item of plan.objects) for (const at of objectCells(item, plan.division)) if (reserved.has(at)) throw new Error('地下の階段・梯子の出口には設置物を置けません。');
    for (const pillar of plan.pillars ?? []) for (const at of pillarCells(pillar, plan.division)) if (reserved.has(at)) throw new Error('地下の階段・梯子の出口には柱を置けません。');
  }
}
/** 線が占有範囲の内部を横切るかを調べる。境界の取り付け壁は許可する。@param plan 間取り @param occupied 占有セル @returns 衝突するか */
export function wallsCrossCells(plan: Floorplan, occupied: Set<CellKey>): boolean {
  for (const wall of plan.walls) {
    const a = position(wall.start, plan.division), b = position(wall.end, plan.division);
    if (a.y === b.y) { for (let x = Math.min(a.x, b.x); x < Math.max(a.x, b.x); x++) if (occupied.has(key(x, a.y)) && occupied.has(key(x, a.y - 1))) return true; }
    else { for (let y = Math.min(a.y, b.y); y < Math.max(a.y, b.y); y++) if (occupied.has(key(a.x, y)) && occupied.has(key(a.x - 1, y))) return true; }
  }
  return false;
}
/** 配置候補の敷地・建築・出口・重複を検証する。@param root 1階 @param connection 候補 @param moving 移動時の床材許容 @returns 配置可能か */
export function canPlaceConnection(root: Floorplan, connection: LevelConnection, moving = false): boolean {
  if (connection.layoutVersion === 2) return canInstallLayout(root, connection);
  const [from, to] = connectionLevels(connection);
  if (root.level !== '1階' || !Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from > MAX_FLOOR || to > MAX_FLOOR || Math.abs(from - to) !== 1 || !validConnectionGeometry(connection, root.division)) return false;
  const source = floorAt(root, from); if (!source) return false;
  const cells = connectionCells(connection, root.division), landing = to === 0 || from === 0 ? initialExcavation(connection, root.division) : cells, site = new Set(root.site), occupied = new Set(cells);
  for (const at of landing) if (!site.has(at)) return false;
  let built = false;
  for (const at of cells) if (source.floors[at] && source.floors[at] !== 'hole') built = true;
  if (!built && !moving) return false;
  for (const level of [from, to]) {
    const plan = floorAt(root, level); if (!plan) continue;
    const blocked = new Set(level === 0 ? landing : cells), ownSite = new Set(plan.site);
    if (wallsCrossCells(plan, blocked) || stationConflict(plan, blocked) || fixturesBlockCells(plan, blocked, connection.kind==='stairs')) return false;
    for (const at of cells) {
      if (!ownSite.has(at) && level !== 0 || plan.floors[at] === 'hole' || plan.paint[at] || (plan.tracks[at] || hasTrackCell(plan, at))) return false;
      // 地下配置は床のある出口を避ける。移動では床材を許容する。
      if (level === 0 && !moving && plan.floors[at]) return false;
      for (const room of plan.rooms) if (room.cells.includes(at)) return false;
    }
    for (const old of root.connections ?? []) if (connectionLevels(old).includes(level)) for (const at of connectionCells(old, root.division)) if (blocked.has(at)) return false;
  }
  return true;
}
/** 駅・設置物と接続の重なりを検証する。@param plan 間取り @param occupied 占有セル @returns 重なるか */
function stationConflict(plan: Floorplan, occupied: Set<CellKey>): boolean {
  for (const item of plan.objects) for (const at of objectCells(item, plan.division)) if (occupied.has(at)) return true;
  for (const station of plan.stations) { const origin = position(station.origin, plan.division); for (const value of station.cells) { const at = cell(value); if (occupied.has(key(at.x + origin.x, at.y + origin.y))) return true; } }
  return false;
}
/** 接続を確定し、地下を初回作成して床材を退避する。@param root 1階 @param connection 候補 @param moving 移動として検証するか @returns なし @throws 配置不能 */
export function installConnection(root: Floorplan, connection: LevelConnection, moving = false): void {
  if (connection.layoutVersion === 2) { installLayout(root, connection); return; }
  if (!canPlaceConnection(root, connection, moving)) throw new Error('設置できません');
  const [from, to] = connectionLevels(connection);
  if (!floorAt(root, to)) { const plan = emptyFloor(root, to); if (to === 0) root.basement = plan; else { root.upperFloors ??= []; root.upperFloors.push(plan); } }
  const saved = structuredClone(connection); saved.previousFloors = {};
  const higher = floorAt(root, Math.max(from, to))!;
  for (const at of connectionCells(saved, root.division)) { const floor = higher.floors[at]; if (floor && floor !== 'hole') saved.previousFloors[at] = floor; higher.floors[at] = 'hole'; }
  higher.walkable = higher.walkable.filter(
    /** 上層の穴になった通行指定だけを解除する。@param at セル @returns 下地があるか */
    (at) => supportsWalkable(higher, at));
  root.connections ??= []; root.connections.push(saved);
  if (from === 0 || to === 0) { const dug = new Set(root.basement!.site); for (const at of initialExcavation(saved, root.division)) dug.add(at); root.basement!.site = [...dug]; }
}
/** 接続を撤去し上側の穴の元床材を復元する。階の削除確認は呼び出し元で行う。@param root 1階 @param id 接続ID @returns なし */
export function removeConnection(root: Floorplan, id: string): void {
  const remaining: LevelConnection[] = [];
  for (const connection of root.connections ?? []) {
    if (connection.id !== id) { remaining.push(connection); continue; }
    if (connection.layoutVersion === 2) { removeLayout(root, connection); continue; }
    const [from, to] = connectionLevels(connection), higher = floorAt(root, Math.max(from, to));
    if (higher) for (const at of connectionCells(connection, root.division)) { delete higher.floors[at]; const floor = connection.previousFloors[at]; if (floor) higher.floors[at] = floor; }
  }
  root.connections = remaining;
}
/** 指定した上層だけを削除する。上に階が残る場合は拒否する。@param root 1階 @param level 削除階 @returns なし @throws 上層が残る */
export function deleteUpperFloor(root: Floorplan, level: number): void {
  if (level <= 1 || !floorAt(root, level)) throw new Error('削除する上層がありません。');
  for (const plan of root.upperFloors ?? []) if (floorNumber(plan) > level) throw new Error('先に上の階を削除してください。');
  for (const connection of [...root.connections ?? []]) if (connectionLevels(connection).includes(level)) removeConnection(root, connection.id);
  const remaining: Floorplan[] = []; for (const plan of root.upperFloors ?? []) if (floorNumber(plan) !== level) remaining.push(plan);
  root.upperFloors = remaining;
}
/** 全階の寸法・穴・接続・建築制約を検証する。@param root 1階 @returns なし @throws 不整合 */
export function validateLevels(root: Floorplan): void {
  const ids = new Set<string>(), numbers = new Set<number>(), site = new Set(root.site), occupied = new Map<number, Set<CellKey>>(), holes = new Map<number, Set<CellKey>>();
  for (const plan of allFloors(root)) {
    validateObjects(plan); validatePillars(plan);
    const level = floorNumber(plan); if (!Number.isInteger(level) || level < 0 || level > MAX_FLOOR || numbers.has(level) || plan.cols !== root.cols || plan.rows !== root.rows || plan.division !== root.division || plan !== root && (plan.basement || plan.upperFloors || plan.connections?.length)) throw new Error('階層・寸法が不正です。');
    for (const at of plan.walkable) if (!supportsWalkable(plan, at)) throw new Error('上層の通行可能域には床材が必要です。');
    numbers.add(level); occupied.set(level, new Set()); holes.set(level, new Set());
    if (level !== 1) {
      for (const at of plan.site) if (!site.has(at)) throw new Error('地下または上層が1階の敷地外です。');
      if (Object.keys(plan.paint).length || (Object.keys(plan.tracks).length || plan.trackLines?.length) || plan.stations.length || plan.entrances.length) throw new Error('地下・上層では地形・軌道・駅・出入り口を使用できません。');
      const ownSite = new Set(plan.site);
      for (const wall of plan.walls) if (wall.kind !== 'wall' || !lineInsideSite(wall, plan.division, ownSite)) throw new Error('地下・上層の壁が敷地外です。');
      for (const fixture of plan.fixtures) if (level === 0 && fixture.kind !== 'door') throw new Error('地下・上層の建具が不正です。');
      for (const at of [...Object.keys(plan.floors), ...plan.walkable]) if (!ownSite.has(at as CellKey)) throw new Error('地下・上層の床・通行域が敷地外です。');
      for (const room of plan.rooms) for (const at of room.cells) if (!ownSite.has(at)) throw new Error('地下・上層の部屋が敷地外です。');
    }
  }
  for (const connection of root.connections ?? []) {
    const [from, to] = connectionLevels(connection);
    if (connection.layoutVersion === 2) { if (ids.has(connection.id)) throw new Error('階層接続IDが重複しています。'); ids.add(connection.id); const high=Math.max(from,to); for(const at of layoutCells(connection,root.division)) holes.get(high)?.add(at); continue; }
    if (!validConnectionGeometry(connection, root.division) || !numbers.has(from) || !numbers.has(to) || Math.abs(from - to) !== 1 || ids.has(connection.id)) throw new Error('階層接続が不正です。'); ids.add(connection.id);
    const cells = connectionCells(connection, root.division), higher = Math.max(from, to);
    for (const level of [from, to]) {
      const plan = floorAt(root, level)!, taken = occupied.get(level)!;
      for (const at of cells) { if (taken.has(at) || !plan.site.includes(at)) throw new Error(level === 0 ? '地下出口が不正です。' : '階層接続の占有範囲が不正です。'); taken.add(at); if (level === higher) { if (plan.floors[at] !== 'hole') throw new Error('階層接続の穴が不正です。'); holes.get(level)!.add(at); } }
    }
    if (from === 0 || to === 0) for (const at of initialExcavation(connection, root.division)) if (!root.basement!.site.includes(at)) throw new Error('地下出口が不正です。');
    for (const at of Object.keys(connection.previousFloors) as CellKey[]) if (!cells.includes(at)) throw new Error('退避した床材が範囲外です。');
  }
  validateLayouts(root);
  validateBasementExits(root);
  for (const plan of allFloors(root)) {
    const level = floorNumber(plan), taken = occupied.get(level)!;
    for (const [at, state] of Object.entries(plan.floors)) if (state === 'hole' && !holes.get(level)!.has(at as CellKey)) throw new Error('接続のない穴があります。');
    if (wallsCrossCells(plan, taken) || stationConflict(plan, taken)) throw new Error('階層接続と建築が重なっています。');
    for (const at of taken) { if (plan.paint[at] || (plan.tracks[at] || hasTrackCell(plan, at))) throw new Error('階層接続と要素が重なっています。'); for (const room of plan.rooms) if (room.cells.includes(at)) throw new Error('階層接続と部屋が重なっています。'); }
  }
}

/** 幅と原点が現在の刻みに一致するか確認する。@param connection 接続 @param division 分割数 @returns 有効か */
function validConnectionGeometry(connection: LevelConnection, division: number): boolean {
  if (connection.layoutVersion === 2) return validLayout(connection, division);
  const width = connection.width, snap = width === 0.5 ? 2 : 1;
  return (width === 1 || width === 0.5 && division !== 1) && Number.isFinite(connection.origin.x) && Number.isFinite(connection.origin.y) && Number.isInteger(connection.origin.x * snap) && Number.isInteger(connection.origin.y * snap);
}

/** 接続を両階で移動し、元の穴の床を戻す。失敗時は元文書を変更しない。@param root 1階 @param id 接続ID @param origin 移動先の原点（m） @returns 移動後の1階 @throws 遮蔽物または敷地外 */
export function moveConnection(root: Floorplan, id: string, origin: Cell): Floorplan {
  const next = structuredClone(root); let connection: LevelConnection | undefined; let index = 0;
  for (const item of next.connections ?? []) { if (item.id === id) { connection = structuredClone(item); break; } index++; }
  if (!connection) throw new Error('移動する階段・梯子が見つかりません。');
  removeConnection(next, id); connection.origin = { ...origin };
  if (connection.layoutVersion === 2) { installLayout(next,connection); const installed=next.connections!.pop()!;next.connections!.splice(index,0,installed);validateLevels(next);return next; }
  const levels = connectionLevels(connection);
  for (const level of levels) { const plan = floorAt(next, level); if (!plan) continue; const blocked = new Set(level === 0 ? initialExcavation(connection, next.division) : connectionCells(connection, next.division)); if (fixturesBlockCells(plan, blocked, connection.kind==='stairs')) throw new Error('接続先に戸・窓があるため、移動を取り消しました。'); for (const other of floorConnectionsForMove(next, level)) for (const at of connectionCells(other, next.division)) if (blocked.has(at)) throw new Error('接続先に別の階段・梯子があるため、移動を取り消しました。'); }
  if (!canPlaceConnection(next, connection, true)) throw new Error('移動先または接続先に遮蔽物があるか、敷地外のため、移動を取り消しました。');
  installConnection(next, connection, true); const installed = next.connections!.pop()!; next.connections!.splice(index, 0, installed);
  validateLevels(next); return next;
}
