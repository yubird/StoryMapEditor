import type { Bounds, Cell, MapDrawing } from '../../models/map.ts';
import { key } from '../../utils/grid.ts';
import { trackInCell } from '../track/geometry.ts';
import { lengthOf, routeKey, type LineRoute, type TravelMode } from '../routing/network.ts';

/** 頂点をMCPの基準セル座標へ変換する。@param line 設定ルート @param division 基準セルの分割数 @returns 始点から順に並んだ座標 */
export function routePath(line: LineRoute, division: number): Cell[] {
  return line.points.map(/** 分割座標を変換する。@param p 頂点 @returns 基準セル座標 */ p => ({x:p.x/division, y:p.y/division}));
}

/** 折れ線が矩形と交わるか判定する。@param path 折れ線 @param area 同一単位の矩形 @returns 交差または包含 */
export function routeInArea(path: Cell[], area: Bounds): boolean {
  /** 矩形を単位セルとする座標へ変換する。@param p 頂点 @returns 正規化座標 */
  function unit(p: Cell): Cell { return {x:(p.x-area.x)/area.width, y:(p.y-area.y)/area.height}; }
  for (let i=1; i<path.length; i++) {
    if (trackInCell(unit(path[i-1]),unit(path[i]),{x:0,y:0})) return true;
  }
  return false;
}

/** ルートに割り当てられた移動手段と速度比率を返す。@param line 設定ルート @param modes 作品で使用できる手段 @returns 速度の設定 */
export function routeSpeeds(line: LineRoute, modes: TravelMode[]) {
  const travelMode = modes.find(/** 参照先を探す。@param mode 手段 @returns ID一致 */ mode => mode.id === line.travelModeId);
  if (!travelMode) throw new Error('ルートの移動手段を取得できません。');
  return {travelModeId:line.travelModeId, travelMode, speedPercent:line.speedPercent};
}

/** 共有頂点と道路との接続を探索と同じ座標で求める。@param line 照会対象 @param doc 図面 @param modes 移動手段一覧 @returns ルート全長、設定と順序付きの頂点 */
export function routeDetails(line: LineRoute, doc: MapDrawing, modes: TravelMode[]) {
  const shared = new Map<string,string[]>();
  for (const other of doc.routes ?? []) {
    if (other.id === line.id) continue;
    for (const p of other.points) {
      const at = routeKey(p), ids = shared.get(at) ?? [];
      ids.push(other.id);
      shared.set(at,ids);
    }
  }
  const path = routePath(line,doc.division);
  let distanceMeters = 0;
  const vertices = line.points.map(/** 頂点の接続を記録する。@param p 分割座標 @param index 0始まりの頂点番号 @returns 接続と位置 */ (p,index) => {
    if (index) distanceMeters += lengthOf(path[index-1],path[index])*doc.cellMeters;
    const paint = doc.paint[key(Math.floor(p.x),Math.floor(p.y))];
    return {index, kind:index===0?'start':index===path.length-1?'end':'control', point:path[index],
      regionId:p.regionId,landmarkId:p.landmarkId,roadConnected:paint==='road'||paint==='street',
      connectedRouteIds:shared.get(routeKey(p)) ?? []};
  });
  return {vertices,distanceMeters,...routeSpeeds(line,modes)};
}
