import type { Floorplan } from './model.ts';
import type { PlanBuilding } from './buildings.ts';
import { buildingCells } from './buildings.ts';
import { cell, position } from '../../utils/grid.ts';
import { floorNumber } from './floors.ts';
import { outline } from '../canvas/render.ts';
import { scaledPixels } from '../canvas/metrics.ts';

/** 建物名の表示とヒット判定で使う文字列を得る。@param building 建物 @returns 表示文字列 */
export function buildingTitle(building:PlanBuilding):string{return building.name+(building.needsReview?'（要確認）':'');}
/** 登録済み範囲と名称を現在階に重ねる。@param ctx 描画先 @param root 1階 @param plan 表示階 @param scale 1m画素 @param ox 横原点 @param oy 縦原点 @returns なし */
export function drawBuildings(ctx:CanvasRenderingContext2D,root:Floorplan,plan:Floorplan,scale:number,ox:number,oy:number):void{
  const step=scale/plan.division;ctx.save();ctx.fillStyle='#fffef9bd';ctx.fillRect(ox,oy,plan.cols*scale,plan.rows*scale);
  let index=0;
  for(const building of root.buildings??[]){const color=['#1d8fbd','#a65dba','#b77624','#308b55'][index++%4],part=building.selection.levels[floorNumber(plan)];if(!part||!part.floors.length&&!part.walls.length&&!part.site.length&&!part.pillars.length)continue;
    const cells=[...buildingCells(root,building.selection,floorNumber(plan))];
    ctx.fillStyle=color+'30';for(const value of cells){const at=cell(value);ctx.fillRect(ox+at.x*step,oy+at.y*step,step,step);}ctx.setLineDash(building.needsReview?[5,4]:[]);outline(ctx,cells,step,ox,oy,color);
    ctx.strokeStyle=color;ctx.lineWidth=2;ctx.beginPath();for(const wall of plan.walls)if(part.walls.includes(wall.id)){const a=position(wall.start,plan.division),b=position(wall.end,plan.division);ctx.moveTo(ox+a.x*step,oy+a.y*step);ctx.lineTo(ox+b.x*step,oy+b.y*step);}ctx.stroke();ctx.setLineDash([]);
    const size=scaledPixels(building.fontSize,scale),x=ox+building.label.x*step,y=oy+building.label.y*step;ctx.font=`600 ${size}px sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineWidth=4;ctx.strokeStyle='#fffef9';ctx.fillStyle=color;ctx.strokeText(buildingTitle(building),x,y);ctx.fillText(buildingTitle(building),x,y);
    if(building.subtitle){ctx.font=`${size*.7}px sans-serif`;ctx.strokeText(building.subtitle,x,y+size);ctx.fillText(building.subtitle,x,y+size);}
  }
  ctx.restore();
}
/** 建物名の文字を分割座標でヒット判定する。@param ctx 計測先 @param building 建物 @param at 分割座標 @param division 分割数 @param scale 1m画素 @returns 文字上か */
export function buildingNameHit(ctx:CanvasRenderingContext2D,building:PlanBuilding,at:{x:number;y:number},division:number,scale:number):boolean{
  const step=scale/division,size=scaledPixels(building.fontSize,scale);ctx.save();ctx.font=`600 ${size}px sans-serif`;let width=ctx.measureText(buildingTitle(building)).width;if(building.subtitle){ctx.font=`${size*.7}px sans-serif`;width=Math.max(width,ctx.measureText(building.subtitle).width);}ctx.restore();const y=(at.y-building.label.y)*step;return Math.abs(at.x-building.label.x)*step<=width/2+4&&y>=-size*.7&&y<=size*(building.subtitle?1.5:.7);
}
