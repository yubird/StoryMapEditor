import { mapLegend } from './legend.ts';
import type { LegendArgs } from './render-cache.ts';
import type { RenderJob } from './render.ts';

/** 一つの凡例を計算し、同じ画像への他の照会と独立して終了できるようにする。@param event 描画時点の図面と照会範囲 @returns なし */
self.onmessage=function(event:MessageEvent<{snapshot:RenderJob;args:LegendArgs}>):void {
  try {self.postMessage({value:mapLegend(event.data.snapshot,event.data.args)});}
  catch(error) {self.postMessage({error:error instanceof Error ? error.message : '凡例を照会できません。'});}
};
