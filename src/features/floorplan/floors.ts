import type { Floorplan, LevelConnection } from './model.ts';

/** 編集できる地上階の上限。 */
export const MAX_FLOOR = 5;
/** 表示名を物理階番号へ変換する。地下1階は0。@param plan 間取り @returns 階番号 */
export function floorNumber(plan: Pick<Floorplan, 'level'>): number { return plan.level === '地下1階' ? 0 : Number.parseInt(plan.level, 10); }
/** 指定階の間取りを探す。@param root 1階 @param level 階番号 @returns 該当階 */
export function floorAt(root: Floorplan, level: number): Floorplan | undefined {
  if (level === 1) return root; if (level === 0) return root.basement;
  for (const plan of root.upperFloors ?? []) if (floorNumber(plan) === level) return plan;
  return undefined;
}
/** 接続の両端の階番号を取得する。@param connection 接続 @returns 設置元と接続先 */
export function connectionLevels(connection: LevelConnection): [number, number] { return [connection.sourceLevel, connection.target]; }
/** 指定階に表示する接続を取得する。@param root 1階 @param level 階番号 @returns 接続一覧 */
export function floorConnections(root: Floorplan, level: number): LevelConnection[] {
  const result: LevelConnection[] = []; for (const connection of root.connections ?? []) if (connectionLevels(connection).includes(level)) result.push(connection); return result;
}
/** 全階を列挙する。@param root 1階 @returns 階一覧 */
export function allFloors(root: Floorplan): Floorplan[] { return [root, ...(root.basement ? [root.basement] : []), ...(root.upperFloors ?? [])]; }
/** 内容のない接続先階を作る。@param root 1階 @param level 階番号 @returns 空の階 */
export function emptyFloor(root: Floorplan, level: number): Floorplan {
  return { id: crypto.randomUUID(), level: level === 0 ? '地下1階' : `${level}階`, cellMeters: 1, cols: root.cols, rows: root.rows, division: root.division, inherited: false, site: level === 0 ? [] : [...root.site], walkable: [], paint: {}, tracks: {}, trackLines: [], stations: [], objects: [], floors: {}, rooms: [], walls: [], fixtures: [], entrances: [] };
}
/** 1階から到達できなくなった上層を調べる。@param root 1階 @returns 到達不可の上層番号 */
export function unreachableUpperFloors(root: Floorplan): number[] {
  const reachable = new Set([1]); let changed = true;
  while (changed) { changed = false; for (const connection of root.connections ?? []) { const [a, b] = connectionLevels(connection); if (reachable.has(a) && !reachable.has(b)) { reachable.add(b); changed = true; } if (reachable.has(b) && !reachable.has(a)) { reachable.add(a); changed = true; } } }
  const result: number[] = []; for (const plan of root.upperFloors ?? []) if (!reachable.has(floorNumber(plan))) result.push(floorNumber(plan)); return result;
}
/** 1階の敷地変更を上層へ反映する。構築物がある縮小は拒否する。@param root 1階 @returns なし @throws 敷地外の構築物 */
export function syncUpperSites(root: Floorplan): void {
  const site = new Set(root.site);
  // 8.0の目録を保存できるよう、敷地・上層床を失った旧指定だけを外す。
  for (const floor of allFloors(root)) {
    if (!floor.walkable.length) continue;
    const allowed = floor === root.basement ? new Set(floor.site) : site;
    const upper = floorNumber(floor) > 1;
    floor.walkable = floor.walkable.filter(/** 編集後も8.0で有効なセルを残す。@param at 分割セル @returns 保持するか */
      at => allowed.has(at) && (!upper || Boolean(floor.floors[at]) && floor.floors[at] !== 'hole'));
  }
  for (const plan of root.upperFloors ?? []) {
    for (const at of [...Object.keys(plan.floors), ...plan.rooms.flatMap(roomCells)]) if (!site.has(at as import('../../models/map.ts').CellKey)) throw new Error('上層の床・部屋が残る敷地は縮小できません。');
    let changed = plan.site.length !== root.site.length;
    for (let i = 0; !changed && i < root.site.length; i++) changed = plan.site[i] !== root.site[i];
    if (changed) plan.site = [...root.site];
  }
  /** 部屋セルを取得する。@param room 部屋 @returns セル */
  function roomCells(room: import('./model.ts').PlanRoom): import('../../models/map.ts').CellKey[] { return room.cells; }
}
