import { tileLayer } from '../../models/tile-layer.ts';
import type { RouteFeedback } from './feedback.ts';
import { formatRouteDistance, formatRouteTime } from './format.ts';
import { nearLine, routeKey, levels, travelMinutes, walking, type RouteBook } from './network.ts';
import { cell } from '../../utils/grid.ts';
import { regionWalkStop, type RegionWalk } from '../map/route-path.ts';
import { routeMeters, walkingEstimates } from './walking.ts';
import type { Cell, CellKey, MapDrawing } from '../../models/map.ts';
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
  for (const edge of walk.edges) {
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
  /** モード専用の探索Workerを作る。@param なし @returns Worker */
  protected abstract createWorker(): Worker;
  book?: RouteBook;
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
    this.walk = null;
    this.busy = false;
    this.warning = '';
    this.retryIndex = null;
    this.addingWaypoint = false;
  }
  /**
   * 次の経路上のクリックで経由地を一つ追加する状態にする。
   * @param なし
   * @returns なし
   */
  beginWaypoint(): void {
    if (!this.busy && this.walk && this.stops.length < 12) {
      this.addingWaypoint = true;
      this.warning = '';
    }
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
  click(
    doc: Pick<MapDrawing, 'paint' | 'tunnels'> | null,
    at: CellKey,
    changed: () => void,
    pointer?: Cell,
    tolerance = 0.55,
  ): void {
    if (this.busy) {
      return;
    }
    if (this.stops.length >= 2 && this.retryIndex === null && !this.addingWaypoint) {
      return;
    }
    const terrain = doc?.paint[at];
    const road = terrain === 'road' || terrain === 'street';
    const center = cell(at);
    const point = pointer ?? { x: center.x + 0.5, y: center.y + 0.5 };
    const hit = nearLine(this.book?.routes ?? [], point, tolerance);
    const stop = hit
      ? routeKey(hit.at)
      : doc
        ? regionWalkStop(doc.tunnels ?? [], point, at, road, tolerance)
        : undefined;
    if (stop === undefined) {
      this.walk = null;
      if (this.book?.routes.length) {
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
      this.warning = '';
      changed();
      return;
    }
    if (this.stops.includes(at)) {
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
      if (this.stops.length >= 12) {
        this.warning = '経由地は最大10か所です。';
        changed();
        return;
      }
      editedIndex = this.stops.length - 1;
      this.stops.splice(editedIndex, 0, at);
    }
    if (this.retryIndex === null) {
      this.stopRouteIds.splice(editedIndex, 0, hit?.line.id);
    } else {
      this.stopRouteIds[editedIndex] = hit?.line.id;
    }
    this.retryIndex = null;
    this.addingWaypoint = false;
    this.warning = '';
    this.busy = true;
    this.walk = null;
    changed();
    const session = this;
    let worker: Worker | undefined;
    try {
      worker = this.worker = this.createWorker();
      worker.onmessage = completed;
      worker.onerror = failed;
      worker.onmessageerror = failed;
      const roads: CellKey[] = [];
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
              roads.push(`${x},${y}`);
            }
          },
        );
      } else {
        for (const [key, value] of Object.entries(doc?.paint ?? {})) {
          if (value === 'road' || value === 'street') {
            roads.push(key as CellKey);
          }
        }
      }
      worker.postMessage({
        roads,
        lines: this.book?.routes ?? [],
        stopRouteIds: this.stopRouteIds,
        stops: this.stops,
        tunnels: doc?.tunnels ?? [],
      });
    } catch {
      failed();
    }

    /**
     * 取消済みの応答を除き、表示と再試行位置を確定する。
     * @param walk 探索結果
     * @param warning 警告文
     * @returns なし
     */
    function finish(walk: RegionWalk | null, warning: string): void {
      if (worker && session.worker !== worker) {
        return;
      }
      worker?.terminate();
      session.worker = null;
      session.busy = false;
      session.walk = walk;
      session.retryIndex = walk ? null : editedIndex;
      session.warning = warning;
      changed();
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
          : session.book?.routes.length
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
      finish(null, 'ルート探索に失敗しました。');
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
          edge => edge.routeId,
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
      lines.push(this.addingWaypoint ? '経由地を選択中' : '経由地は最大10か所');
    }
    if (this.warning) {
      lines.push(`⚠ ${this.warning}`);
    }
    result.append(lines.join('\n'));
    return result;
  }
}
