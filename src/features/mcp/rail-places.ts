/**
 * @file 地域の駅・軌道ルートの照会用に、確定済みの乗降地点と走行順を取り出す。
 * @see [駅と軌道ルート](../../../docs/specs/L6/mcp/mcp.get-place.md)
 */
import type { Cell, CellKey, Facility, MapDocument } from '../../models/map.ts';
import type { TravelMode } from '../routing/travel-mode.ts';
import type { RailRoute } from '../routing/rail-draft.ts';
import { railMeters } from '../routing/rail-path.ts';
import { outsideRoads } from '../routing/station-walk.ts';
import type { Place, PlaceArgs } from './places.ts';

/**
 * 出入り口の外に接する道路と、同じ出入り口を指定した通常ルートを照合する。
 * @param doc 地域
 * @param station 駅
 * @returns 行程照会と同じ番号の出入り口一覧
 */
function stationEntrances(doc: MapDocument, station: Facility) {
  const roads = {
    /**
     * 出入り口の判定に必要なセルだけを読む。
     * @param key 分割セル
     * @returns 街道またはその他の道か
     */
    has(key: CellKey) {
      const kind = doc.paint[key];
      return kind === 'street' || kind === 'road';
    },
  };
  const entrances = [];
  const n = doc.division;
  for (const [index, entry] of station.entrances.entries()) {
    const { at, adjacent } = outsideRoads(station, entry, n, roads);
    const connectedRouteIds: string[] = [];
    if (entry.id) {
      for (const route of doc.routes ?? []) {
        for (const { stationEntrance } of route.points) {
          if (stationEntrance?.stationId === station.id && stationEntrance.entranceId === entry.id) {
            connectedRouteIds.push(route.id);
            break;
          }
        }
      }
    }
    entrances.push({
      number: index + 1,
      side: entry.side,
      point: { x: at.x / n, y: at.y / n },
      roadConnected: adjacent.size > 0,
      connectedRouteIds,
    });
  }
  return entrances;
}

/**
 * 停車時間の適用元を明示し、通過中に保持している個別設定は応答に含めない。
 * @param route 軌道ルート
 * @param names 駅IDから駅名への対応
 * @returns 走行順の駅と設定
 */
function routeStops(route: RailRoute, names: Map<string, string>) {
  const stops = [];
  for (const [index, stop] of route.stops.entries()) {
    const terminal = index === 0 || index === route.stops.length - 1;
    const stopType = stop.pass ? 'pass' : terminal ? 'terminal' : stop.minutes === undefined ? 'default' : 'individual';
    stops.push({
      index,
      stationId: stop.stationId,
      name: names.get(stop.stationId),
      pass: stop.pass,
      stopType,
      stopMinutes: stop.pass ? null : terminal ? 0 : (stop.minutes ?? route.defaultMinutes),
    });
  }
  return stops;
}

/**
 * 路線の先頭と末尾、乗車可能な隣の駅を参照するための最小情報を返す。
 * @param stops 通過を含む駅列
 * @param index 検索開始位置
 * @param step 登録順または逆順
 * @returns 停車駅。該当なしはnull
 */
function stopReference(stops: ReturnType<typeof routeStops>, index: number, step: number) {
  for (let i = index; i >= 0 && i < stops.length; i += step) {
    const stop = stops[i];
    if (!stop.pass) {
      return { stationId: stop.stationId, name: stop.name };
    }
  }
  return null;
}

/**
 * 行程と同じ順に線路と駅構内の走行点をたどる。
 * @param route 軌道ルート
 * @param division 基準セルの分割数
 * @returns 中心と範囲の照合用の基準セル座標
 */
function railPath(route: RailRoute, division: number): Cell[] {
  const path: Cell[] = [];
  for (const leg of route.legs) {
    for (const section of leg) {
      for (const point of section.points) {
        path.push({ x: point.x / division, y: point.y / division });
      }
    }
  }
  return path;
}

/**
 * 駅の詳細には当駅での停車と通過を分けて追加し、路線IDの照会では全駅を返す。
 * @param places 地域の検索候補
 * @param doc 地域
 * @param modes 作品の移動手段
 * @param name 照会名
 * @param args 照会条件
 * @returns なし
 */
export function addRailPlaces(
  places: Place[],
  doc: MapDocument,
  modes: TravelMode[],
  name: string,
  args: PlaceArgs,
): void {
  const detail = name === 'get_place';
  const station =
    detail &&
    args.details &&
    places.find(
      /**
       * 地域の駅だけに出入り口と路線を付ける。
       * @param place 図面内の場所
       * @returns 詳細照会の対象か
       */
      place => place.kind === 'station' && place.id === args.id,
    );
  if (detail && !station && places.length) {
    return;
  }
  const names = new Map<string, string>();
  if (detail) {
    for (const item of doc.facilities) {
      if (item.kind === 'station') {
        names.set(item.id, item.name);
        if (station && item.id === station.id) {
          station.properties = { entrances: stationEntrances(doc, item) };
        }
      }
    }
  }
  const stoppingRoutes = [];
  const passingRoutes = [];
  for (const route of doc.railRoutes ?? []) {
    const selected = route.id === args.id;
    if (!station && !selected && (detail || (args.kind && args.kind !== 'railRoute'))) {
      continue;
    }
    if (
      station &&
      !route.stops.some(
        /**
         * 当駅が含まれる路線だけを詳しく調べる。
         * @param stop 走行順の駅
         * @returns 当駅を通るか
         */
        stop => stop.stationId === station.id,
      )
    ) {
      continue;
    }
    const place: Place = { id: route.id, name: route.name, kind: 'railRoute' };
    if (!station) {
      if (name !== 'find_places') {
        place.path = railPath(route, doc.division);
      }
      places.push(place);
    }
    if (!detail) {
      continue;
    }
    const stops = routeStops(route, names);
    const travelMode = modes.find(
      /**
       * 登録された速度と名称を取得する。
       * @param mode 移動手段
       * @returns 路線の手段か
       */
      mode => mode.id === route.travelModeId,
    );
    const summary = {
      travelMode,
      defaultMinutes: route.defaultMinutes,
      firstStop: stopReference(stops, 0, 1),
      lastStop: stopReference(stops, stops.length - 1, -1),
    };
    if (station) {
      for (const stop of stops) {
        if (stop.stationId === station.id) {
          const connection = {
            id: route.id,
            name: route.name,
            ...summary,
            index: stop.index,
            stopType: stop.stopType,
            stopMinutes: stop.stopMinutes,
            previousStop: stopReference(stops, stop.index - 1, -1),
            nextStop: stopReference(stops, stop.index + 1, 1),
          };
          if (stop.pass) {
            passingRoutes.push(connection);
          } else {
            stoppingRoutes.push(connection);
          }
        }
      }
    } else {
      place.properties = { ...summary, stops, distanceMeters: railMeters(doc, route.legs), bidirectional: true };
    }
  }
  if (station) {
    station.properties = { ...station.properties, stoppingRoutes, passingRoutes };
  }
}
