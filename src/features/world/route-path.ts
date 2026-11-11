import type { CellKey } from '../../models/map.ts';
import { cell, key } from '../../utils/grid.ts';

interface Entry { at: CellKey; distance: number; priority: number }

/** 探索予定のセルを推定総距離の小さい順に取り出す。 */
class Frontier {
  private entries: Entry[] = [];
  /** 候補をヒープへ追加する。@param entry 候補 @returns なし */
  push(entry: Entry): void {
    let i = this.entries.length; this.entries.push(entry);
    while (i > 0) { const parent = Math.floor((i - 1) / 2); if (this.entries[parent].priority <= entry.priority) break; this.entries[i] = this.entries[parent]; i = parent; }
    this.entries[i] = entry;
  }
  /** 最小の候補を取り出す。@param なし @returns 候補、空ならundefined */
  pop(): Entry | undefined {
    const first = this.entries[0], last = this.entries.pop(); if (!this.entries.length) return first;
    let i = 0;
    while (i * 2 + 1 < this.entries.length) {
      let child = i * 2 + 1; if (child + 1 < this.entries.length && this.entries[child + 1].priority < this.entries[child].priority) child++;
      if (last!.priority <= this.entries[child].priority) break; this.entries[i] = this.entries[child]; i = child;
    }
    this.entries[i] = last!; return first;
  }
}

/** 障害物なしの場合の8方向最短距離を求める。@param x 列差 @param y 行差 @returns 推定距離 */
function estimate(x: number, y: number): number { return Math.max(x, y) + (Math.SQRT2 - 1) * Math.min(x, y); }

/** 角で接する道路を含めて各通過点間の距離最短経路を求める。@param roads 通行可能セル @param stops 出発・経由・到着点 @returns 経路、到達不可ならnull */
export function findWorldRoute(roads: ReadonlySet<CellKey>, stops: readonly CellKey[]): CellKey[] | null {
  const result: CellKey[] = [];
  for (let index = 1; index < stops.length; index++) {
    const start = stops[index - 1], end = stops[index]; if (!roads.has(start) || !roads.has(end)) return null;
    const goal = cell(end), frontier = new Frontier(), distances = new Map<CellKey, number>([[start, 0]]), previous = new Map<CellKey, CellKey | null>([[start, null]]);
    frontier.push({ at: start, distance: 0, priority: 0 });
    let current: Entry | undefined;
    while ((current = frontier.pop())) {
      if (current.distance > distances.get(current.at)!) continue;
      if (current.at === end) break;
      const at = cell(current.at);
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const x = at.x + dx, y = at.y + dy, next = key(x, y); if (!roads.has(next)) continue;
        const distance = current.distance + (dx && dy ? Math.SQRT2 : 1); if (distance >= (distances.get(next) ?? Infinity)) continue;
        distances.set(next, distance); previous.set(next, current.at); frontier.push({ at: next, distance, priority: distance + estimate(Math.abs(goal.x - x), Math.abs(goal.y - y)) });
      }
    }
    if (!current || current.at !== end) return null;
    const segment: CellKey[] = []; let at: CellKey | null = end;
    while (at !== null) { segment.push(at); at = previous.get(at)!; }
    segment.reverse(); for (let i = index === 1 ? 0 : 1; i < segment.length; i++) result.push(segment[i]);
  }
  return result;
}

/** 経路の各セル中心間の実距離を合計する。@param path 経路 @returns 基準セル単位の距離 */
export function worldRouteDistance(path: readonly CellKey[]): number {
  let distance = 0;
  for (let i = 1; i < path.length; i++) { const a = cell(path[i - 1]), b = cell(path[i]); distance += Math.hypot(b.x - a.x, b.y - a.y); }
  return distance;
}
