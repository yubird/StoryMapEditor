/**
 * @file 通常ルートと移動手段の定義、探索に使う距離と時間を扱う。
 * @see [関連仕様](../../../docs/specs/L5/editor.route-search.md)
 */
import type { Cell, CellKey } from '../../models/map.ts';
import { cell, key } from '../../utils/grid.ts';
import { closestTrackPoint } from '../track/line-geometry.ts';
import type { WalkEdge } from '../map/route-path.ts';

export interface TravelMode {
  id: string;
  name: string;
  instant: boolean;
  railEligible?: boolean;
  speeds: number[];
}
export const walking: TravelMode = { id: 'walk', name: '徒歩', instant: false, speeds: [3, 4, 5] };
export const levels = ['低速', '標準', '高速'];

/** 比率を適用する前の登録速度上限（km/h）。 */
export const maximumSpeed = 10_000_000;

/**
 * 速度帯ごとの刻みを返す。
 * @param ticks 0.1 km/h単位の速度
 * @returns 同単位の刻み
 */
function speedStep(ticks: number): number {
  let step = 1;
  while (step < 100_000 && ticks >= step * 1000) {
    step *= 10;
  }
  return step;
}

/**
 * 直接入力と保存形式の速度制約を判定する。
 * @param value 時速
 * @returns 設定可能か
 */
export function isPresetSpeed(value: unknown): value is number {
  if (typeof value !== 'number' || value <= 0 || value > maximumSpeed) {
    return false;
  }
  const ticks = value * 10;
  return Number.isInteger(ticks) && ticks % speedStep(ticks) === 0;
}

/**
 * 境界から減らすときは下の速度帯の刻みを使う。
 * @param speed 現在の時速
 * @param direction 増減方向
 * @returns 隣の設定可能な時速
 */
export function adjacentSpeed(speed: number, direction: 1 | -1): number {
  const ticks = speed * 10;
  const step = speedStep(direction > 0 ? ticks : ticks - 1);
  return Math.min(maximumSpeed, Math.max(0.1, (ticks + direction * step) / 10));
}

/**
 * 上位の速度を置く余地を残した段階別の上限。
 * @param index 低速からの位置
 * @returns 最大時速
 */
export function speedLimit(index: number): number {
  return maximumSpeed - ((2 - index) * speedStep(maximumSpeed * 10)) / 10;
}

/**
 * 順序が崩れる隣の値だけに変更量を伝え、速度帯をまたぐときは変更方向の刻みに合わせる。
 * @param speeds 入力開始時の低速・標準・高速
 * @param index 変更する速度の位置
 * @param value 入力した速度（km/h）
 * @returns 上下限補正後の3段階。刻み違い・範囲外は未定義
 */
export function adjustSpeeds(speeds: readonly number[], index: number, value: number): number[] | undefined {
  if (!isPresetSpeed(value)) {
    return;
  }
  const next = [...speeds];
  next[index] = Math.min(speedLimit(index), Math.max((index + 1) / 10, value));
  const delta = next[index] * 10 - speeds[index] * 10;
  if (!delta) {
    return next;
  }
  const direction = delta > 0 ? 1 : -1;
  for (let i = index + direction; i >= 0 && i < next.length; i += direction) {
    const previous = next[i - direction];
    if ((next[i] - previous) * direction > 0) {
      break;
    }
    const ticks = speeds[i] * 10 + delta;
    const step = speedStep(ticks);
    const aligned = ((direction > 0 ? Math.ceil(ticks / step) : Math.floor(ticks / step)) * step) / 10;
    next[i] =
      direction > 0
        ? Math.min(speedLimit(i), Math.max(adjacentSpeed(previous, 1), aligned))
        : Math.max((i + 1) / 10, Math.min(adjacentSpeed(previous, -1), aligned));
  }
  return next;
}

export interface RoutePoint extends Cell {
  stationEntrance?: { stationId: string; entranceId: string };
  regionId?: string;
  landmarkId?: string;
}
export interface LineRoute {
  id: string;
  points: RoutePoint[];
  travelModeId: string;
  speedPercent: number;
}
export interface RouteBook {
  routes: LineRoute[];
  modes: TravelMode[];
}

/**
 * 分割セル中心を原点とする探索座標に直す。
 * @param p 図面座標
 * @returns 座標キー
 */
export function routeKey(p: Cell): CellKey {
  return key(p.x - 0.5, p.y - 0.5);
}
/**
 * 2点の距離を求める。
 * @param a 始点
 * @param b 終点
 * @returns 距離
 */
export function lengthOf(a: Cell, b: Cell): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
/**
 * クリック位置を折れ線上に投影する。
 * @param lines 設定ルート
 * @param point クリック位置
 * @param radius 許容距離
 * @returns 最近点と区間
 */
export function nearLine(lines: LineRoute[], point: Cell, radius: number) {
  let hit: { line: LineRoute; index: number; at: Cell } | undefined;
  for (const line of lines) {
    for (let i = 1; i < line.points.length; i++) {
      const at = closestTrackPoint({ start: line.points[i - 1], end: line.points[i] }, point);
      if (at && lengthOf(at, point) <= radius) {
        hit = { line, index: i, at };
        radius = lengthOf(at, point);
      }
    }
  }
  return hit;
}

export interface RouteMarker {
  at: Cell;
  lines: LineRoute[];
}

/**
 * 端点と複数ルートが実際に共有する頂点を、探索網と同じ座標でまとめる。
 * @param lines 設定ルート
 * @returns 経由地にできる点
 */
export function routeMarkers(lines: LineRoute[]): RouteMarker[] {
  const vertices = new Map<CellKey, RouteMarker>();
  const markers = new Set<RouteMarker>();
  for (const line of lines) {
    for (const [index, at] of line.points.entries()) {
      const key = routeKey(at);
      let vertex = vertices.get(key);
      if (!vertex) {
        vertex = { at, lines: [] };
        vertices.set(key, vertex);
      }
      if (vertex.lines.at(-1) !== line) {
        vertex.lines.push(line);
      }
      if (index === 0 || index === line.points.length - 1 || vertex.lines.length > 1) {
        markers.add(vertex);
      }
    }
  }
  return [...markers];
}

/**
 * 最も近い経由点を選ぶ。共有点はどの接続ルートからも同じ探索頂点になる。
 * @param lines 設定ルート
 * @param point 指定座標
 * @param radius 許容距離
 * @returns 経由点と接続ルート
 */
export function nearRouteMarker(lines: LineRoute[], point: Cell, radius: number) {
  let hit: { at: Cell; line: LineRoute } | undefined;
  for (const marker of routeMarkers(lines)) {
    const distance = lengthOf(marker.at, point);
    if (distance <= radius) {
      hit = { at: marker.at, line: marker.lines[0] };
      radius = distance;
    }
  }
  return hit;
}

// 同一座標でも道路と線分途中は別の頂点。共有頂点だけを同じオブジェクトにする。
export type WalkNode = CellKey | { at: CellKey; stationId?: string };
export type Links = Map<WalkNode, (Omit<WalkEdge, 'from' | 'to'> & { to: WalkNode })[]>;
/**
 * 探索頂点の位置を得る。
 * @param node 頂点
 * @returns 計測座標
 */
export function coordinate(node: WalkNode): CellKey {
  return typeof node === 'string' ? node : node.at;
}

/**
 * 乗降用の頂点と探索地点を追加する。
 * @param links 隣接表
 * @param roads 道路
 * @param lines 設定ルート
 * @param stops 全地点
 * @param stopRouteIds 各地点で選択した設定ルートのID（道路・地下は未指定）
 * @param vertices 出入り口の明示接続に使う通常ルートの共有頂点
 * @returns 通過順の探索頂点
 */
export function connectLines(
  links: Links,
  roads: Set<CellKey>,
  lines: LineRoute[],
  stops: CellKey[],
  stopRouteIds: (string | undefined)[],
  vertices = new Map<CellKey, WalkNode>(),
): WalkNode[] {
  /**
   * 共有点を登録する。
   * @param at 座標
   * @returns 登録済み頂点
   */
  function vertex(at: CellKey): WalkNode {
    if (!vertices.has(at)) {
      vertices.set(at, { at });
    }
    return vertices.get(at)!;
  }
  /**
   * 双方向に結ぶ。
   * @param a 始点
   * @param b 終点
   * @param routeId 設定ルート。省略時は道路接続
   * @returns なし
   */
  function join(a: WalkNode, b: WalkNode, routeId?: string) {
    if (a === b) {
      return;
    }
    for (const [from, to] of [
      [a, b],
      [b, a],
    ]) {
      const edges = links.get(from) ?? [];
      edges.push({
        to,
        routeId,
        access: !routeId,
        direction: routeId ? (from === a ? 'forward' : 'reverse') : undefined,
      });
      links.set(from, edges);
    }
  }
  for (const line of lines) {
    for (const p of line.points) {
      const at = routeKey(p);
      const road = key(Math.floor(p.x), Math.floor(p.y));
      if (vertices.has(at)) {
        continue;
      }
      const node = vertex(at);
      if (roads.has(road)) {
        join(node, road);
      }
    }
  }
  // 別ルートの頂点と同じ座標でも、選択した線の途中ならその線だけの探索地点にする。
  const result = stops.map(
    /**
     * 指定地点の所属を決める。
     * @param at 位置
     * @param i 順番
     * @returns 探索頂点
     */
    (at, i): WalkNode => {
      const id = stopRouteIds[i];
      if (!id) {
        return at;
      }
      const line = lines.find(
        /**
         * 選択した線を探す。
         * @param item 候補
         * @returns IDの一致
         */
        item => item.id === id,
      );
      return line?.points.some(
        /**
         * 実際の頂点か調べる。
         * @param p 頂点
         * @returns 座標の一致
         */
        p => routeKey(p) === at,
      )
        ? vertex(at)
        : { at };
    },
  );
  for (const line of lines) {
    for (let i = 1; i < line.points.length; i++) {
      const start = line.points[i - 1];
      const end = line.points[i];
      const nodes = [vertex(routeKey(start)), vertex(routeKey(end))];
      for (const [index, stop] of result.entries()) {
        if (stopRouteIds[index] !== line.id || typeof stop === 'string' || nodes.includes(stop)) {
          continue;
        }
        const pos = cell(stop.at);
        const p = { x: pos.x + 0.5, y: pos.y + 0.5 };
        const q = closestTrackPoint({ start, end }, p);
        if (q && lengthOf(q, p) < 1e-8) {
          nodes.push(stop);
        }
      }
      /**
       * 線分始点からの距離。
       * @param node 通過点
       * @returns 距離
       */
      function offset(node: WalkNode) {
        return lengthOf(cell(coordinate(node)), cell(routeKey(start)));
      }
      nodes.sort(
        /**
         * 通過順に並べる。
         * @param a 前候補
         * @param b 後候補
         * @returns 順序
         */
        (a, b) => offset(a) - offset(b),
      );
      for (let j = 1; j < nodes.length; j++) {
        join(nodes[j - 1], nodes[j], line.id);
      }
    }
  }
  return result;
}

export const speedRatio = { min: 10, max: 400, step: 10 } as const;

/**
 * 比率が入力・保存できる範囲と刻みに合うか判定する。
 * @param value 速度比率（%）
 * @returns 有効な比率か
 */
export function isSpeedRatio(value: unknown): value is number {
  return (
    typeof value === 'number' && value >= speedRatio.min && value <= speedRatio.max && value % speedRatio.step === 0
  );
}

/**
 * プリセットの速度にルートの比率を適用する。
 * @param speed 移動手段の速度（km/h）
 * @param percent 速度比率（%）
 * @returns 適用後の速度（km/h）
 */
export function routeSpeed(speed: number, percent: number): number {
  return speed * (percent / 100);
}

/**
 * 鉄道と構内歩行では折れ線、それ以外は区間の両端から実長を求める。
 * @param edge 移動区間
 * @returns 分割セル単位の長さ
 */
export function edgeLength(edge: WalkEdge): number {
  if (!edge.path) {
    return lengthOf(cell(edge.from), cell(edge.to));
  }
  let total = 0;
  for (let i = 1; i < edge.path.length; i++) {
    total += lengthOf(cell(edge.path[i - 1]), cell(edge.path[i]));
  }
  return total;
}

/**
 * 探索の比較と移動時間の表示に使う区間単位の所要時間を計算する。
 * @param book 移動設定
 * @param meters 単位長のメートル数
 * @returns 区間の分数を求める処理
 */
export function journeyClock(book: RouteBook, meters: number) {
  const modes = new Map<string, TravelMode>();
  for (const mode of book.modes) {
    modes.set(mode.id, mode);
  }
  const lines = new Map<string, LineRoute>();
  for (const route of book.routes) {
    lines.set(route.id, route);
  }
  /**
   * 時間を伴わない手段でも、停車と乗り換えは別に加算する。
   * @param edge 移動区間
   * @param distance 分割セル単位の長さ
   * @param level 速度の段階
   * @returns 丸め前の分数
   */
  return function minutes(
    edge: Pick<WalkEdge, 'routeId' | 'ride' | 'waitMinutes'>,
    distance: number,
    level: number,
  ): number {
    const line = edge.routeId ? lines.get(edge.routeId) : undefined;
    const id = edge.ride?.travelModeId ?? line?.travelModeId;
    const mode = (id && modes.get(id)) || walking;
    const speed = routeSpeed(mode.speeds[level], line?.speedPercent ?? 100);
    return (edge.waitMinutes ?? 0) + (mode.instant ? 0 : (((distance * meters) / 1000) * 60) / speed);
  };
}

/**
 * 実際の利用部分だけを速度別に合算する。
 * @param edges 行程
 * @param meters 単位長のメートル数
 * @param book 移動設定
 * @returns 分単位の所要時間
 */
export function travelMinutes(edges: WalkEdge[], meters: number, book: RouteBook): number[] {
  const totals = [0, 0, 0];
  const minutes = journeyClock(book, meters);
  for (const edge of edges) {
    const distance = edgeLength(edge);
    for (let i = 0; i < 3; i++) {
      totals[i] += minutes(edge, distance, i);
    }
  }
  return totals.map(
    /**
     * 0分を保ち、正の時間は浮動小数点誤差を除いて切り上げる。
     * @param t 合計分
     * @returns 表示分
     */
    t => {
      if (t === 0) {
        return 0;
      }
      return t <= 1 ? 1 : Math.ceil(t - 1e-9);
    },
  );
}
