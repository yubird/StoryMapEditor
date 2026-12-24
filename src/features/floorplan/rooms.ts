import { cloneDrawing } from '../../models/tile-layer.ts';
import { pillarCells, type PlanPillar } from './pillars.ts';
import { objectCells } from '../placed-assets/objects.ts';
import type { Cell, CellKey } from '../../models/map.ts';
import { bounds, cell, center, key, point, position } from '../../utils/grid.ts';
import { fixtureOffsets, wallLength } from './document.ts';
import type { Floorplan, PlanFixture, PlanWall, PlanRoom } from './model.ts';
import { lineInsideSite } from './site.ts';
import { crossesWall, parallelTooClose, translateWall } from './walls.ts';
import { planWallGeometry, type WallGeometry } from './render-cache.ts';

interface Unit {
  wallId: string;
  offset: number;
}
export interface RoomPortion {
  wallId: string;
  start: number;
  end: number;
  shared: boolean;
}
export interface RoomSelection {
  cells: CellKey[];
  portions: RoomPortion[];
}
const DIRECTIONS: Cell[] = [
  { x: -1, y: 0 },
  { x: 1, y: 0 },
  { x: 0, y: -1 },
  { x: 0, y: 1 },
];
/**
 * 隣接セル間の境界キーを返す。
 * @param a セル
 * @param b 隣接セル
 * @returns 境界キー
 */
function edge(a: Cell, b: Cell): string {
  return a.x !== b.x ? `v:${Math.max(a.x, b.x)},${a.y}` : `h:${a.x},${Math.max(a.y, b.y)}`;
}
/**
 * 壁を越えずに塗り広げ、対象範囲の外へ通じるか調べる。
 * @param seed 起点
 * @param barriers 壁境界
 * @param right 右端
 * @param bottom 下端
 * @param left 左端
 * @param top 上端
 * @returns 到達セルと閉塞判定
 */
function flood(
  seed: Cell,
  barriers: Map<string, Unit[]>,
  right: number,
  bottom: number,
  left = 0,
  top = 0,
): { cells: Set<CellKey>; closed: boolean } {
  const visited = new Set<CellKey>();
  const queue: Cell[] = [seed];
  visited.add(key(seed.x, seed.y));
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i];
    if (at.x < left || at.y < top || at.x >= right || at.y >= bottom) {
      return { cells: visited, closed: false };
    }
    for (const d of DIRECTIONS) {
      const next = { x: at.x + d.x, y: at.y + d.y };
      const value = key(next.x, next.y);
      if (barriers.has(edge(at, next)) || visited.has(value)) {
        continue;
      }
      visited.add(value);
      queue.push(next);
    }
  }
  return { cells: visited, closed: true };
}
/**
 * 壁の各区間からセル間の遮断境界を作る。
 * @param plan 間取り
 * @param walls 境界とする壁
 * @returns 境界と壁区間
 */
function wallBarriers(plan: Pick<Floorplan, 'walls' | 'division'>, walls = plan.walls): Map<string, Unit[]> {
  const n = plan.division;
  const barriers = new Map<string, Unit[]>();
  for (const wall of walls) {
    const a = position(wall.start, n);
    const b = position(wall.end, n);
    const dx = Math.sign(b.x - a.x);
    const dy = Math.sign(b.y - a.y);
    for (let offset = 0; offset < wallLength(wall, n); offset++) {
      const x = a.x + dx * offset;
      const y = a.y + dy * offset;
      const value = dx ? `h:${Math.min(x, x + dx)},${y}` : `v:${x},${Math.min(y, y + dy)}`;
      const units = barriers.get(value) ?? [];
      units.push({ wallId: wall.id, offset });
      barriers.set(value, units);
    }
  }
  return barriers;
}

const enclosures = new WeakMap<
  Map<PlanWall, WallGeometry>,
  {
    left: number;
    top: number;
    right: number;
    bottom: number;
    barriers: Map<string, Unit[]>;
    cells: Map<CellKey, boolean>;
  }
>();

/**
 * 床や部屋登録のないセルが壁で囲まれているか調べる。塀は屋根の根拠に含めない。
 * @param plan 現在階
 * @param at 分割セル
 * @returns 外壁内か
 */
export function enclosedByWalls(plan: Pick<Floorplan, 'walls' | 'division'>, at: Cell): boolean {
  const geometry = planWallGeometry(plan.walls, plan.division);
  let region = enclosures.get(geometry);
  if (!region) {
    const walls: PlanWall[] = [];
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (const [wall, { start, end }] of geometry) {
      if (wall.kind !== 'wall') {
        continue;
      }
      walls.push(wall);
      left = Math.min(left, start.x, end.x);
      right = Math.max(right, start.x, end.x);
      top = Math.min(top, start.y, end.y);
      bottom = Math.max(bottom, start.y, end.y);
    }
    region = { left, top, right, bottom, barriers: wallBarriers(plan, walls), cells: new Map() };
    enclosures.set(geometry, region);
  }
  if (at.x < region.left || at.x >= region.right || at.y < region.top || at.y >= region.bottom) {
    return false;
  }
  const cached = region.cells.get(key(at.x, at.y));
  if (cached !== undefined) {
    return cached;
  }
  const found = flood(at, region.barriers, region.right, region.bottom, region.left, region.top);
  for (const value of found.cells) {
    region.cells.set(value, found.closed);
  }
  return found.closed;
}
/**
 * 選択壁の外接矩形内で、同じ閉塞領域は一度だけ調べる。判定結果は今回の構造探索だけで使う。
 * @param plan 対象階
 * @param walls 選択壁のID
 * @returns セルが選択壁だけに囲まれているかを判定する関数
 */
export function structureEnclosure(plan: Floorplan, walls: ReadonlySet<string>): (value: CellKey) => boolean {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const wall of plan.walls) {
    if (!walls.has(wall.id)) {
      continue;
    }
    const a = position(wall.start, plan.division);
    const b = position(wall.end, plan.division);
    left = Math.min(left, a.x, b.x);
    right = Math.max(right, a.x, b.x);
    top = Math.min(top, a.y, b.y);
    bottom = Math.max(bottom, a.y, b.y);
  }
  const checked = new Map<CellKey, boolean>();
  let barriers: Map<string, Unit[]> | undefined;
  /**
   * 外周に別の構造の壁や塀があれば同伴させない。
   * @param value 分割セル
   * @returns 選択構造の内側か
   */
  return function contains(value: CellKey): boolean {
    const known = checked.get(value);
    if (known !== undefined) {
      return known;
    }
    const at = cell(value);
    if (at.x < left || at.x >= right || at.y < top || at.y >= bottom) {
      return false;
    }
    barriers ??= wallBarriers(plan);
    const found = flood(at, barriers, right, bottom, left, top);
    const room = found.closed && analyzeRoomCells(plan, [...found.cells], false, barriers);
    const inside =
      !!room &&
      room.portions.length > 0 &&
      room.portions.every(
        /**
         * 仕切りも含めて所属を確認する。
         * @param part 壁区間
         * @returns 選択中か
         */
        part => walls.has(part.wallId),
      );
    for (const visited of found.cells) {
      checked.set(visited, inside);
    }
    return inside;
  };
}

/**
 * クリックした一つの閉塞空間を認識する。床材や建具の種類は境界を変えない。
 * @param plan 間取り
 * @param at 室内セル
 * @param sharing 他の登録部屋との共有壁を識別するか
 * @returns 閉塞範囲、開放されていればnull
 */
export function detectRoom(plan: Floorplan, at: Cell, sharing = true): RoomSelection | null {
  const width = plan.cols * plan.division;
  const height = plan.rows * plan.division;
  if (at.x < 0 || at.y < 0 || at.x >= width || at.y >= height) {
    return null;
  }
  const barriers = wallBarriers(plan);
  const found = flood(at, barriers, width, height);
  return found.closed ? analyzeRoomCells(plan, [...found.cells], sharing, barriers) : null;
}
/**
 * 複数の閉塞空間から成る部屋を認識し、内部の仕切り壁も移動対象に含める。
 * @param plan 間取り
 * @param cells 部屋の全セル
 * @param sharing 他の登録部屋との共有壁を識別するか
 * @returns 部屋範囲、完全な閉塞空間の組合せでなければnull
 */
export function selectRoomCells(plan: Floorplan, cells: CellKey[], sharing = true): RoomSelection | null {
  return analyzeRoomCells(plan, cells, sharing, wallBarriers(plan));
}
/**
 * セル集合の外周閉塞と内部・外周の壁区間を確認する。
 * @param plan 間取り
 * @param cells 部屋セル
 * @param sharing 共有判定
 * @param barriers 壁境界
 * @returns 認識結果またはnull
 */
function analyzeRoomCells(
  plan: Floorplan,
  cells: CellKey[],
  sharing: boolean,
  barriers: Map<string, Unit[]>,
): RoomSelection | null {
  const saved = new Set(cells);
  const width = plan.cols * plan.division;
  const height = plan.rows * plan.division;
  if (!cells.length || saved.size !== cells.length) {
    return null;
  }
  for (const value of saved) {
    const p = cell(value);
    if (p.x < 0 || p.y < 0 || p.x >= width || p.y >= height) {
      return null;
    }
  }
  const registered = new Set<CellKey>();
  const ranges = new Map<string, Map<number, boolean>>();
  if (sharing) {
    for (const room of plan.rooms) {
      if (analyzeRoomCells(plan, room.cells, false, barriers)) {
        for (const value of room.cells) {
          registered.add(value);
        }
      }
    }
  }
  for (const value of saved) {
    const p = cell(value);
    for (const d of DIRECTIONS) {
      const next = { x: p.x + d.x, y: p.y + d.y };
      const nextKey = key(next.x, next.y);
      const units = barriers.get(edge(p, next));
      if (!units) {
        if (saved.has(nextKey)) {
          continue;
        }
        return null;
      }
      for (const unit of units) {
        const offsets = ranges.get(unit.wallId) ?? new Map<number, boolean>();
        offsets.set(unit.offset, !saved.has(nextKey) && registered.has(nextKey));
        ranges.set(unit.wallId, offsets);
      }
    }
  }
  const portions: RoomPortion[] = [];
  for (const [wallId, offsets] of ranges) {
    const values = [...offsets.keys()].sort(ascending);
    let portion: RoomPortion | undefined;
    for (const offset of values) {
      const shared = offsets.get(offset)!;
      if (portion && portion.end === offset && portion.shared === shared) {
        portion.end++;
      } else {
        portion = { wallId, start: offset, end: offset + 1, shared };
        portions.push(portion);
      }
    }
  }
  return { cells: [...saved], portions };
}
/**
 * 数値を昇順に並べる。
 * @param a 前値
 * @param b 後値
 * @returns 差
 */
function ascending(a: number, b: number): number {
  return a - b;
}
/**
 * 部屋境界の区間で壁を分け、残置内容と移動内容を作る。
 * @param source 元間取り
 * @param room 部屋
 * @param delta 移動量
 * @param copyShared 共有部分を残すか
 * @param copyWhole 部屋全体をコピーするか
 * @returns 残置内容と移動内容
 */
export function roomContents(
  source: Floorplan,
  room: RoomSelection,
  delta: Cell,
  copyShared: boolean,
  copyWhole = false,
): { stationary: Floorplan; moving: Floorplan } {
  const stationary = cloneDrawing(source);
  const moving = cloneDrawing(source);
  const n = source.division;
  stationary.walls = [];
  stationary.fixtures = [];
  moving.walls = [];
  moving.fixtures = [];
  moving.floors = {};
  moving.site = [];
  moving.entrances = [];
  moving.rooms = [];
  const roomCells = new Set(room.cells);
  if (source.lights) {
    stationary.lights = [];
    moving.lights = [];
    for (const light of source.lights) {
      if (!roomCells.has(key(light.cell.x, light.cell.y))) {
        stationary.lights.push(structuredClone(light));
        continue;
      }
      const moved = structuredClone(light);
      if (copyWhole) {
        moved.id = crypto.randomUUID();
      }
      moved.cell.x += delta.x;
      moved.cell.y += delta.y;
      if (moved.capCenter) {
        moved.capCenter.x += delta.x;
        moved.capCenter.y += delta.y;
      }
      moving.lights.push(moved);
    }
  }
  for (const value of room.cells) {
    const at = cell(value);
    const floor = source.floors[value];
    if (!copyWhole) {
      delete stationary.floors[value];
    }
    if (floor) {
      moving.floors[key(at.x + delta.x, at.y + delta.y)] = floor;
    }
  }
  stationary.objects = [];
  moving.objects = [];
  for (const item of source.objects) {
    const cells = objectCells(item, n);
    let inside = 0;
    for (const at of cells) {
      if (roomCells.has(at)) {
        inside++;
      }
    }
    if (inside && inside !== cells.length) {
      throw new Error('部屋の境界をまたぐ設置物があります。先に形状を調整してください。');
    }
    if (!inside || copyWhole) {
      stationary.objects.push(cloneDrawing(item));
    }
    if (inside) {
      const moved = cloneDrawing(item);
      const origin = position(item.origin, n);
      if (copyWhole) {
        moved.id = crypto.randomUUID();
      }
      moved.origin = point(origin.x + delta.x, origin.y + delta.y, n);
      moving.objects.push(moved);
    }
  }
  if (source.pillars) {
    stationary.pillars = [];
    moving.pillars = [];
    const otherRoomCells = new Set<CellKey>();
    for (const other of source.rooms) {
      if (
        !other.cells.some(
          /**
           * 選択部屋と重なるか調べる。
           * @param at セル
           * @returns 選択内か
           */
          at => roomCells.has(at),
        )
      ) {
        for (const value of other.cells) {
          otherRoomCells.add(value);
        }
      }
    }
    for (const pillar of source.pillars) {
      const occupied = pillarCells(pillar, n);
      let touches = false;
      let shared = false;
      for (const value of occupied) {
        if (roomCells.has(value)) {
          touches = true;
        }
        if (otherRoomCells.has(value)) {
          shared = true;
        }
      }
      for (const value of occupied) {
        const p = cell(value);
        for (const d of DIRECTIONS) {
          const neighbor = key(p.x + d.x, p.y + d.y);
          if (roomCells.has(neighbor)) {
            touches = true;
          }
          if (otherRoomCells.has(neighbor)) {
            shared = true;
          }
        }
      }
      const retained = !touches || copyWhole || (shared && copyShared);
      if (retained) {
        stationary.pillars.push(structuredClone(pillar));
      }
      if (touches) {
        const at = position(pillar.origin, n);
        const moved: PlanPillar = {
          ...pillar,
          id: retained ? crypto.randomUUID() : pillar.id,
          origin: point(at.x + delta.x, at.y + delta.y, n),
        };
        moving.pillars.push(moved);
        for (const value of occupied) {
          const p = cell(value);
          const floor = source.floors[value];
          if (floor) {
            moving.floors[key(p.x + delta.x, p.y + delta.y)] = floor;
          }
          if (!retained) {
            delete stationary.floors[value];
          }
        }
      }
    }
  }
  for (const wall of source.walls) {
    const portions: RoomPortion[] = [];
    for (const portion of room.portions) {
      if (portion.wallId === wall.id) {
        portions.push(portion);
      }
    }
    if (!portions.length) {
      stationary.walls.push(structuredClone(wall));
      for (const fixture of source.fixtures) {
        if (fixture.parentId === wall.id) {
          stationary.fixtures.push(structuredClone(fixture));
        }
      }
      continue;
    }
    const cuts = new Set([0, wallLength(wall, n)]);
    for (const portion of portions) {
      cuts.add(portion.start);
      cuts.add(portion.end);
    }
    const values = [...cuts].sort(ascending);
    const a = position(wall.start, n);
    const b = position(wall.end, n);
    const dx = Math.sign(b.x - a.x);
    const dy = Math.sign(b.y - a.y);
    for (const fixture of source.fixtures) {
      if (fixture.parentId === wall.id) {
        const range = fixtureOffsets(fixture, n);
        for (const cut of values) {
          if (range.start < cut && cut < range.end) {
            throw new Error('部屋の境界・共有区間をまたぐ建具があります。建具の位置や幅を調整してください。');
          }
        }
      }
    }
    for (let i = 0; i < values.length - 1; i++) {
      const start = values[i];
      const end = values[i + 1];
      const piece: PlanWall = {
        ...wall,
        id: i === 0 ? wall.id : crypto.randomUUID(),
        start: point(a.x + dx * start, a.y + dy * start, n),
        end: point(a.x + dx * end, a.y + dy * end, n),
      };
      let selected: RoomPortion | undefined;
      for (const portion of portions) {
        if (start >= portion.start && end <= portion.end) {
          selected = portion;
        }
      }
      const retained = !selected || copyWhole || (selected.shared && copyShared);
      const moved = selected
        ? translateWall({ ...piece, id: retained ? crypto.randomUUID() : piece.id }, delta, n)
        : undefined;
      if (retained) {
        stationary.walls.push(piece);
      }
      if (moved) {
        moving.walls.push(moved);
      }
      for (const fixture of source.fixtures) {
        if (fixture.parentId === wall.id) {
          const range = fixtureOffsets(fixture, n);
          if (range.start < start || range.end > end) {
            continue;
          }
          const local: PlanFixture = {
            ...structuredClone(fixture),
            parentId: piece.id,
            start: point(dx * (range.start - start), dy * (range.start - start), n),
            end: point(dx * (range.end - start), dy * (range.end - start), n),
          };
          if (retained) {
            stationary.fixtures.push(local);
          }
          if (moved) {
            moving.fixtures.push({ ...local, id: retained ? crypto.randomUUID() : local.id, parentId: moved.id });
          }
        }
      }
    }
  }
  return { stationary: copyWhole ? cloneDrawing(source) : stationary, moving };
}
/**
 * 移動先の敷地・床・交差・平行間隔を検証する。
 * @param source 元間取り
 * @param room 部屋
 * @param delta 移動量
 * @param stationary 残置内容
 * @param moving 移動内容
 * @param allowMerge 同種の重なりを許すか
 * @returns なし
 */
export function validateRoomPlacement(
  source: Floorplan,
  room: RoomSelection,
  delta: Cell,
  stationary: Floorplan,
  moving: Floorplan,
  allowMerge: boolean,
): void {
  const n = source.division;
  const site = new Set(source.site);
  const target = new Set<CellKey>();
  for (const value of room.cells) {
    const at = cell(value);
    const destination = key(at.x + delta.x, at.y + delta.y);
    if (!site.has(destination)) {
      throw new Error('部屋が敷地外に出ます。先に敷地を広げてください。');
    }
    if (stationary.floors[destination]) {
      throw new Error('移動先に床があるため部屋を配置できません。');
    }
    target.add(destination);
  }
  for (const wall of moving.walls) {
    if (!lineInsideSite(wall, n, site)) {
      throw new Error('部屋の壁が敷地外に出ます。');
    }
    if (crossesWall(wall, stationary.walls, n)) {
      throw new Error('移動先で壁・塀を横切るため部屋を配置できません。');
    }
    for (const other of stationary.walls) {
      if (parallelTooClose(wall, [other], n) && (!allowMerge || wall.kind !== other.kind)) {
        throw new Error('移動先の壁と重なります。同種なら「設置先の壁にマージする」を選べます。');
      }
    }
  }
  for (const wall of stationary.walls) {
    const a = position(wall.start, n);
    const b = position(wall.end, n);
    const dx = Math.sign(b.x - a.x);
    const dy = Math.sign(b.y - a.y);
    for (let i = 0; i < wallLength(wall, n); i++) {
      const x = a.x + dx * i;
      const y = a.y + dy * i;
      const left = dx ? key(Math.min(x, x + dx), y - 1) : key(x - 1, Math.min(y, y + dy));
      const right = dx ? key(Math.min(x, x + dx), y) : key(x, Math.min(y, y + dy));
      if (target.has(left) && target.has(right)) {
        throw new Error('移動先の部屋内部に壁・塀があります。');
      }
    }
  }
}

/**
 * 保存した部屋範囲が現在も同じ閉塞領域か調べる。
 * @param plan 間取り
 * @param room 登録部屋
 * @returns 一致するか
 */
export function roomMatches(plan: Floorplan, room: PlanRoom): boolean {
  return selectRoomCells(plan, room.cells, false) !== null;
}
/**
 * 登録済み部屋をセルから探す。
 * @param plan 間取り
 * @param at セル
 * @returns 部屋、未登録ならundefined
 */
export function roomAt(plan: Floorplan, at: Cell): PlanRoom | undefined {
  const value = key(Math.floor(at.x), Math.floor(at.y));
  for (const room of plan.rooms) {
    if (room.cells.includes(value)) {
      return room;
    }
  }
  return undefined;
}
/**
 * 閉塞範囲を床材によらず登録する。同じ範囲は名称更新、古い重複範囲は再設定。
 * @param plan 間取り
 * @param at セル
 * @param name 部屋名
 * @returns 登録部屋
 */
export function registerRoom(plan: Floorplan, at: Cell, name: string): PlanRoom {
  const found = detectRoom(plan, at, false);
  if (!found) {
    throw new Error('選択位置に壁・塀で閉じた領域がありません。');
  }
  return registerRoomCells(plan, found.cells, name);
}
/**
 * 複数空間を一部屋として登録・更新する。他の有効な部屋との重複は拒否する。
 * @param plan 間取り
 * @param cells 部屋の全セル
 * @param name 必須の部屋名
 * @param id 更新する部屋ID
 * @param subtitle 任意の補足
 * @returns 登録部屋
 */
export function registerRoomCells(
  plan: Floorplan,
  cells: CellKey[],
  name: string,
  id?: string,
  subtitle?: string,
): PlanRoom {
  const found = selectRoomCells(plan, cells, false);
  if (!found) {
    throw new Error('壁・塀で閉塞した空間を選択してください。');
  }
  name = name.trim();
  if (!name || name.length > 300) {
    throw new Error('部屋名を1〜300文字で入力してください。');
  }
  if (subtitle !== undefined && subtitle.length > 300) {
    throw new Error('補足は300文字以内で入力してください。');
  }
  const values = new Set(found.cells);
  const retained: PlanRoom[] = [];
  let current: PlanRoom | undefined;
  for (const room of plan.rooms) {
    if (room.id === id) {
      current = room;
      continue;
    }
    let overlap = false;
    for (const value of room.cells) {
      if (values.has(value)) {
        overlap = true;
        break;
      }
    }
    if (!overlap) {
      retained.push(room);
    } else if (roomMatches(plan, room)) {
      let identical = room.cells.length === found.cells.length;
      for (const value of room.cells) {
        if (!values.has(value)) {
          identical = false;
        }
      }
      if (!id && identical) {
        current = room;
      } else {
        throw new Error('登録済みの部屋範囲と重なります。先に部屋の構成を変更するか設定を解除してください。');
      }
    }
  }
  if (id && !current) {
    throw new Error('編集する部屋が見つかりません。');
  }
  const room: PlanRoom = {
    ...current,
    id: current?.id ?? crypto.randomUUID(),
    name,
    cells: found.cells,
    ...(subtitle === undefined ? {} : { subtitle: subtitle.trim() }),
  };
  if (current) {
    const previous = bounds(current.cells);
    const next = bounds(room.cells);
    const at = position(current.label ?? center(current.cells, plan.division), plan.division);
    const x = at.x + (next.x - previous.x);
    const y = at.y + (next.y - previous.y);
    if (x < 0 || y < 0 || x >= plan.cols * plan.division || y >= plan.rows * plan.division) {
      throw new Error('部屋の文字位置が描画領域外になります。');
    }
    room.label = point(x, y, plan.division);
  } else {
    room.label = center(room.cells, plan.division);
  }
  retained.push(room);
  plan.rooms = retained;
  return room;
}
