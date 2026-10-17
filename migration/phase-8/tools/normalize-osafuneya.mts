import type { Cell, CellKey } from '../../../src/models/map.ts';
import type { Floorplan, PlanWall, PlanFixture } from '../../../src/features/floorplan/model.ts';
import { cell, key, point, position } from '../../../src/utils/grid.ts';

interface Line { wall: PlanWall; horizontal: boolean; fixed: number; low: number; high: number }
interface Fixture { fixture: PlanFixture; horizontal: boolean; fixed: number; low: number; high: number }
const NEIGHBORS = [[-1, 0], [1, 0], [0, -1], [0, 1]];

/** 壁を正方向の区間として読む。@param wall 壁 @param n 分割数 @returns 軸方向と区間 */
function interval(wall: PlanWall, n: number): Line {
  const a = position(wall.start, n), b = position(wall.end, n), horizontal = a.y === b.y;
  return { wall, horizontal, fixed: horizontal ? a.y : a.x, low: Math.min(horizontal ? a.x : a.y, horizontal ? b.x : b.y), high: Math.max(horizontal ? a.x : a.y, horizontal ? b.x : b.y) };
}
/** 数値を昇順にする。@param a 一方 @param b 他方 @returns 比較値 */
function ascending(a: number, b: number): number { return a - b; }
/** 建具を始点順にする。@param a 一方 @param b 他方 @returns 比較値 */
function compareFixtures(a: Fixture, b: Fixture): number { return a.low - b.low || a.high - b.high; }

/** 元の床の連結領域を閉じた部屋へ変換し、共有境界を一本だけ生成する。@param plan 間取り @param sourceCells 元セル @param fixtureRanges 元の建具帯 @param transform 座標変換 @returns 補正件数 */
export function rebuildRoomTopology(plan: Floorplan, sourceCells: { x: number; y: number; fill: number }[], fixtureRanges: { x: number; y: number; width: number; height: number }[], transform: (x: number, y: number) => Cell): { before: number; after: number; sourceInteriorRegions: number; floorFilled: number } {
  const before = plan.walls.length, blocked = new Set<CellKey>(), available = new Set<CellKey>(), sourceOwners = new Map<CellKey, number>();
  for (const range of fixtureRanges) for (let y = range.y; y < range.y + range.height; y++) for (let x = range.x; x < range.x + range.width; x++) blocked.add(key(x, y));
  for (const c of sourceCells) if (c.y >= 5 && c.y <= 97 && [0, 11, 13, 14, 15, 16, 17, 20].includes(c.fill) && !blocked.has(key(c.x, c.y))) available.add(key(c.x, c.y));
  let regions = 0;
  for (const value of available) {
    if (sourceOwners.has(value)) continue;
    const owner = regions++, queue = [value]; sourceOwners.set(value, owner);
    for (let i = 0; i < queue.length; i++) { const p = cell(queue[i]); for (const [dx, dy] of NEIGHBORS) { const next = key(p.x + dx, p.y + dy); if (available.has(next) && !sourceOwners.has(next)) { sourceOwners.set(next, owner); queue.push(next); } } }
  }
  const owners = new Map<CellKey, number>(), territory = new Set<CellKey>(), protectedOwners = new Set<number>(), protectedCells = new Set<CellKey>();
  for (const c of sourceCells) {
    if (c.y < 5 || c.y > 97) continue;
    const a = transform(c.x, c.y + 1), b = transform(c.x + 1, c.y), owner = sourceOwners.get(key(c.x, c.y));
    for (let y = a.y; y < b.y; y++) for (let x = a.x; x < b.x; x++) { const at = key(x, y); territory.add(at); if (owner !== undefined) owners.set(at, owner); else if (c.fill !== 7 && c.fill !== 8 && !blocked.has(key(c.x, c.y))) owners.set(at, -1); }
  }
  for (const room of plan.rooms) {
    let owner: number | undefined; for (const at of room.cells) if ((owners.get(at) ?? -1) >= 0) { owner = owners.get(at); break; }
    if (owner === undefined) throw new Error(`基準室の床が見つかりません: ${room.name}`);
    protectedOwners.add(owner); for (const at of room.cells) { owners.set(at, owner); protectedCells.add(at); }
  }
  for (const [at, owner] of owners) if (protectedOwners.has(owner) && !protectedCells.has(at)) owners.delete(at);
  for (const object of plan.objects) if (object.kind === 'furniture') {
    const origin = position(object.origin, plan.division); let nearest: number | undefined;
    for (const value of object.cells) { const p = cell(value), owner = owners.get(key(origin.x + p.x, origin.y + p.y)); if (owner !== undefined && owner >= 0) { nearest = owner; break; } }
    if (nearest === undefined) for (let radius = 1; radius <= 8 && nearest === undefined; radius++) for (const value of object.cells) { const p = cell(value); for (const [dx, dy] of NEIGHBORS) { const owner = owners.get(key(origin.x + p.x + dx * radius, origin.y + p.y + dy * radius)); if (owner !== undefined && owner >= 0) { nearest = owner; break; } } }
    if (nearest === undefined) throw new Error(`家具の室内領域がありません: ${object.name}`);
    for (const value of object.cells) { const p = cell(value); owners.set(key(origin.x + p.x, origin.y + p.y), nearest); }
  }
  const queue = [...owners.keys()];
  const expansion = [...NEIGHBORS, [-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (let i = 0; i < queue.length; i++) { const value = queue[i], owner = owners.get(value)!; if (protectedOwners.has(owner)) continue; const p = cell(value); for (const [dx, dy] of expansion) { const next = key(p.x + dx, p.y + dy); if (territory.has(next) && !owners.has(next)) { owners.set(next, owner); queue.push(next); } } }
  for (const at of territory) if (!owners.has(at)) owners.set(at, -1);
  const originalFixtures: Fixture[] = [], fences: PlanWall[] = [];
  for (const wall of plan.walls) {
    const line = interval(wall, plan.division), a = position(wall.start, plan.division);
    if (wall.kind === 'fence') fences.push({ ...wall, start: point(line.horizontal ? line.low : line.fixed, line.horizontal ? line.fixed : line.low, plan.division), end: point(line.horizontal ? line.high : line.fixed, line.horizontal ? line.fixed : line.high, plan.division) });
    for (const fixture of plan.fixtures) if (fixture.parentId === wall.id) { const s = position(fixture.start, plan.division), e = position(fixture.end, plan.division); originalFixtures.push({ fixture, horizontal: line.horizontal, fixed: line.fixed, low: Math.min(line.horizontal ? a.x + s.x : a.y + s.y, line.horizontal ? a.x + e.x : a.y + e.y), high: Math.max(line.horizontal ? a.x + s.x : a.y + s.y, line.horizontal ? a.x + e.x : a.y + e.y) }); }
  }
  const edges = new Map<string, Set<number>>();
  /** 共有辺を重複なく追加する。@param horizontal 横辺か @param fixed 固定座標 @param value 可変軸座標 @returns なし */
  function edge(horizontal: boolean, fixed: number, value: number): void { const id = `${horizontal}:${fixed}`, values = edges.get(id) ?? new Set<number>(); values.add(value); edges.set(id, values); }
  for (const [at, owner] of owners) if (owner >= 0) { const p = cell(at); if (owners.get(key(p.x, p.y - 1)) !== owner) edge(true, p.y, p.x); if (owners.get(key(p.x, p.y + 1)) !== owner) edge(true, p.y + 1, p.x); if (owners.get(key(p.x - 1, p.y)) !== owner) edge(false, p.x, p.y); if (owners.get(key(p.x + 1, p.y)) !== owner) edge(false, p.x + 1, p.y); }
  plan.walls = fences; let serial = 0;
  for (const [id, values] of edges) {
    const [orientation, coordinate] = id.split(':'), horizontal = orientation === 'true', fixed = Number(coordinate), sorted = [...values].sort(ascending); let low = sorted[0], high = low + 1;
    /** 連続した辺を一本の壁へ確定する。@param なし @returns なし */
    function finish(): void { plan.walls.push({ id: `osafuneya:topology:${++serial}`, kind: 'wall', start: point(horizontal ? low : fixed, horizontal ? fixed : low, plan.division), end: point(horizontal ? high : fixed, horizontal ? fixed : high, plan.division) }); }
    for (let i = 1; i < sorted.length; i++) if (sorted[i] === high) high++; else { finish(); low = sorted[i]; high = low + 1; } finish();
  }
  const attached = new Map<string, Fixture[]>();
  for (const item of originalFixtures) {
    let best: Line | undefined, score = Infinity;
    for (const wall of plan.walls) { const line = interval(wall, plan.division), overlap = Math.min(line.high, item.high) - Math.max(line.low, item.low), distance = Math.abs(line.fixed - item.fixed); if (line.horizontal !== item.horizontal || (item.fixture.kind === 'gate' ? wall.kind !== 'fence' : wall.kind !== 'wall') || distance > 4 || overlap <= 0) continue; const candidate = distance * 10 + item.high - item.low - overlap; if (candidate < score) { best = line; score = candidate; } }
    if (!best) {
      const x = item.horizontal ? Math.floor((item.low + item.high) / 2) : item.fixed, y = item.horizontal ? item.fixed : Math.floor((item.low + item.high) / 2);
      let indoor = false; for (const [dx, dy] of NEIGHBORS) if ((owners.get(key(x + dx, y + dy)) ?? -1) >= 0) indoor = true;
      if (indoor) throw new Error(`室内建具の境界がありません: ${item.fixture.id} ${item.horizontal}:${item.fixed}:${item.low}-${item.high}`);
      const wall: PlanWall = { id: `osafuneya:exterior-opening:${++serial}`, kind: item.fixture.kind === 'gate' ? 'fence' : 'wall', start: point(item.horizontal ? item.low : item.fixed, item.horizontal ? item.fixed : item.low, plan.division), end: point(item.horizontal ? item.high : item.fixed, item.horizontal ? item.fixed : item.high, plan.division) };
      plan.walls.push(wall); best = interval(wall, plan.division);
    }
    const group = attached.get(best.wall.id) ?? []; group.push({ ...item, low: Math.max(best.low, item.low), high: Math.min(best.high, item.high) }); attached.set(best.wall.id, group);
  }
  plan.fixtures = [];
  for (const wall of plan.walls) {
    const line = interval(wall, plan.division), group = attached.get(wall.id) ?? []; group.sort(compareFixtures);
    for (let i = 1; i < group.length; i++) if (group[i - 1].high > group[i].low) { const split = Math.round((group[i - 1].high + group[i].low) / 2); group[i - 1].high = split; group[i].low = split; }
    for (const item of group) { if (item.high <= item.low) throw new Error(`建具の幅が失われました: ${item.fixture.id}`); const dx = line.horizontal ? 1 : 0, dy = line.horizontal ? 0 : 1; plan.fixtures.push({ ...item.fixture, parentId: wall.id, start: point(dx * (item.low - line.low), dy * (item.low - line.low), plan.division), end: point(dx * (item.high - line.low), dy * (item.high - line.low), plan.division) }); }
  }
  const groups = new Map<number, CellKey[]>();
  for (const [at, owner] of owners) if (owner >= 0) { const group = groups.get(owner) ?? []; group.push(at); groups.set(owner, group); } else delete plan.floors[at];
  let floorFilled = 0; for (const cells of groups.values()) floorFilled += fillRoomFloor(plan, cells);
  return { before, after: plan.walls.length, sourceInteriorRegions: regions, floorFilled };
}

/** 閉じた室内の床の隙間を、既存床材の最近傍で埋める。@param plan 間取り @param cells 室内範囲 @returns 埋めたセル数 */
export function fillRoomFloor(plan: Floorplan, cells: CellKey[]): number {
  const inside = new Set(cells), queue: CellKey[] = [], done = new Set<CellKey>(); let count = 0;
  for (const value of cells) if (plan.floors[value]) { queue.push(value); done.add(value); }
  if (!queue.length) return 0;
  for (let i = 0; i < queue.length; i++) { const value = queue[i], p = cell(value); for (const [dx, dy] of NEIGHBORS) { const next = key(p.x + dx, p.y + dy); if (!inside.has(next) || done.has(next)) continue; plan.floors[next] = plan.floors[value]; delete plan.paint[next]; done.add(next); queue.push(next); count++; } }
  return count;
}
