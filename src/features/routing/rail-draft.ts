/**
 * @file 地域の軌道ルートの駅指定、両端からの延伸・短縮と確定前の照合を行う。
 * @see [ルート設定](../../../docs/specs/L5/editor.route-search.md)
 */
import type { RailNetwork, RailSection } from './rail-path.ts';
import { routeBetweenStops } from './rail-revision.ts';

/** 通過を解除したときに個別の停車時間も復元する。未指定なら標準値に従う。 */
export interface RailStop {
  stationId: string;
  pass: boolean;
  minutes?: number;
}
/** 描画用の区間を含む編集時のルート。 */
export interface RailRoute {
  id: string;
  name: string;
  travelModeId: string;
  defaultMinutes: number;
  stops: RailStop[];
  legs: RailSection[][];
}

type Conflict = { from: string; to: string; routeName: string };
type Side = 'start' | 'end';

/**
 * 双方向で重複する連続停車駅を調べる。通過駅を除き、0分停車を含める。
 * @param draft 確定する下書き
 * @param routes 地域の登録済みルート
 * @returns 重複した駅の組とルート名
 */
export function railConflicts(draft: RailRoute, routes: readonly RailRoute[]): Conflict[] {
  const pairs = new Map<string, string>();
  const conflicts: Conflict[] = [];
  for (let index = 0; index <= routes.length; index++) {
    const checking = index === routes.length;
    const route = checking ? draft : routes[index];
    if (!checking && route.id === draft.id) {
      continue;
    }
    let from: string | undefined;
    for (const stop of route.stops) {
      if (stop.pass) {
        continue;
      }
      const to = stop.stationId;
      if (from !== undefined) {
        const pair = JSON.stringify(from < to ? [from, to] : [to, from]);
        const routeName = pairs.get(pair);
        if (checking && routeName !== undefined) {
          conflicts.push({ from, to, routeName });
        } else {
          pairs.set(pair, route.name);
        }
      }
      from = to;
    }
  }
  return conflicts;
}

/** 新規指定または選択中の1本の再編集。確定までは元ルートと作品を変更しない。 */
export class RailDraft {
  private readonly network: RailNetwork;
  private readonly original?: RailRoute;
  private side?: Side;
  private rejected?: string;
  hover?: string;
  route: RailRoute;

  /**
   * 新規では開始駅、再編集では延伸側の選択を待つ。
   * @param network 現在の地域の駅と線路
   * @param original 編集前のルート
   * @returns 編集用の下書き
   */
  constructor(network: RailNetwork, original?: RailRoute) {
    this.network = network;
    this.original = original;
    this.route = this.initialRoute();
    this.side = original ? undefined : 'end';
  }

  /**
   * 登録済みの定義と下書きを分ける。
   * @param なし
   * @returns 編集開始時の設定
   */
  private initialRoute(): RailRoute {
    return this.original
      ? structuredClone(this.original)
      : { id: crypto.randomUUID(), name: '', travelModeId: '', defaultMinutes: 2, stops: [], legs: [] };
  }

  /**
   * 拒否した駅からポインターが離れるまでは候補に戻さない。
   * @param id ポインター直下の配置物ID。空白なら未指定
   * @returns なし
   */
  move(id?: string): void {
    if (id !== this.rejected) {
      this.rejected = undefined;
    }
    this.hover = id && id !== this.rejected && this.network.hasStation(id) ? id : undefined;
  }

  /**
   * 再編集で開始駅か終端駅を指定し、その側から延伸する。
   * @param side 延伸する側
   * @returns なし
   */
  extendFrom(side: Side): void {
    this.side = side;
    this.move();
  }

  /**
   * 直前の駅と指定駅の間だけを探索する。途中の未指定駅は通過にする。
   * @param id クリックした駅ID
   * @returns 指定できない場合の理由
   */
  add(id: string): string | undefined {
    const { stops, legs } = this.route;
    this.move();
    if (!this.network.hasStation(id)) {
      return '駅ではありません。';
    }
    if (!stops.length) {
      stops.push({ stationId: id, pass: false });
      return;
    }
    if (!this.side) {
      return '延伸する側が未選択です。';
    }
    const prepend = this.side === 'start';
    const current = prepend ? stops[0].stationId : stops.at(-1)!.stationId;
    const path = prepend ? this.network.path(id, current) : this.network.path(current, id);
    if (!path) {
      this.rejected = id;
      return current === id ? '直前と同じ駅です。' : '指定した駅まで線路がつながっていません。';
    }
    const added: RailStop[] = [];
    for (const stationId of path.stationIds) {
      if (stationId !== current) {
        added.push({ stationId, pass: stationId !== id });
      }
    }
    if (prepend) {
      stops.unshift(...added);
      legs.unshift(...path.legs);
    } else {
      stops.push(...added);
      legs.push(...path.legs);
    }
    return;
  }

  /**
   * 右クリックした駅が途中なら停車と通過を入れ替え、端なら次の停車駅まで短縮する。
   * @param index 下書き内の駅の位置
   * @returns 短縮などができない場合の理由
   */
  rightClick(index: number): string | undefined {
    const { stops, legs } = this.route;
    if (!stops[index]) {
      return 'ルート上の駅ではありません。';
    }
    if (index !== 0 && index !== stops.length - 1) {
      stops[index].pass = !stops[index].pass;
      return;
    }
    const step = index === 0 ? 1 : -1;
    let next = index + step;
    while (stops[next]?.pass) {
      next += step;
    }
    if (!stops[next + step]) {
      return '停車駅が2駅未満になるため短縮できません。';
    }
    if (index === 0) {
      stops.splice(0, next);
      legs.splice(0, next);
    } else {
      stops.splice(next + 1);
      legs.splice(next);
    }
    this.move();
    return;
  }

  /**
   * 駅と設定の確定条件を照合し、登録用の独立したコピーを返す。
   * @param routes この地域で登録済みのルート
   * @param eligible 軌道用の移動手段ID
   * @returns 確定するルート、または下書きを維持する理由と重複区間
   */
  confirm(
    routes: readonly RailRoute[],
    eligible: ReadonlySet<string>,
  ): { route: RailRoute } | { issue: string; conflicts?: Conflict[] } {
    const issue = this.check(routes, eligible);
    if (issue) {
      return issue;
    }
    const route = routeBetweenStops(this.network, this.route);
    return route ? { route: structuredClone(route) } : { issue: '指定した停車駅の間を線路で結べません。' };
  }

  /**
   * 読み込み時は保存された走行区間を保ったまま、編集時と同じ登録条件を検査する。
   * @param routes この地域で登録済みのルート
   * @param eligible 軌道用の移動手段ID
   * @returns 設定の問題と重複区間。登録可能なら未定義
   */
  check(
    routes: readonly RailRoute[],
    eligible: ReadonlySet<string>,
  ): { issue: string; conflicts?: Conflict[] } | undefined {
    const { stops, legs, name, travelModeId, defaultMinutes } = this.route;
    if (stops.length < 2 || stops[0].pass || stops.at(-1)!.pass || legs.length !== stops.length - 1) {
      return { issue: '始発駅と終着駅が必要です。' };
    }
    if (!name.trim()) {
      return { issue: 'ルート名が未入力です。' };
    }
    if (!eligible.has(travelModeId)) {
      return { issue: '軌道用の移動手段が未設定です。' };
    }
    for (const stop of stops) {
      const minutes = stop.minutes ?? defaultMinutes;
      if (
        !Number.isSafeInteger(minutes) ||
        minutes < 0 ||
        !Number.isSafeInteger(defaultMinutes) ||
        defaultMinutes < 0
      ) {
        return { issue: '停車時間は0分以上の整数で指定してください。' };
      }
    }
    const conflicts = railConflicts(this.route, routes);
    if (conflicts.length) {
      return { issue: '連続する停車駅の組が重複しています。', conflicts };
    }
    return undefined;
  }

  /**
   * 新規は開始駅待ちに戻し、再編集は元の全体選択に戻す。
   * @param なし
   * @returns 再選択するルート。新規なら未指定
   */
  cancel(): RailRoute | undefined {
    this.move();
    this.route = this.initialRoute();
    this.side = this.original ? undefined : 'end';
    return this.original;
  }
}
