import type {Cell,MapDrawing} from '../../models/map.ts';
import {routeIssue as issue} from './geometry.ts';
import {themedButton} from '../../components/themed-button.ts';
import type {InputDialog} from '../../components/dialog.ts';
import {lengthOf,nearLine,type RoutePoint,type RouteBook,type LineRoute} from './network.ts';

/** 最寄りの頂点を探す。@param lines 候補 @param p 位置 @param radius 許容距離 @param exclude 移動元 @returns 頂点 */
function nearest(lines:LineRoute[],p:Cell,radius:number,exclude?:Cell){
  let best:RoutePoint|undefined;
  for(const line of lines)for(const v of line.points){
    if(exclude&&!lengthOf(exclude,v))continue;
    const d=lengthOf(v,p);
    if(d<=radius){best=v;radius=d;}
  }
  return best;
}
/** 端点をセル中央へ合わせる。@param p 入力位置 @returns 中央 */
function center(p:RoutePoint):RoutePoint{return {...p,x:Math.floor(p.x)+.5,y:Math.floor(p.y)+.5};}

/** ワールドと地域に共通の設定ルートの作図・選択。座標は各図面の最小セル単位。 */
export class LineEditor {
  /** 確定した変更を図面の履歴へ渡す。@param changed 変更前のルートを受け取る処理 @returns 編集ツール */
  constructor(private changed:(before:LineRoute[])=>void) {}
  book:RouteBook={routes:[],modes:[]};
  selected?:LineRoute;
  private start?: RoutePoint;
  private draft?: LineRoute;
  private preview?:Cell;
  private hover?:Cell;
  private drag?:{origin:Cell;index:number;vertex?:Cell;insert?:Cell;lines?:LineRoute[]};
  private warning='';
  /** 図面切替時の設定を反映する。@param book 作業対象 @returns なし */
  bind(book:RouteBook){
    if(book.routes!==this.book.routes)this.reset();
    this.book=book;
  }
  /** 未確定の操作を破棄する。@param keepDraft 保存時に下書きを維持するか @returns 入力中だったか */
  cancel(keepDraft = false){
    const active=!!(this.start||this.draft||this.drag);
    if (!keepDraft) this.start = this.preview = this.draft = undefined;
    this.hover = this.drag = undefined;
    this.warning='';
    return active;
  }
  /** 選択と入力を消す。@param なし @returns なし */
  reset(){this.cancel();this.selected=undefined;}
  /** 始点の指定後に接続先を探す必要があるか返す。@param なし @returns 作図中か */
  get placing(): boolean { return !!this.start || !!this.draft && !!this.drag; }
  /** 確定時だけ作品に追加し、全頂点を一つの履歴にする。@param doc 図面 @returns 確定できない理由、成功時は空文字 */
  confirm(doc: MapDrawing): string {
    const line = this.draft, lines = this.book.routes;
    if (!line || this.drag) return 'ルートの編集中です。';
    const error = issue([...lines, line], doc);
    if (error) return error;
    const before = lines.slice();
    this.cancel();
    lines.push(line);
    this.selected = line;
    this.changed(before);
    return '';
  }

  /** 点配置・選択・ドラッグを開始する。@param p 図面位置 @param step セル幅 @param placing 作図中 @param warn 警告先 @returns 処理したか */
  down(p: RoutePoint, step: number, placing: boolean, warn: (s: string) => void) {
    const lines = this.book.routes, radius = Math.min(.49, 6 / step);
    if (placing && !this.draft) {
      const at = nearest(lines, p, radius) ?? center(p);
      this.selected = undefined;
      if (!this.start) { this.start = at; this.preview = at; return true; }
      if (!lengthOf(this.start, at)) { warn('始点と終点は別の位置にしてください。'); return true; }
      this.draft = { id: crypto.randomUUID(), points: [{...this.start}, {...at}], travelModeId: 'walk', speedPercent: 100 };
      this.start = this.preview = undefined;
      return true;
    }
    const hit = nearLine(this.draft ? [this.draft] : lines, p, 6 / step);
    if (!this.draft) this.selected = hit?.line;
    if (!hit) return !!this.draft;
    const vertex = nearest([hit.line], p, Math.min(.45, 7 / step));
    this.drag = { origin: p, vertex, index: hit.index, insert: this.draft && !vertex ? hit.at : undefined };
    return true;
  }

  /** 下書きだけを動かす。確定済みの編集では共有点を一緒に動かす。@param p 図面位置 @param step セル幅 @param doc 図面 @returns 再描画の要否 */
  move(p: RoutePoint, step: number, doc: MapDrawing) {
    const lines = this.book.routes, radius = Math.min(.49, 6 / step);
    if (this.start) { this.preview = nearest(lines, p, radius) ?? center(p); return true; }
    const d = this.drag, active = this.draft ?? this.selected;
    if (!active) return false;
    if (!d) {
      const hover = nearest([active], p, Math.min(.45, 7 / step));
      if (hover === this.hover) return false;
      this.hover = hover;
      return true;
    }
    if (lengthOf(d.origin, p) * step < 3) { d.lines = undefined; this.warning = ''; return true; }
    const source = this.draft ? [this.draft] : lines;
    let endpoint = false;
    if (d.vertex) for (const line of source) {
      if (!lengthOf(d.vertex, line.points[0]) || !lengthOf(d.vertex, line.points.at(-1)!)) endpoint = true;
    }
    const target = nearest(lines, p, radius, this.draft ? undefined : d.vertex) ?? (endpoint ? center(p) : p);
    const next = structuredClone(source);
    if (d.vertex) {
      for (const line of next) for (const [i, v] of line.points.entries()) if (!lengthOf(d.vertex, v)) line.points[i] = {...target};
    } else next[source.indexOf(active)].points.splice(d.index, 0, {...target});
    d.lines = next;
    this.warning = this.draft ? '' : issue(next, doc);
    return true;
  }

  /** 下書きの点の変更を保持し、確定済みの変更だけを履歴に残す。@param warn 警告先 @returns 操作中だったか */
  up(warn: (s: string) => void) {
    const drag = this.drag;
    if (!drag) return false;
    if (this.draft) {
      const points = drag.lines?.[0].points ?? this.draft.points.slice();
      if (!drag.lines && drag.insert) points.splice(drag.index, 0, drag.insert);
      const unique = new Set<string>();
      for (const p of points) unique.add(p.x + ',' + p.y);
      if (unique.size === points.length) this.draft.points = points;
      else warn('同じルートの点は重ねられません。');
      this.drag = this.hover = undefined;
      return true;
    }
    if (this.warning) warn(this.warning);
    else if (drag.lines) {
      const before = structuredClone(this.book.routes);
      for (const [i, line] of drag.lines.entries()) this.book.routes[i].points = line.points;
      this.cancel(); this.changed(before); return true;
    }
    this.cancel(); return true;
  }

  /** 下書きまたは選択ルートの制御点を削除する。@param p 位置 @param step セル幅 @param doc 図面 @param warn 警告先 @returns 処理したか */
  context(p: Cell, step: number, doc: MapDrawing, warn: (s: string) => void) {
    if (!this.draft && this.cancel()) return true;
    const line = this.draft ?? this.selected;
    if (!line) return false;
    const v = nearest([line], p, 7 / step);
    if (!v || this.drag) return !!this.draft;
    const i = line.points.indexOf(v);
    if (!i || i === line.points.length - 1) return true;
    if (this.draft) {
      line.points.splice(i, 1);
      this.hover = undefined;
      return true;
    }
    const rest = this.book.routes.filter(/** 他ルートを抽出する。@param r ルート @returns 別のルートか */ r => r !== line);
    if (nearest(rest, v, 0)) { warn('分岐のある制御点は削除できません。'); return true; }
    const points = line.points.slice(); points.splice(i, 1);
    const error = issue([...rest, {...line, points}], doc);
    if (error) warn(error);
    else { const before = structuredClone(this.book.routes); line.points = points; this.changed(before); }
    return true;
  }
  /** 選択ルートを削除する。@param なし @returns なし */
  remove(){
    if(!this.selected)return;
    const before=this.book.routes.slice(),i=before.indexOf(this.selected);
    this.reset();
    if(i>=0){this.book.routes.splice(i,1);this.changed(before);}
  }
  /** 選択中のルートの情報と操作を表示する。@param info 選択欄 @param actions 編集欄 @param dialog 入力欄 @param update 再描画 @param meters セル実寸 @param finish 下書きを確定するか取り消す処理 @returns なし */
  inspector(info:HTMLElement,actions:HTMLElement,dialog:InputDialog,update:()=>void,meters:number,finish:(confirm:boolean)=>void){
    const line=this.draft ?? this.selected;
    if(!line&&!this.start)return;
    actions.replaceChildren();
    if (this.start || this.draft) {
      if (this.draft) actions.append(themedButton('確定', finish.bind(null, true)));
      actions.append(themedButton('キャンセル', finish.bind(null, false)));
    }
    if (!line) { info.textContent = 'ルート設定・終点を選択中'; return; }
    const modes=this.book.modes,editor=this;
    const mode=modes.find(/** 割当先を照合する。@param m 手段 @returns 一致 */ m=>m.id===line.travelModeId)??modes[0];
    let distance=0;
    for(let i=1;i<line.points.length;i++)distance+=lengthOf(line.points[i-1],line.points[i])*meters;
    info.style.whiteSpace='pre-line';
    if (this.draft) {
      info.textContent = 'ルートの下書き　' + distance.toLocaleString('ja-JP') + ' m\n制御点 ' + (line.points.length - 2) + '個';
      return;
    }
    info.textContent='ルート　'+distance.toLocaleString('ja-JP')+' m\n'+mode.name+'　'+line.speedPercent+'%';
    /** 割り当てと補正率を変更する。@param なし @returns 完了 */
    async function edit(){
      if(!line)return;
      const options=modes.map(/** 表示名を作る。@param m 手段 @param i 順番 @returns 名前 */ (m,i)=>(i+1)+'. '+m.name);
      const values=await dialog.open('ルート設定',[
        {id:'mode',type:'select',label:'移動手段',options,value:options[modes.indexOf(mode)]},
        {id:'ratio',type:'number',label:'速度比率（%）',min:10,max:400,step:10,value:String(line.speedPercent)}
      ]);
      if(values && editor.book.routes.includes(line)){
        const before=structuredClone(editor.book.routes);
        line.travelModeId=modes[options.indexOf(values.mode)].id;
        line.speedPercent=Number(values.ratio);
        editor.changed(before);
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
    const lines = this.draft ? this.book.routes : this.drag?.lines ?? this.book.routes;
    for (const line of lines) paint(line.points, line.id === this.selected?.id);
    if (this.draft) paint(this.drag?.lines?.[0].points ?? this.draft.points, true, true);
    if(this.start&&this.preview)paint([this.start,this.preview],true,true);
    ctx.restore();
  }
}
