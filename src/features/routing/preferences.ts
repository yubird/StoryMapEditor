/**
 * @file 地域の経由地点列から、区間ごとに優先できる登録ルートを求める。
 * @see [ルート探索](../../../docs/specs/L5/editor.route-search.md)
 */
import type { CellKey, Facility } from '../../models/map.ts';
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
  approaches?: ReadonlyMap<CellKey, CellKey>;
}
export interface PreferenceGroup {
  fromStopIndex: number;
  toStopIndex: number;
  choices: RouteChoice[];
  rail: boolean;
}

/**
 * 登録徒歩の隣り合う頂点だけを双方向に結ぶ。道路や線の交差は含めない。
 * @param routes 通常ルート
 * @returns 徒歩で接続する頂点
 */
function walkingLinks(routes: LineRoute[]): Map<CellKey, CellKey[]> {
  const links = new Map<CellKey, CellKey[]>();
  for (const line of routes) {
    if (line.travelModeId !== walking.id) {
      continue;
    }
    let previous: CellKey | undefined;
    for (const point of line.points) {
      const at = routeKey(point);
      if (!links.has(at)) {
        links.set(at, []);
      }
      if (previous !== undefined) {
        links.get(previous)!.push(at);
        links.get(at)!.push(previous);
      }
      previous = at;
    }
  }
  return links;
}

/**
 * 両駅に停車する軌道ルート、または登録徒歩での接続も含めて両頂点を結ぶ通常ルートを列挙する。
 * @param a 区間の始点
 * @param b 区間の終点
 * @param railRoutes 地域の軌道ルート
 * @param routes 地域の通常ルート
 * @param modes 移動手段
 * @param links 登録徒歩の接続
 * @returns 利用候補
 */
function choicesBetween(
  a: PreferencePoint,
  b: PreferencePoint,
  railRoutes: RailRoute[],
  routes: LineRoute[],
  modes: TravelMode[],
  links?: Map<CellKey, CellKey[]>,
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
  } else if (a.routeId && b.routeId && links && a.at !== b.at) {
    // 両端から同時に登録徒歩をたどる。両端が徒歩でもつながる場合は、
    // 先に到達した側に割り当て、徒歩だけの横断を優先対象にしない。
    // 同じ段数で届く頂点は、逆順に指定しても同じ側に含める。
    const sides = new Map<CellKey, CellKey>();
    for (const at of [a.at, b.at].sort()) {
      sides.set(at, at);
    }
    for (const [at, side] of sides) {
      for (const near of links.get(at) ?? []) {
        if (!sides.has(near)) {
          sides.set(near, side);
        }
      }
    }
    for (const line of routes) {
      if (line.travelModeId === walking.id) {
        continue;
      }
      let first = -1;
      let last = -1;
      let directStart = false;
      let directEnd = false;
      for (const [index, p] of line.points.entries()) {
        const key = routeKey(p);
        if (sides.get(key) === a.at && !directStart) {
          directStart = key === a.at;
          first = index;
        }
        if (sides.get(key) === b.at && !directEnd) {
          directEnd = key === b.at;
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
        approaches: directStart && directEnd ? undefined : sides,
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
  let links: Map<CellKey, CellKey[]> | undefined;
  for (let i = 1; i < points.length; i++) {
    if (points[i - 1].routeId && points[i].routeId) {
      links ??= walkingLinks(routes);
    }
    const choices = choicesBetween(points[i - 1], points[i], railRoutes, routes, modes, links);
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
        (option, j) =>
          !option.approaches &&
          !last.choices[j].approaches &&
          option.id === last.choices[j].id &&
          option.reverse === last.choices[j].reverse,
      )
    ) {
      last.toStopIndex = i;
    } else {
      groups.push({ fromStopIndex: i - 1, toStopIndex: i, choices, rail: !!points[i].stationId });
    }
  }
  return groups;
}

export interface PreferredLeg {
  ids: Set<string>;
  approaches?: ReadonlyMap<CellKey, CellKey>;
}

/**
 * 重複や途中で使えない路線を拒否し、各区間の終点番号で引けるようにする。
 * @param preferences 照会で指定した優先ルート
 * @param groups 登録ルートの候補
 * @param points 指定順の地点
 * @param stations エラーで駅名を示すための施設一覧
 * @returns 区間ごとの優先ルートIDと乗降前後の登録徒歩
 */
export function preferenceIds(
  preferences: JourneyPreference[],
  groups: PreferenceGroup[],
  points: PreferencePoint[],
  stations: Facility[],
): (PreferredLeg | undefined)[] {
  const ids: (PreferredLeg | undefined)[] = [];
  for (const preference of preferences) {
    const { fromStopIndex: from, toStopIndex: to } = preference;
    if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 0 || to <= from || to >= points.length) {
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
          const fromId = points[i - 1].stationId;
          const toId = points[i].stationId;
          let start = '地点' + (i - 1);
          let end = '地点' + i;
          for (const station of stations) {
            if (station.id === fromId) {
              start += '「' + station.name + '」';
            }
            if (station.id === toId) {
              end += '「' + station.name + '」';
            }
          }
          const hint =
            fromId && toId
              ? '両駅に停車する共通の路線がありません。乗り換え駅を経由地に追加するか、この区間の優先指定を外してください。'
              : '駅同士か、徒歩以外の通常ルートで結べる頂点同士を指定するか、この区間の優先指定を外してください。';
          throw new Error(
            '優先区間に利用できるルートがありません。' + start + ' → ' + end + '（出発は地点0）。' + hint,
          );
        }
        const candidates: PreferredLeg = { ids: new Set() };
        for (const choice of group.choices) {
          candidates.ids.add(choice.id);
          candidates.approaches ??= choice.approaches;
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
        c => !c.approaches && c.id === preference.routeId,
      );
      if (!choice || (reverse !== undefined && reverse !== choice.reverse)) {
        throw new Error(
          '指定区間の各駅に停車する軌道ルートか、各頂点を順に結ぶ徒歩以外の通常ルートを指定してください。',
        );
      }
      reverse = choice.reverse;
      ids[i] = { ids: new Set([choice.id]) };
    }
  }
  return ids;
}
