import { cloneDrawing } from '../../models/tile-layer.ts';
import { point, position } from '../../utils/grid.ts';
import { fixtureOffsets } from './document.ts';
import type { Floorplan, PlanWall } from './model.ts';

interface Interval {
  wall: PlanWall;
  low: number;
  high: number;
  horizontal: boolean;
  fixed: number;
}
/**
 * 部屋移動に関わる同一直線・同種の重なった壁を統合する。
 * @param source 配置候補
 * @param movingIds 移動した壁のID
 * @returns 統合済み候補、建具が競合すれば例外
 */
export function mergeRoomWalls(source: Floorplan, movingIds: Set<string>): Floorplan {
  const plan = cloneDrawing(source);
  const n = plan.division;
  const lines = new Map<string, Interval[]>();
  const replacements = new Map<string, PlanWall>();
  for (const wall of source.walls) {
    const a = position(wall.start, n);
    const b = position(wall.end, n);
    const horizontal = a.y === b.y;
    const fixed = horizontal ? a.y : a.x;
    const value = `${wall.kind}:${horizontal}:${fixed}`;
    const items = lines.get(value) ?? [];
    items.push({
      wall,
      horizontal,
      fixed,
      low: horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y),
      high: horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y),
    });
    lines.set(value, items);
  }
  for (const items of lines.values()) {
    items.sort(compare);
    let chain: Interval[] = [];
    let high = -Infinity;
    for (const item of items) {
      if (item.low >= high) {
        merge(chain);
        chain = [];
      }
      chain.push(item);
      high = Math.max(chain.length === 1 ? -Infinity : high, item.high);
    }
    merge(chain);
  }
  /**
   * 区間を物理位置順に並べる。
   * @param a 前区間
   * @param b 後区間
   * @returns 差
   */
  function compare(a: Interval, b: Interval): number {
    return a.low - b.low || a.high - b.high;
  }
  /**
   * 移動壁と既存壁が重なる区間をまとめ、建具を再基準化する。
   * @param chain 重なる壁
   * @returns なし
   */
  function merge(chain: Interval[]): void {
    let base: Interval | undefined;
    let moved = false;
    for (const item of chain) {
      if (movingIds.has(item.wall.id)) {
        moved = true;
      } else {
        base ??= item;
      }
    }
    if (chain.length < 2 || !base || !moved) {
      return;
    }
    const a = position(base.wall.start, n);
    const b = position(base.wall.end, n);
    const sign = Math.sign(b.x - a.x || b.y - a.y);
    const low = chain[0].low;
    let high = low;
    for (const item of chain) {
      high = Math.max(high, item.high);
    }
    const start = sign > 0 ? low : high;
    const end = sign > 0 ? high : low;
    const merged: PlanWall = {
      ...base.wall,
      start: point(base.horizontal ? start : base.fixed, base.horizontal ? base.fixed : start, n),
      end: point(base.horizontal ? end : base.fixed, base.horizontal ? base.fixed : end, n),
    };
    const origin = position(merged.start, n);
    const dx = base.horizontal ? sign : 0;
    const dy = base.horizontal ? 0 : sign;
    for (const item of chain) {
      replacements.set(item.wall.id, merged);
      const old = position(item.wall.start, n);
      for (let i = 0; i < plan.fixtures.length; i++) {
        if (source.fixtures[i].parentId === item.wall.id) {
          const fixture = plan.fixtures[i];
          const s = position(fixture.start, n);
          const e = position(fixture.end, n);
          const first = (old.x + s.x - origin.x) * dx + (old.y + s.y - origin.y) * dy;
          const last = (old.x + e.x - origin.x) * dx + (old.y + e.y - origin.y) * dy;
          fixture.parentId = merged.id;
          fixture.start = point(dx * Math.min(first, last), dy * Math.min(first, last), n);
          fixture.end = point(dx * Math.max(first, last), dy * Math.max(first, last), n);
        }
      }
    }
  }
  plan.walls = [];
  const emitted = new Set<string>();
  for (const wall of source.walls) {
    const result = replacements.get(wall.id) ?? wall;
    if (!emitted.has(result.id)) {
      plan.walls.push(structuredClone(result));
      emitted.add(result.id);
    }
  }
  for (let i = 0; i < plan.fixtures.length; i++) {
    for (let j = i + 1; j < plan.fixtures.length; j++) {
      const a = plan.fixtures[i];
      const b = plan.fixtures[j];
      if (a.parentId !== b.parentId) {
        continue;
      }
      const first = fixtureOffsets(a, n);
      const last = fixtureOffsets(b, n);
      if (first.start < last.end && last.start < first.end) {
        throw new Error('マージ先の建具が重なります。建具の位置や幅を調整してください。');
      }
    }
  }
  return plan;
}
