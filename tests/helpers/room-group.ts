import { makeTestFixture as makeFixture } from './package-codec.ts';
import { createDocument, addFacility } from '../../src/features/map/document.ts';
import { createFloorplan } from '../../src/features/floorplan/document.ts';
import { registerRoom } from '../../src/features/floorplan/rooms.ts';
import { key, point, rectangle } from '../../src/utils/grid.ts';
/** 共有壁と非対称家具を持つ2室を作る。@param なし @returns 検証文書 */
export function roomGroupDocument() {
  const doc=createDocument(), facility=addFacility(doc,2,2), plan=createFloorplan(doc,facility,false);facility.floorplan=plan;plan.entrances=[];plan.cols=24;plan.rows=24;plan.site=rectangle({x:0,y:0},{x:95,y:95});
  for(const [id,ax,ay,bx,by] of [['top',8,8,24,8],['right',24,8,24,16],['bottom',24,16,8,16],['left',8,16,8,8],['shared',16,16,16,8]] as [string,number,number,number,number][])plan.walls.push({id,kind:'wall',start:point(ax,ay,4),end:point(bx,by,4)});
  for(let y=8;y<16;y++)for(let x=8;x<24;x++)plan.floors[key(x,y)]=x<16?'tatami':'wood';
  registerRoom(plan,{x:10,y:10},'左室');registerRoom(plan,{x:20,y:10},'右室');plan.rooms[0].label=point(12,12,4);plan.rooms[1].label=point(20,12,4);plan.rooms[0].subtitle='補足';plan.rooms[0].writing='vertical';
  plan.fixtures=[makeFixture(plan.walls[4],4,'door',1,3),makeFixture(plan.walls[0],4,'window',2,4)];
  plan.objects=[{id:'desk',kind:'furniture',name:'机',paletteId:'standard',color:'#b88c65',writing:'horizontal',origin:point(9.5,9,4),cells:['0,0','1,0','0,1'],label:point(.5,.5,4),labelSpace:'local',fontSize:10}];
  plan.labels=[{id:'label',name:'収納',paletteId:'standard',writing:'horizontal',cells:['21,14','22,14'],label:point(22,14.5,4),fontSize:10}];
  plan.pillars=[{id:'pillar',origin:point(22,9,4),width:1,height:2}];return doc;
}
