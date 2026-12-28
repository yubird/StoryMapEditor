/**
 * @file 停車駅の順序と設定を保ち、現在の線路で各駅間の経路と通過駅を決め直す。
 * @see [地域・間取りの線路編集](../../../docs/specs/L5/editor.track-lines.md)
 */
import type { MapDocument } from '../../models/map.ts';
import type { RailRoute, RailStop } from './rail-draft.ts';
import { RailNetwork, type RailSection } from './rail-path.ts';

/**
 * 新規の駅指定と同じ最短経路を停車駅間ごとに選ぶ。途中で通過する駅は経路から得る。
 * @param network 確定対象の地域の接続網
 * @param route 停車と通過を設定したルート
 * @returns 更新したルート。停車駅がないか次の停車駅に到達できない場合は未定義
 */
export function routeBetweenStops(network: RailNetwork, route: RailRoute): RailRoute | undefined {
  const stops: RailStop[] = [];
  const legs: RailSection[][] = [];
  // 同じ停車駅間で引き続き通過する駅だけ、通過解除時の個別時間を引き継ぐ。
  const passing = new Map<string, RailStop>();
  let from: string | undefined;
  for (const stop of route.stops) {
    if (stop.pass) {
      passing.set(stop.stationId, stop);
      continue;
    }
    if (from !== undefined) {
      const path = network.path(from, stop.stationId);
      if (!path) {
        return undefined;
      }
      for (const stationId of path.stationIds.slice(1, -1)) {
        stops.push(passing.get(stationId) ?? { stationId, pass: true });
      }
      legs.push(...path.legs);
      passing.clear();
    }
    stops.push(stop);
    from = stop.stationId;
  }
  return { ...route, stops, legs };
}

/**
 * 既存の線路に触れずに短絡する場合もあるため、確定時だけ全ルートで接続網を共有する。
 * @param before 確定済み地域
 * @param draft 駅・線路の最終状態
 * @returns 更新できる定義と削除の確認が必要な定義
 */
export function reviseRailRoutes(before: MapDocument, draft: MapDocument): { kept: RailRoute[]; removed: RailRoute[] } {
  const kept: RailRoute[] = [];
  const removed: RailRoute[] = [];
  if (before.railRoutes?.length) {
    const network = new RailNetwork(draft);
    for (const route of before.railRoutes) {
      const updated = routeBetweenStops(network, route);
      if (updated) {
        kept.push(updated);
      } else {
        removed.push(route);
      }
    }
  }
  return { kept, removed };
}
