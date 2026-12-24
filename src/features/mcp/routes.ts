import type { Bounds, Cell, MapDrawing } from '../../models/map.ts';
import { key } from '../../utils/grid.ts';
import { trackInCell } from '../track/geometry.ts';
import { lengthOf, levels, travelMinutes, routeKey, type LineRoute, type TravelMode } from '../routing/network.ts';

/**
 * 頂点をMCPの基準セル座標へ変換する。
 * @param line 設定ルート
 * @param division 基準セルの分割数
 * @returns 始点から順に並んだ座標
 */
export function routePath(line: LineRoute, division: number): Cell[] {
  return line.points.map(
    /**
     * 分割座標を変換する。
     * @param p 頂点
     * @returns 基準セル座標
     */
    p => ({ x: p.x / division, y: p.y / division }),
  );
}

/**
 * 折れ線が矩形と交わるか判定する。
 * @param path 折れ線
 * @param area 同一単位の矩形
 * @returns 交差または包含
 */
export function routeInArea(path: Cell[], area: Bounds): boolean {
  /**
   * 矩形を単位セルとする座標へ変換する。
   * @param p 頂点
   * @returns 正規化座標
   */
  function unit(p: Cell): Cell {
    return { x: (p.x - area.x) / area.width, y: (p.y - area.y) / area.height };
  }
  for (let i = 1; i < path.length; i++) {
    if (trackInCell(unit(path[i - 1]), unit(path[i]), { x: 0, y: 0 })) {
      return true;
    }
  }
  return false;
}

/**
 * ルートに割り当てられた移動手段と速度比率を返す。
 * @param line 設定ルート
 * @param modes 作品で使用できる手段
 * @returns 速度の設定
 */
export function routeSpeeds(line: LineRoute, modes: TravelMode[]) {
  const travelMode = modes.find(
    /**
     * 参照先を探す。
     * @param mode 手段
     * @returns ID一致
     */
    mode => mode.id === line.travelModeId,
  );
  if (!travelMode) {
    throw new Error('ルートの移動手段を取得できません。');
  }
  return { travelModeId: line.travelModeId, travelMode, speedPercent: line.speedPercent };
}

/**
 * 登録順の頂点種別を求める。
 * @param line ルート
 * @param index 頂点番号
 * @returns 種別
 */
function vertexKind(line: LineRoute, index: number) {
  return index === 0 ? 'start' : index === line.points.length - 1 ? 'end' : 'control';
}

/**
 * 登録線の距離・所要時間と共有頂点を求める。
 * @param line 対象
 * @param doc 図面
 * @param modes 移動手段
 * @param names 接続地点名
 * @returns 全体と登録区間
 */
export function routeDetails(
  line: LineRoute,
  doc: MapDrawing,
  modes: TravelMode[],
  names?: ReadonlyMap<string, string>,
) {
  const shared = new Map<string, { routeId: string; vertexIndex: number; kind: string }[]>();
  for (const other of doc.routes ?? []) {
    if (other.id === line.id) {
      continue;
    }
    for (const [vertexIndex, p] of other.points.entries()) {
      const at = routeKey(p);
      const items = shared.get(at) ?? [];
      items.push({ routeId: other.id, vertexIndex, kind: vertexKind(other, vertexIndex) });
      shared.set(at, items);
    }
  }
  const path = routePath(line, doc.division);
  const speed = routeSpeeds(line, modes);
  const vertices = line.points.map(
    /**
     * 頂点の接続を記録する。
     * @param p 分割座標
     * @param index 頂点番号
     * @returns 接続と位置
     */
    (p, index) => {
      const paint = doc.paint[key(Math.floor(p.x), Math.floor(p.y))];
      const connections = shared.get(routeKey(p)) ?? [];
      return {
        index,
        kind: vertexKind(line, index),
        point: path[index],
        connections,
        regionId: p.regionId,
        landmarkId: p.landmarkId,
        objectName: names?.get(p.regionId ?? p.landmarkId ?? ''),
        roadConnected: paint === 'road' || paint === 'street',
        connectedRouteIds: connections.map(
          /**
           * 旧項目にIDを残す。
           * @param item 接続
           * @returns ID
           */
          item => item.routeId,
        ),
      };
    },
  );
  const edges = line.points.slice(1).map(
    /**
     * 順方向の登録区間を作る。
     * @param p 終点
     * @param i 始点番号
     * @returns 計測辺
     */
    (p, i) => ({ from: routeKey(line.points[i]), to: routeKey(p), routeId: line.id }),
  );
  /**
   * 区間と全体を独立に計算し、最後に分単位に丸める。
   * @param parts 計測辺
   * @returns 速度別概算
   */
  function estimate(parts: typeof edges) {
    const minutes = travelMinutes(parts, doc.cellMeters / doc.division, { routes: [line], modes: [speed.travelMode] });
    return {
      estimates: levels.map(
        /**
         * 速度名を付ける。
         * @param name 名称
         * @param i 番号
         * @returns 所要分
         */
        (name, i) => ({ name, minutes: minutes[i] }),
      ),
    };
  }
  let distanceMeters = 0;
  const segments = edges.map(
    /**
     * 隣接頂点の詳細を作る。
     * @param edge 計測辺
     * @param i 始点番号
     * @returns 区間
     */
    (edge, i) => {
      const from = path[i];
      const to = path[i + 1];
      const distance = lengthOf(from, to) * doc.cellMeters;
      distanceMeters += distance;
      return {
        routeId: line.id,
        fromVertexIndex: i,
        toVertexIndex: i + 1,
        from,
        to,
        distanceMeters: distance,
        travelModeId: line.travelModeId,
        travelModeName: speed.travelMode.name,
        speedPercent: line.speedPercent,
        travelReference: estimate([edge]),
      };
    },
  );
  return { vertices, segments, distanceMeters, travelReference: estimate(edges), ...speed };
}
