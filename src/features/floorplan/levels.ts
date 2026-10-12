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
  const d = connectionVector(connection.direction), count = connection.kind === 'ladder' ? 1 : connection.stairKind === 'standard' ? 3 : 2, result: CellKey[] = [];
  const width = (connection.width ?? 1) * division, nx = d.x ? division : width, ny = d.y ? division : width;
  for (let i = 0; i < count; i++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) result.push(key((connection.origin.x + d.x * i) * division + x, (connection.origin.y + d.y * i) * division + y));
  return result;
}
/** 地下階段の占有範囲とその先の出口1m空間を返す。梯子は同座標1mだけ掘る。@param connection 接続 @param division 分割数 @returns 初期掘削セル */
export function initialExcavation(connection: LevelConnection, division: number): CellKey[] {
  const occupied = connectionCells(connection, division);
  if (connection.kind === 'ladder') return occupied;
  const d = connectionVector(connection.direction), count = connection.stairKind === 'standard' ? 3 : 2;
  const exit = { ...connection, kind: 'ladder' as const, origin: { x: connection.origin.x + d.x * count, y: connection.origin.y + d.y * count } };
  return [...occupied, ...connectionCells(exit, division)];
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
  if (root.level !== '1階' || !validConnectionGeometry(connection, root.division)) return false;
  const cells = connectionCells(connection, root.division), dug = initialExcavation(connection, root.division), site = new Set(root.site), occupied = new Set(cells);
  let built = false;
  for (const at of [...cells, ...dug]) if (!site.has(at)) return false;
  for (const at of cells) {
    if (root.floors[at] && root.floors[at] !== 'hole') built = true;
    if (root.floors[at] === 'hole' || root.paint[at] || root.tracks[at] || root.stairs[at] || root.walkable.includes(at)) return false;
    for (const room of root.rooms) if (room.cells.includes(at)) return false;
  }
  if (!built && !moving || root.stations.length && stationConflict(root, occupied) || wallsCrossCells(root, occupied)) return false;
  for (const old of root.connections ?? []) {
    for (const at of connectionCells(old, root.division)) if (occupied.has(at)) return false;
  }
  if (root.basement) {
    if (wallsCrossCells(root.basement, new Set(dug))) return false;
    for (const at of connectionCells(connection, root.division)) {
      if (!moving && root.basement.floors[at] || root.basement.walkable.includes(at)) return false;
      for (const room of root.basement.rooms) if (room.cells.includes(at)) return false;
    }
  }
  return true;
}
/** 駅と接続の重なりを検証する。@param plan 間取り @param occupied 占有セル @returns 重なるか */
function stationConflict(plan: Floorplan, occupied: Set<CellKey>): boolean {
  for (const station of plan.stations) { const origin = position(station.origin, plan.division); for (const value of station.cells) { const at = cell(value); if (occupied.has(key(at.x + origin.x, at.y + origin.y))) return true; } }
  return false;
}
/** 接続を確定し、地下を初回作成して床材を退避する。@param root 1階 @param connection 候補 @returns なし @throws 配置不能 */
export function installConnection(root: Floorplan, connection: LevelConnection): void {
  if (!canPlaceConnection(root, connection)) throw new Error('設置できません');
  if (!root.basement) root.basement = { id: crypto.randomUUID(), level: '地下1階', cellMeters: 1, cols: root.cols, rows: root.rows, division: root.division, inherited: false, site: [], walkable: [], paint: {}, stairs: {}, tracks: {}, stations: [], floors: {}, rooms: [], walls: [], fixtures: [], entrances: [] };
  const saved = structuredClone(connection); saved.previousFloors = {};
  // 将来の上階接続ではこの地下行き分岐を適用せず、床材を保持する。
  if (saved.target === 'basement') for (const at of connectionCells(saved, root.division)) {
    const floor = root.floors[at]; if (floor && floor !== 'hole') saved.previousFloors[at] = floor;
    root.floors[at] = 'hole';
  }
  root.connections ??= []; root.connections.push(saved);
  const dug = new Set(root.basement.site); for (const at of initialExcavation(saved, root.division)) dug.add(at); root.basement.site = [...dug];
}
/** 接続を撤去し、セル別の元床材を復元する。地下は最後の接続撤去の確認が終わるまで保持する。@param root 1階 @param id 接続ID @returns なし */
export function removeConnection(root: Floorplan, id: string): void {
  const remaining: LevelConnection[] = [];
  for (const connection of root.connections ?? []) {
    if (connection.id !== id) { remaining.push(connection); continue; }
    if (connection.target === 'basement') for (const at of connectionCells(connection, root.division)) { delete root.floors[at]; const floor = connection.previousFloors[at]; if (floor) root.floors[at] = floor; }
  }
  root.connections = remaining;
}
/** 接続・穴・地下の編集制約を検証する。@param root 1階 @returns なし @throws 不整合 */
export function validateLevels(root: Floorplan): void {
  const occupied = new Set<CellKey>(), landings = new Set<CellKey>(), ids = new Set<string>(), site = new Set(root.site);
  for (const connection of root.connections ?? []) {
    if (!validConnectionGeometry(connection, root.division)) throw new Error('接続の幅・設置位置が分割数と一致しません。');
    if (!root.basement || ids.has(connection.id)) throw new Error('階層接続が不正です。'); ids.add(connection.id);
    const cells = connectionCells(connection, root.division), landing = connectionCells(connection, root.division);
    for (const at of cells) { if (occupied.has(at) || !site.has(at) || root.floors[at] !== 'hole') throw new Error('階層接続の占有範囲が不正です。'); occupied.add(at); }
    for (const at of initialExcavation(connection, root.division)) if (!root.basement.site.includes(at)) throw new Error('地下出口が不正です。');
    for (const at of landing) { if (landings.has(at) || !root.basement.site.includes(at)) throw new Error('地下出口が不正です。'); landings.add(at); }
    for (const at of Object.keys(connection.previousFloors) as CellKey[]) if (!cells.includes(at)) throw new Error('退避した床材が範囲外です。');
  }
  for (const [at, state] of Object.entries(root.floors)) if (state === 'hole' && !occupied.has(at as CellKey)) throw new Error('接続のない穴があります。');
  if (wallsCrossCells(root, occupied) || stationConflict(root, occupied)) throw new Error('階層接続と建築が重なっています。');
  for (const at of occupied) {
    if (root.paint[at] || root.tracks[at] || root.stairs[at] || root.walkable.includes(at)) throw new Error('階層接続と要素が重なっています。');
    for (const room of root.rooms) if (room.cells.includes(at)) throw new Error('階層接続と部屋が重なっています。');
  }
  const basement = root.basement; if (!basement) return;
  if (basement.level !== '地下1階' || basement.basement || basement.connections?.length || basement.cols !== root.cols || basement.rows !== root.rows || basement.division !== root.division) throw new Error('地下の階層・寸法が不正です。');
  const dug = new Set(basement.site);
  for (const at of dug) if (!site.has(at)) throw new Error('地下が1階の敷地外です。');
  if (Object.keys(basement.paint).length || Object.keys(basement.tracks).length || Object.keys(basement.stairs).length || basement.stations.length || basement.entrances.length) throw new Error('地下では地形・軌道・駅・出入り口を使用できません。');
  for (const wall of basement.walls) if (wall.kind !== 'wall' || !lineInsideSite(wall, basement.division, dug)) throw new Error('地下の壁が掘削範囲外です。');
  for (const fixture of basement.fixtures) if (fixture.kind !== 'door') throw new Error('地下では戸だけを使用できます。');
  for (const [at, state] of Object.entries(basement.floors)) if (state === 'hole' || !dug.has(at as CellKey)) throw new Error('地下の床が掘削範囲外または出口と重複しています。');
  for (const at of basement.walkable) if (!dug.has(at) || landings.has(at)) throw new Error('地下の通行可能域が不正です。');
  for (const room of basement.rooms) for (const at of room.cells) if (!dug.has(at) || landings.has(at)) throw new Error('地下の部屋範囲が不正です。');
  if (wallsCrossCells(basement, landings)) throw new Error('地下出口と壁が重なっています。');
}

/** 幅と原点が現在の刻みに一致するか確認する。@param connection 接続 @param division 分割数 @returns 有効か */
function validConnectionGeometry(connection: LevelConnection, division: number): boolean {
  const width = connection.width ?? 1, snap = width === 0.5 ? 2 : 1;
  return (width === 1 || width === 0.5 && division !== 1) && Number.isFinite(connection.origin.x) && Number.isFinite(connection.origin.y) && Number.isInteger(connection.origin.x * snap) && Number.isInteger(connection.origin.y * snap);
}

/** 接続を両階で移動し、元の穴の床を戻す。失敗時は元文書を変更しない。@param root 1階 @param id 接続ID @param origin 移動先の原点（m） @returns 移動後の1階 @throws 遮蔽物または敷地外 */
export function moveConnection(root: Floorplan, id: string, origin: Cell): Floorplan {
  const next = structuredClone(root); let connection: LevelConnection | undefined;
  for (const item of next.connections ?? []) if (item.id === id) connection = structuredClone(item);
  if (!connection) throw new Error('移動する階段・梯子が見つかりません。');
  removeConnection(next, id); connection.origin = { ...origin };
  const dug = new Set(initialExcavation(connection, next.division));
  if (next.basement && fixturesTouchCells(next.basement, dug)) throw new Error('接続先に戸があるため、移動を取り消しました。');
  for (const other of next.connections ?? []) for (const at of connectionCells(other, next.division)) if (dug.has(at)) throw new Error('接続先に別の階段・梯子があるため、移動を取り消しました。');
  if (!canPlaceConnection(next, connection, true)) throw new Error('移動先または接続先に遮蔽物があるか、敷地外のため、移動を取り消しました。');
  connection.previousFloors = {};
  for (const at of connectionCells(connection, next.division)) { const floor = next.floors[at]; if (floor && floor !== 'hole') connection.previousFloors[at] = floor; next.floors[at] = 'hole'; }
  const index = root.connections!.findIndex(matchesConnection);
  /** 元の接続順序を保つ。@param item 接続 @returns 対象か */
  function matchesConnection(item: LevelConnection): boolean { return item.id === id; }
  next.connections!.splice(index, 0, connection);
  const site = new Set(next.basement!.site); for (const at of dug) site.add(at); next.basement!.site = [...site];
  validateLevels(next); return next;
}

/** 戸などの建具が移動先の内部や境界に触れるか調べる。@param plan 間取り @param occupied 移動先セル @returns 遮蔽物があるか */
function fixturesTouchCells(plan: Floorplan, occupied: Set<CellKey>): boolean {
  for (const fixture of plan.fixtures) {
    let parent: import('./model.ts').PlanWall | undefined; for (const wall of plan.walls) if (wall.id === fixture.parentId) parent = wall;
    if (!parent) continue;
    const origin = position(parent.start, plan.division), start = position(fixture.start, plan.division), end = position(fixture.end, plan.division);
    const a = { x: origin.x + start.x, y: origin.y + start.y }, b = { x: origin.x + end.x, y: origin.y + end.y };
    if (a.y === b.y) { for (let x = Math.min(a.x, b.x); x < Math.max(a.x, b.x); x++) if (occupied.has(key(x, a.y)) || occupied.has(key(x, a.y - 1))) return true; }
    else { for (let y = Math.min(a.y, b.y); y < Math.max(a.y, b.y); y++) if (occupied.has(key(a.x, y)) || occupied.has(key(a.x - 1, y))) return true; }
  }
  return false;
}
