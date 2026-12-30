/**
 * @file 地域の徒歩・通常ルートの探索網へ方向別の乗車、継続、乗り換え、降車を加える。
 * @see [ルート設定と探索](../../../docs/specs/L5/editor.route-search.md)
 */
import type { Cell, CellKey, Facility, MapDocument } from '../../models/map.ts';
import { coordinate, routeKey, type LineRoute, type Links, type WalkNode } from './network.ts';
import type { TravelMode } from './travel-mode.ts';
import type { RailRoute, RailStop } from './rail-draft.ts';
import { outsideRoads, StationWalk } from './station-walk.ts';

export type Station = Facility;
export interface JourneyOptions {
  /** 地域の長辺の分割セル数。 */
  regionSpan?: number;
  /** 指定時は連続した経由駅・通常ルートの頂点を徒歩でも結べる。空配列は無補正。 */
  preferredRoutes?: import('./preferences.ts').JourneyPreference[];
  priority: 'distance' | 'time';
  modes: TravelMode[];
  meters: number;
  division: number;
  stations: Station[];
  railRoutes: RailRoute[];
  stopStationIds: (string | undefined)[];
}
export interface Ride {
  id: string;
  name: string;
  travelModeId: string;
  fromStationId: string;
  toStationId: string;
  fromName: string;
  toName: string;
  trackIds: string[];
  pass?: boolean;
}
export interface StationAction {
  kind: 'board' | 'alight' | 'transfer';
  stationId: string;
  name: string;
  entrance?: number;
}
type TrainPoint = { at: CellKey; stationId?: string };
interface Port {
  node: TrainPoint;
  point: Cell;
  route: RailRoute;
  stop: RailStop;
  index: number;
  forward: boolean;
}

/**
 * 間取りを含めずに地域の駅と確定済みの軌道ルートを探索へ渡す。
 * @param doc 対象地域
 * @returns 必要な駅の形状と軌道経路
 */
export function railSurface(doc: Pick<MapDocument, 'facilities' | 'railRoutes'>) {
  const stations: Station[] = [];
  const railRoutes = doc.railRoutes ?? [];
  for (const item of doc.facilities) {
    if (item.kind === 'station') {
      const { floorplan, floorplanFurnitureNames, ...station } = item;
      stations.push(station);
    }
  }
  return { stations, railRoutes };
}

/**
 * 同一座標でも乗降・走行方向ごとに頂点を分け、実際に可能な移動だけを結ぶ。
 * @param links 探索の隣接表
 * @param roads 道路
 * @param vertices 通常ルートの共有頂点
 * @param lines 通常ルート
 * @param options 地域の軌道ルートと駅
 * @returns 駅ごとの外部接続点
 */
export function connectRail(
  links: Links,
  roads: Set<CellKey>,
  vertices: Map<CellKey, WalkNode>,
  lines: LineRoute[],
  options: JourneyOptions,
): Map<string, Set<WalkNode>> {
  const entrances = new Map<string, Set<WalkNode>>();
  const stations = new Map<string, { station: Station; arrivals: Port[]; departures: Port[] }>();
  for (const station of options.stations) {
    if (station.kind === 'station') {
      stations.set(station.id, { station, arrivals: [], departures: [] });
    }
  }
  const attached = new Map<string, WalkNode>();
  for (const line of lines) {
    for (const p of line.points) {
      if (p.stationEntrance) {
        attached.set(p.stationEntrance.stationId + '/' + p.stationEntrance.entranceId, vertices.get(routeKey(p))!);
      }
    }
  }

  /**
   * 走行区間の停車駅・通過駅と方向を記録する。
   * @param a 出発側
   * @param b 到着側
   * @param points 走行順の分割座標
   * @param trackIds 走行線路
   * @returns なし
   */
  function ride(a: Port, b: Port, points: Cell[], trackIds: string[]): void {
    const route = a.route;
    const fromStationId = a.stop.stationId;
    const toStationId = b.stop.stationId;
    const through = a.index === b.index;
    const edges = links.get(a.node) ?? [];
    edges.push({
      to: b.node,
      direction: a.forward ? 'forward' : 'reverse',
      path: points.map(routeKey),
      ride: {
        id: route.id,
        name: route.name,
        travelModeId: route.travelModeId,
        fromStationId,
        toStationId,
        fromName: stations.get(fromStationId)!.station.name,
        toName: stations.get(toStationId)!.station.name,
        trackIds,
        ...(through ? { pass: a.stop.pass } : {}),
      },
      waitMinutes: through && !a.stop.pass ? (a.stop.minutes ?? route.defaultMinutes) : 0,
    });
    links.set(a.node, edges);
  }
  for (const route of options.railRoutes) {
    for (const forward of [true, false]) {
      let previous: Port | undefined;
      for (let i = 0; i < route.legs.length; i++) {
        const index = forward ? i : route.legs.length - 1 - i;
        const path: Cell[] = [];
        const tracks: string[] = [];
        for (const section of route.legs[index]) {
          tracks.push(section.trackId);
          for (const p of section.points) {
            const last = path.at(-1);
            if (last?.x !== p.x || last.y !== p.y) {
              path.push(p);
            }
          }
        }
        if (!forward) {
          path.reverse();
          tracks.reverse();
        }
        /**
         * 通過駅の走行点は乗降・経由の候補から外す。
         * @param stopIndex 駅順
         * @param point 外周接続点
         * @returns 方向付きの走行点
         */
        function port(stopIndex: number, point: Cell): Port {
          const stop = route.stops[stopIndex];
          return {
            node: { at: routeKey(point), stationId: stop.pass ? undefined : stop.stationId },
            point,
            route,
            stop,
            index: stopIndex,
            forward,
          };
        }
        const a = port(forward ? index : index + 1, path[0]);
        const b = port(forward ? index + 1 : index, path.at(-1)!);
        if (!a.stop.pass) {
          stations.get(a.stop.stationId)!.departures.push(a);
        }
        if (!b.stop.pass) {
          stations.get(b.stop.stationId)!.arrivals.push(b);
        }
        if (previous) {
          ride(previous, a, [previous.point, a.point], []);
        }
        ride(a, b, path, tracks);
        previous = b;
      }
    }
  }
  for (const { station, arrivals, departures } of stations.values()) {
    if (!arrivals.length && !departures.length && !options.stopStationIds.includes(station.id)) {
      continue;
    }
    const outside = new Set<WalkNode>();
    entrances.set(station.id, outside);
    const walk = new StationWalk(station, options.division);
    /**
     * 構内徒歩と、出入り口から道路中心までの短い距離を行程に含める。
     * @param from 出発頂点
     * @param to 到着頂点
     * @param path 構内経路
     * @param kind 乗降種別
     * @param waitMinutes 乗り換えでの加算分
     * @param entrance 出入り口番号
     * @returns なし
     */
    function access(
      from: WalkNode,
      to: WalkNode,
      path: Cell[] | null,
      kind: StationAction['kind'],
      waitMinutes: number,
      entrance?: number,
    ): void {
      if (!path) {
        return;
      }
      const points = path.map(routeKey);
      if (coordinate(from) !== points[0]) {
        points.unshift(coordinate(from));
      }
      if (coordinate(to) !== points.at(-1)) {
        points.push(coordinate(to));
      }
      const edges = links.get(from) ?? [];
      edges.push({
        to,
        path: points,
        waitMinutes,
        station: { kind, stationId: station.id, name: station.name, entrance },
      });
      links.set(from, edges);
    }
    let reachable = false;
    for (const [i, entrance] of station.entrances.entries()) {
      const { at, adjacent } = outsideRoads(station, entrance, options.division, roads);
      const sources: WalkNode[] = [...adjacent];
      const vertex = entrance.id && attached.get(station.id + '/' + entrance.id);
      if (vertex) {
        sources.push(vertex);
      }
      for (const source of sources) {
        outside.add(source);
        reachable = true;
        for (const d of departures) {
          access(source, d.node, walk.path(at, d.point), 'board', 0, i + 1);
        }
        for (const a of arrivals) {
          access(a.node, source, walk.path(a.point, at), 'alight', 0, i + 1);
        }
      }
    }
    if (reachable) {
      for (const a of arrivals) {
        for (const d of departures) {
          if (a.route === d.route && a.forward === d.forward) {
            continue;
          }
          access(
            a.node,
            d.node,
            walk.path(a.point, d.point),
            'transfer',
            Math.max(a.route.defaultMinutes, d.route.defaultMinutes),
          );
        }
      }
    }
  }
  return entrances;
}
