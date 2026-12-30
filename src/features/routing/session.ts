/**
 * @file 経路の探索条件、選択地点と結果の状態を管理する。
 * @see [ワールド・地域のルート設定と探索](../../../docs/specs/L5/editor.route-search.md)
 */
import { railSurface, type JourneyOptions } from './rail-links.ts';
import { shapeAt } from '../canvas/shape-index.ts';
import { tileLayer } from '../../models/tile-layer.ts';
import type { RouteFeedback } from './feedback.ts';
import { formatRouteDistance, formatRouteTime } from './format.ts';
import { nearLine, nearRouteMarker, routeKey, travelMinutes, type LineRoute, type RouteBook } from './network.ts';
import { levels, walking } from './travel-mode.ts';
import { cell, key } from '../../utils/grid.ts';
import { CANVAS_METRICS } from '../canvas/metrics.ts';
import { regionWalkStop, type RegionWalk } from '../map/region-route-search.ts';
import { routeMeters, walkingEstimates } from './walking.ts';
import type { Cell, CellKey, Facility, MapDrawing, MapDocument } from '../../models/map.ts';
/**
 * 通過順に手段を並べ、連続して同じ条件で移動する部分をまとめる。
 * @param walk 探索した行程
 * @param book ルートと移動手段
 * @returns 字下げして表示する移動手段の一覧
 */
function travelModeList(walk: RegionWalk, book: RouteBook): HTMLOListElement {
  const list = document.createElement('ol');
  list.className = 'route-travel-modes';
  list.setAttribute('aria-label', '移動手段');
  let lastId: string | undefined;
  let lastRatio: number | undefined;
  let ride: HTMLLIElement | undefined;
  let boarding = '';
  for (const edge of walk.edges) {
    if (edge.ride) {
      if (!ride) {
        ride = document.createElement('li');
        boarding = edge.ride.fromName;
        list.append(ride);
      }
      const service = book.modes.find(
        /**
         * 乗車に使う移動手段を照合する。
         * @param m 移動手段
         * @returns IDの一致
         */
        m => m.id === edge.ride!.travelModeId,
      );
      ride.textContent = edge.ride.name + '（' + service?.name + '） ' + boarding + ' → ' + edge.ride.toName;
      lastId = undefined;
      continue;
    }
    ride = undefined;
    if (edge.station) {
      if (edge.station.kind === 'transfer') {
        const item = document.createElement('li');
        item.textContent = edge.station.name + 'で乗り換え（構内徒歩・' + edge.waitMinutes + '分加算）';
        list.append(item);
        continue;
      }
      if (
        edge.path?.every(
          /**
           * 構内移動のない乗降は列挙しない。
           * @param at 通過点
           * @returns 同じ位置か
           */
          at => at === edge.from,
        )
      ) {
        continue;
      }
    }
    if (edge.access) {
      continue;
    }
    const line = book.routes.find(
      /**
       * 設定ルートを探す。
       * @param route ルート
       * @returns 区間の所属先か
       */
      route => route.id === edge.routeId,
    );
    const mode =
      book.modes.find(
        /**
         * 参照先を探す。
         * @param entry 移動手段
         * @returns IDの一致
         */
        entry => entry.id === line?.travelModeId,
      ) ?? walking;
    const ratio = mode.instant ? undefined : (line?.speedPercent ?? 100);
    if (mode.id === lastId && ratio === lastRatio) {
      continue;
    }
    const item = document.createElement('li');
    item.textContent = mode.name + (mode.instant ? ' ∞' : ratio === 100 ? '' : ' ' + ratio + '%');
    list.append(item);
    lastId = mode.id;
    lastRatio = ratio;
  }
  return list;
}

/** クリックで選んだ座標と所属を訂正時も一緒に扱う。 */
interface RouteStop {
  at: CellKey;
  station?: Facility;
  line?: LineRoute;
  marker?: Cell;
  endpointOnly?: boolean;
  /** 直前の点からこの点までの選択。未回答はundefined、優先なしはfalse。 */
  incoming?: boolean;
  /** この地点を末尾に追加したときに優先を尋ねた区間の終点。途中点の削除で番号がずれても同じ地点を参照する。 */
  reopenOnRemoval?: RouteStop[];
}

/** モード別の探索を支える一時表示・経由地・時間表示の共通基盤。 */
export abstract class RouteSession {
  /**
   * 探索開始・完了時の部分更新を登録する。指定のない画面では操作元の更新処理を使う。
   * @param updateSearch 行程と地図の更新
   * @returns 探索状態
   */
  constructor(private readonly updateSearch?: () => void) {}

  /** モード専用の探索Workerを作る。@param なし @returns Worker */
  protected abstract createWorker(): Worker;
  book?: RouteBook;
  priority: JourneyOptions['priority'] = 'distance';
  hovered?: RouteStop;
  protected points: RouteStop[] = [];
  /**
   * 指定地点とともに保持した優先ルートを現在の地点番号へ変換する。
   * @param なし
   * @returns 優先する区間
   */
  get preferredRoutes(): import('./preferences.ts').JourneyPreference[] {
    const preferences = [];
    for (const [i, stop] of this.points.entries()) {
      if (i && stop.incoming) {
        preferences.push({ fromStopIndex: i - 1, toStopIndex: i, automatic: true as const });
      }
    }
    return preferences;
  }
  walk: RegionWalk | null = null;
  feedback?: RouteFeedback;
  /**
   * 画面と探索に渡す地点を入力順に並べる。
   * @param なし
   * @returns 座標の一覧
   */
  get stops(): CellKey[] {
    return this.points.map(
      /**
       * 探索座標を取り出す。
       * @param stop 指定地点
       * @returns 座標
       */
      stop => stop.at,
    );
  }
  /**
   * 停車指定を地点番号に対応させる。
   * @param なし
   * @returns 各地点の駅ID
   */
  get stopStationIds(): (string | undefined)[] {
    return this.points.map(
      /**
       * 停車指定を取り出す。
       * @param stop 指定地点
       * @returns 駅ID
       */
      stop => stop.station?.id,
    );
  }
  /**
   * 未確定の地点を編集できるか判定する。
   * @param なし
   * @returns 入力中か
   */
  get editing(): boolean {
    return !this.busy && !this.walk;
  }
  /**
   * 経由専用の駅の後には到着点を必要とする。
   * @param なし
   * @returns 探索を開始できるか
   */
  get canConfirm(): boolean {
    return this.editing && this.points.length >= 2 && !this.points.at(-1)?.station;
  }
  /**
   * 末尾が発着専用の線上にあるときは経由地への変更を防ぐ。
   * @param なし
   * @returns 次の点を指定できるか
   */
  private get canAppend(): boolean {
    return this.editing && this.points.length < 32 && (this.points.length < 2 || !this.points.at(-1)?.endpointOnly);
  }
  /**
   * 強調とクリックで同じ候補を採用する。通常ルートの途中と道路の重なりでは線の所属を保つ。
   * @param doc 地域の図面。ワールドはnull
   * @param point 図面座標
   * @param tolerance 選択余白
   * @returns 該当する地点
   */
  private candidate(doc: MapDocument | null, point: Cell, tolerance: number): RouteStop | undefined {
    const lines = this.book?.routes ?? [];
    const marker = doc && nearRouteMarker(lines, point, tolerance);
    if (marker) {
      return { at: routeKey(marker.at), line: marker.line, marker: marker.at };
    }
    const center = { x: Math.floor(point.x), y: Math.floor(point.y) };
    const at = key(center.x, center.y);
    if (doc && this.points.length) {
      const station = shapeAt(doc.facilities, center, doc.division);
      if (station?.kind === 'station') {
        return { at, station };
      }
    }
    const hit = nearLine(lines, point, tolerance);
    if (hit) {
      return { at: routeKey(hit.at), line: hit.line, endpointOnly: !!doc };
    }
    if (doc) {
      const terrain = doc.paint[at];
      const stop = regionWalkStop(doc.tunnels ?? [], point, at, terrain === 'road' || terrain === 'street', tolerance);
      if (stop !== undefined) {
        return { at: stop };
      }
    }
    return undefined;
  }
  /**
   * 同じ地点と同じ駅の再指定を防ぐ。
   * @param candidate 追加候補
   * @returns 追加できない理由
   */
  private issue(candidate: RouteStop): string {
    if (candidate.station && this.points.length === 31) {
      return '最後の地点に経由駅は指定できません。';
    }
    for (const stop of this.points) {
      if (stop.at === candidate.at || (candidate.station && stop.station?.id === candidate.station.id)) {
        return '別の位置を選んでください。';
      }
    }
    return '';
  }
  /**
   * 追加可能な候補だけを強調する。
   * @param point カーソル位置
   * @param tolerance 選択余白
   * @param doc 地域の図面。ワールドはnull
   * @returns 描き直すか
   */
  hover(point?: Cell, tolerance = 0.55, doc: MapDocument | null = null): boolean {
    const previous = this.hovered;
    const candidate = point && this.canAppend ? this.candidate(doc, point, tolerance) : undefined;
    this.hovered = candidate && !this.issue(candidate) ? candidate : undefined;
    return (
      this.hovered?.at !== previous?.at ||
      this.hovered?.line !== previous?.line ||
      this.hovered?.station !== previous?.station
    );
  }
  private searching = false;
  /**
   * 探索の実行状態を返す。
   * @param なし
   * @returns 探索中か
   */
  get busy(): boolean {
    return this.searching;
  }
  /**
   * 画面の処理中表示と状態を同期する。
   * @param value 探索中か
   * @returns なし
   */
  private set busy(value: boolean) {
    this.searching = value;
    this.feedback?.setBusy(value);
  }
  warning = '';
  private worker: Worker | null = null;
  /**
   * 探索を終了し、処理中の計算も取り消す。
   * @param なし
   * @returns なし
   */
  clear(): void {
    this.worker?.terminate();
    this.worker = null;
    this.points = [];

    this.priority = 'distance';
    this.hovered = undefined;
    this.walk = null;
    this.busy = false;
    this.warning = '';
  }
  /**
   * 結果を外して同じ地点列を訂正できるようにする。
   * @param changed 画面更新
   * @returns なし
   */
  edit(changed: () => void): void {
    if (this.walk) {
      this.walk = null;
      this.updateInput(changed);
    }
  }
  /**
   * 追加できる場合だけ仮線の起点を末尾に移す。
   * @param changed 画面更新
   * @returns なし
   */
  private updateInput(changed: () => void): void {
    this.warning = '';
    this.hovered = undefined;
    this.feedback?.begin(this.canAppend ? this.points.at(-1)?.at : undefined);
    changed();
  }
  /**
   * 最寄りの番号を外す。始点も判定に含め、隣の番号の誤削除を防ぐ。
   * @param point ポインタの図面座標
   * @param step 描画時のセル幅
   * @param changed 画面更新
   * @returns なし
   */
  removeStop(point: Cell, step: number, changed: () => void): void {
    if (!this.editing) {
      return;
    }
    let index = -1;
    let nearest = CANVAS_METRICS.route.radiusPx + CANVAS_METRICS.route.strokePx / 2;
    for (const [i, stop] of this.points.entries()) {
      const p = cell(stop.at);
      const distance = Math.hypot(point.x - p.x - 0.5, point.y - p.y - 0.5) * step;
      if (distance <= nearest) {
        index = i;
        nearest = distance;
      }
    }
    if (index > 0) {
      const [removed] = this.points.splice(index, 1);
      if (this.points[index]) {
        this.points[index].incoming = undefined;
      } else {
        // 離脱した地点まで戻したときだけ、直前の駅列や通常ルートを入力途中に戻す。
        for (const stop of removed.reopenOnRemoval ?? []) {
          stop.incoming = undefined;
        }
      }
      this.updateInput(changed);
    }
  }
  /**
   * 入力順に地点を追加する。探索は確定まで開始しない。
   * @param doc 地域の図面。ワールドはnull
   * @param point クリック位置
   * @param tolerance 選択余白
   * @param changed 画面更新
   * @returns なし
   */
  click(doc: MapDocument | null, point: Cell, tolerance: number, changed: () => void): void {
    if (!this.editing) {
      return;
    }
    if (!this.canAppend) {
      this.warning = this.points.length >= 32 ? '経由地は最大30か所です。' : 'ルートの途中は経由地にできません。';
    } else {
      const candidate = this.candidate(doc, point, tolerance);
      if (candidate) {
        this.warning = this.issue(candidate);
        if (!this.warning) {
          this.points.push(candidate);
          this.updateInput(changed);
          return;
        }
      } else if (this.book?.routes.length || doc?.railRoutes?.length) {
        this.warning = '選択位置に経路がありません。';
      } else {
        this.warning = doc ? '選択位置に道路またはトンネルがありません。' : '設定済みのルートがありません。';
      }
    }
    changed();
  }
  /**
   * 有効な入力を一括探索する。
   * @param doc 地域の図面。ワールドはnull
   * @param changed 画面更新
   * @returns なし
   */
  confirm(doc: MapDocument | null, changed: () => void): void {
    if (this.canConfirm) {
      this.search(doc, changed);
    }
  }
  /**
   * 地点とその所属を維持し、古い探索を破棄して現在の条件を適用する。
   * @param doc 地域。ワールドはnull
   * @param changed 画面更新
   * @returns なし
   */
  protected search(doc: MapDocument | null, changed: () => void): void {
    this.hovered = undefined;
    // 実行中なら中断する。完了済みの地域Workerだけ道路索引ごと再利用する。
    if (this.busy) {
      this.worker?.terminate();
      this.worker = null;
    }
    this.warning = '';
    this.busy = true;
    this.walk = null;
    const refresh = this.updateSearch ?? changed;
    refresh();
    const session = this;
    let worker: Worker | undefined;
    try {
      worker = this.worker ??= this.createWorker();
      worker.onmessage = completed;
      worker.onerror = failed;
      worker.onmessageerror = failed;
      // 地域の分割座標は最大8191。文字列への変換は索引を作り直すWorker側だけで行う。
      let coordinates = new Uint16Array(4096);
      let used = 0;
      /**
       * 道路セルを訪問順に追加する。編集用の画素を転送して失わないよう専用の領域を使う。
       * @param x 横座標
       * @param y 縦座標
       * @returns なし
       */
      function append(x: number, y: number): void {
        if (used === coordinates.length) {
          const grown = new Uint16Array(used * 2);
          grown.set(coordinates);
          coordinates = grown;
        }
        coordinates[used++] = x;
        coordinates[used++] = y;
      }
      const terrain = tileLayer(doc?.paint);
      if (terrain) {
        terrain.visit(
          /**
           * 道だけを探索へ渡す。
           * @param x 列
           * @param y 行
           * @param value 素材
           * @returns なし
           */
          (x, y, value) => {
            if (value === 'road' || value === 'street') {
              append(x, y);
            }
          },
        );
      } else {
        for (const [key, value] of Object.entries(doc?.paint ?? {})) {
          if (value === 'road' || value === 'street') {
            const { x, y } = cell(key as CellKey);
            append(x, y);
          }
        }
      }
      const options: JourneyOptions | undefined = doc
        ? {
            priority: this.priority,
            stopStationIds: this.stopStationIds,
            regionSpan: Math.max(doc.cols, doc.rows) * doc.division,
            preferredRoutes: this.preferredRoutes,
            meters: routeMeters(1, doc),
            division: doc.division,
            modes: this.book?.modes ?? [],
            ...railSurface(doc),
          }
        : undefined;
      const roads = coordinates.subarray(0, used);
      worker.postMessage(
        {
          options,
          roads,
          lines: this.book?.routes ?? [],
          stopRouteIds: this.points.map(
            /**
             * 交差でも選んだ線の所属を保持する。
             * @param stop 指定地点
             * @returns 通常ルートID
             */
            stop => stop.line?.id,
          ),
          stops: this.stops,
          tunnels: doc?.tunnels ?? [],
        },
        [roads.buffer],
      );
    } catch {
      failed();
    }

    /**
     * 取消済みの応答を除き、結果または訂正待ちの状態を反映する。
     * @param walk 探索結果
     * @param warning 警告文
     * @param failedWorker Workerを再利用できない異常か
     * @returns なし
     */
    function finish(walk: RegionWalk | null, warning: string, failedWorker = false): void {
      if (worker && (session.worker !== worker || worker.onmessage !== completed)) {
        return;
      }
      if (!doc || failedWorker) {
        worker?.terminate();
        session.worker = null;
      } else if (worker) {
        worker.onmessage = null;
        worker.onerror = null;
        worker.onmessageerror = null;
      }
      session.busy = false;
      session.walk = walk;
      if (!walk && session.canAppend) {
        session.feedback?.begin(session.points.at(-1)?.at);
      }
      session.warning = warning;
      refresh();
    }
    /**
     * 結果を一時表示へ反映する。
     * @param event 経路
     * @returns なし
     */
    function completed(event: MessageEvent<RegionWalk | null>): void {
      finish(
        event.data,
        event.data
          ? ''
          : session.stopStationIds.some(Boolean) &&
              !session.stopStationIds.some(
                /**
                 * 連続駅では徒歩経由も可能。
                 * @param id 駅ID
                 * @param i 地点番号
                 * @param ids 指定駅
                 * @returns 連続する駅か
                 */
                (id, i, ids) => id && ids[i - 1],
              )
            ? '指定駅に停車する経路がありません。'
            : session.book?.routes.length || doc?.railRoutes?.length
              ? '指定地点を結ぶ経路がありません。'
              : '到達できる道路経路がありません。',
      );
    }
    /**
     * 探索失敗を通知する。
     * @param なし
     * @returns なし
     */
    function failed(): void {
      finish(null, 'ルート探索に失敗しました。', true);
    }
  }
  /**
   * 距離・移動手段と3段階の所要時間を表示する。
   * @param doc 探索した図面
   * @returns 右ペインの表示内容
   */
  description(doc: Pick<MapDrawing, 'cellMeters' | 'division'>): DocumentFragment {
    const result = document.createDocumentFragment();
    const total = this.points.length;
    const lines = ['ルート探索'];
    if (!total) {
      lines.push('出発点を選択中');
    } else if (this.editing) {
      lines.push(`地点を選択中（${total}/32）`);
      if (this.points.at(-1)?.station) {
        lines.push('経由駅・到着点待ち');
      } else if (total > 1 && this.points.at(-1)?.endpointOnly) {
        lines.push('末尾は到着点専用');
      }
    } else {
      lines.push(`出発 → 経由地${total - 2}か所 → 到着`);
    }
    if (this.busy) {
      lines.push('探索中…');
    }
    if (this.walk) {
      const meters = routeMeters(this.walk.distance, doc);
      lines.push(`行程 ${formatRouteDistance(meters)}`);
      if (
        this.book &&
        this.walk.edges.some(
          /**
           * 設定区間を調べる。
           * @param edge 区間
           * @returns 利用したか
           */
          edge => edge.routeId || edge.ride,
        )
      ) {
        lines.push('移動手段：');
        result.append(lines.join('\n'), travelModeList(this.walk, this.book));
        lines.length = 0;
        for (const [i, t] of travelMinutes(this.walk.edges, routeMeters(1, doc), this.book).entries()) {
          lines.push(levels[i] + '：' + formatRouteTime(t));
        }
      } else {
        for (const { name, speedKmh, minutes } of walkingEstimates(meters)) {
          lines.push(`${name}：${formatRouteTime(minutes)}（${speedKmh}km/h）`);
        }
      }
    }
    if (this.warning) {
      lines.push(`⚠ ${this.warning}`);
    }
    result.append(lines.join('\n'));
    return result;
  }
}
