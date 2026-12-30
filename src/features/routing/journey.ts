/**
 * @file 駅での停車と地上の経由順を保ち、距離・時間・乗り換え回数で地域の行程を選ぶ。
 * @see [ルート探索](../../../docs/specs/L5/editor.route-search.md)
 */
import type { WalkEdge } from '../map/region-route-search.ts';
import { visibleRoadCandidates, type RoadGrid, type RoadCell } from '../map/road-visibility.ts';
import { cell } from '../../utils/grid.ts';
import { journeyBounds } from './journey-bounds.ts';
import { pop, push } from './frontier.ts';
import {
  coordinate,
  edgeLength,
  journeyClock,
  lengthOf,
  type LineRoute,
  type WalkNode,
  type Links,
} from './network.ts';
import { preferenceGroups, preferenceIds, type PreferredLeg } from './preferences.ts';
import { walking } from './travel-mode.ts';
import type { JourneyOptions } from './rail-links.ts';

// 優先する移動手段の探索上の重み。実際の行程には反映しない。
const preferredWeight = 0.2;

interface Candidate {
  node: WalkNode;
  next: number;
  distance: number;
  minutes: number;
  transfers: number;
  mustRide?: boolean;
  deviated?: boolean;
  cost: number;
  estimate: number;
  exited?: string;
  previous?: Candidate;
  edge?: WalkEdge;
}

/**
 * 乗車状態を保ったまま経由駅を通過できるよう、次の経由地の番号も探索状態に含める。
 * @param grid 道路索引
 * @param links 地下、通常ルート、駅、軌道の隣接表
 * @param nodes 出発・経由・到着の頂点
 * @param lines 通常ルート
 * @param stopRouteIds 通常ルート上の指定地点
 * @param options 探索条件
 * @param visible 道路上の直進可否
 * @param entrances 駅で徒歩経由できる接続点
 * @param legEnds 採用した行程の区間境界の出力先
 * @returns 経路または到達不能
 */
export function findJourney(
  grid: RoadGrid,
  links: Links,
  nodes: WalkNode[],
  lines: LineRoute[],
  stopRouteIds: (string | undefined)[],
  options: JourneyOptions,
  visible: (a: RoadCell, b: RoadCell) => boolean,
  entrances: Map<string, Set<WalkNode>>,
  legEnds: number[],
): WalkEdge[] | null {
  const stations = options.stopStationIds;
  const viaOutside: (Set<WalkNode> | undefined)[] = [];
  const flexible = new Set<number>();
  const neutral = new Set<number>();
  let selected: (PreferredLeg | undefined)[] = [];
  if (options.preferredRoutes) {
    if (options.preferredRoutes.length) {
      if (!options.regionSpan) {
        throw new Error('優先ルートの比較には地域の広さが必要です。');
      }
      const points = nodes.map(
        /**
         * 画面と同じ地点情報で指定範囲を検証する。
         * @param node 探索点
         * @param i 指定順
         * @returns 地点
         */
        (node, i) => ({ at: coordinate(node), stationId: stations[i], routeId: stopRouteIds[i] }),
      );
      const groups = preferenceGroups(points, options.railRoutes, lines, options.modes);
      selected = preferenceIds(options.preferredRoutes, groups, points, options.stations);
    }
    for (let i = 1; i < nodes.length; i++) {
      if ((stations[i - 1] && stations[i]) || (stopRouteIds[i - 1] && stopRouteIds[i])) {
        neutral.add(i);
        flexible.add(i - 1);
        flexible.add(i);
      }
    }
    for (const i of flexible) {
      const id = stations[i];
      if (id) {
        viaOutside[i] = entrances.get(id);
      }
    }
  }
  const time = options.priority === 'time';
  const minutes = journeyClock({ routes: lines, modes: options.modes }, options.meters);
  const lineModes = new Map<string, string>();
  for (const line of lines) {
    lineModes.set(line.id, line.travelModeId);
  }
  // 区間の終点番号で参照する。地上の経由地は、そこへ向かう区間も徒歩を優先する。
  const preferred: Set<string>[] = [];
  const railOnly: boolean[] = [];
  const walkCost = time ? minutes({}, 1, 1) : 1;
  // 選択区間を外れる費用は地域の長辺の半分。時間優先では標準徒歩の分数に換算する。
  // 選択していない場合の従来の重みと重複させず、実際の距離・所要時間にも含めない。
  const deviationCost = (walkCost * (options.regionSpan ?? 0)) / 2;
  const roadCosts: number[] = [];
  for (let next = 1; next < nodes.length; next++) {
    const modes = new Set<string>();
    const station = options.stopStationIds[next - 1];
    if (neutral.has(next)) {
      preferred[next] = modes;
      roadCosts[next] = walkCost;
      continue;
    }
    railOnly[next] = !!station && !!options.stopStationIds[next];
    if (next < nodes.length - 1 && !options.stopStationIds[next] && !stopRouteIds[next]) {
      modes.add(walking.id);
    } else if (next > 1 && !flexible.has(next - 1)) {
      if (station) {
        for (const route of options.railRoutes) {
          for (const stop of route.stops) {
            if (stop.stationId === station && !stop.pass) {
              modes.add(route.travelModeId);
            }
          }
        }
      } else if (stopRouteIds[next - 1]) {
        for (const link of links.get(nodes[next - 1]) ?? []) {
          if (link.routeId) {
            modes.add(lineModes.get(link.routeId)!);
          }
        }
      } else {
        modes.add(walking.id);
      }
    }
    preferred[next] = modes;
    roadCosts[next] = walkCost * (modes.has(walking.id) ? preferredWeight : 1);
  }
  // 残りを最速で直進した場合の下限。優先手段による割引を含め、過大評価しない。
  let minimum = walkCost;
  if (time) {
    for (const edges of links.values()) {
      for (const edge of edges) {
        if (edge.routeId || edge.ride) {
          minimum = Math.min(minimum, minutes({ routeId: edge.routeId, ride: edge.ride }, 1, 1));
        }
      }
    }
  }
  if (nodes.length > 2 || selected.length) {
    minimum *= preferredWeight;
  }
  /**
   * 順方向の行程と逆方向の下限計算で同じ区間費用を使う。
   * @param edge 移動区間
   * @param length 区間の長さ
   * @param next 次の経由地
   * @param elapsed 算出済みの時間
   * @returns 比較用の費用。利用できない区間は無限大
   */
  function price(edge: WalkEdge, length: number, next: number, elapsed = minutes(edge, length, 1)): number {
    // 連続する経由駅の間では乗車を継続するか、同じ駅の構内で乗り換える。
    if (railOnly[next] && !edge.ride && edge.station?.kind !== 'transfer') {
      return Infinity;
    }
    const mode = edge.ride?.travelModeId ?? (edge.routeId ? lineModes.get(edge.routeId)! : walking.id);
    const weight = preferred[next].has(mode) ? preferredWeight : 1;
    // 優先するのは移動分だけ。継続乗車の停車と乗り換えは設定した分数をそのまま比較する。
    const wait = edge.waitMinutes ?? 0;
    return time ? (elapsed - wait) * weight + wait : length * weight;
  }
  const best: Map<WalkNode, Candidate[]>[] = [];
  const boarding: Map<WalkNode, Candidate[]>[] = [];
  const alternatives: Map<WalkNode, Candidate[]>[] = [];
  /**
   * 道路から通常ルートの経由点に着いた候補は、次にそのルートに乗るまで分ける。
   * @param next 次の経由地
   * @param mustRide 接続ルートの利用が必要か
   * @param deviated この区間で優先ルートを既に外れたか
   * @returns その状態での候補表
   */
  function labels(next: number, mustRide?: boolean, deviated?: boolean): Map<WalkNode, Candidate[]> {
    if (deviated) {
      return (alternatives[next] ??= new Map());
    }
    return mustRide ? (boarding[next] ??= new Map()) : best[next];
  }
  for (const node of nodes) {
    if (
      !options.stopStationIds[best.length] &&
      !links.has(node) &&
      !(typeof node === 'string' && grid.cells.has(node))
    ) {
      return null;
    }
    best.push(new Map());
  }
  best.push(new Map());
  /**
   * 同じ駅前に出発点や到着点を置いたときも、引き返さず経由済みにする。
   * @param node 現在位置
   * @param next 次の指定順
   * @returns 未到達の地点番号
   */
  function advance(node: WalkNode, next: number): number {
    while (next < nodes.length) {
      const station = stations[next];
      if (
        station
          ? (typeof node === 'string' || node.stationId !== station) && !viaOutside[next]?.has(node)
          : node !== nodes[next]
      ) {
        break;
      }
      next++;
    }
    return next;
  }
  const start: Candidate = {
    node: nodes[0],
    next: advance(nodes[0], 1),
    distance: 0,
    minutes: 0,
    transfers: 0,
    cost: 0,
    estimate: 0,
  };
  const goal = cell(coordinate(nodes.at(-1)!));
  const lower = journeyBounds(grid, links, nodes, options.stopStationIds, roadCosts, price, viaOutside);
  if (lower?.(start.next, start.node) === Infinity) {
    return null;
  }
  best[start.next].set(start.node, [start]);
  const heap = [start];
  const epsilon = 1e-9;
  let result: Candidate | undefined;
  /**
   * 丸める前の値で比較し、同じなら最初の候補を保つ。
   * @param a 候補
   * @param b 比較対象
   * @returns 優先する方を負とする差
   */
  function compare(a: Candidate, b: Candidate): number {
    const length = a.distance - b.distance;
    const duration = a.minutes - b.minutes;
    const first = a.cost - b.cost;
    const second = time ? length : duration;
    return Math.abs(first) > epsilon ? first : Math.abs(second) > epsilon ? second : a.transfers - b.transfers;
  }
  while (heap.length) {
    const current = pop(heap);
    if (result && current.estimate > result.estimate + epsilon) {
      break;
    }
    if (!labels(current.next, current.mustRide, current.deviated).get(current.node)?.includes(current)) {
      continue;
    }
    // 地上の経由地では降車駅の制約が消える。接続ルートの利用も済んだ候補があれば、
    // それより高い費用で同じ経由地を目指す探索はここで打ち切る。
    if (current.next < nodes.length - 1 && !options.stopStationIds[current.next]) {
      const reached = best[current.next + 1].get(nodes[current.next])?.[0];
      if (reached && current.cost > reached.cost + epsilon) {
        continue;
      }
    }
    const from = coordinate(current.node);
    const road = typeof current.node === 'string' ? grid.cells.get(current.node) : undefined;
    /**
     * 区間を延ばし、経由条件を満たした場合だけ次の地点に進める。
     * @param node 接続先
     * @param link 道路以外の移動
     * @param point 道路上の候補座標
     * @returns なし
     */
    function relax(node: WalkNode, link?: Omit<WalkEdge, 'from' | 'to'>, point?: RoadCell): void {
      if (current.mustRide && !link?.routeId) {
        return;
      }
      const action = link?.station;
      // 降りて同じ駅にすぐ入り直しても、停車・乗り換え時間を省略できない。
      if (action?.kind === 'board' && action.stationId === current.exited) {
        return;
      }
      const stationId = options.stopStationIds[current.next];
      const next = advance(node, current.next);
      const reached = next !== current.next;
      // 地上の経由地まで実際に出向いた場合は、同じ駅からの再乗車も許す。
      const exited =
        action?.kind === 'board' || (reached && !stationId)
          ? undefined
          : action?.kind === 'alight'
            ? action.stationId
            : current.exited;
      const to = coordinate(node);
      const edge = { ...link, from, to };
      const length = road && point ? lengthOf(road, point) : edgeLength(edge);
      const distance = current.distance + length;
      const elapsed = minutes(edge, length, 1);
      const duration = current.minutes + elapsed;
      const mustRide =
        reached && next < nodes.length && !!stopRouteIds[next - 1] && !flexible.has(next - 1) && !edge.routeId;
      const transfers = current.transfers + Number(action?.kind === 'transfer');
      // 始点駅での乗車・乗り換えは優先ルートへの接続。途中で外れたらこの区間で一度だけ加算する。
      const target = selected[current.next];
      const boardingAtStart = action && action.stationId === stations[current.next - 1] && action.kind !== 'alight';
      const routeId = edge.ride?.id ?? edge.routeId;
      // 登録徒歩で乗り場に向かう間と降り場から先は、同じ側にいる限り優先を保つ。
      const side = target?.approaches?.get(from);
      const approach =
        side !== undefined &&
        edge.routeId &&
        lineModes.get(edge.routeId) === walking.id &&
        target?.approaches?.get(to) === side;
      const leaves =
        !!target && !current.deviated && !boardingAtStart && !approach && (!routeId || !target.ids.has(routeId));
      const deviated = !reached && (current.deviated || leaves);
      const cost = current.cost + price(edge, length, current.next, elapsed) + (leaves ? deviationCost : 0);
      if (cost === Infinity || (result && cost > result.cost + epsilon)) {
        return;
      }
      const table = labels(next, mustRide, deviated);
      const saved = table.get(node) ?? [];
      // 道路の見通し検査と履歴の生成を、改善し得る候補だけに絞る。
      const first = saved[0];
      if (first && (!first.exited || first.exited === exited) && cost > first.cost + epsilon) {
        return;
      }
      const remaining = lengthOf(point ?? cell(to), goal);
      const estimate = cost + Math.max(remaining * minimum, lower?.(next, node, point, exited) ?? 0);
      if (estimate === Infinity) {
        return;
      }
      if (result && estimate > result.cost + epsilon) {
        return;
      }
      const candidate: Candidate = {
        node,
        next,
        distance,
        minutes: duration,
        mustRide,
        deviated,
        transfers,
        cost,
        estimate,
        previous: current,
        edge,
        exited,
      };
      const keep: Candidate[] = [];
      for (const prior of saved) {
        if (prior.exited === exited || !prior.exited) {
          if (compare(prior, candidate) <= 0) {
            return;
          }
        }
        if (prior.exited !== exited) {
          keep.push(prior);
        }
      }
      // 次の乗車で除外されるのは直前の降車駅だけ。別の駅から来た次点まであれば十分。
      if (keep.length === 2 && compare(keep[1], candidate) <= 0) {
        return;
      }
      if (road && point && !visible(road, point)) {
        return;
      }
      if (next === nodes.length) {
        if (!result || compare(candidate, result) < 0) {
          result = candidate;
        }
        return;
      }
      if (point && next === current.next) {
        point.cost = cost;
        point.leg = next;
        point.exited = exited;
      }
      keep.push(candidate);
      keep.sort(compare);
      table.set(node, keep.slice(0, 2));
      push(heap, candidate);
    }
    for (const link of links.get(current.node) ?? []) {
      relax(link.to, link);
    }
    if (road) {
      const unit = roadCosts[current.next];
      visibleRoadCandidates(
        road,
        grid,
        /**
         * 直進できる道路候補を比較する。
         * @param target 道路セル
         * @returns なし
         */
        target => {
          // 同じ経由順で降車駅の制限も一致するなら、既知の費用を上回る道路を先に除く。
          if (target.leg === current.next && (!target.exited || target.exited === current.exited)) {
            const delta = target.cost + epsilon - current.cost;
            const dx = target.x - road.x;
            const dy = target.y - road.y;
            if (delta < 0 || (dx * dx + dy * dy) * unit * unit > delta * delta) {
              return;
            }
          }
          relax(target.at, undefined, target);
        },
      );
    }
  }
  if (!result) {
    return null;
  }
  const path: WalkEdge[] = [];
  for (let step: Candidate | undefined = result; step?.edge; step = step.previous) {
    for (let i = step.previous!.next; i < step.next; i++) {
      legEnds[i - 1] = path.length;
    }
    path.push(step.edge);
  }
  for (let i = 0; i < nodes.length - 1; i++) {
    legEnds[i] = i < start.next - 1 ? 0 : path.length - legEnds[i];
  }
  return path.reverse();
}
