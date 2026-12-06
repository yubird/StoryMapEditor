import { waitForQuery } from './worker-query.ts';
import type { RenderJob } from './render.ts';
import type { Bounds, Cell } from '../../models/map.ts';

export interface LegendArgs {renderId?:string; point?:Cell; area?:Bounds; id?:string; offset?:number; limit?:number}
export type ImageMessage={job:RenderJob}|{legend:LegendArgs};
/** 作品ごとに、直近のPNGと同じ時点の図面をWorker内に保持する。 */
export class RenderCache {
  private closed=false;
  private readonly entries=new Map<string,{worker:Worker;lifetime:AbortController;timer:ReturnType<typeof setTimeout>}>();

  /** 参照を破棄し、図面と描画キャッシュを解放する。@param id 描画ID @returns なし */
  private discard(id:string):void {
    const entry=this.entries.get(id);
    if (entry) {entry.lifetime.abort();clearTimeout(entry.timer);entry.worker.terminate();this.entries.delete(id);}
  }
  /** 作品を閉じたときに全図面を解放する。@param なし @returns なし */
  dispose():void { this.closed=true;for (const id of this.entries.keys()) this.discard(id); }

  /** 専用ポートで同時照会の返答を区別する。@param worker 対象の描画Worker @param message 描画または凡例要求 @param signal 要求と画像の寿命 @returns 返信 */
  private async request<T>(worker:Worker,message:ImageMessage,signal:AbortSignal):Promise<T> {
    const {port1,port2}=new MessageChannel();

    try {
      return await waitForQuery<T>(signal,/** 応答を期限内で待つ。@param resolve 結果 @param reject 失敗 @returns なし */ (resolve,reject)=>{
        port1.onmessage=/** 専用ポートから結果を受け取る。@param event 結果 @returns なし */ event=>{
          if (event.data.error) reject(new Error(event.data.error)); else resolve(event.data.value);
        };
        worker.postMessage(message,[port2]);
      });
    } finally { if (signal.aborted) port1.postMessage('cancel'); port1.close();port2.close(); }
  }
  /** 描画Workerに画像と凡例の基になる図面を渡す。@param job 図面と範囲 @param signal 要求の寿命 @returns 描画IDと画像 */
  async render(job:RenderJob,signal:AbortSignal) {
    signal.throwIfAborted();
    if (this.closed) throw new Error('作品が変わりました。');
    if (this.entries.size>=3) this.discard(this.entries.keys().next().value!);
    const renderId=crypto.randomUUID(), worker=new Worker(new URL('./render.worker.ts',import.meta.url),{type:'module'});
    const lifetime=new AbortController();
    this.entries.set(renderId,{worker,lifetime,timer:setTimeout(this.discard.bind(this,renderId),120000)});
    try {return {renderId,png:await this.request<ArrayBuffer>(worker,{job},AbortSignal.any([signal,lifetime.signal]))};}
    catch(error) {this.discard(renderId);throw error;}
  }
  /** 指定画像を生成したモデルで凡例を照会する。@param args 描画IDと画像内の位置 @param signal 要求の寿命 @returns 凡例 */
  async legend(args:LegendArgs,signal:AbortSignal) {
    const entry=args.renderId && this.entries.get(args.renderId);
    if (!entry) throw new Error('描画IDの有効期間が終了したか、作品が変わりました。PNGを取り直してください。');
    return {renderId:args.renderId,...await this.request<Record<string,unknown>>(entry.worker,{legend:args},AbortSignal.any([signal,entry.lifetime.signal]))};
  }
}
