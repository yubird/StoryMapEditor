import type {Cell,MapDrawing} from '../../models/map.ts';
import {cell} from '../../utils/grid.ts';
import {facilityCells} from '../placed-assets/facility-cells.ts';
import {trackInCell,trackPath} from '../track/geometry.ts';
import {trackLinesOverlap,type TrackLine} from '../track/line-geometry.ts';
import {tunnelPathsMeet} from '../tunnel/path-geometry.ts';
import {themedButton} from '../../components/themed-button.ts';
import type {InputDialog} from '../../components/dialog.ts';
import {lengthOf,nearLine,routeKey,type RouteBook,type LineRoute} from './network.ts';

/** 共有頂点以外の交差と重なりを調べる。@param a 線分 @param b 線分 @returns 禁止する交差か */
function crosses(a:TrackLine,b:TrackLine){
  const {start:p,end:q}=a,{start:r,end:s}=b;
  if(trackLinesOverlap(a,b))return true;
  if(!lengthOf(p,r)||!lengthOf(q,r)||!lengthOf(p,s)||!lengthOf(q,s))return false;
  return tunnelPathsMeet([p,q],[r,s]);
}
/** 図面との干渉と自己交差を確認する。@param lines 編集後のルート @param doc 図面 @returns エラーまたは空文字 */
function issue(lines:LineRoute[],doc:MapDrawing):string{
  const segments:TrackLine[]=[];
  const occupied:Cell[]=[];
  for(const item of doc.facilities) for(const at of facilityCells(item,doc.division))occupied.push(cell(at));
  for(const {points} of lines){
    if(new Set(points.map(routeKey)).size!==points.length)return '同じルートの点は重ねられません。';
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
/** 最寄りの頂点を探す。@param lines 候補 @param p 位置 @param radius 許容距離 @param exclude 移動元 @returns 頂点 */
function nearest(lines:LineRoute[],p:Cell,radius:number,exclude?:Cell){
  let best:Cell|undefined;
  for(const line of lines)for(const v of line.points){
    if(exclude&&!lengthOf(exclude,v))continue;
    const d=lengthOf(v,p);
    if(d<=radius){best=v;radius=d;}
  }
  return best;
}
/** 端点をセル中央へ合わせる。@param p 入力位置 @returns 中央 */
function center(p:Cell){return {x:Math.floor(p.x)+.5,y:Math.floor(p.y)+.5};}

/** ワールドと地域に共通の設定ルートの作図・選択。座標は各図面の最小セル単位。 */
export class LineEditor {
  book:RouteBook={routes:[],modes:[]};
  selected?:LineRoute;
  start?:Cell;
  private preview?:Cell;
  private hover?:Cell;
  private drag?:{origin:Cell;index:number;vertex?:Cell;lines?:LineRoute[]};
  private warning='';
  /** 図面切替時の設定を反映する。@param book 作業対象 @returns なし */
  bind(book:RouteBook){
    if(book.routes!==this.book.routes)this.reset();
    this.book=book;
  }
  /** 未確定の操作を破棄する。@param なし @returns 入力中だったか */
  cancel(){
    const active=!!(this.start||this.drag);
    this.start=this.hover=this.preview=this.drag=undefined;
    this.warning='';
    return active;
  }
  /** 選択と入力を消す。@param なし @returns なし */
  reset(){this.cancel();this.selected=undefined;}
  /** 点配置・選択・ドラッグを開始する。@param p 図面位置 @param step セル幅 @param placing 作図中 @param doc 図面 @param warn 警告先 @returns 処理したか */
  down(p:Cell,step:number,placing:boolean,doc:MapDrawing,warn:(s:string)=>void){
    const lines=this.book.routes,radius=Math.min(.49,6/step);
    if(placing){
      const at=nearest(lines,p,radius)??center(p);
      this.selected=undefined;
      if(!this.start){this.start=at;this.preview=at;return true;}
      const line={id:crypto.randomUUID(),points:[this.start,at],mode:'walk',ratio:100};
      const error=issue([...lines,line],doc);
      if(error){warn(error);return true;}
      lines.push(line);this.cancel();this.selected=line;warn('ルートを追加しました。');
      return true;
    }
    const hit=nearLine(lines,p,6/step);
    this.selected=hit?.line;
    if(!hit)return false;
    const vertex=nearest([hit.line],p,Math.min(.45,7/step));
    this.drag={origin:p,vertex,index:hit.index};
    return true;
  }
  /** 共有点の追従または区間への制御点追加を仮表示する。@param p 図面位置 @param step セル幅 @param doc 図面 @returns 再描画の要否 */
  move(p:Cell,step:number,doc:MapDrawing){
    const lines=this.book.routes,radius=Math.min(.49,6/step);
    if(this.start){this.preview=nearest(lines,p,radius)??center(p);return true;}
    const d=this.drag;
    if(!this.selected)return false;
    if(!d){
      const hover=nearest([this.selected],p,Math.min(.45,7/step));
      if(hover===this.hover)return false;
      this.hover=hover;
      return true;
    }
    if(lengthOf(d.origin,p)*step<3){d.lines=undefined;this.warning='';return true;}
    const next=structuredClone(lines);
    let endpoint=false;
    if(d.vertex)for(const line of lines)if(!lengthOf(d.vertex,line.points[0])||!lengthOf(d.vertex,line.points.at(-1)!))endpoint=true;
    const target=nearest(lines,p,radius,d.vertex)??(endpoint?center(p):p);
    if(d.vertex){
      for(const line of next)for(const [i,v] of line.points.entries())if(!lengthOf(d.vertex,v))line.points[i]=target;
    }else next[lines.indexOf(this.selected)].points.splice(d.index,0,target);
    d.lines=next;
    this.warning=issue(next,doc);
    return true;
  }
  /** ドラッグを確定する。@param warn 警告先 @returns 操作中だったか */
  up(warn:(s:string)=>void){
    if(!this.drag)return false;
    if(this.warning)warn(this.warning);
    else if(this.drag.lines)for(const [i,line] of this.drag.lines.entries())this.book.routes[i].points=line.points;
    this.cancel();return true;
  }
  /** 分岐を保護して制御点を削除する。@param p 位置 @param step セル幅 @param doc 図面 @param warn 警告先 @returns 処理したか */
  context(p:Cell,step:number,doc:MapDrawing,warn:(s:string)=>void){
    if(this.cancel())return true;
    const line=this.selected;
    if(!line)return false;
    const v=nearest([line],p,7/step);
    if(!v)return false;
    const i=line.points.indexOf(v);
    if(!i||i===line.points.length-1)return true;
    const rest=this.book.routes.filter(/** 他ルートを抽出する。@param r ルート @returns 別のルートか */ r=>r!==line);
    if(nearest(rest,v,0)){warn('分岐のある制御点は削除できません。');return true;}
    const points=line.points.slice();points.splice(i,1);
    const error=issue([...rest,{...line,points}],doc);
    if(error)warn(error);else line.points=points;
    return true;
  }
  /** 選択ルートを削除する。@param なし @returns なし */
  remove(){
    if(this.selected){const i=this.book.routes.indexOf(this.selected);if(i>=0)this.book.routes.splice(i,1);}
    this.reset();
  }
  /** 選択中のルートの情報と操作を表示する。@param info 選択欄 @param actions 編集欄 @param dialog 入力欄 @param update 再描画 @param meters セル実寸 @returns なし */
  inspector(info:HTMLElement,actions:HTMLElement,dialog:InputDialog,update:()=>void,meters:number){
    const line=this.selected;
    if(!line&&!this.start)return;
    actions.replaceChildren();
    if(!line){info.textContent='ルート設定・終点を選択中';return;}
    const modes=this.book.modes;
    const mode=modes.find(/** 割当先を照合する。@param m 手段 @returns 一致 */ m=>m.id===line.mode)??modes[0];
    let distance=0;
    for(let i=1;i<line.points.length;i++)distance+=lengthOf(line.points[i-1],line.points[i])*meters;
    info.style.whiteSpace='pre-line';
    info.textContent='ルート　'+distance.toLocaleString('ja-JP')+' m\n'+mode.name+'　'+line.ratio+'%';
    /** 割り当てと補正率を変更する。@param なし @returns 完了 */
    async function edit(){
      if(!line)return;
      const options=modes.map(/** 表示名を作る。@param m 手段 @param i 順番 @returns 名前 */ (m,i)=>(i+1)+'. '+m.name);
      const values=await dialog.open('ルート設定',[
        {id:'mode',type:'select',label:'移動手段',options,value:options[modes.indexOf(mode)]},
        {id:'ratio',type:'number',label:'速度比率（%）',min:10,max:400,step:10,value:String(line.ratio)}
      ]);
      if(values){
        line.mode=modes[options.indexOf(values.mode)].id;
        line.ratio=Number(values.ratio);
        update();
      }
    }
    actions.append(themedButton('速度比率を設定',edit),themedButton('ルートを削除',/** 選択を削除する。@param なし @returns なし */ ()=>{this.remove();update();}));
  }
  /** ルートと編集ハンドルを描く。@param ctx 描画先 @param step セル幅 @param ox 原点横 @param oy 原点縦 @param show 頂点を表示するか @returns なし */
  draw(ctx:CanvasRenderingContext2D,step:number,ox:number,oy:number,show:boolean){
    ctx.save();ctx.translate(ox,oy);ctx.lineJoin='round';ctx.lineCap='round';
    /** 線と頂点を描く。@param points 折れ線 @param active 選択 @param draft 仮線 @returns なし */
    const paint=(points:Cell[],active:boolean,draft=false)=>{
      const color=this.warning?'#d13838':active?'#0077c7':'#b74518';
      ctx.beginPath();
      for(const p of points)ctx.lineTo(p.x*step,p.y*step);
      ctx.strokeStyle='#fff8e6';ctx.lineWidth=active?6:4;ctx.stroke();
      ctx.strokeStyle=color;ctx.lineWidth=active?3.5:2.5;ctx.setLineDash(draft?[5,4]:[]);ctx.stroke();ctx.setLineDash([]);
      if(active||show)for(const p of points){
        ctx.fillStyle='#fff';ctx.lineWidth=2;ctx.beginPath();ctx.arc(p.x*step,p.y*step,p===this.hover?6:active?4:3,0,Math.PI*2);ctx.fill();ctx.stroke();
      }
    };
    for(const line of this.drag?.lines??this.book.routes)paint(line.points,line.id===this.selected?.id);
    if(this.start&&this.preview)paint([this.start,this.preview],true,true);
    ctx.restore();
  }
}
