import type { Cell, CellKey, GridPoint } from '../../models/map.ts';
import { key, position } from '../../utils/grid.ts';
import { shapeBounds } from '../placed-assets/shape-bounds.ts';

export interface IndexedShape {
  cells: CellKey[];
  origin?: GridPoint;
}
interface Entry {
  cells: CellKey[];
  length: number;
  x: number;
  y: number;
  order: number;
  blocks: CellKey[];
}
interface Index {
  entries: Map<IndexedShape, Entry>;
  blocks: Map<CellKey, Set<IndexedShape>>;
}
const indexes = new WeakMap<IndexedShape[], Index>();
const memberships = new WeakMap<CellKey[], { length: number; cells: Set<CellKey> }>();
const BLOCK = 64;
/**
 * 置換される形状配列の所属集合を再利用する。
 * @param cells 形状
 * @returns 読み取り専用の所属
 */
export function shapeMembership(cells: CellKey[]): ReadonlySet<CellKey> {
  let cached = memberships.get(cells);
  if (!cached || cached.length !== cells.length) {
    cached = { length: cells.length, cells: new Set(cells) };
    memberships.set(cells, cached);
  }
  return cached.cells;
}
/**
 * 旧形状の所属ブロックを取り除く。
 * @param index 索引
 * @param item 対象
 * @param entry 旧所属
 * @returns なし
 */
function remove(index: Index, item: IndexedShape, entry: Entry): void {
  for (const at of entry.blocks) {
    const block = index.blocks.get(at);
    block?.delete(item);
    if (!block?.size) {
      index.blocks.delete(at);
    }
  }
  index.entries.delete(item);
}
/**
 * 形状・原点の変わった対象だけ索引を更新し、ポインター付近を上から検索する。両モード共用。
 * @param items 描画順の対象
 * @param at 分割セル座標
 * @param division 分割数
 * @returns 最前面の対象
 */
export function shapeAt<T extends IndexedShape>(items: T[], at: Cell, division: number): T | undefined {
  let index = indexes.get(items);
  if (!index) {
    index = { entries: new Map(), blocks: new Map() };
    indexes.set(items, index);
  }
  const seen = new Set<IndexedShape>();
  for (let order = 0; order < items.length; order++) {
    const item = items[order];
    const p = item.origin ? position(item.origin, division) : { x: 0, y: 0 };
    const old = index.entries.get(item);
    seen.add(item);
    if (old && old.cells === item.cells && old.length === item.cells.length && old.x === p.x && old.y === p.y) {
      old.order = order;
      continue;
    }
    if (old) {
      remove(index, item, old);
    }
    const b = shapeBounds(item.cells);
    const entry: Entry = { cells: item.cells, length: item.cells.length, x: p.x, y: p.y, order, blocks: [] };
    for (let y = Math.floor((p.y + b.y) / BLOCK); y <= Math.floor((p.y + b.y + b.height - 1) / BLOCK); y++) {
      for (let x = Math.floor((p.x + b.x) / BLOCK); x <= Math.floor((p.x + b.x + b.width - 1) / BLOCK); x++) {
        const id = key(x, y);
        entry.blocks.push(id);
        let block = index.blocks.get(id);
        if (!block) {
          block = new Set();
          index.blocks.set(id, block);
        }
        block.add(item);
      }
    }
    index.entries.set(item, entry);
  }
  for (const [item, entry] of index.entries) {
    if (!seen.has(item)) {
      remove(index, item, entry);
    }
  }
  const x = Math.floor(at.x);
  const y = Math.floor(at.y);
  let found: T | undefined;
  let order = -1;
  for (const item of index.blocks.get(key(Math.floor(x / BLOCK), Math.floor(y / BLOCK))) ?? []) {
    const entry = index.entries.get(item)!;
    if (entry.order <= order || !shapeMembership(item.cells).has(key(x - entry.x, y - entry.y))) {
      continue;
    }
    found = item as T;
    order = entry.order;
  }
  return found;
}
