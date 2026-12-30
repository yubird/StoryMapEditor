/**
 * @file 経由順に沿って目的地側から到着費用の下限を求め、地域の経路探索を絞り込む。
 * @see [ルート探索](../../../docs/specs/L5/editor.route-search.md)
 */
import type { RoadCell, RoadGrid } from '../map/road-visibility.ts';
import type { WalkEdge } from '../map/region-route-search.ts';
import { coordinate, edgeLength, type Links, type WalkNode } from './network.ts';
import { pop, push } from './frontier.ts';

type Transfer = { from: number; edge: WalkEdge; length: number };
type Bound = { distances: Float64Array; boarding: Int32Array; alternate: Float64Array; limit: number };

/**
 * 道路の直進条件を緩めた逆向きの探索。各区間の開始候補まで確定すれば遠方の点は未確定のままでよい。
 * @param grid 道路の連結成分
 * @param links 実際に使える向きの移動
 * @param nodes 出発点・経由地・到着点
 * @param stations 経由駅のID
 * @param units 区間ごとの道路の単価
 * @param cost 道路以外の各辺の比較費用
 * @param entrances 徒歩でも到達できる駅の外部接続点
 * @returns 次の経由地と現在位置から残り費用の下限を引く関数。大きすぎる場合は省略
 */
export function journeyBounds(
  grid: RoadGrid,
  links: Links,
  nodes: WalkNode[],
  stations: (string | undefined)[],
  units: number[],
  cost: (edge: WalkEdge, length: number, next: number) => number,
  entrances?: (Set<WalkNode> | undefined)[],
) {
  // 広大な疎地図では道路の座標文字列の生成を避け、従来の直線距離を使う。
  const size = grid.cells.size;
  if (!size || !grid.dense) {
    return;
  }
  const other = new Map<WalkNode, number>();
  const byStation = new Map<string, number[]>();
  const incoming = new Map<number, Transfer[]>();
  /**
   * 道路以外の頂点も、同じ座標上の異なる乗車状態を区別して表に登録する。
   * @param node 頂点
   * @returns 添字
   */
  function index(node: WalkNode): number {
    const known = typeof node === 'string' ? grid.cells.get(node)?.index : undefined;
    if (known !== undefined) {
      return known;
    }
    const prior = other.get(node);
    if (prior !== undefined) {
      return prior;
    }
    const id = size + other.size;
    other.set(node, id);
    if (typeof node !== 'string' && node.stationId) {
      const list = byStation.get(node.stationId) ?? [];
      list.push(id);
      byStation.set(node.stationId, list);
    }
    return id;
  }
  for (const [node, edges] of links) {
    const from = index(node);
    for (const e of edges) {
      const to = index(e.to);
      const edge = { ...e, from: coordinate(node), to: coordinate(e.to) };
      const list = incoming.get(to) ?? [];
      list.push({ from, edge, length: edgeLength(edge) });
      incoming.set(to, list);
    }
  }
  const targets: number[][] = [];
  for (const [i, node] of nodes.entries()) {
    const station = stations[i];
    const ids = station ? [...(byStation.get(station) ?? [])] : [index(node)];
    for (const outside of entrances?.[i] ?? []) {
      ids.push(index(outside));
    }
    targets.push(ids);
  }
  // 駅の識別子は0を乗車制限なしとする整数に置き換える。経由地ごとの表は合計48MiBまで。
  const count = size + other.size;
  const stationNumbers = new Map<string, number>();
  for (const id of byStation.keys()) {
    stationNumbers.set(id, stationNumbers.size + 1);
  }
  const width =
    Float64Array.BYTES_PER_ELEMENT +
    (stationNumbers.size ? Float64Array.BYTES_PER_ELEMENT + Int32Array.BYTES_PER_ELEMENT : 0);
  if (count * (nodes.length - 1) * width > 48 * 1024 * 1024) {
    return;
  }
  const roads = [...grid.cells.values()];
  // 方眼に沿う道で長軸方向を重視し、短軸の係数は単位ベクトルになるように取る。
  const major = 0.99;
  const minor = Math.sqrt(1 - major * major);
  const bounds: Bound[] = [];
  for (let next = nodes.length - 1; next > 0; next--) {
    const distances = new Float64Array(count).fill(Infinity);
    const boarding = new Int32Array(stationNumbers.size ? count : 0);
    const alternate = new Float64Array(boarding.length).fill(Infinity);
    const otherStation = new Int32Array(boarding.length);
    const heap: { at: number; estimate: number; station: number }[] = [];
    const starts = new Set(targets[next - 1]);
    const unit = units[next];
    let limit = Infinity;
    /**
     * 改善した見積もりだけを登録する。
     * @param at 頂点
     * @param estimate 到着点までの費用
     * @param station 最初に乗る駅の番号。乗車制限がなければ0
     * @returns なし
     */
    function relax(at: number, estimate: number, station = 0): void {
      if (estimate < distances[at]) {
        if (boarding.length && station !== boarding[at]) {
          alternate[at] = distances[at];
          otherStation[at] = boarding[at];
        }
        distances[at] = estimate;
        if (boarding.length) {
          boarding[at] = station;
        }
      } else if (boarding[at] && station !== boarding[at] && estimate < alternate[at]) {
        alternate[at] = estimate;
        otherStation[at] = station;
      } else {
        return;
      }
      push(heap, { at, estimate, station });
    }
    for (const id of targets[next]) {
      const tail = bounds[next + 1];
      relax(id, tail ? Math.min(tail.limit, tail.distances[id]) : 0);
    }
    while (heap.length) {
      const { at, estimate, station } = pop(heap);
      if (estimate !== distances[at] || (boarding.length && station !== boarding[at])) {
        if (!boarding[at] || estimate !== alternate[at] || station !== otherStation[at]) {
          continue;
        }
      }
      if (starts.delete(at) && !starts.size) {
        limit = estimate;
        break;
      }
      const transfers = incoming.get(at);
      if (transfers) {
        for (const link of transfers) {
          // 降車直後の同駅再乗車を見積もりからも外す。異なる最初の乗車駅が二つあれば、
          // どの駅から降りてきても利用可能な最安の候補を選べる。
          const action = link.edge.station;
          const stationNumber = action ? stationNumbers.get(action.stationId)! : 0;
          if (action?.kind === 'alight' && station === stationNumber) {
            continue;
          }
          relax(
            link.from,
            estimate + cost(link.edge, link.length, next),
            action?.kind === 'board' ? stationNumber : action?.kind === 'alight' ? 0 : station,
          );
        }
      }
      const road = roads[at];
      if (!road) {
        continue;
      }
      // 直線を長軸方向に1セルずつ標本化すると短軸の増分は0か1。
      // 道路外1セルを飛ばせるよう2歩先も含める。長軸差a・短軸差bについて
      // major × a + minor × b は係数の二乗和が1なので必ず直線距離以下になる。
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const p = grid.get(road.x + dx, road.y + dy);
          if (
            !p ||
            p.group !== road.group ||
            (distances[p.index] <= estimate &&
              (!boarding[p.index] || boarding[p.index] === station || alternate[p.index] <= estimate))
          ) {
            continue;
          }
          const x = Math.abs(dx);
          const y = Math.abs(dy);
          relax(p.index, estimate + unit * (major * Math.max(x, y) + minor * Math.min(x, y)), station);
        }
      }
    }
    bounds[next] = { distances, limit, boarding, alternate };
  }
  /**
   * 逆探索の打切り時点で未確定なら、最後に確定した費用が下限になる。
   * @param next 次の経由地
   * @param node 現在の頂点
   * @param road 道路ならその索引
   * @param exited 直前の降車駅
   * @returns 費用の下限
   */
  return function lower(next: number, node: WalkNode, road?: RoadCell, exited?: string): number {
    const bound = bounds[next];
    if (!bound) {
      return 0;
    }
    const id = road?.index ?? index(node);
    return Math.min(
      bound.limit,
      exited && bound.boarding[id] === stationNumbers.get(exited) ? bound.alternate[id] : bound.distances[id],
    );
  };
}
