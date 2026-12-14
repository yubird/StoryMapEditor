import { drawSavedRoutes } from '../routing/render.ts';
import { bounds } from '../../utils/grid.ts';
import { drawBuildingLabel } from '../floorplan/building-render.ts';
import { drawLightMarker } from '../lights/marker.ts';
import { drawDocument, outline } from '../canvas/render.ts';
import { drawingContext } from '../canvas/surface.ts';
import { drawFloorplan } from '../floorplan/render.ts';
import { drawRegionPoints } from '../world/region-render.ts';
import { drawLandmarks } from '../world/landmark-render.ts';
import type { RenderResult } from './render-cache.ts';
import { drawCommentMarker } from '../comments/marker.ts';
import { adjacentLevel, type RenderJob } from './render.ts';

/** 描画後はPNGと圧縮した凡例用データを渡し、描画キャッシュを残さない。@param event 要求時点の図面と表示範囲 @returns 転送完了 */
self.onmessage=async function(event:MessageEvent<{job:RenderJob}>):Promise<void> {
  const snapshot=event.data.job;
  const {data,frame,layers,comments}=snapshot, {scale,area}=frame, canvas=new OffscreenCanvas(frame.width,frame.height);
  try {
    const ctx=drawingContext(canvas), ox=-area.x*scale, oy=-area.y*scale;
    if (data.mode==='floorplan') {
      const adjacentWalls=layers.includeAdjacentWalls?adjacentLevel(data):undefined;
      drawFloorplan(ctx,data.plan,scale,ox,oy,layers,undefined,undefined,undefined,data.connections,{adjacentWalls});
    }
    else {
      drawDocument(ctx,data.drawing,scale,ox,oy,layers);
      if (layers.includeRoutes) drawSavedRoutes(ctx,data.drawing,scale,ox,oy);
      if (data.mode==='world') {
        drawLandmarks(ctx,data.landmarks,data.palette,scale,ox,oy,null,Number(layers.includeLandmarkNames));
        drawRegionPoints(ctx,data.regions,data.names,scale,ox,oy,null,undefined,Number(layers.includeRegionNames));
      }
    }
    if (layers.includeBuildings && data.mode==='floorplan') {
      const {site,buildings}=data.registration, step=scale/data.plan.division;
      ctx.save();
      outline(ctx,site,step,ox,oy,'#26794a');
      for (const building of buildings) {
        const color=building.needsReview ? '#a24d13' : '#3d53a3';
        outline(ctx,building.cells,step,ox,oy,color);
        drawBuildingLabel(ctx,building,bounds(building.cells),step,scale,ox,oy,color);
      }
      ctx.restore();
    }
    const surface=data.mode==='floorplan'?data.plan:data.drawing;
    ctx.save();
    if (data.mode!=='world') {
      ctx.beginPath();ctx.rect(ox,oy,surface.cols*scale,surface.rows*scale);ctx.clip();
    }
    if (layers.includeLights && data.mode!=='world') {
      const drawing=data.mode==='floorplan' ? data.plan : data.drawing;
      for (const light of drawing.lights ?? []) drawLightMarker(ctx,{x:ox,y:oy},scale/drawing.division,light,'normal');
    }
    for (const comment of comments) drawCommentMarker(ctx,comment.at,scale/surface.division,{x:ox,y:oy},false);
    ctx.restore();
    const png=await (await canvas.convertToBlob({type:'image/png'})).arrayBuffer();
    // 地域名の参照表だけがMapなので、順序付きの組にして保存する。
    const stored=data.mode==='world'?{...snapshot,data:{...data,names:[...data.names]}}:snapshot;
    const stream=new Response(JSON.stringify(stored)).body!.pipeThrough(new CompressionStream('gzip'));
    const value:RenderResult={png,snapshot:await new Response(stream).arrayBuffer()};
    self.postMessage({value},{transfer:[value.png,value.snapshot]});
  } catch(error) {self.postMessage({error:error instanceof Error ? error.message : 'PNGを生成できませんでした。'});}
  finally {canvas.width=canvas.height=0;}
};
