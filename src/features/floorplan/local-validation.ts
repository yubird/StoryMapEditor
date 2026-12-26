/**
 * @file 変更箇所の近傍に絞って間取りの設置条件を検証する。
 * @see [間取りの局所検証](../../../docs/specs/L3/model.local-validation.md)
 */
import type { Bounds, CellKey } from '../../models/map.ts';
import type { Floorplan, PlanWall } from './model.ts';
import { allFloors, floorAt } from './floors.ts';
import { position, key, bounds } from '../../utils/grid.ts';
import { planWallGeometry } from './render-cache.ts';
import { wallBounds as wallFootprint } from '../placed-assets/object-edges.ts';
import { CANVAS_METRICS } from '../canvas/metrics.ts';
import { shapeOverlapsBounds, shapeBounds } from '../placed-assets/shape-bounds.ts';
import { objectBounds, objectPlacementError } from '../placed-assets/objects.ts';
import { pillarBounds, pillarPlacementError } from './pillars.ts';
import { layoutLevelCells, validateLayouts } from './connection-layout.ts';
import { validateBasementExits, validateLevels } from './levels.ts';

/**
 * 接合部の伸びを含め、編集前の同じ壁が占めていなかった範囲を求める。
 * @param before 編集前の階
 * @param after 編集後の階
 * @param nearby 変更範囲に接する壁・塀
 * @returns 家具と景観を置けなくなった矩形群
 */
function addedWallAreas(before: Floorplan, after: Floorplan, nearby: PlanWall[]): Bounds[] {
  const n = after.division;
  const half = (CANVAS_METRICS.wall.thicknessMeters * n) / 2;
  const previous = new Map<string, Bounds>();
  for (const [wall, g] of planWallGeometry(before.walls, n)) {
    previous.set(wall.id, wallFootprint(g, half));
  }
  const geometry = planWallGeometry(after.walls, n);
  const areas: Bounds[] = [];
  for (const wall of nearby) {
    const b = wallFootprint(geometry.get(wall)!, half);
    const old = previous.get(wall.id);
    if (!old) {
      areas.push(b);
      continue;
    }
    // 旧範囲の外側に残る部分だけを検査し、既存作品での重なりは増えない限り許す。
    const right = old.x + old.width;
    const bottom = old.y + old.height;
    if (b.x < old.x) {
      areas.push({ ...b, width: Math.min(b.width, old.x - b.x) });
    }
    if (b.y < old.y) {
      areas.push({ ...b, height: Math.min(b.height, old.y - b.y) });
    }
    if (b.x + b.width > right) {
      areas.push({ ...b, x: Math.max(b.x, right), width: Math.min(b.width, b.x + b.width - right) });
    }
    if (b.y + b.height > bottom) {
      areas.push({ ...b, y: Math.max(b.y, bottom), height: Math.min(b.height, b.y + b.height - bottom) });
    }
  }
  return areas;
}

type Kind = 'wall' | 'object' | 'pillar' | 'fixture' | 'room' | 'station';
interface Entry {
  id: string;
  kind: Kind;
  box: Bounds;
  cells?: CellKey[];
  blocks: string[];
}
interface SpatialIndex {
  entries: Map<string, Entry>;
  blocks: Map<string, Set<Entry>>;
}
export interface ConstructionChange {
  walls?: string[];
  objects?: string[];
  pillars?: string[];
}
export interface LocalValidationResult {
  levels: number[];
  objects: number;
  pillars: number;
  connections: number;
  rooms: Set<string>;
}
const indexes = new WeakMap<Floorplan, SpatialIndex>();
/**
 * 外形同士が境界を含め接するか確認する。
 * @param a 外形
 * @param b 外形
 * @returns 交わるか
 */
function intersects(a: Bounds, b: Bounds): boolean {
  return a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y;
}
/**
 * 壁中心線の外形を取得する。
 * @param wall 壁
 * @param n 分割数
 * @returns 分割座標の外形
 */
function wallBounds(wall: PlanWall, n: number): Bounds {
  const a = position(wall.start, n);
  const b = position(wall.end, n);
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) };
}
/**
 * 境界判定分だけ外形を広げる。
 * @param b 元外形
 * @returns 周囲1分割セルを含む外形
 */
function expanded(b: Bounds): Bounds {
  return { x: b.x - 1, y: b.y - 1, width: b.width + 2, height: b.height + 2 };
}
/**
 * 指定外形にかかる4mブロックを列挙する。長い壁の端点だけに限定しない。
 * @param b 外形
 * @param n 分割数
 * @returns ブロックID
 */
function blocksFor(b: Bounds, n: number): string[] {
  const span = 4 * n;
  const out: string[] = [];
  for (let y = Math.floor(b.y / span); y <= Math.floor((b.y + b.height) / span); y++) {
    for (let x = Math.floor(b.x / span); x <= Math.floor((b.x + b.width) / span); x++) {
      out.push(key(x, y));
    }
  }
  return out;
}
/**
 * 要素の外形変更だけ索引へ反映する。
 * @param plan 階
 * @returns ブロック索引
 */
function indexFor(plan: Floorplan): SpatialIndex {
  let index = indexes.get(plan);
  if (!index) {
    index = { entries: new Map(), blocks: new Map() };
    indexes.set(plan, index);
  }
  const seen = new Set<string>();
  const n = plan.division;
  /**
   * 索引の古いブロック所属を外す。
   * @param entry 旧要素
   * @returns なし
   */
  function remove(entry: Entry): void {
    for (const id of entry.blocks) {
      const entries = index!.blocks.get(id);
      entries?.delete(entry);
      if (!entries?.size) {
        index!.blocks.delete(id);
      }
    }
  }
  /**
   * 要素を索引へ登録または更新する。
   * @param kind 種別
   * @param id ID
   * @param box 外形
   * @param cells 形状配列
   * @returns なし
   */
  function add(kind: Kind, id: string, box: Bounds, cells?: CellKey[]): void {
    const identity = `${kind}:${id}`;
    const old = index!.entries.get(identity);
    seen.add(identity);
    if (
      old &&
      old.cells === cells &&
      old.box.x === box.x &&
      old.box.y === box.y &&
      old.box.width === box.width &&
      old.box.height === box.height
    ) {
      return;
    }
    if (old) {
      remove(old);
    }
    const entry: Entry = { id, kind, box, cells, blocks: blocksFor(box, n) };
    index!.entries.set(identity, entry);
    for (const block of entry.blocks) {
      let entries = index!.blocks.get(block);
      if (!entries) {
        entries = new Set();
        index!.blocks.set(block, entries);
      }
      entries.add(entry);
    }
  }
  const walls = new Map(
    plan.walls.map(
      /**
       * 壁IDを索引化する。
       * @param wall 壁
       * @returns IDと壁
       */
      wall => [wall.id, wall],
    ),
  );
  for (const wall of plan.walls) {
    add('wall', wall.id, wallBounds(wall, n));
  }
  for (const item of plan.objects) {
    add('object', item.id, objectBounds(item, n), item.cells);
  }
  for (const item of plan.pillars ?? []) {
    add('pillar', item.id, pillarBounds(item, n));
  }
  for (const item of plan.stations) {
    const p = position(item.origin, n);
    const b = shapeBounds(item.cells);
    add('station', item.id, { ...b, x: b.x + p.x, y: b.y + p.y }, item.cells);
  }
  for (const room of plan.rooms) {
    add('room', room.id, shapeBounds(room.cells), room.cells);
  }
  for (const fixture of plan.fixtures) {
    const wall = walls.get(fixture.parentId);
    if (!wall) {
      continue;
    }
    const p = position(wall.start, n);
    const a = position(fixture.start, n);
    const b = position(fixture.end, n);
    add('fixture', fixture.id, {
      x: p.x + Math.min(a.x, b.x),
      y: p.y + Math.min(a.y, b.y),
      width: Math.abs(b.x - a.x),
      height: Math.abs(b.y - a.y),
    });
  }
  for (const [id, entry] of index.entries) {
    if (!seen.has(id)) {
      remove(entry);
      index.entries.delete(id);
    }
  }
  return index;
}
/**
 * 指定範囲の近傍候補だけを取得する。
 * @param plan 階
 * @param areas 変更範囲
 * @returns 候補集合
 */
function query(plan: Floorplan, areas: Bounds[]): Set<Entry> {
  const index = indexFor(plan);
  const found = new Set<Entry>();
  for (const area of areas) {
    for (const block of blocksFor(area, plan.division)) {
      for (const entry of index.blocks.get(block) ?? []) {
        if (intersects(entry.box, area)) {
          found.add(entry);
        }
      }
    }
  }
  return found;
}
/**
 * 移動元・移動先の外形を別々に求める。
 * @param before 変更前階
 * @param after 変更後階
 * @param change 変更ID
 * @returns 周辺込みの外形
 */
function changeAreas(before: Floorplan, after: Floorplan, change: ConstructionChange): Bounds[] {
  const areas: Bounds[] = [];
  for (const plan of [before, after]) {
    for (const wall of plan.walls) {
      if (change.walls?.includes(wall.id)) {
        areas.push(expanded(wallBounds(wall, plan.division)));
      }
    }
    for (const item of plan.objects) {
      if (change.objects?.includes(item.id)) {
        areas.push(expanded(objectBounds(item, plan.division)));
      }
    }
    for (const pillar of plan.pillars ?? []) {
      if (change.pillars?.includes(pillar.id)) {
        areas.push(expanded(pillarBounds(pillar, plan.division)));
      }
    }
  }
  return areas;
}
/**
 * 通常の建築編集を変更階の近傍だけ検証し、影響する階層接続だけ両端へ広げる。読み込み・敷地変更などは全体検証を使う。
 * @param root 編集後1階
 * @param before 編集前1階
 * @param level 変更階
 * @param change 変更要素
 * @returns 検証した範囲と影響部屋
 */
export function validateLocalConstruction(
  root: Floorplan,
  before: Floorplan,
  level: number,
  change: ConstructionChange,
): LocalValidationResult {
  const result: LocalValidationResult = { levels: [], objects: 0, pillars: 0, connections: 0, rooms: new Set() };
  const old = floorAt(before, level);
  const plan = floorAt(root, level);
  if (!old || !plan) {
    validateLevels(root);
    for (const floor of allFloors(before)) {
      for (const room of floor.rooms) {
        result.rooms.add(room.id);
      }
    }
    return result;
  }
  const areas = changeAreas(old, plan, change);
  const byLevel = new Map<number, Bounds[]>([[level, areas]]);
  const affected = new Set<string>();
  for (const previous of [before, root]) {
    for (const c of previous.connections ?? []) {
      if (c.sourceLevel !== level && c.target !== level) {
        continue;
      }
      const values = layoutLevelCells(c, level, root.division);
      if (!values.length) {
        continue;
      }
      const touches =
        (c.parentWallId && change.walls?.includes(c.parentWallId)) ||
        (c.generatedWallId && change.walls?.includes(c.generatedWallId)) ||
        areas.some(
          /**
           * 接続の使用範囲に触れるか確認する。
           * @param area 変更範囲
           * @returns 交わるか
           */
          area => intersects(area, bounds(values)),
        );
      if (!touches) {
        continue;
      }
      affected.add(c.id);
      for (const end of [c.sourceLevel, c.target]) {
        const list = byLevel.get(end) ?? [];
        list.push(expanded(bounds(layoutLevelCells(c, end, root.division))));
        byLevel.set(end, list);
      }
    }
  }
  for (const [l, regions] of byLevel) {
    const current = floorAt(root, l);
    if (!current) {
      continue;
    }
    const found = query(current, regions);
    const objects = new Set<string>();
    const pillars = new Set<string>();
    const walls = new Set<string>();
    const fixtures = new Set<string>();
    const stations = new Set<string>();
    for (const entry of found) {
      if (entry.kind === 'object') {
        objects.add(entry.id);
      }
      if (entry.kind === 'pillar') {
        pillars.add(entry.id);
      }
      if (entry.kind === 'wall') {
        walls.add(entry.id);
      }
      if (entry.kind === 'fixture') {
        fixtures.add(entry.id);
      }
      if (entry.kind === 'station') {
        stations.add(entry.id);
      }
      if (entry.kind === 'room' && l === level) {
        result.rooms.add(entry.id);
      }
    }
    const local: Floorplan = {
      ...current,
      objects: current.objects.filter(
        /**
         * 近傍設置物を選ぶ。
         * @param item 設置物
         * @returns 近傍か
         */
        item => objects.has(item.id),
      ),
      pillars: current.pillars?.filter(
        /**
         * 近傍柱を選ぶ。
         * @param item 柱
         * @returns 近傍か
         */
        item => pillars.has(item.id),
      ),
      walls: current.walls.filter(
        /**
         * 近傍壁を選ぶ。
         * @param item 壁
         * @returns 近傍か
         */
        item => walls.has(item.id),
      ),
      fixtures: current.fixtures.filter(
        /**
         * 近傍建具を選ぶ。
         * @param item 建具
         * @returns 近傍か
         */
        item => fixtures.has(item.id),
      ),
      stations: current.stations.filter(
        /**
         * 近傍駅を選ぶ。
         * @param item 駅
         * @returns 近傍か
         */
        item => stations.has(item.id),
      ),
    };
    const added =
      l === level && change.walls?.length && local.objects.length ? addedWallAreas(old, current, local.walls) : [];
    for (const item of local.objects) {
      for (const area of added) {
        if (shapeOverlapsBounds(item, position(item.origin, current.division), area)) {
          throw new Error('壁・塀が家具・景観と重なるため編集できません。');
        }
      }
      const error = objectPlacementError(local, item);
      if (error) {
        throw new Error(error);
      }
      result.objects++;
    }
    for (const pillar of local.pillars ?? []) {
      const error = pillarPlacementError(local, pillar);
      if (error) {
        throw new Error(error);
      }
      result.pillars++;
    }
    result.levels.push(l);
  }
  if (affected.size) {
    validateLayouts(root, affected);
    validateBasementExits(root, affected);
  }
  result.connections = affected.size;
  return result;
}
