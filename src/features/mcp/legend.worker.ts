import { mapLegend } from './legend.ts';
import type { LegendArgs } from './render-cache.ts';
import type { RenderJob } from './render.ts';

/** 画像ごとの描画データを照会中だけ展開する。@param event 圧縮した図面と照会範囲 @returns 返信完了 */
self.onmessage=async function(event:MessageEvent<{snapshot:ArrayBuffer;args:LegendArgs}>):Promise<void> {
  try {
    const stream=new Response(event.data.snapshot).body!.pipeThrough(new DecompressionStream('gzip'));
    const snapshot:RenderJob=await new Response(stream).json();
    if (snapshot.data.mode==='world') snapshot.data.names=new Map(snapshot.data.names);
    self.postMessage({value:mapLegend(snapshot,event.data.args)});
  } catch(error) {self.postMessage({error:error instanceof Error ? error.message : '凡例を照会できません。'});}
};
