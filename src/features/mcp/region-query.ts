/**
 * @file 地域の地形・線路・ルート・トンネルを照会し、行程を集計する。
 * @see [行程照会](../../../docs/specs/L6/mcp/mcp.get-region-route.md)
 * @see [地域のレイヤー照会](../../../docs/specs/L6/mcp/mcp.inspect-region-layers.md)
 */
import { tileLayer } from '../../models/tile-layer.ts';
import { pathIntersectsArea } from './path-geometry.ts';
import { routeSpeeds, routeWaypointKeys } from './routes.ts';
import { outsideRoads } from '../routing/station-walk.ts';
import { facilityCells } from '../placed-assets/facility-cells.ts';
import type { Ride, StationAction } from '../routing/rail-links.ts';
import {
  edgeLength,
  journeyClock,
  roundMinutes,
  nearLine,
  nearRouteMarker,
  routeKey,
  travelMinutes,
  type LineRoute,
} from '../routing/network.ts';
import { levels, walking } from '../routing/travel-mode.ts';
import { tunnelGeometry, tunnelPartsIn } from './tunnel-geometry.ts';
import { PAINTS, type Bounds, type Cell, type CellKey, type MapDocument, type Paint } from '../../models/map.ts';
import { cell, key } from '../../utils/grid.ts';
import { trackPath } from '../track/geometry.ts';
import { findRegionWalk, regionWalkStop, type RegionWalk } from '../map/region-route-search.ts';
import { routeMeters, walkingEstimates } from '../routing/walking.ts';
import type { RegionArgs, RegionRequest, Stop } from './region.ts';

type Surface = RegionRequest['surface'];
type PaintLayer = MapDocument['paint'];
type Tracks = ReturnType<typeof trackPaths>;

/**
 * 線路を描画と同じ接続済み折れ線にする。
 * @param surface 地域
 * @returns 分割セル単位の各線
 */
function trackPaths(surface: Surface) {
  return (surface.trackLines ?? []).map(
    /**
     * 線ごとに描画端点を解決する。
     * @param line 線路
     * @returns IDと折れ線
     */
    line => ({ id: line.id, path: trackPath(surface, line) }),
  );
}
/**
 * 分割セル単位の矩形に掛かる線路を求める。
 * @param tracks 線路群
 * @param rect 矩形
 * @returns 線路ID
 */
function tracksIn(tracks: Tracks, rect: Bounds): string[] {
  const ids: string[] = [];
  for (const line of tracks) {
    if (pathIntersectsArea(line.path, rect)) {
      ids.push(line.id);
    }
  }
  return ids;
}
/**
 * 地形の設定と徒歩判定を返す。
 * @param paint 登録種別
 * @returns 作者の設定と通行可否
 */
function terrain(paint: Paint | undefined) {
  return {
    kind: paint ?? null,
    name: paint ? PAINTS[paint].name : '未塗り',
    color: paint ? PAINTS[paint].color : null,
    walkable: paint === 'road' || paint === 'street',
  };
}
/**
 * 基準セル座標が地域内か検証して分割セルに直す。
 * @param at 基準座標
 * @param surface 図面
 * @returns 分割セルキー
 */
function locate(at: Cell, surface: Surface): CellKey {
  if (!(at.x >= 0 && at.x < surface.cols && at.y >= 0 && at.y < surface.rows)) {
    throw new Error('地点が図面の外にあります。');
  }
  return key(Math.floor(at.x * surface.division), Math.floor(at.y * surface.division));
}
/**
 * 採用した道路セルの中心を基準セル座標にする。
 * @param at 分割セル
 * @param n 分割数
 * @returns 基準セル中心
 */
function center(at: CellKey, n: number): Cell {
  const p = cell(at);
  return { x: (p.x + 0.5) / n, y: (p.y + 0.5) / n };
}
/**
 * 施設の入口・通常ルートの頂点・接続済みマーカー・図面座標を探索地点に直す。
 * @param stop 入力
 * @param surface 図面
 * @param roads 道路集合
 * @param world ワールドか
 * @param waypoint 地域の経由地か
 * @param markers 通常ルートの頂点指定に使える座標
 * @returns 探索候補
 */
function candidates(
  stop: Stop,
  surface: Surface,
  roads: Set<CellKey>,
  world: boolean,
  waypoint: boolean,
  markers?: ReadonlySet<CellKey>,
) {
  const options: {
    at: CellKey;
    routeId?: string;
    vertexIndex?: number;
    facilityId?: string;
    name?: string;
    entrance?: number;
    stationId?: string;
  }[] = [];
  if ('routeId' in stop || 'vertexIndex' in stop) {
    if (world || !('routeId' in stop) || !('vertexIndex' in stop) || Object.keys(stop).length !== 2) {
      throw new Error('地域の通常ルートの頂点は routeId と vertexIndex の組だけで指定してください。');
    }
    const { routeId, vertexIndex } = stop;
    const line = surface.routes.find(
      /**
       * 現在の図面の通常ルートだけを対象にする。
       * @param route 登録ルート
       * @returns 指定IDと一致するか
       */
      route => route.id === routeId,
    );
    if (!line) {
      throw new Error('この地域に指定した通常ルートが見つかりません。');
    }
    if (!Number.isSafeInteger(vertexIndex) || vertexIndex < 0 || vertexIndex >= line.points.length) {
      throw new Error('vertexIndex は現在の通常ルートにある0始まりの頂点番号で指定してください。');
    }
    const at = routeKey(line.points[vertexIndex]);
    if (!markers?.has(at)) {
      throw new Error(
        '通常ルートの頂点指定には get_place で canUseAsWaypoint が true の端点か共有頂点を選んでください。',
      );
    }
    options.push({ at, routeId, vertexIndex });
    return options;
  }
  if ('stationId' in stop) {
    if (world || Object.keys(stop).length !== 1) {
      throw new Error('駅IDは地域の経由地に単独で指定してください。');
    }
    for (const station of surface.facilities) {
      if (station.id === stop.stationId && station.kind === 'station') {
        options.push({ at: facilityCells(station, surface.division)[0], stationId: station.id, name: station.name });
        return options;
      }
    }
    throw new Error('この地域に指定駅が見つかりません。');
  }
  if ('regionId' in stop || 'landmarkId' in stop) {
    if (!world || Object.keys(stop).length !== 1) {
      throw new Error('地域IDと目印IDはワールドで個別に指定してください。');
    }
    for (const route of surface.routes) {
      for (const p of route.points) {
        if ('regionId' in stop ? p.regionId === stop.regionId : p.landmarkId === stop.landmarkId) {
          options.push({ at: routeKey(p), routeId: route.id });
          return options;
        }
      }
    }
    return options;
  }
  if (!('facilityId' in stop)) {
    if (!('x' in stop) || !('y' in stop) || 'entrance' in stop) {
      throw new Error('地点は x と y、または facilityId で指定してください。');
    }
    const at = locate(stop, surface);
    const point = { x: stop.x * surface.division, y: stop.y * surface.division };
    const marker = world ? undefined : nearRouteMarker(surface.routes, point, 0.55);
    const hit = marker ?? (waypoint ? undefined : nearLine(surface.routes, point, 0.55));
    if (hit) {
      options.push({ at: routeKey(hit.at), routeId: hit.line.id });
      return options;
    }
    if (world) {
      return options;
    }
    const resolved = regionWalkStop(surface.tunnels ?? [], point, at, roads.has(at), 0.55);
    if (resolved !== undefined) {
      options.push({ at: resolved });
    }
    return options;
  }
  if (world || 'x' in stop || 'y' in stop) {
    throw new Error('施設と座標は個別に指定してください。');
  }
  const facility = surface.facilities.find(
    /**
     * 指定施設を探す。
     * @param item 施設
     * @returns 一致するか
     */
    item => item.id === stop.facilityId,
  );
  if (!facility) {
    throw new Error('この地域に指定施設が見つかりません。');
  }
  const n = surface.division;

  for (const [index, e] of facility.entrances.entries()) {
    if (stop.entrance !== undefined && stop.entrance !== index + 1) {
      continue;
    }
    const info = { facilityId: facility.id, name: facility.name, entrance: index + 1 };
    const { adjacent } = outsideRoads(facility, e, n, roads);
    for (const at of adjacent) {
      options.push({ at, ...info });
    }
    if (facility.kind === 'station' && e.id) {
      outer: for (const line of surface.routes) {
        for (const p of line.points) {
          if (p.stationEntrance?.stationId === facility.id && p.stationEntrance.entranceId === e.id) {
            options.push({ at: routeKey(p), routeId: line.id, ...info });
            break outer;
          }
        }
      }
    }
  }
  return options;
}
/**
 * 地点または矩形における地形と線路を集計する。
 * @param args 照会条件
 * @param surface 地域
 * @param paint 塗り
 * @param tracks 線路
 * @returns 地形種別と線路
 */
function inspectArea(args: RegionArgs, surface: Surface, paint: PaintLayer, tracks: Tracks) {
  const n = surface.division;
  /**
   * 地表と独立して地下の登録形状を照合する。
   * @param area 分割セル単位の矩形
   * @returns 重なるトンネルと部位
   */
  function tunnelsIn(area: Bounds) {
    const results = [];
    for (const t of surface.tunnels ?? []) {
      const parts = tunnelPartsIn(tunnelGeometry(t, 1), area);
      if (parts.length) {
        results.push({ id: t.id, name: t.name, parts });
      }
    }
    return results;
  }
  /**
   * 矩形にある頂点と通過するだけの線分を区別する。
   * @param area 分割座標矩形
   * @returns 重なるルートと頂点番号
   */
  function routesIn(area: Bounds) {
    const results = [];
    for (const route of surface.routes) {
      const vertexIndices: number[] = [];
      for (const [index, p] of route.points.entries()) {
        if (p.x >= area.x && p.y >= area.y && p.x < area.x + area.width && p.y < area.y + area.height) {
          vertexIndices.push(index);
        }
      }
      if (vertexIndices.length || pathIntersectsArea(route.points, area)) {
        results.push({ id: route.id, vertexIndices });
      }
    }
    return results;
  }
  if (args.point) {
    const at = locate(args.point, surface);
    const rect = { ...cell(at), width: 1, height: 1 };
    return {
      point: center(at, n),
      terrain: terrain(paint[at]),
      trackIds: tracksIn(tracks, rect),
      routes: routesIn(rect),
      tunnels: tunnelsIn(rect),
    };
  }
  const a = args.area!;
  const left = Math.max(0, a.x) * n;
  const top = Math.max(0, a.y) * n;
  const right = Math.min(surface.cols, a.x + a.width) * n;
  const bottom = Math.min(surface.rows, a.y + a.height) * n;
  if (right <= left || bottom <= top) {
    throw new Error('範囲が地域と重なりません。');
  }
  const counts = new Map<Paint, number>();
  let unpainted = (Math.ceil(right) - Math.floor(left)) * (Math.ceil(bottom) - Math.floor(top));
  const numeric = tileLayer(paint);
  if (numeric) {
    numeric.visit(
      /**
       * 矩形に重なる地形を集計する。
       * @param x 列
       * @param y 行
       * @param id 地形
       * @returns なし
       */
      (x, y, id) => {
        if (x + 1 > left && x < right && y + 1 > top && y < bottom) {
          counts.set(id as Paint, (counts.get(id as Paint) ?? 0) + 1);
          unpainted--;
        }
      },
    );
  } else {
    for (const [at, kind] of Object.entries(paint)) {
      const p = cell(at as CellKey);
      if (kind && p.x + 1 > left && p.x < right && p.y + 1 > top && p.y < bottom) {
        counts.set(kind, (counts.get(kind) ?? 0) + 1);
        unpainted--;
      }
    }
  }
  const terrains = [];
  for (const [kind, subcells] of counts) {
    terrains.push({ ...terrain(kind), subcells });
  }
  if (unpainted) {
    terrains.push({ ...terrain(undefined), subcells: unpainted });
  }
  const rect = { x: left, y: top, width: right - left, height: bottom - top };
  return {
    area: { x: left / n, y: top / n, width: (right - left) / n, height: (bottom - top) / n },
    terrains,
    trackIds: tracksIn(tracks, rect),
    routes: routesIn(rect),
    tunnels: tunnelsIn(rect),
  };
}
/**
 * 表示用の道路セルやページ範囲に依存せず、探索で計測した全区間を集計する。
 * @param walk 確定した行程
 * @param surface 地域の縮尺
 * @returns 距離の内訳、停車・乗り換えと連続乗車ごとの乗降駅
 */
function journeySummary(walk: RegionWalk, surface: Surface) {
  const rides: {
    routeId: string;
    route: string;
    fromStationId: string;
    from: string;
    toStationId: string;
    to: string;
  }[] = [];
  const summary = {
    railDistanceMeters: 0,
    roadWalkingMeters: 0,
    stationWalkingMeters: 0,
    tunnelWalkingMeters: 0,
    routeAccessMeters: 0,
    routeDistanceMeters: 0,
    stopMinutes: 0,
    transferMinutes: 0,
    transferCount: 0,
    rideCount: 0,
    reboardCount: 0,
    rides,
  };
  let riding: (typeof rides)[number] | undefined;
  for (const edge of walk.edges) {
    const meters = routeMeters(edgeLength(edge), surface);
    if (edge.ride) {
      const ride = edge.ride;
      summary.railDistanceMeters += meters;
      summary.stopMinutes += edge.waitMinutes ?? 0;
      if (!riding || riding.routeId !== ride.id) {
        riding = {
          routeId: ride.id,
          route: ride.name,
          fromStationId: ride.fromStationId,
          from: ride.fromName,
          toStationId: ride.toStationId,
          to: ride.toName,
        };
        rides.push(riding);
        summary.rideCount++;
      } else {
        riding.toStationId = ride.toStationId;
        riding.to = ride.toName;
      }
      continue;
    }
    riding = undefined;
    if (edge.station) {
      summary.stationWalkingMeters += meters;
      if (edge.station.kind === 'board' && rides.length) {
        summary.reboardCount++;
      }
      if (edge.station.kind === 'transfer') {
        summary.transferCount++;
        summary.transferMinutes += edge.waitMinutes ?? 0;
      }
    } else if (edge.tunnelId) {
      summary.tunnelWalkingMeters += meters;
    } else if (edge.access) {
      summary.routeAccessMeters += meters;
    } else if (edge.routeId) {
      summary.routeDistanceMeters += meters;
    } else {
      summary.roadWalkingMeters += meters;
    }
  }
  return summary;
}

/**
 * 採用した一行程を経由順で集計し、出発から各地点までの標準時間を最後に丸める。
 * @param walk 探索結果
 * @param surface 地域の移動設定
 * @param stopStationIds 経由駅の指定順
 * @returns 区間別の距離、移動手段、累積距離と標準時間
 */
function journeyLegs(walk: RegionWalk, surface: Surface, stopStationIds: (string | undefined)[]) {
  const clock = journeyClock(surface, routeMeters(1, surface));
  const routes = new Map<string, string>();
  const modes = new Map<string, string>([[walking.id, walking.name]]);
  for (const mode of surface.modes) {
    modes.set(mode.id, mode.name);
  }
  for (const line of surface.routes) {
    routes.set(line.id, line.travelModeId);
  }
  const legs = [];
  let index = 0;
  let total = 0;
  let minutes = 0;
  for (const [fromStopIndex, reached] of (walk.legEnds ?? []).entries()) {
    // 停車必須の探索では乗車地点で駅を経由済みにする。集計は駅前で区切り、
    // 乗車の構内徒歩を次の区間に含める。列車で着いた駅は停車時点のまま。
    const action = walk.edges[reached - 1]?.station;
    const end =
      action?.kind === 'board' && action.stationId === stopStationIds[fromStopIndex + 1] ? reached - 1 : reached;
    const before = total;
    const travelModes = new Set<string>();
    const routeIds = new Set<string>();
    for (; index < end; index++) {
      const edge = walk.edges[index];
      const length = edgeLength(edge);
      total += length;
      minutes += clock(edge, length, 1);
      const id = edge.ride?.id ?? edge.routeId;
      if (id) {
        routeIds.add(id);
      }
      const mode = edge.ride?.travelModeId ?? (edge.routeId ? routes.get(edge.routeId) : undefined) ?? walking.id;
      if (length || id) {
        travelModes.add(modes.get(mode) ?? mode);
      }
    }
    legs.push({
      fromStopIndex,
      toStopIndex: fromStopIndex + 1,
      distanceMeters: routeMeters(total - before, surface),
      cumulativeDistanceMeters: routeMeters(total, surface),
      cumulativeMinutes: roundMinutes(minutes),
      travelModes: [...travelModes],
      routeIds: [...routeIds],
    });
  }
  return legs;
}
/**
 * 道路・地下・設定ルートと接続区間を通過順に並べてからページを切る。
 * @param walk 確定した行程
 * @param paint 塗り
 * @param tracks 線路
 * @param surface 地域
 * @param args ページ条件
 * @returns 行程順の区間
 */
function sections(walk: RegionWalk, paint: PaintLayer, tracks: Tracks, surface: Surface, args: RegionArgs) {
  const n = surface.division;
  type Road = {
    kind: 'road';
    from: Cell;
    to: Cell;
    terrain: ReturnType<typeof terrain>;
    trackIds: string[];
    cells: number;
  };
  type Passage = {
    kind: 'tunnel' | 'portalAccess';
    tunnelId: string;
    direction?: 'forward' | 'reverse';
    from: Cell;
    to: Cell;
    path: Cell[];
    distanceMeters: number;
  };
  type RouteSection = {
    kind: 'route';
    routeId: string;
    direction: 'forward' | 'reverse';
    from: Cell;
    to: Cell;
    path: Cell[];
    distanceMeters: number;
    fromVertexIndex: number | null;
    toVertexIndex: number | null;
  } & ReturnType<typeof routeSpeeds>;
  type Access = { kind: 'routeAccess'; from: Cell; to: Cell; path: Cell[]; distanceMeters: number };
  type RailSection = { from: Cell; to: Cell; path: Cell[]; distanceMeters: number; waitMinutes: number } & (
    | { kind: 'rail'; ride: Ride; direction?: 'forward' | 'reverse'; travelMode?: Surface['modes'][number] }
    | { kind: 'stationWalk'; station: StationAction }
  );
  const groups: (Road | Passage | RouteSection | Access | RailSection)[] = [];
  const routes = new Map<string, LineRoute>();
  const indices = new Map<string, Map<CellKey, number>>();
  for (const line of surface.routes) {
    routes.set(line.id, line);
    const vertices = new Map<CellKey, number>();
    for (const [i, p] of line.points.entries()) {
      vertices.set(routeKey(p), i);
    }
    indices.set(line.id, vertices);
  }
  let cursor = 0;
  /**
   * 次の坑口までの地上セルを地形と線路でまとめる。
   * @param end 道路列の終了位置
   * @returns なし
   */
  function appendRoads(end: number): void {
    while (cursor < end) {
      const at = walk.roads[cursor++];
      const p = center(at, n);
      const ids = tracksIn(tracks, { ...cell(at), width: 1, height: 1 });
      const previous = groups.at(-1);
      if (
        previous?.kind === 'road' &&
        previous.terrain.kind === paint[at] &&
        ids.length === previous.trackIds.length &&
        ids.every(
          /**
           * 線路を照合する。
           * @param id 線路ID
           * @param i 配列位置
           * @returns 一致するか
           */
          (id, i) => id === previous.trackIds[i],
        )
      ) {
        previous.to = p;
        previous.cells++;
      } else {
        groups.push({ kind: 'road', from: p, to: p, terrain: terrain(paint[at]), trackIds: ids, cells: 1 });
      }
    }
  }
  for (const edge of walk.edges) {
    if (!edge.tunnelId && !edge.routeId && !edge.access && !edge.ride && !edge.station) {
      continue;
    }
    appendRoads(edge.roadOffset!);
    const from = center(edge.from, n);
    const to = center(edge.to, n);
    const distanceMeters = (edgeLength(edge) * surface.cellMeters) / n;
    if (edge.ride || edge.station) {
      const path: Cell[] = [];
      for (const at of edge.path ?? []) {
        path.push(center(at, n));
      }
      const part = { from, to, path, distanceMeters, waitMinutes: edge.waitMinutes ?? 0 };
      if (edge.ride) {
        const ride = edge.ride;
        const travelMode = surface.modes.find(
          /**
           * 軌道の移動手段を選ぶ。
           * @param mode 候補
           * @returns 利用した手段か
           */
          mode => mode.id === ride.travelModeId,
        );
        groups.push({ ...part, kind: 'rail', ride, direction: edge.direction, travelMode });
      } else if (edge.station) {
        groups.push({ ...part, kind: 'stationWalk', station: edge.station });
      }
      continue;
    }
    const previous = groups.at(-1);
    if (edge.access) {
      if (distanceMeters > 0) {
        groups.push({ kind: 'routeAccess', from, to, path: [from, to], distanceMeters });
      }
      continue;
    }
    if (edge.routeId) {
      const line = routes.get(edge.routeId);
      const vertices = indices.get(edge.routeId);
      if (!line || !vertices || !edge.direction) {
        throw new Error('経路の設定が変更されました。再探索してください。');
      }
      const toVertexIndex = vertices.get(edge.to) ?? null;
      if (previous?.kind === 'route' && previous.routeId === line.id && previous.direction === edge.direction) {
        previous.to = to;
        previous.toVertexIndex = toVertexIndex;
        previous.path.push(to);
        previous.distanceMeters += distanceMeters;
      } else {
        groups.push({
          kind: 'route',
          routeId: line.id,
          direction: edge.direction,
          from,
          to,
          path: [from, to],
          distanceMeters,
          fromVertexIndex: vertices.get(edge.from) ?? null,
          toVertexIndex,
          ...routeSpeeds(line, surface.modes),
        });
      }
      continue;
    }
    if (!edge.tunnelId) {
      continue;
    }
    if (
      edge.direction &&
      previous?.kind === 'tunnel' &&
      previous.tunnelId === edge.tunnelId &&
      previous.direction === edge.direction
    ) {
      previous.to = to;
      previous.path.push(to);
      previous.distanceMeters += distanceMeters;
    } else {
      groups.push({
        kind: edge.direction ? 'tunnel' : 'portalAccess',
        tunnelId: edge.tunnelId,
        direction: edge.direction,
        from,
        to,
        path: [from, to],
        distanceMeters,
      });
    }
  }
  appendRoads(walk.roads.length);
  const offset = args.offset ?? 0;
  const end = offset + (args.limit ?? 30);
  return {
    sections: groups.slice(offset, end),
    totalSections: groups.length,
    nextOffset: end < groups.length ? end : null,
  };
}
/**
 * 現在経路の参照・独立した経路探索・地形照会を実行する。
 * @param request 同時点の照会条件
 * @param paint 必要な塗り
 * @returns 地域の照会結果
 */
export function queryRegion(
  { name, args, surface, current }: RegionRequest,
  paint: PaintLayer,
): Record<string, unknown> {
  const n = surface.division;
  if (args.preferredRoutes !== undefined && (name === 'get_world_route' || !args.stops)) {
    throw new Error('優先ルートは地域のstopsと一緒に指定してください。');
  }
  const tracks = trackPaths(surface);
  if (name === 'inspect_region_layers' && (args.point || args.area)) {
    return inspectArea(args, surface, paint, tracks);
  }
  const source = args.stops ? 'requested' : 'editor';
  const world = name === 'get_world_route';
  if (!args.stops && args.priority !== undefined) {
    throw new Error('探索条件を指定する場合は地点も指定してください。');
  }
  const settings = args.stops ? args : current;
  const stopStationIds = args.stops ? [] : (current.stopStationIds ?? []);
  const priority = settings.priority ?? 'distance';
  let stops: { point: Cell; stationId?: string; name?: string }[] = current.stops.map(
    /**
     * 画面の採用地点を返す。
     * @param at 分割セル
     * @param index 経由順
     * @returns 基準セル中心
     */
    (at, index) => ({ point: center(at, n), ...(stopStationIds[index] ? { stationId: stopStationIds[index] } : {}) }),
  );
  let walk = current.walk;
  if (args.stops) {
    const roads = new Set<CellKey>();
    const numeric = tileLayer(paint);
    if (numeric) {
      numeric.visit(
        /**
         * 探索対象の道を抽出する。
         * @param x 列
         * @param y 行
         * @param id 素材
         * @returns なし
         */
        (x, y, id) => {
          if (id === 'road' || id === 'street') {
            roads.add(`${x},${y}`);
          }
        },
      );
    } else {
      for (const [at, kind] of Object.entries(paint)) {
        if (kind === 'road' || kind === 'street') {
          roads.add(at as CellKey);
        }
      }
    }
    const roadChoices: {
      stopIndex: number;
      options: { point: Cell; name?: string; entrance?: number; facilityId?: string }[];
    }[] = [];
    const used: CellKey[] = [];
    const stopRouteIds: (string | undefined)[] = [];
    stops = [];
    const unique = new Set<string>();
    let markers: Set<CellKey> | undefined;
    for (const stop of args.stops) {
      if ('routeId' in stop) {
        markers ??= routeWaypointKeys(surface.routes);
      }
      if ('stationId' in stop && (!used.length || used.length === args.stops.length - 1)) {
        throw new Error(
          '駅IDは経由地にだけ指定できます。駅前を発着点にする場合は {facilityId: 駅ID} で指定してください。',
        );
      }
      const choices = candidates(
        stop,
        surface,
        roads,
        world,
        !world && used.length > 0 && used.length < args.stops.length - 1,
        markers,
      );
      if (!choices.length) {
        if (!world && used.length > 0 && used.length < args.stops.length - 1 && 'x' in stop && 'y' in stop) {
          const hit = nearLine(surface.routes, { x: stop.x * n, y: stop.y * n }, 0.55);
          if (hit) {
            return {
              source,
              status: 'noRoad',
              reason: 'route_interior_waypoint',
              routeId: hit.line.id,
              stopIndex: used.length,
              requestedStop: stop,
              message:
                '通常ルートの途中は出発・到着専用です。経由地には get_place で canUseAsWaypoint が true の端点か共有頂点を指定してください。',
            };
          }
        }
        return {
          source,
          status: world ? 'noRoute' : 'noRoad',
          stopIndex: used.length,
          requestedStop: stop,
          message: world
            ? '指定地点に接続するルートがありません。'
            : '指定地点に道路・トンネル・設定ルートがないか、出入り口に接する道路がありません。',
        };
      }
      const options = choices.map(
        /**
         * 選べる入口・道路を返す。
         * @param candidate 道路候補
         * @returns 地点
         */
        ({ at, routeId, ...info }) => ({
          ...info,
          ...(info.vertexIndex !== undefined ? { routeId } : {}),
          point: center(at, n),
        }),
      );
      if (choices.length > 1) {
        roadChoices.push({ stopIndex: used.length, options });
      }
      unique.add(choices[0].stationId ? 'station:' + choices[0].stationId : choices[0].at);
      stopStationIds.push(choices[0].stationId);
      used.push(choices[0].at);
      stopRouteIds.push(choices[0].routeId);
      stops.push(options[0]);
    }
    if (roadChoices.length) {
      return {
        source,
        status: 'chooseRoad',
        ...roadChoices[0],
        roadChoices,
        message:
          'roadChoices の各 stopIndex（出発が0）を候補の point（x,y）に置き換えてください。同じ入口に複数の候補がある場合、入口番号だけでは選べません。',
      };
    }
    if (unique.size !== used.length) {
      throw new Error('同じ位置を複数の地点に指定できません。往復は往路と復路に分けて照会してください。');
    }
    if (stopStationIds.some(Boolean)) {
      const served = new Set<string>();
      for (const route of surface.railRoutes ?? []) {
        for (const stop of route.stops) {
          if (!stop.pass) {
            served.add(stop.stationId);
          }
        }
      }
      for (const [stopIndex, stationId] of stopStationIds.entries()) {
        if (args.preferredRoutes && (stopStationIds[stopIndex - 1] || stopStationIds[stopIndex + 1])) {
          continue;
        }
        if (stationId && !served.has(stationId)) {
          const station = stops[stopIndex];
          return {
            source,
            stops,
            status: 'unreachable',
            reason: 'no_stopping_rail_route',
            stopIndex,
            requestedStop: args.stops[stopIndex],
            message: `経由地「${station.name}」に停車する軌道ルートがありません。`,
          };
        }
      }
    }
    walk = findRegionWalk(
      roads,
      used,
      surface.tunnels,
      surface.routes,
      stopRouteIds,
      world
        ? undefined
        : {
            priority,
            stopStationIds,
            regionSpan: Math.max(surface.cols, surface.rows) * surface.division,
            preferredRoutes: args.preferredRoutes,
            meters: surface.cellMeters / n,
            division: n,
            modes: surface.modes,
            stations: surface.facilities,
            railRoutes: surface.railRoutes ?? [],
          },
    );
  } else if (!walk) {
    return {
      source,
      stops,
      status: current.busy ? 'searching' : current.warning ? 'warning' : current.active ? 'selecting' : 'inactive',
      message: current.warning || undefined,
    };
  }
  if (!walk) {
    return { source, stops, status: 'unreachable', message: '地点を結ぶ経路がありません。' };
  }
  const distanceMeters = routeMeters(walk.distance, surface);
  const minutes = travelMinutes(walk.edges, routeMeters(1, surface), surface);
  const travelReference = {
    ...(!world && {
      assumption: '登録速度による移動と設定上の停車・乗り換え加算を含む。運行待ち、切符購入、滞在時間は含まない。',
    }),
    estimates: levels.map(
      /**
       * 各速度の行程合計を返す。
       * @param level 速度名
       * @param i 段階
       * @returns 分単位の時間
       */
      (level, i) => ({ name: level, minutes: minutes[i] }),
    ),
  };
  return {
    source,
    status: 'ready',
    ...(world
      ? {}
      : {
          priority,
          ...journeySummary(walk, surface),
          legs: journeyLegs(walk, surface, stopStationIds),
          ...(settings.preferredRoutes !== undefined && { preferredRoutes: settings.preferredRoutes }),
        }),
    stops,
    distanceMeters,
    travelReference,
    walkingReference: {
      source: 'StoryMapEditor',
      assumption: world
        ? '行程をアプリが仮定した一定速度で歩く場合の参考値。待ち時間・滞在時間を含まない。'
        : '採用した行程の総距離をすべて徒歩に換算した参考値。徒歩専用の経路は再探索していない。待ち時間・滞在時間を含まない。',
      estimates: walkingEstimates(distanceMeters),
    },
    ...sections(walk, paint, tracks, surface, args),
    warning: source === 'editor' && current.warning ? current.warning : undefined,
  };
}
