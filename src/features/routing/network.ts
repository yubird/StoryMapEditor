import type {Cell,CellKey} from '../../models/map.ts';
import {cell,key} from '../../utils/grid.ts';
import {closestTrackPoint} from '../track/line-geometry.ts';
import type {WalkEdge} from '../map/route-path.ts';

export interface TravelMode { id:string; name:string; speeds:number[] }
export const walking:TravelMode={id:'walk',name:'徒歩',speeds:[3,4,5]};
export const levels=['低速','標準','高速'];

/** 変更方向の隣の速度と同値・逆転になる間だけ、同じ差分を伝える。0.1 km/h単位の整数で計算する。
 * @param speeds 入力開始時の低速・標準・高速
 * @param index 変更する速度の位置
 * @param value 入力した速度（km/h）
 * @returns 下限補正後の3段階。刻み違い・範囲外は未定義
 */
export function adjustSpeeds(speeds:readonly number[],index:number,value:number):number[]|undefined {
  const ticks=value*10;
  if(!Number.isSafeInteger(ticks)||ticks<=0)return;
  const delta=Math.max(index+1,ticks)-speeds[index]*10;
  const next=[...speeds];
  next[index]=Math.max(index+1,ticks)/10;
  const direction=Math.sign(delta);
  if(direction===0)return next;
  for(let i=index+direction;i>=0 && i<next.length;i+=direction){
    if((next[i]-next[i-direction])*direction>0)break;
    next[i]=Math.max(i+1,speeds[i]*10+delta)/10;
  }
  if(next[0]<next[1] && next[1]<next[2] && Number.isSafeInteger(next[2]*10))return next;
}

export interface RoutePoint extends Cell { regionId?:string; landmarkId?:string }
export interface LineRoute {id:string; points:RoutePoint[]; travelModeId:string; speedPercent:number}
export interface RouteBook {routes:LineRoute[]; modes:TravelMode[]}

/** 分割セル中心を原点とする探索座標に直す。@param p 図面座標 @returns 座標キー */
export function routeKey(p:Cell):CellKey {return key(p.x-.5,p.y-.5);}
/** 2点の距離を求める。@param a 始点 @param b 終点 @returns 距離 */
export function lengthOf(a:Cell,b:Cell):number {return Math.hypot(a.x-b.x,a.y-b.y);}
/** クリック位置を折れ線上に投影する。@param lines 設定ルート @param point クリック位置 @param radius 許容距離 @returns 最近点と区間 */
export function nearLine(lines:LineRoute[],point:Cell,radius:number) {
  let hit:{line:LineRoute;index:number;at:Cell}|undefined;
  for(const line of lines) for(let i=1;i<line.points.length;i++){
    const at=closestTrackPoint({start:line.points[i-1],end:line.points[i]},point);
    if(at && lengthOf(at,point)<=radius){hit={line,index:i,at};radius=lengthOf(at,point);}
  }
  return hit;
}

// 同一座標でも道路と線分途中は別の頂点。共有頂点だけを同じオブジェクトにする。
export type WalkNode=CellKey|{at:CellKey};
export type Links=Map<WalkNode,(Omit<WalkEdge,'from'|'to'> & {to:WalkNode})[]>;
/** 探索頂点の位置を得る。@param node 頂点 @returns 計測座標 */
export function coordinate(node:WalkNode):CellKey {return typeof node==='string'?node:node.at;}

/** 乗降用の頂点と探索地点を追加する。@param links 隣接表 @param roads 道路 @param lines 設定ルート @param stops 全地点 @param onLine ルート上の指定フラグ @returns 通過順の探索頂点 */
export function connectLines(links:Links,roads:Set<CellKey>,lines:LineRoute[],stops:CellKey[],onLine:boolean[]):WalkNode[]{
  const vertices=new Map<CellKey,WalkNode>();
  /** 共有点を登録する。@param at 座標 @returns 登録済み頂点 */
  function vertex(at:CellKey):WalkNode {
    if(!vertices.has(at))vertices.set(at,{at});
    return vertices.get(at)!;
  }
  /** 双方向に結ぶ。@param a 始点 @param b 終点 @param routeId 設定ルート。省略時は道路接続 @returns なし */
  function join(a:WalkNode,b:WalkNode,routeId?:string){
    if(a===b)return;
    for(const [from,to] of [[a,b],[b,a]]){
      const edges=links.get(from)??[];
      edges.push({to,routeId,access:!routeId,direction:routeId?(from===a?'forward':'reverse'):undefined});
      links.set(from,edges);
    }
  }
  for(const line of lines) for(const p of line.points){
    const at=routeKey(p),road=key(Math.floor(p.x),Math.floor(p.y));
    if(vertices.has(at))continue;
    const node=vertex(at);
    if(roads.has(road))join(node,road);
  }
  const result=stops.map(/** ルート指定だけを独立させる。@param at 位置 @param i 順番 @returns 頂点 */ (at,i)=>onLine[i]?vertex(at):at);
  for(const line of lines) for(let i=1;i<line.points.length;i++){
    const start=line.points[i-1],end=line.points[i];
    const nodes=[vertex(routeKey(start)),vertex(routeKey(end))];
    for(const stop of result){
      if(typeof stop==='string'||nodes.includes(stop))continue;
      const pos=cell(stop.at),p={x:pos.x+.5,y:pos.y+.5};
      const q=closestTrackPoint({start,end},p);
      if(q && lengthOf(q,p)<1e-8)nodes.push(stop);
    }
    /** 線分始点からの距離。@param node 通過点 @returns 距離 */
    function offset(node:WalkNode){return lengthOf(cell(coordinate(node)),cell(routeKey(start)));}
    nodes.sort(/** 通過順に並べる。@param a 前候補 @param b 後候補 @returns 順序 */ (a,b)=>offset(a)-offset(b));
    for(let j=1;j<nodes.length;j++)join(nodes[j-1],nodes[j],line.id);
  }
  return result;
}

export const speedRatio = { min: 10, max: 400, step: 10 } as const;

/** 比率が入力・保存できる範囲と刻みに合うか判定する。@param value 速度比率（%） @returns 有効な比率か */
export function isSpeedRatio(value: unknown): value is number {
  return typeof value === 'number' && value >= speedRatio.min && value <= speedRatio.max && value % speedRatio.step === 0;
}

/** プリセットの速度にルートの比率を適用する。@param speed 移動手段の速度（km/h） @param percent 速度比率（%） @returns 適用後の速度（km/h） */
export function routeSpeed(speed: number, percent: number): number {
  return speed * (percent / 100);
}

/** 実際の利用部分だけを速度別に合算する。@param edges 行程 @param meters 単位長のメートル数 @param book 移動設定 @returns 分単位の所要時間 */
export function travelMinutes(edges:WalkEdge[],meters:number,book:RouteBook):number[]{
  const totals=[0,0,0];
  for(const edge of edges){
    const line=edge.routeId?book.routes.find(/** 対象を照合する。@param r ルート @returns 一致 */ r=>r.id===edge.routeId):undefined;
    const mode=book.modes.find(/** 速度を参照する。@param m 登録手段 @returns 一致 */ m=>m.id===line?.travelModeId)??walking;
    const km=lengthOf(cell(edge.from),cell(edge.to))*meters/1000;
    for(let i=0;i<3;i++)totals[i]+=km*60/routeSpeed(mode.speeds[i],line?.speedPercent??100);
  }
  return totals.map(/** 合計後に切り上げる。@param t 分 @returns 表示分 */ t=>Math.max(1,Math.ceil(t-1e-9)));
}
