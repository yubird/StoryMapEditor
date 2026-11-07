import type { Cell, CellKey } from '../../models/map.ts';
import { cell, key } from '../../utils/grid.ts';

/** 道のセル集合から隧道候補の中心経路を求める。@param roads 道のセル集合 @param start 入口セル @param end 出口セル @returns 中心寄りの連続経路、到達できない場合はnull */
export function roadTunnelPath(roads: ReadonlySet<CellKey>, start: CellKey, end: CellKey): Cell[] | null {
  if (!roads.has(start) || !roads.has(end) || start === end) return null;
  const boundary = new Map<CellKey, number>(), queue: CellKey[] = [];
  for (const value of roads) {
    const p = cell(value);
    if (neighbors(p).some(/** 隣接先が道の外か調べる。@param at 隣接セル @returns 道の外ならtrue */ at => !roads.has(at))) { boundary.set(value, 1); queue.push(value); }
  }
  for (let i = 0; i < queue.length; i++) {
    const value = queue[i], distance = boundary.get(value)!;
    for (const next of neighbors(cell(value))) if (roads.has(next) && !boundary.has(next)) { boundary.set(next, distance + 1); queue.push(next); }
  }
  const open: { value: CellKey; cost: number }[] = [], costs = new Map<CellKey, number>([[start, 0]]), previous = new Map<CellKey, CellKey>();
  push({ value: start, cost: 0 });
  while (open.length) {
    const current = pop()!; if (current.cost !== costs.get(current.value)) continue; if (current.value === end) break;
    const at = cell(current.value);
    for (const next of routeNeighbors(at, roads)) {
      const p = cell(next), step = Math.hypot(p.x - at.x, p.y - at.y);
      const score = current.cost + step * (1 + 2 / (boundary.get(next) ?? 1));
      if (score >= (costs.get(next) ?? Infinity)) continue;
      costs.set(next, score); previous.set(next, current.value); push({ value: next, cost: score });
    }
  }
  if (!costs.has(end)) return null;
  const path: Cell[] = []; let current = end;
  while (true) { const at = cell(current); path.push({ x: at.x + .5, y: at.y + .5 }); if (current === start) break; current = previous.get(current)!; }
  return path.reverse();
  /** 優先度付きキューへ候補を追加する。@param item 経路候補 @returns なし */
  function push(item: { value: CellKey; cost: number }): void {
    let i = open.length; open.push(item);
    while (i > 0) { const parent = (i - 1) >> 1; if (open[parent].cost <= item.cost) break; open[i] = open[parent]; i = parent; } open[i] = item;
  }
  /** 最小コストの候補を取り出す。@param なし @returns 候補、空ならundefined */
  function pop(): { value: CellKey; cost: number } | undefined {
    if (!open.length) return undefined; const result = open[0], last = open.pop()!; if (!open.length) return result;
    let i = 0; while (i * 2 + 1 < open.length) { let child = i * 2 + 1; if (child + 1 < open.length && open[child + 1].cost < open[child].cost) child++; if (open[child].cost >= last.cost) break; open[i] = open[child]; i = child; } open[i] = last; return result;
  }
}

/** 上下左右の隣接セルを順に返す。@param at 基準セル @returns 隣接するセルキー */
function neighbors(at: Cell): CellKey[] { return [key(at.x, at.y - 1), key(at.x - 1, at.y), key(at.x + 1, at.y), key(at.x, at.y + 1)]; }

/** 角だけ接する飛び移りを避けて斜めも含む候補を返す。@param at 基準セル @param roads 道路集合 @returns 接続候補 */
function routeNeighbors(at: Cell, roads: ReadonlySet<CellKey>): CellKey[] {
  const result: CellKey[] = []; for (const [dx,dy] of [[0,-1],[-1,0],[1,0],[0,1],[-1,-1],[1,-1],[-1,1],[1,1]]) { const next = key(at.x+dx,at.y+dy); if (!roads.has(next)) continue; if (dx && dy && !roads.has(key(at.x+dx,at.y)) && !roads.has(key(at.x,at.y+dy))) continue; result.push(next); } return result;
}
