/**
 * @file 地域の軌道ルートを駅と線路の参照に分けて保存し、読み込み時に接続と設定を照合する。
 * @see [保存と読み込み](../../../docs/specs/L1/io.package-file.md)
 */
import type { MapDocument } from '../../models/map.ts';
import type { TravelMode } from './network.ts';
import { walking } from './network.ts';
import { RailDraft, type RailRoute, type RailStop } from './rail-draft.ts';
import { RailNetwork, type RailSection } from './rail-path.ts';
import { record } from './persistence.ts';
import { uuid } from '../persistence/map-values.ts';

type Section = Omit<RailSection, 'points'>;
export type SavedRailRoute = Omit<RailRoute, 'legs'> & { legs: Section[][] };

/**
 * 描画用の座標を含めず、端点と分岐の参照だけを残す。
 * @param routes 確定した軌道ルート
 * @returns 保存用の一覧
 */
export function saveRailRoutes(routes: readonly RailRoute[]): SavedRailRoute[] {
  const result: SavedRailRoute[] = [];
  for (const route of routes) {
    const legs: Section[][] = [];
    for (const leg of route.legs) {
      const sections: Section[] = [];
      for (const { trackId, from, to } of leg) {
        sections.push({ trackId, from, to });
      }
      legs.push(sections);
    }
    result.push({ ...route, legs });
  }
  return result;
}

/**
 * 線路の端点の識別情報だけを取り出す。
 * @param value 端点の参照
 * @returns 線路IDと端の種別
 */
function boundary(value: unknown): Section['from'] {
  const { trackId, end } = record(value);
  if (typeof trackId !== 'string' || (end !== 'start' && end !== 'end')) {
    throw new Error('軌道ルートの端点が不正です。');
  }
  return { trackId, end };
}

/**
 * 距離を再探索せず、記録された線路をつないで区間を復元する。
 * @param value 保存された一覧
 * @param doc 駅と線路を復元した地域
 * @param modes 作品の移動手段
 * @returns 検証済みのルート
 */
export function readRailRoutes(value: unknown, doc: MapDocument, modes: readonly TravelMode[]): RailRoute[] {
  if (!Array.isArray(value)) {
    throw new Error('軌道ルート一覧が不正です。');
  }
  if (!value.length) {
    return [];
  }
  const network = new RailNetwork(doc);
  const eligible = new Set<string>();
  const ids = new Set<string>();
  for (const mode of modes) {
    if (mode.id !== walking.id && mode.railEligible) {
      eligible.add(mode.id);
    }
  }
  for (const route of doc.routes ?? []) {
    ids.add(route.id);
  }
  const routes: RailRoute[] = [];
  for (const entry of value) {
    const { id, name, travelModeId, defaultMinutes, stops, legs } = record(entry);
    if (typeof id !== 'string' || !uuid.test(id) || ids.has(id)) {
      throw new Error('軌道ルートのIDが不正または重複しています。');
    }
    ids.add(id);
    if (
      typeof name !== 'string' ||
      name.trim() !== name ||
      /[\r\n]/.test(name) ||
      typeof travelModeId !== 'string' ||
      typeof defaultMinutes !== 'number' ||
      !Array.isArray(stops) ||
      !Array.isArray(legs) ||
      legs.length !== stops.length - 1
    ) {
      throw new Error('軌道ルートの設定が不正です。');
    }
    const stations: RailStop[] = [];
    for (const stop of stops) {
      const { stationId, pass, minutes } = record(stop);
      if (
        typeof stationId !== 'string' ||
        !network.hasStation(stationId) ||
        typeof pass !== 'boolean' ||
        (minutes !== undefined && typeof minutes !== 'number')
      ) {
        throw new Error('軌道ルートの駅または停車設定が不正です。');
      }
      stations.push({ stationId, pass, ...(minutes === undefined ? {} : { minutes }) });
    }
    const path: RailSection[][] = [];
    for (const [i, leg] of legs.entries()) {
      if (!Array.isArray(leg)) {
        throw new Error('軌道ルートの区間が不正です。');
      }
      const sections: Section[] = [];
      for (const raw of leg) {
        const section = record(raw);
        if (typeof section.trackId !== 'string' || 'points' in section) {
          throw new Error('軌道ルートの線路が不正です。');
        }
        sections.push({ trackId: section.trackId, from: boundary(section.from), to: boundary(section.to) });
      }
      path.push(network.restoreLeg(stations[i].stationId, stations[i + 1].stationId, sections));
    }
    const draft = new RailDraft(network);
    draft.route = { id, name, travelModeId, defaultMinutes, stops: stations, legs: path };
    const result = draft.check(routes, eligible);
    if (result) {
      throw new Error('軌道ルートの設定が不正です。' + result.issue);
    }
    routes.push(draft.route);
  }
  return routes;
}
