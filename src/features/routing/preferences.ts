/**
 * @file 地域の経由地点列から、区間ごとに優先できる登録ルートを求める。
 * @see [ルート探索](../../../docs/specs/L5/editor.route-search.md)
 */
import type { CellKey } from '../../models/map.ts';
import { routeKey, type LineRoute } from './network.ts';
import type { RailRoute } from './rail-draft.ts';
import { walking, type TravelMode } from './travel-mode.ts';

export interface RoutePreference {
  fromStopIndex: number;
  toStopIndex: number;
  routeId: string;
}
/** 画面では登録ルートの選択を探索に任せ、MCPの明示指定ではIDを使う。 */
export type JourneyPreference = RoutePreference | { fromStopIndex: number; toStopIndex: number; automatic: true };
export interface PreferencePoint {
  at: CellKey;
  stationId?: string;
  routeId?: string;
}
export interface RouteChoice {
  id: string;
  label: string;
  mode: string;
  reverse: boolean;
}
export interface PreferenceGroup {
  fromStopIndex: number;
  toStopIndex: number;
  choices: RouteChoice[];
  rail: boolean;
}

/**
 * 両駅に停車する軌道ルート、または両頂点を持つ通常ルートを列挙する。
 * @param a 区間の始点
 * @param b 区間の終点
 * @param railRoutes 地域の軌道ルート
 * @param routes 地域の通常ルート
 * @param modes 移動手段
 * @returns 利用候補
 */
function choicesBetween(
  a: PreferencePoint,
  b: PreferencePoint,
  railRoutes: RailRoute[],
  routes: LineRoute[],
  modes: TravelMode[],
): RouteChoice[] {
  const choices: RouteChoice[] = [];
  if (a.stationId && b.stationId) {
    for (const line of railRoutes) {
      let first = -1;
      let last = -1;
      for (const [index, stop] of line.stops.entries()) {
        if (stop.pass) {
          continue;
        }
        if (stop.stationId === a.stationId) {
          first = index;
        }
        if (stop.stationId === b.stationId) {
          last = index;
        }
      }
      if (first >= 0 && last >= 0 && first !== last) {
        choices.push({ id: line.id, label: line.name, mode: line.travelModeId, reverse: first > last });
      }
    }
  } else if (a.routeId && b.routeId) {
    for (const line of routes) {
      if (line.travelModeId === walking.id) {
        continue;
      }
      let first = -1;
      let last = -1;
      for (const [index, p] of line.points.entries()) {
        const key = routeKey(p);
        if (key === a.at) {
          first = index;
        }
        if (key === b.at) {
          last = index;
        }
      }
      if (first < 0 || last < 0 || first === last) {
        continue;
      }
      const mode = modes.find(
        /**
         * 登録手段の表示名を探す。
         * @param m 移動手段
         * @returns 対象か
         */
        m => m.id === line.travelModeId,
      );
      choices.push({
        id: line.id,
        label: mode?.name ?? '通常ルート',
        mode: line.travelModeId,
        reverse: first > last,
      });
    }
  }
  return choices;
}

/**
 * 同じ候補を同方向に利用できる間は一つの選択にまとめる。
 * @param points 順次指定した地点
 * @param railRoutes 軌道ルート
 * @param routes 通常ルート
 * @param modes 移動手段
 * @returns 優先指定の候補がある区間
 */
export function preferenceGroups(
  points: PreferencePoint[],
  railRoutes: RailRoute[],
  routes: LineRoute[],
  modes: TravelMode[],
): PreferenceGroup[] {
  const groups: PreferenceGroup[] = [];
  for (let i = 1; i < points.length; i++) {
    const choices = choicesBetween(points[i - 1], points[i], railRoutes, routes, modes);
    if (!choices.length) {
      continue;
    }
    const last = groups.at(-1);
    if (
      last &&
      last.toStopIndex === i - 1 &&
      last.choices.length === choices.length &&
      choices.every(
        /**
         * 同じ列車や通常ルートで折り返さず進むか判定する。
         * @param option 候補
         * @param j 候補番号
         * @returns 同じ向きか
         */
        (option, j) => option.id === last.choices[j].id && option.reverse === last.choices[j].reverse,
      )
    ) {
      last.toStopIndex = i;
    } else {
      groups.push({ fromStopIndex: i - 1, toStopIndex: i, choices, rail: !!points[i].stationId });
    }
  }
  return groups;
}

/**
 * 重複や途中で使えない路線を拒否し、各区間の終点番号で引けるようにする。
 * @param preferences 照会で指定した優先ルート
 * @param groups 登録ルートの候補
 * @param count 地点数
 * @returns 区間ごとの優先ルートID
 */
export function preferenceIds(
  preferences: JourneyPreference[],
  groups: PreferenceGroup[],
  count: number,
): (Set<string> | undefined)[] {
  const ids: (Set<string> | undefined)[] = [];
  for (const preference of preferences) {
    const { fromStopIndex: from, toStopIndex: to } = preference;
    if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 0 || to <= from || to >= count) {
      throw new Error('優先区間は出発点を0として地点番号を昇順で指定してください。');
    }
    let reverse: boolean | undefined;
    for (let i = from + 1; i <= to; i++) {
      if (ids[i]) {
        throw new Error('優先する区間が重複しています。');
      }
      const group = groups.find(
        /**
         * 当該区間を探す。
         * @param g 候補群
         * @returns 対象か
         */
        g => g.fromStopIndex < i && g.toStopIndex >= i,
      );
      if ('automatic' in preference) {
        if (!group) {
          throw new Error('優先区間に利用できるルートがありません。');
        }
        const candidates = new Set<string>();
        for (const choice of group.choices) {
          candidates.add(choice.id);
        }
        ids[i] = candidates;
        continue;
      }
      const choice = group?.choices.find(
        /**
         * 指定IDを照合する。
         * @param c 候補
         * @returns 一致するか
         */
        c => c.id === preference.routeId,
      );
      if (!choice || (reverse !== undefined && reverse !== choice.reverse)) {
        throw new Error(
          '指定区間の各駅に停車する軌道ルートか、各頂点を順に結ぶ徒歩以外の通常ルートを指定してください。',
        );
      }
      reverse = choice.reverse;
      ids[i] = new Set([choice.id]);
    }
  }
  return ids;
}
