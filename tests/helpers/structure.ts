import { selectStructure } from '../../src/features/floorplan/structure-selection.ts';
import { removeLayout } from '../../src/features/floorplan/connection-layout.ts';
import { makeTestFixture as makeFixture } from './package-codec.ts';
import { createDocument, addFacility } from '../../src/features/map/document.ts';
import { createFloorplan } from '../../src/features/floorplan/document.ts';
import { installConnection } from '../../src/features/floorplan/levels.ts';
import { registerRoom } from '../../src/features/floorplan/rooms.ts';
import { point, rectangle } from '../../src/utils/grid.ts';
import type { Floorplan, PlanWall } from '../../src/features/floorplan/model.ts';
/** 矩形の壁を追加する。@param plan 階 @param prefix ID接頭辞 @param x 左 @param y 上 @param right 右 @param bottom 下 @returns 壁 */
export function enclosure(plan:Floorplan,prefix:string,x:number,y:number,right:number,bottom:number):PlanWall[]{const walls:PlanWall[]=[];for(const [id,ax,ay,bx,by]of [['top',x,y,right,y],['right',right,y,right,bottom],['bottom',right,bottom,x,bottom],['left',x,bottom,x,y]]as[string,number,number,number,number][])walls.push({id:`${prefix}-${id}`,kind:'wall',start:point(ax,ay,4),end:point(bx,by,4)});plan.walls.push(...walls);return walls;}
/** 地下・上階・梯子・別棟を含む構造選択用の文書を作る。@param なし @returns 文書 */
export function structureDocument(){
 const doc=createDocument(),facility=addFacility(doc,2,2),root=createFloorplan(doc,facility,false);facility.floorplan=root;root.cols=32;root.rows=32;root.site=rectangle({x:0,y:0},{x:127,y:127});root.entrances=[];
 for(const value of rectangle({x:8,y:8},{x:31,y:31}))root.floors[value]='wood';const walls=enclosure(root,'main',8,8,32,32);root.fixtures=[makeFixture(walls[0],4,'window',2,4)];registerRoom(root,{x:10,y:10},'本館');
 root.objects=[{id:'desk',kind:'furniture',name:'机',color:'#b88c65',paletteId:'standard',writing:'horizontal',origin:point(10,10,4),cells:['0,0','1,0','0,1'],label:point(.5,.5,4),fontSize:10},{id:'tree',kind:'landscape',name:'木',color:'#86ab70',paletteId:'standard',writing:'horizontal',origin:point(90,90,4),cells:['0,0'],label:point(.5,.5,4),fontSize:10}];root.pillars=[{id:'pillar',origin:point(29,29,4),width:1,height:1}];root.labels=[{id:'name',name:'玄関',paletteId:'standard',writing:'horizontal',cells:['26,10','27,10'],label:point(27,10.5,4),fontSize:10}];
 installConnection(root,{id:'up',kind:'stairs',stairKind:'steep',length:2.25,width:1,direction:'right',sourceLevel:1,target:2,origin:{x:3,y:3},previousFloors:{}});
 const upper=root.upperFloors![0];for(const value of rectangle({x:8,y:8},{x:31,y:31}))if(!upper.floors[value])upper.floors[value]='tatami';const upperWalls=enclosure(upper,'upper',8,8,32,32);registerRoom(upper,{x:10,y:10},'上室');
 installConnection(root,{id:'ladder',kind:'ladder',stairKind:'steep',width:.5,direction:'right',sourceLevel:2,target:3,origin:{x:2,y:5},parentWallId:upperWalls[3].id,previousFloors:{}});
 installConnection(root,{id:'down',kind:'stairs',stairKind:'steep',length:2.5,width:1,direction:'right',sourceLevel:1,target:0,origin:{x:3,y:6},previousFloors:{}});
 const basement=root.basement!;basement.site=rectangle({x:20,y:24},{x:31,y:31});for(const value of basement.site)basement.floors[value]='earth';enclosure(basement,'basement',20,24,32,32);registerRoom(basement,{x:22,y:26},'地下室');
 for(const value of rectangle({x:60,y:8},{x:67,y:15}))root.floors[value]='stone';enclosure(root,'separate',60,8,68,16);
 root.paint['10,10']='forest';root.paint['58,58']='water';root.paint['57,57']='forest';root.paint['100,100']='forest';return doc;
}


/** 1階は床追加、2・3階は分離の確定で実寸窓が天井を超える間取りを作る。@param なし @returns 検証用地域 */
export function fixtureReviewDocument() {
  const doc = structureDocument(), facility = doc.facilities[0], root = facility.floorplan!;
  doc.name = '建具確認用';
  facility.name = '本館';
  const [second, third] = root.upperFloors!;
  for (const at of rectangle({x:8,y:8},{x:31,y:31})) third.floors[at] ??= 'wood';
  const top = enclosure(third,'top',12,8,32,32)[0];
  const outside: PlanWall = { id:'outside',kind:'wall',start:point(40,16,4),end:point(56,16,4) };
  root.walls.push(outside);
  for (const [plan,wall] of [[root,outside],[second,second.walls[0]],[third,top]] as const) {
    const fixture = makeFixture(wall,4,'window',2,4);
    fixture.configuration = {fitToCeiling:false,treatment:'opening',sillHeightCm:100,openingHeightCm:150};
    plan.fixtures.push(fixture);
  }
  const anchor = {x:10,y:10};
  root.buildings = [{ id:'main', name:'本館', subtitle:'', label:{x:20,y:20}, anchor, fontSize:16, ceilingHeightCm:280,
    selection:selectStructure(root,1,anchor)!, needsReview:true }];
  removeLayout(root,root.connections![0]);
  return doc;
}
