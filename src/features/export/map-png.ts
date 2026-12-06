import { renderPNG, type ExportFrame } from './frame.ts';
import type { MapDocument } from '../../models/map.ts';
import { drawDocument } from '../canvas/render.ts';
import { drawNorth } from '../map/orientation.ts';

/** 地域の描画条件からPNGを生成する。@param doc 地域 @param frame 描画寸法 @returns PNG */
export function renderMapPNG(doc: MapDocument, frame: ExportFrame): Promise<Blob> {
  const area = frame.area;
  return renderPNG(frame,draw,footer);
  /** 地域を描く。@param ctx 描画先 @param scale 倍率 @param ox 原点X @param oy 原点Y @returns なし */
  function draw(ctx:CanvasRenderingContext2D,scale:number,ox:number,oy:number):void { drawDocument(ctx,doc,scale,ox,oy,false); }
  /** 方位と範囲を添える。@param ctx 描画先 @param height 地図高さ @returns なし */
  function footer(ctx:CanvasRenderingContext2D,height:number):void {
    drawNorth(ctx,doc.north,16,height+frame.footer/2);
    ctx.fillStyle='#242722'; ctx.font='12px system-ui'; ctx.textAlign='left';
    ctx.fillText(`列${Math.floor(area.x)+1}–${Math.ceil(area.x+area.width)} / 行${Math.floor(area.y)+1}–${Math.ceil(area.y+area.height)}  ${+(area.width*doc.cellMeters).toFixed(2)}m × ${+(area.height*doc.cellMeters).toFixed(2)}m`,50,height+29);
  }
}
