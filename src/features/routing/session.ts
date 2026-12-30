/**
 * @file 経路の探索条件、選択地点と結果の状態を管理する。
 * @see [ワールド・地域のルート設定と探索](../../../docs/specs/L5/editor.route-search.md)
 */
import { railSurface, type JourneyOptions } from './rail-links.ts';
import { shapeAt } from '../canvas/shape-index.ts';
import { tileLayer } from '../../models/tile-layer.ts';
import type { RouteFeedback } from './feedback.ts';
import { formatRouteDistance, formatRouteTime } from './format.ts';
import { nearLine, nearRouteMarker, routeKey, travelMinutes, type RouteBook } from './network.ts';
import { levels, walking } from './travel-mode.ts';
import { cell } from '../../utils/grid.ts';
import { CANVAS_METRICS } from '../canvas/metrics.ts';
import { regionWalkStop, type RegionWalk } from '../map/region-route-search.ts';
import { routeMeters, walkingEstimates } from './walking.ts';
import type { Cell, CellKey, MapDrawing, MapDocument } from '../../models/map.ts';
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
  hovered?: Cell;
  /**
   * 出発点と到着点を除く経由地の上限を判定する。
   * @param なし
   * @returns 上限に達したか
   */
  get waypointLimitReached(): boolean {
    return this.stops.length >= 32;
  }
  /**
   * 経由地の追加時と到達不能後の再指定時を判定する。
   * @param なし
   * @returns 経由地を選択中か
   */
  get choosingWaypoint(): boolean {
    return this.retryIndex === null ? this.addingWaypoint : this.retryIndex < this.stops.length - 1;
  }
  /**
   * 地域の通常ルートで経由地にできる頂点を強調する。
   * @param point カーソル位置
   * @param tolerance 選択余白
   * @returns 描き直すか
   */
  hover(point?: Cell, tolerance = 0.55): boolean {
    const previous = this.hovered;
    this.hovered =
      point && (this.stops.length < 2 || this.choosingWaypoint)
        ? nearRouteMarker(this.book?.routes ?? [], point, tolerance)?.at
        : undefined;
    return this.hovered !== previous;
  }
  stopStationIds: (string | undefined)[] = [];
  private lastEdit = 1;
  private stopRouteIds: (string | undefined)[] = [];
  walk: RegionWalk | null = null;
  stops: CellKey[] = [];
  feedback?: RouteFeedback;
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
  addingWaypoint = false;
  warning = '';
  private worker: Worker | null = null;
  private retryIndex: number | null = null;
  /**
   * 探索を終了し、処理中の計算も取り消す。
   * @param なし
   * @returns なし
   */
  clear(): void {
    this.worker?.terminate();
    this.worker = null;
    this.stops = [];
    this.stopRouteIds = [];
    this.stopStationIds = [];
    this.priority = 'distance';
    this.hovered = undefined;
    this.lastEdit = 1;
    this.walk = null;
    this.busy = false;
    this.warning = '';
    this.retryIndex = null;
    this.addingWaypoint = false;
  }
  /**
   * 追加中は探索結果を残して終了できるようにする。
   * @param なし
   * @returns 右ペインのボタン名
   */
  get waypointAction(): string {
    return this.addingWaypoint ? '経由地の追加を終了' : '経由地を追加';
  }
  /**
   * 経由地を連続して指定する状態を切り替える。
   * @param なし
   * @returns なし
   */
  toggleWaypoints(): void {
    if (this.addingWaypoint) {
      this.addingWaypoint = false;
      this.hovered = undefined;
    } else if (this.walk && !this.waypointLimitReached) {
      this.addingWaypoint = true;
    }
    if (this.walk) {
      this.warning = '';
    }
  }
  /**
   * 番号に最も近い経由地を一つだけ外す。発着点も当たり判定に含め、隣の番号の誤削除を防ぐ。
   * @param doc 地域の図面。ワールドではnull
   * @param point ポインタの図面座標
   * @param step 描画時のセル幅
   * @param changed 画面の更新
   * @returns なし
   */
  removeWaypoint(doc: MapDocument | null, point: Cell, step: number, changed: () => void): void {
    let index = -1;
    let nearest = CANVAS_METRICS.route.radiusPx + CANVAS_METRICS.route.strokePx / 2;
    for (const [i, at] of this.stops.entries()) {
      const p = cell(at);
      const distance = Math.hypot(point.x - p.x - 0.5, point.y - p.y - 0.5) * step;
      if (distance <= nearest) {
        index = i;
        nearest = distance;
      }
    }
    if (index <= 0 || index >= this.stops.length - 1) {
      return;
    }
    this.stops.splice(index, 1);
    this.stopRouteIds.splice(index, 1);
    this.stopStationIds.splice(index, 1);
    if (this.lastEdit > index) {
      this.lastEdit--;
    } else if (this.lastEdit === index) {
      this.lastEdit = this.stops.length - 1;
    }
    this.search(doc, changed);
  }
  /**
   * 出発点・到着点・経由地を追加する。
   * @param doc 地域の道路とトンネル。ワールドならnull
   * @param at 選択セル
   * @param changed 画面更新
   * @param pointer 実際のクリック位置
   * @param tolerance 坑口・内部経路の選択余白
   * @returns なし
   */
  click(doc: MapDocument | null, at: CellKey, changed: () => void, pointer?: Cell, tolerance = 0.55): void {
    if (this.busy && !this.addingWaypoint) {
      return;
    }
    if (this.stops.length >= 2 && this.retryIndex === null && !this.addingWaypoint) {
      return;
    }
    const terrain = doc?.paint[at];
    const road = terrain === 'road' || terrain === 'street';
    const center = cell(at);
    const point = pointer ?? { x: center.x + 0.5, y: center.y + 0.5 };
    this.hovered = undefined;
    const lines = this.book?.routes ?? [];
    const waypoint = doc && this.choosingWaypoint;
    const marker = doc ? nearRouteMarker(lines, point, tolerance) : undefined;
    const via = waypoint && !marker ? shapeAt(doc.facilities, center, doc.division) : undefined;
    const stationId = via?.kind === 'station' ? via.id : undefined;
    const hit = marker ?? (waypoint ? undefined : nearLine(lines, point, tolerance));
    const stop = stationId
      ? at
      : hit
        ? routeKey(hit.at)
        : doc
          ? regionWalkStop(doc.tunnels ?? [], point, at, road, tolerance)
          : undefined;
    if (stop === undefined) {
      if (this.book?.routes.length || doc?.railRoutes?.length) {
        this.warning = '選択位置に経路がありません。';
      } else {
        this.warning = doc ? '選択位置に道路またはトンネルがありません。' : '設定済みのルートがありません。';
      }
      changed();
      return;
    }
    at = stop;
    if (!this.stops.length) {
      this.stops = [at];
      this.feedback?.begin(at);
      this.stopRouteIds = [hit?.line.id];
      this.stopStationIds = [undefined];
      this.warning = '';
      changed();
      return;
    }
    if (stationId ? this.stopStationIds.includes(stationId) : this.stops.includes(at)) {
      this.warning = '別の位置を選んでください。';
      changed();
      return;
    }
    let editedIndex: number;
    if (this.stops.length === 1) {
      this.stops.push(at);
      editedIndex = 1;
    } else if (this.retryIndex !== null) {
      editedIndex = this.retryIndex;
      this.stops[editedIndex] = at;
    } else {
      if (this.waypointLimitReached) {
        this.warning = '経由地は最大30か所です。';
        changed();
        return;
      }
      editedIndex = this.stops.length - 1;
      this.stops.splice(editedIndex, 0, at);
    }
    if (this.retryIndex === null) {
      this.stopRouteIds.splice(editedIndex, 0, hit?.line.id);
      this.stopStationIds.splice(editedIndex, 0, stationId);
    } else {
      this.stopRouteIds[editedIndex] = hit?.line.id;
      this.stopStationIds[editedIndex] = stationId;
    }
    this.lastEdit = editedIndex;
    this.search(doc, changed);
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
    this.retryIndex = null;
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
          stopRouteIds: this.stopRouteIds,
          stops: this.stops,
          tunnels: doc?.tunnels ?? [],
        },
        [roads.buffer],
      );
    } catch {
      failed();
    }

    /**
     * 取消済みの応答を除き、表示と再試行位置を確定する。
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
      if (walk && session.waypointLimitReached) {
        session.addingWaypoint = false;
      }
      session.retryIndex = walk ? null : session.lastEdit;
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
          : session.stopStationIds.some(Boolean)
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
    const lines = [
      'ルート探索',
      !this.stops.length
        ? '出発点を選択中'
        : this.stops.length === 1
          ? '到着点を選択中'
          : `出発 → 経由地${this.stops.length - 2}か所 → 到着`,
    ];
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
      lines.push(this.addingWaypoint ? '経由地を選択中' : '経由地は最大30か所');
    }
    if (this.warning) {
      lines.push(`⚠ ${this.warning}`);
    }
    result.append(lines.join('\n'));
    return result;
  }
}
