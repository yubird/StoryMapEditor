import { runQuery } from './worker-query.ts';
import type { RenderJob } from './render.ts';
import type { Bounds, Cell } from '../../models/map.ts';

export interface LegendArgs {renderId?:string; point?:Cell; area?:Bounds; id?:string; offset?:number; limit?:number}
export interface RenderResult {png:ArrayBuffer; snapshot:ArrayBuffer}

const MAX_IMAGES=8, LIFETIME_MINUTES=5, LIFETIME_MS=LIFETIME_MINUTES*60*1000;

/** 作品ごとに、描画時点の凡例用データを圧縮して保持する。 */
export class RenderCache {
  private readonly lifetime=new AbortController();
  private readonly entries=new Map<string,{snapshot:ArrayBuffer;expires:number;timer:ReturnType<typeof setTimeout>}>();

  /** 期限タイマーと図面を解放する。@param id 描画ID @returns なし */
  private discard(id:string):void {
    const entry=this.entries.get(id);
    if (entry) {clearTimeout(entry.timer);this.entries.delete(id);}
  }

  /** 作品を閉じたときに照会を取り消して全図面を解放する。@param なし @returns なし */
  dispose():void {
    this.lifetime.abort();
    for (const id of this.entries.keys()) this.discard(id);
  }

  /** 描画に成功した順に履歴を残す。@param job 図面と範囲 @param signal 要求の寿命 @returns 描画IDと画像 */
  async render(job:RenderJob,signal:AbortSignal) {
    signal.throwIfAborted();
    if (this.lifetime.signal.aborted) throw new Error('作品が変わりました。');
    const active=AbortSignal.any([signal,this.lifetime.signal]);
    const worker=new Worker(new URL('./render.worker.ts',import.meta.url),{type:'module'});
    const {png,snapshot}=await runQuery<RenderResult>(worker,{job},active);
    active.throwIfAborted();
    if (this.entries.size>=MAX_IMAGES) this.discard(this.entries.keys().next().value!);
    const renderId=crypto.randomUUID();
    this.entries.set(renderId,{snapshot,expires:Date.now()+LIFETIME_MS,timer:setTimeout(this.discard.bind(this,renderId),LIFETIME_MS)});
    return {renderId,png};
  }

  /** 指定画像の描画時点の図面で凡例を照会する。@param args 描画IDと画像内の位置 @param signal 要求の寿命 @returns 凡例 */
  async legend(args:LegendArgs,signal:AbortSignal) {
    const {renderId}=args;
    const entry=renderId && this.entries.get(renderId);
    if (!entry || Date.now()>=entry.expires) {
      if (renderId) this.discard(renderId);
      throw new Error(`renderIdが無効です。作品ごとに直近${MAX_IMAGES}件、生成から各${LIFETIME_MINUTES}分まで有効です。render_mapで画像を再取得し、新しいrenderIdを指定してください。`);
    }
    const worker=new Worker(new URL('./legend.worker.ts',import.meta.url),{type:'module'});
    const value=await runQuery(worker,{snapshot:entry.snapshot,args},AbortSignal.any([signal,this.lifetime.signal]));
    return {renderId,...value};
  }
}
