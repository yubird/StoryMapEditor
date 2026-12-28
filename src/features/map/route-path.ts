/**
 * @file 地域の道路・通常ルート・軌道ルート・トンネルをたどる行程を求める。
 * @see [ルート探索](../../../docs/specs/L5/editor.route-search.md)
 */
import { connectRail, type JourneyOptions, type Ride, type StationAction } from '../routing/rail-links.ts';
import { journeyBounds } from '../routing/journey-bounds.ts';
import { findJourney } from '../routing/journey.ts';
import { pop, push } from '../routing/frontier.ts';
import {
  connectLines,
  coordinate,
  edgeLength,
  lengthOf,
  type LineRoute,
  type Links,
  type WalkNode,
} from '../routing/network.ts';
import { RoadGrid, type RoadCell, visibleRoadCandidates } from './road-visibility.ts';
import type { Cell, CellKey } from '../../models/map.ts';
import { cell, key } from '../../utils/grid.ts';
import { tunnelPath, type EndpointTunnel } from '../tunnel/endpoints.ts';
import { closestTrackPoint } from '../track/line-geometry.ts';

/** 経路頂点は道路セル中心を整数とする分割座標。トンネルの頂点・投影点は小数も取る。 */
export interface WalkEdge {
  from: CellKey;
  to: CellKey;
  routeId?: string;
  ride?: Ride;
  station?: StationAction;
  path?: CellKey[];
  waitMinutes?: number;
  access?: boolean;
  tunnelId?: string;
  /** 地下区間の通過方向。道路中心と坑口を結ぶ区間では省略する。 */
  direction?: 'forward' | 'reverse';
  /** 坑口または地下区間へ入る前に表示する道路セル数。 */
  roadOffset?: number;
}
export interface RegionWalk {
  edges: WalkEdge[];
  roads: CellKey[];
  distance: number;
}
type Frontier = { at: WalkNode; preferred: number; cost: number; estimate: number };
const cardinal = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/**
 * 中心間の直線が内部を通るセルを順に走査する。格子点の同時通過では対角へ進む。
 * @param a 始点
 * @param b 終点
 * @param visit セルを訪れ続行可否を返す処理
 * @returns 終点まで通れたか
 */
function visitLine(a: Cell, b: Cell, visit: (x: number, y: number) => boolean): boolean {
  let x = a.x;
  let y = a.y;
  let crossedX = 1;
  let crossedY = 1;
  const dx = Math.abs(b.x - x);
  const dy = Math.abs(b.y - y);
  const sx = Math.sign(b.x - x);
  const sy = Math.sign(b.y - y);
  while (visit(x, y)) {
    if (x === b.x && y === b.y) {
      return true;
    }
    const tx = crossedX * dy;
    const ty = crossedY * dx;
    if (tx <= ty) {
      x += sx;
      crossedX += 2;
    }
    if (ty <= tx) {
      y += sy;
      crossedY += 2;
    }
  }
  return false;
}

/**
 * クリック位置を坑口または内部の折れ線へ投影する。
 * @param tunnels 地域のトンネル
 * @param point 図面の分割座標
 * @param tolerance 許容距離
 * @returns 道路中心と同じ基準の経路頂点
 */
export function tunnelRouteStop(
  tunnels: readonly EndpointTunnel[],
  point: Cell,
  tolerance: number,
): CellKey | undefined {
  let best: Cell | undefined;
  let limit = tolerance;
  for (const t of tunnels) {
    if (!t.controls) {
      continue;
    }
    const path = tunnelPath(t);
    for (let i = 1; i < path.length; i++) {
      const p = closestTrackPoint({ start: path[i - 1], end: path[i] }, point);
      if (!p) {
        continue;
      }
      const d = Math.hypot(p.x - point.x, p.y - point.y);
      if (d <= limit) {
        best = p;
        limit = d;
      }
    }
  }
  return best && key(best.x - 0.5, best.y - 0.5);
}

/**
 * 指定点に近い坑口・地下経路か道路中心を選ぶ。
 * @param tunnels トンネル
 * @param point 分割座標
 * @param at 地表セル
 * @param road 道路か
 * @param tolerance 投影余白
 * @returns 採用頂点
 */
export function regionWalkStop(
  tunnels: readonly EndpointTunnel[],
  point: Cell,
  at: CellKey,
  road: boolean,
  tolerance: number,
): CellKey | undefined {
  const center = cell(at);
  const radius = road ? Math.min(tolerance, Math.hypot(point.x - center.x - 0.5, point.y - center.y - 0.5)) : tolerance;
  return tunnelRouteStop(tunnels, point, radius) ?? (road ? at : undefined);
}

/**
 * 坑口と道の接続、制御点、内部経由点を双方向の区間にする。
 * @param roads 道路
 * @param stops 指定順の地点
 * @param tunnels 確定済みトンネル
 * @returns 頂点別の隣接区間
 */
function tunnelLinks(roads: Set<CellKey>, stops: CellKey[], tunnels: readonly EndpointTunnel[]): Links {
  const links: Links = new Map();
  /**
   * 2頂点を両方向でつなぐ。
   * @param a 始点
   * @param b 終点
   * @param tunnelId トンネルID
   * @param internal 内部の始点から終点に向かう区間か
   * @returns なし
   */
  function join(a: CellKey, b: CellKey, tunnelId: string, internal = false): void {
    if (a === b) {
      return;
    }
    for (const [from, to] of [
      [a, b],
      [b, a],
    ]) {
      const edges = links.get(from) ?? [];
      edges.push({ to, tunnelId, direction: internal ? (from === a ? 'forward' : 'reverse') : undefined });
      links.set(from, edges);
    }
  }
  for (const tunnel of tunnels) {
    if (!tunnel.controls) {
      continue;
    }
    const path = tunnelPath(tunnel);
    for (const portal of [path[0], path[path.length - 1]]) {
      const at = key(portal.x - 0.5, portal.y - 0.5);
      for (let x = Math.ceil(portal.x) - 1; x <= Math.floor(portal.x); x++) {
        for (let y = Math.ceil(portal.y) - 1; y <= Math.floor(portal.y); y++) {
          const road = key(x, y);
          if (roads.has(road)) {
            join(road, at, tunnel.id);
          }
        }
      }
    }
    for (let i = 1; i < path.length; i++) {
      const start = path[i - 1];
      const end = path[i];
      const nodes = [
        { at: key(start.x - 0.5, start.y - 0.5), offset: 0 },
        { at: key(end.x - 0.5, end.y - 0.5), offset: Math.hypot(end.x - start.x, end.y - start.y) },
      ];
      for (const at of stops) {
        if (roads.has(at)) {
          continue;
        }
        const p = cell(at);
        p.x += 0.5;
        p.y += 0.5;
        const projected = closestTrackPoint({ start, end }, p);
        if (projected && Math.hypot(projected.x - p.x, projected.y - p.y) < 1e-8) {
          nodes.push({ at, offset: Math.hypot(p.x - start.x, p.y - start.y) });
        }
      }
      nodes.sort(
        /**
         * 始点からの距離で順序を決める。
         * @param a 頂点
         * @param b 頂点
         * @returns 距離差
         */
        (a, b) => a.offset - b.offset,
      );
      for (let j = 1; j < nodes.length; j++) {
        join(nodes[j - 1].at, nodes[j].at, tunnel.id, true);
      }
    }
  }
  return links;
}

/**
 * 辺でつながる道路内の計測線とトンネルの実距離で、指定順を保つ最短行程を探索する。
 * @param source 道路、または探索用に初期化した道路索引
 * @param stops 指定順の頂点
 * @param tunnels 地域トンネル
 * @param lines 設定ルート
 * @param stopRouteIds 各地点で選択した設定ルートのID（道路・地下は未指定）
 * @param options 地域の探索条件と駅・軌道の接続情報
 * @returns 行程、到達不可はnull
 */
export function findRegionWalk(
  source: Set<CellKey> | RoadGrid,
  stops: CellKey[],
  tunnels: readonly EndpointTunnel[] = [],
  lines: LineRoute[] = [],
  stopRouteIds: (string | undefined)[] = [],
  options?: JourneyOptions,
): RegionWalk | null {
  const grid = source instanceof RoadGrid ? source : new RoadGrid(source);
  const roads = grid.roads;
  const links = tunnelLinks(
    roads,
    stops.filter(
      /**
       * 地下・道路の指定を残す。
       * @param at 位置
       * @param i 順番
       * @returns 採否
       */
      (at, i) => !stopRouteIds[i] && !options?.stopStationIds[i],
    ),
    tunnels,
  );
  const positions = new Map<CellKey, Cell>();
  /**
   * 頂点の座標を一度だけ復元する。
   * @param at セルキー
   * @returns 座標
   */
  function position(at: CellKey): Cell {
    let p = grid.cells.get(at) ?? positions.get(at);
    if (!p) {
      p = cell(at);
      positions.set(at, p);
    }
    return p;
  }
  /**
   * 道路外を一分割セルまで許す直線か調べる。
   * @param a 道路中心
   * @param b 道路中心
   * @returns 通過可否
   */
  function visible(a: Cell, b: Cell): boolean {
    const region = grid.get(a.x, a.y)!.group;
    let outside = 0;
    return visitLine(
      a,
      b,
      /**
       * セル内部の通過を数える。
       * @param x 横
       * @param y 縦
       * @returns 続けるか
       */
      (x, y) => grid.get(x, y)?.group === region || ++outside <= 1,
    );
  }
  const vertices = new Map<CellKey, WalkNode>();
  const nodes = connectLines(links, roads, lines, stops, stopRouteIds, vertices);
  const waypoint = options?.stopStationIds.some(Boolean);
  const rail = options && options.railRoutes.length > 0;
  if (waypoint && !rail) {
    return null;
  }
  if (rail) {
    connectRail(links, roads, vertices, lines, options);
  }
  /**
   * 道路側の連結成分を返す。
   * @param node 頂点
   * @returns 道路成分
   */
  function component(node: WalkNode) {
    return typeof node === 'string' ? grid.cells.get(node)?.group : undefined;
  }
  const mixed = options && (rail || ((options.priority === 'time' || stops.length > 2) && lines.length > 0));
  const edges = mixed ? findJourney(grid, links, nodes, lines, stopRouteIds, options, visible) : [];
  if (!edges) {
    return null;
  }
  for (let i = 1; !mixed && i < stops.length; i++) {
    const start = nodes[i - 1];
    const end = nodes[i];
    const goal = position(coordinate(end));
    if ((!component(start) && !links.has(start)) || (!component(end) && !links.has(end))) {
      return null;
    }
    if (!links.size && component(start) !== component(end)) {
      return null;
    }
    // 目標まで直進できるときは逆探索の準備を省く。短い区間は従来の直線距離だけで十分。
    const origin = position(coordinate(start));
    const lower =
      grid.cells.size >= 256 &&
      lengthOf(origin, goal) > 32 &&
      !(component(start) && component(start) === component(end) && visible(origin, goal))
        ? journeyBounds(
            grid,
            links,
            [start, end],
            [],
            [0, 1],
            /**
             * 距離優先では地下や設定ルートも実長を使う。
             * @param _edge 移動区間
             * @param length 区間長
             * @returns 比較用の距離
             */
            (_edge, length) => length,
          )
        : undefined;
    if (lower?.(1, start) === Infinity) {
      return null;
    }
    const previous = new Map<WalkNode, { node: WalkNode; edge: WalkEdge }>();
    const costs = new Map<WalkNode, number>([[start, 0]]);
    const preferred = new Map<WalkNode, number>([[start, 0]]);
    const heap: Frontier[] = [{ at: start, cost: 0, estimate: 0, preferred: 0 }];
    while (heap.length) {
      const current = pop(heap);
      if (current.estimate > (costs.get(end) ?? Infinity) + 1e-9) {
        break;
      }
      if (current.at === end) {
        if (!lines.length) {
          break;
        }
        continue;
      }
      if (current.cost !== costs.get(current.at) || current.preferred !== preferred.get(current.at)) {
        continue;
      }
      const p = position(coordinate(current.at));
      const group = component(current.at);
      /**
       * 同距離なら設定ルートの採用距離が長い方を残す。
       * @param to 接続先
       * @param link 道路以外の区間
       * @param candidate 列挙済みの道路
       * @returns なし
       */
      function relax(to: WalkNode, link?: Omit<WalkEdge, 'from' | 'to'>, candidate?: RoadCell): void {
        const q = candidate ?? position(coordinate(to));
        const length = Math.hypot(q.x - p.x, q.y - p.y);
        const cost = current.cost + length;
        const used = current.preferred + (link?.routeId ? length : 0);
        const old = candidate?.leg === i ? candidate.cost : (costs.get(to) ?? Infinity);
        if (cost > old + 1e-9 || (cost >= old - 1e-9 && used <= (preferred.get(to) ?? 0) + 1e-9)) {
          return;
        }
        const estimate = cost + Math.max(Math.hypot(q.x - goal.x, q.y - goal.y), lower?.(1, to, candidate) ?? 0);
        if (estimate === Infinity) {
          return;
        }
        if (estimate > (costs.get(end) ?? Infinity) + 1e-9 || (!link && !visible(p, q))) {
          return;
        }
        const road = candidate ?? (typeof to === 'string' ? grid.cells.get(to) : undefined);
        if (road) {
          road.leg = i;
          road.cost = cost;
        }
        costs.set(to, cost);
        preferred.set(to, used);
        previous.set(to, { node: current.at, edge: { ...link, from: coordinate(current.at), to: coordinate(to) } });
        push(heap, { at: to, cost, estimate, preferred: used });
      }
      const direct = group && group === component(end) && visible(p, goal);
      if (direct) {
        relax(end);
        if (!lines.length) {
          continue;
        }
      }
      for (const edge of links.get(current.at) ?? []) {
        relax(edge.to, edge);
      }
      if (group) {
        visibleRoadCandidates(
          grid.cells.get(coordinate(current.at))!,
          grid,
          /**
           * 同じ道路連結成分の候補を比較する。
           * @param to 候補
           * @returns なし
           */
          to => {
            // 直線距離の下限だけで既知の費用を超える場合は、座標や経路表の参照を省く。
            if (to.leg === i) {
              const minimum = current.cost + Math.max(Math.abs(p.x - to.x), Math.abs(p.y - to.y));
              if (lines.length ? minimum > to.cost + 1e-9 : minimum >= to.cost - 1e-9) {
                return;
              }
            }
            relax(to.at, undefined, to);
          },
        );
      }
    }
    if (!costs.has(end)) {
      return null;
    }
    const leg: WalkEdge[] = [];
    for (let at = end; at !== start; ) {
      const entry = previous.get(at)!;
      leg.push(entry.edge);
      at = entry.node;
    }
    leg.reverse();
    for (const edge of leg) {
      edges.push(edge);
    }
  }
  const painted: CellKey[] = [];
  let distance = 0;
  for (const edge of edges) {
    const a = position(edge.from);
    const b = position(edge.to);
    distance += edge.path ? edgeLength(edge) : Math.hypot(b.x - a.x, b.y - a.y);
    if (edge.routeId || edge.access || edge.ride || edge.station) {
      edge.roadOffset = painted.length;
      continue;
    }
    if (edge.tunnelId) {
      if (roads.has(edge.from) && painted.at(-1) !== edge.from) {
        painted.push(edge.from);
      }
      edge.roadOffset = painted.length;
      if (roads.has(edge.to) && painted.at(-1) !== edge.to) {
        painted.push(edge.to);
      }
      continue;
    }
    let previous = edge.from;
    visitLine(
      a,
      b,
      /**
       * 計測線が次に触れる道路まで、辺で接続した道路セルを表示する。
       * @param x 列
       * @param y 行
       * @returns 続行
       */
      (x, y) => {
        const at = key(x, y);
        if (grid.cells.get(at)?.group !== grid.cells.get(edge.from)?.group) {
          return true;
        }
        if (painted.at(-1) !== previous) {
          painted.push(previous);
        }
        if (at !== previous) {
          appendRoadConnection(painted, previous, at, roads);
        }
        previous = at;
        return true;
      },
    );
  }
  return { edges, roads: painted, distance };
}

/**
 * 計測線が角や道路外を通った部分でも、地上の表示は辺でつながる道路セルで補う。
 * @param painted 表示中の道路列
 * @param from 前の道路
 * @param to 次の道路
 * @param roads 全道路
 * @returns なし
 */
function appendRoadConnection(painted: CellKey[], from: CellKey, to: CellKey, roads: Set<CellKey>): void {
  const a = cell(from);
  const b = cell(to);
  if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1) {
    painted.push(to);
    return;
  }
  const queue = [from];
  const previous = new Map<CellKey, CellKey>([[from, from]]);
  for (let i = 0; i < queue.length && !previous.has(to); i++) {
    const at = queue[i];
    const p = cell(at);
    for (const [dx, dy] of cardinal) {
      const next = key(p.x + dx, p.y + dy);
      if (roads.has(next) && !previous.has(next)) {
        queue.push(next);
        previous.set(next, at);
      }
    }
  }
  const segment: CellKey[] = [];
  for (let at = to; at !== from; at = previous.get(at)!) {
    segment.push(at);
  }
  for (let i = segment.length - 1; i >= 0; i--) {
    painted.push(segment[i]);
  }
}

/**
 * 道路だけの計測頂点を指定順に返す。
 * @param roads 道路
 * @param stops 出発・経由・到着点
 * @returns 計測線の頂点、到達不可ならnull
 */
export function findRegionRoute(roads: Set<CellKey>, stops: CellKey[]): CellKey[] | null {
  const walk = findRegionWalk(roads, stops);
  return (
    walk &&
    (walk.edges.length
      ? [
          walk.edges[0].from,
          ...walk.edges.map(
            /**
             * 区間終点を得る。
             * @param edge 区間
             * @returns 終点
             */
            edge => edge.to,
          ),
        ]
      : [])
  );
}
/**
 * 計測頂点間の実距離を合計する。
 * @param path 計測頂点
 * @returns 分割セル単位の距離
 */
export function regionRouteLength(path: readonly CellKey[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const a = cell(path[i - 1]);
    const b = cell(path[i]);
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return total;
}
