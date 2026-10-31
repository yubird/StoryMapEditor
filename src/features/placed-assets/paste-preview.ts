import type {Cell,Division} from '../../models/map.ts';
import type {Floorplan} from '../floorplan/model.ts';
import type {PlanObject} from './objects.ts';
import {objectCells,objectPlacementError} from './objects.ts';
import {duplicatePlaced,duplicateInside} from './duplicate.ts';
import {objectOverlapsWall} from './object-wall-snap.ts';
import {basementExitCells} from '../floorplan/levels.ts';
import {floorConnections} from '../floorplan/floors.ts';
import {bounds,point,position} from '../../utils/grid.ts';
import {facilityFillPath} from '../canvas/shape-paths.ts';
import {outline} from '../canvas/render.ts';

/** ガイドと確定で共用する貼付候補を作る。形状の左上を刻みに合わせる。@param source コピー元 @param oldDivision 元分割 @param plan 貼付階 @param at 分割座標 @returns 貼付候補 */
export function objectPasteCandidate(source:PlanObject,oldDivision:Division,plan:Floorplan,at:Cell):PlanObject{
 const origin={x:Math.floor(at.x),y:Math.floor(at.y)},item=duplicatePlaced(source,oldDivision,plan.division,origin),b=bounds(item.cells);
 item.origin=point(origin.x-b.x,origin.y-b.y,plan.division);return item;
}
/** 貼付候補の障害物・下地・領域・接続出口を検証する。@param root 1階 @param plan 貼付階 @param item 候補 @returns 拒否理由またはnull */
export function objectPasteIssue(root:Floorplan,plan:Floorplan,item:PlanObject):string|null{
 if(!duplicateInside(item,plan))return '描画領域内に貼り付けてください。';
 const issue=objectPlacementError(plan,item);if(issue)return issue;if(objectOverlapsWall(plan,item))return '壁・塀と重なるため配置できません。';
 if(plan.level==='地下1階'){const occupied=new Set(objectCells(item,plan.division));for(const connection of floorConnections(root,0))for(const at of basementExitCells(connection,plan.division))if(occupied.has(at))return '地下の階段・梯子の出口には設置物を置けません。';}
 return null;
}
/** 実際に配置する形状と同じ位置へ半透明のガイドを描く。@param ctx 描画先 @param item 候補 @param division 分割数 @param scale 1m画素 @param ox 横原点 @param oy 縦原点 @param valid 配置可能か @returns なし */
export function drawObjectPasteGuide(ctx:CanvasRenderingContext2D,item:PlanObject,division:number,scale:number,ox:number,oy:number,valid:boolean):void{
 const at=position(item.origin,division),step=scale/division,color=valid?'#269b6e':'#df4545';ctx.save();ctx.fillStyle=color;ctx.globalAlpha=.48;ctx.translate(ox+at.x*step,oy+at.y*step);ctx.save();ctx.scale(step,step);ctx.fill(facilityFillPath(item.cells,step));ctx.restore();ctx.globalAlpha=1;ctx.setLineDash([5,3]);outline(ctx,item.cells,step,0,0,color);ctx.restore();
}
