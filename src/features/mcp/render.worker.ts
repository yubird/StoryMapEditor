import { drawDocument } from '../canvas/render.ts';
import { drawingContext } from '../canvas/surface.ts';
import { drawFloorplan } from '../floorplan/render.ts';
import { drawRegionPoints } from '../world/region-render.ts';
import { drawLandmarks } from '../world/landmark-render.ts';
import { runQuery } from './worker-query.ts';
import type { ImageMessage } from './render-cache.ts';
import type { RenderJob } from './render.ts';

let snapshot:RenderJob|undefined;

/** 作品を編集している画面と独立したキャンバスに描画する。@param event 要求時点の図面と表示範囲 @returns PNGの転送完了 */
self.onmessage=async function(event:MessageEvent<ImageMessage>):Promise<void> {
  const port=event.ports[0];
  if ('legend' in event.data) {
    const controller=new AbortController();
    port.onmessage=/** この凡例だけを取り消す。@param なし @returns なし */ ()=>controller.abort();
    try {
      if (!snapshot) throw new Error('PNGを取り直してください。');
      const worker=new Worker(new URL('./legend.worker.ts',import.meta.url),{type:'module'});
      const value=await runQuery(worker,{snapshot,args:event.data.legend},controller.signal);
      port.postMessage({value});
    }
    catch(error) {port.postMessage({error:error instanceof Error ? error.message : '凡例を照会できません。'});}
    finally {port.close();}
    return;
  }
  snapshot=event.data.job;
  const {data,frame}=snapshot, {scale,area}=frame, canvas=new OffscreenCanvas(frame.width,frame.height);
  try {
    const ctx=drawingContext(canvas), ox=-area.x*scale, oy=-area.y*scale;
    if (data.mode==='floorplan') drawFloorplan(ctx,data.plan,scale,ox,oy,false,undefined,undefined,undefined,data.connections);
    else {
      drawDocument(ctx,data.drawing,scale,ox,oy,data.mode==='world');
      if (data.mode==='world') {
        drawLandmarks(ctx,data.landmarks,data.palette,scale,ox,oy,null);
        drawRegionPoints(ctx,data.regions,data.names,scale,ox,oy,null);
      }
    }
    const bytes=await (await canvas.convertToBlob({type:'image/png'})).arrayBuffer();
    port.postMessage({value:bytes},[bytes]);
  } catch(error) {port.postMessage({error:error instanceof Error ? error.message : 'PNGを生成できませんでした。'});}
  finally {port.close();canvas.width=canvas.height=0;}
};
