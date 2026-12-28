/**
 * @file 地域の通常ルートと駅の出入り口を固定IDで結び、移動・削除に追従させる。
 * @see [ルート設定と探索](../../../docs/specs/L5/editor.route-search.md)
 */
import type { Cell, Facility, FacilityEntrance, MapDrawing } from '../../models/map.ts';
import { key, position } from '../../utils/grid.ts';
import type { LineRoute, RoutePoint } from './network.ts';

type Link = NonNullable<RoutePoint['stationEntrance']>;

/**
 * 駅の原点からの相対位置をルートの分割セル座標に直す。
 * @param station 駅
 * @param entrance 出入り口
 * @param n 分割数
 * @returns 境界上の位置
 */
function location(station: Facility, entrance: FacilityEntrance, n: number): Cell {
  const origin = position(station.origin, n);
  return { x: origin.x + entrance.x * n, y: origin.y + entrance.y * n };
}

/** 下書きでの候補表示・取消では作品や履歴にIDを残さない。 */
export class StationRouteDraft {
  private ids = new WeakMap<FacilityEntrance, string>();

  /**
   * 入口の記号を指定したときだけ接続情報を付ける。
   * @param station 対象の駅
   * @param index 出入り口の表示順
   * @param n 分割数
   * @returns 接続候補の頂点
   */
  point(station: Facility, index: number, n: number): RoutePoint {
    const entrance = station.entrances[index];
    const entranceId = entrance.id ?? this.ids.get(entrance) ?? crypto.randomUUID();
    if (!entrance.id) {
      this.ids.set(entrance, entranceId);
    }
    return { ...location(station, entrance, n), stationEntrance: { stationId: station.id, entranceId } };
  }

  /**
   * 確定した頂点で使われるIDだけを駅に記録する。変更前の施設は履歴用に残す。
   * @param doc 確定直後の地域
   * @returns なし
   */
  register(doc: MapDrawing): void {
    const used = new Set<string>();
    for (const route of doc.routes ?? []) {
      for (const p of route.points) {
        if (p.stationEntrance) {
          used.add(p.stationEntrance.entranceId);
        }
      }
    }
    if (!used.size) {
      return;
    }
    const facilities = doc.facilities.slice();
    for (const [i, station] of doc.facilities.entries()) {
      if (station.kind !== 'station') {
        continue;
      }
      for (const [j, entrance] of station.entrances.entries()) {
        const id = this.ids.get(entrance);
        if (id && used.has(id)) {
          if (facilities[i] === station) {
            facilities[i] = { ...station, entrances: station.entrances.slice() };
          }
          facilities[i].entrances[j] = { ...entrance, id };
        }
      }
    }
    doc.facilities = facilities;
  }
}

/**
 * 明示指定した共有頂点の接続先を確定候補に反映する。読込・駅編集では呼ばない。
 * @param routes 確定候補
 * @param targets 編集中の頂点
 * @returns なし
 */
export function connectStationVertices(routes: LineRoute[], targets: RoutePoint[]): void {
  const links = new Map<string, Link>();
  for (const p of targets) {
    if (p.stationEntrance) {
      links.set(key(p.x, p.y), p.stationEntrance);
    }
  }
  if (!links.size) {
    return;
  }
  for (const [i, route] of routes.entries()) {
    for (const [j, p] of route.points.entries()) {
      const link = links.get(key(p.x, p.y));
      if (link && !p.stationEntrance) {
        if (routes[i] === route) {
          routes[i] = { ...route, points: route.points.slice() };
        }
        routes[i].points[j] = { ...p, stationEntrance: link };
      }
    }
  }
}

/**
 * 接続中の頂点を駅の移動・変形・削除に追従させる。読み込み時は照合だけを行う。
 * @param doc 地域
 * @param routes 確定済みまたは検証中の通常ルート
 * @param validate 読み込み時の厳密な照合か
 * @returns なし
 */
export function syncRouteEntrances(doc: MapDrawing, routes: LineRoute[], validate: boolean): void {
  if (!routes.length) {
    return;
  }
  const stations = new Map<string, Map<string, Cell>>();
  for (const station of doc.facilities) {
    if (station.kind !== 'station') {
      continue;
    }
    const entries = new Map<string, Cell>();
    for (const entrance of station.entrances) {
      if (entrance.id) {
        entries.set(entrance.id, location(station, entrance, doc.division));
      }
    }
    stations.set(station.id, entries);
  }
  for (const route of routes) {
    for (const p of route.points) {
      if (!p.stationEntrance) {
        continue;
      }
      const { stationId, entranceId } = p.stationEntrance;
      const at = stations.get(stationId)?.get(entranceId);
      if (validate) {
        if (!at || at.x !== p.x || at.y !== p.y) {
          throw new Error('ルートの接続先の駅・出入り口と位置が一致しません。');
        }
      } else if (at) {
        Object.assign(p, at);
      } else {
        delete p.stationEntrance;
      }
    }
  }
}
