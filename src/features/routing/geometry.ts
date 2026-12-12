import type {Cell,MapDrawing} from '../../models/map.ts';
import {cell} from '../../utils/grid.ts';
import {facilityCells} from '../placed-assets/facility-cells.ts';
import {trackInCell,trackPath} from '../track/geometry.ts';
import {trackLinesOverlap,type TrackLine} from '../track/line-geometry.ts';
import {tunnelPathsMeet} from '../tunnel/path-geometry.ts';
import {lengthOf,type LineRoute} from './network.ts';

/** 共有頂点以外の交差と重なりを調べる。@param a 線分 @param b 線分 @returns 禁止する交差か */
function crosses(a:TrackLine,b:TrackLine){
  const {start:p,end:q}=a,{start:r,end:s}=b;
  if(trackLinesOverlap(a,b))return true;
  if(!lengthOf(p,r)||!lengthOf(q,r)||!lengthOf(p,s)||!lengthOf(q,s))return false;
  return tunnelPathsMeet([p,q],[r,s]);
}
/** 図面との干渉と自己交差を確認する。@param lines 編集後のルート @param doc 図面 @returns エラーまたは空文字 */
export function routeIssue(lines:LineRoute[],doc:MapDrawing):string{
  if(!lines.length)return '';
  const segments:TrackLine[]=[],anchors=new Map<string,string>();
  const occupied:Cell[]=[];
  for(const item of doc.facilities) for(const at of facilityCells(item,doc.division))occupied.push(cell(at));
  for(const {points} of lines){
    const seen = new Set<string>();
    for (const p of points) {
      const key = p.x + ',' + p.y;
      if (seen.has(key)) return '同じルートの点は重ねられません。';
      seen.add(key);
      const anchor = p.regionId ? 'region/' + p.regionId : p.landmarkId ? 'landmark/' + p.landmarkId : '';
      if (anchors.has(key) && anchors.get(key) !== anchor) return 'ルートの共有頂点の接続先が一致しません。';
      anchors.set(key, anchor);
    }
    for(let i=1;i<points.length;i++){
      const part={start:points[i-1],end:points[i]};
      for(const earlier of segments)if(crosses(part,earlier))return 'ルートが交差または重複しています。';
      for(const track of doc.trackLines??[]){
        const path=trackPath(doc,track);
        for(let j=1;j<path.length;j++)if(trackLinesOverlap(part,{start:path[j-1],end:path[j]}))return '線路と重なっています。';
      }
      for(const at of occupied){
        if(trackInCell(part.start,part.end,at))return '施設・駅を横切れません。';
      }
      segments.push(part);
    }
  }
  return '';
}

/** 行列の削除範囲にルートの頂点や線分がかかるか判定する。@param line ルート @param axis 対象軸 @param low 開始座標 @param high 終了座標（含まない） @returns 範囲に重なるか */
export function routeInRange(line: LineRoute, axis: 'x' | 'y', low: number, high: number): boolean {
  let min = Infinity, max = -Infinity;
  for (const p of line.points) { min = Math.min(min, p[axis]); max = Math.max(max, p[axis]); }
  return min < high && max >= low;
}

/** 行列編集に合わせて頂点を移動する。@param doc 図面 @param axis 対象軸 @param threshold 移動開始座標 @param delta 移動量 @returns なし */
export function shiftRoutes(doc: MapDrawing, axis: 'x' | 'y', threshold: number, delta: number): void {
  for (const route of doc.routes ?? []) for (const p of route.points) if (p[axis] >= threshold) p[axis] += delta;
}
