import type { CellKey } from '../../models/map.ts';
/** 道路上の指定点を順番に結ぶ最短経路を求める。角を抜けない上下左右の接続を用いる。@param roads 通行可能セル @param stops 出発・経由・到着点 @returns 経路、到達不可ならnull */
export function findRegionRoute(roads: Set<CellKey>, stops: CellKey[]): CellKey[] | null {
  const route: CellKey[] = [];
  for (let i = 1; i < stops.length; i++) {
    const start = stops[i - 1], end = stops[i]; if (!roads.has(start) || !roads.has(end)) return null;
    const queue: CellKey[] = [start], previous = new Map<CellKey, CellKey | null>([[start, null]]);
    for (let head = 0; head < queue.length && !previous.has(end); head++) {
      const current = queue[head], [x, y] = current.split(',').map(Number);
      for (const [dx, dy] of [[1,0],[0,1],[-1,0],[0,-1]]) {
        const next: CellKey = `${x + dx},${y + dy}`; if (!roads.has(next) || previous.has(next)) continue;
        previous.set(next, current); queue.push(next);
      }
    }
    if (!previous.has(end)) return null;
    const segment: CellKey[] = []; let at: CellKey | null = end;
    while (at !== null) { segment.push(at); at = previous.get(at)!; }
    segment.reverse(); for (let j = i === 1 ? 0 : 1; j < segment.length; j++) route.push(segment[j]);
  }
  return route;
}

/** 地域の道路経路を分割セル中心間の距離にする。@param path 探索経路 @returns 分割セル単位の行程 */
export function regionRouteLength(path:readonly CellKey[]):number {return Math.max(0,path.length-1);}
