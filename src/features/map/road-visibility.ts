import type {Cell,CellKey} from '../../models/map.ts';
import {key} from '../../utils/grid.ts';

type Interval=[number,number];
/** 道路外セルの内部を横切る角度だけを取り除く。境界角に一点触れる方向は残す。@param ranges 可能な傾き @param lo 下端 @param hi 上端 @returns 残った傾き */
function exclude(ranges:Interval[],lo:number,hi:number):Interval[] {
  const result:Interval[]=[];
  for (const [a,b] of ranges) {
    if (hi<=a || lo>=b) {result.push([a,b]);continue;}
    if(a<=lo) result.push([a,lo]);
    if(b>=hi) result.push([hi,b]);
  }
  return result;
}
/** 一度も道路外へ出ていない方向と、一度まで許す方向を更新する。@param clear 全て道路の傾き @param allowed 道路外1セルまでの傾き @param lo セルの下端角 @param hi セルの上端角 @returns 道路外1セルまでの傾き */
function allowOne(clear:Interval[],allowed:Interval[],lo:number,hi:number):Interval[] {
  const next=exclude(allowed,lo,hi);
  for(const [a,b] of clear) {
    const left=Math.max(lo,a),right=Math.min(hi,b);
    if(left<=right) next.push([left,right]);
  }
  next.sort(/** 傾きの開始順に並べる。@param a 区間 @param b 区間 @returns 開始位置の差 */ (a,b)=>a[0]-b[0]);
  const merged:Interval[]=[];
  for(const part of next) {
    const last=merged.at(-1);
    if(last && last[1]>=part[0]) last[1]=Math.max(last[1],part[1]);else merged.push(part);
  }
  return merged;
}

/** 8方向の扇形を近い列から走査し、道路外を2セル通る方向の先を枝刈りする。@param origin 道路中心 @param roads 道路 @param bounds 全道路の外接範囲 @param visit 計測先候補を受け取る処理 @returns なし */
export function visibleRoadCandidates(origin:Cell,roads:Set<CellKey>,bounds:{left:number;right:number;top:number;bottom:number},visit:(at:CellKey)=>void):void {
  for(const vertical of [false,true]) for(const sign of [-1,1]) for(const side of [-1,1]) {
    const depth=vertical ? (sign<0?origin.y-bounds.top:bounds.bottom-origin.y) : (sign<0?origin.x-bounds.left:bounds.right-origin.x);
    let clear:Interval[]=[[0,1]], allowed:Interval[]=[[0,1]];
    for(let d=1;d<=depth && allowed.length;d++) {
      const entering=allowed;
      let previous=-1;
      for(const [a,b] of entering) {
        const first=Math.max(previous+1,0,Math.ceil(a*(d-.5)-.5));
        const last=Math.min(d,Math.floor(b*(d+.5)+.5));
        for(let k=first;k<=last;k++) {
          const at=key(origin.x+(vertical?side*k:sign*d),origin.y+(vertical?sign*d:side*k));
          if(roads.has(at)) {
            // 軸と対角は隣の扇形と重なる。
            if((k!==0||side===1) && (k!==d||!vertical)) visit(at);
          } else {
            const lo=(k-.5)/(d+.5),hi=(k+.5)/(d-.5);
            allowed=allowOne(clear,allowed,lo,hi);
            clear=exclude(clear,lo,hi);
          }
        }
        previous=Math.max(previous,last);
      }
    }
  }
}
