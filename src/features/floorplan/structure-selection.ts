import type { Cell, CellKey } from '../../models/map.ts';
import type { Floorplan } from './model.ts';
import { allFloors, floorNumber } from './floors.ts';
import { cell, key, position } from '../../utils/grid.ts';
import { objectCells } from '../placed-assets/objects.ts';
import { pillarBounds, pillarCells } from './pillars.ts';
import { connectionCells, initialExcavation } from './levels.ts';
import { layoutLevelCells } from './connection-layout.ts';
import { detectRoom } from './rooms.ts';

export interface StructureSelection {
  levels: Record<number, { floors: CellKey[]; walls: string[]; objects: string[]; pillars: string[]; rooms: string[]; labels: string[]; site: CellKey[] }>;
  connections: string[];
  count: number;
}
/** 塀を除き、接続している壁・床材・階層接続を全階から認識する。@param root 1階 @param level クリックした階 @param at 分割セル位置 @param wallId クリックした壁ID @returns 構造選択、構造がなければnull */
export function selectStructure(root:Floorplan,level:number,at:Cell,wallId?:string,pillarId?:string):StructureSelection|null {
  const graph=new Map<string,Set<string>>(), n=root.division;
  /** グラフの節点を追加する。@param id 識別子 @returns なし */
  function node(id:string):void {if(!graph.has(id))graph.set(id,new Set());}
  /** 存在する節点を双方向につなぐ。@param a 識別子 @param b 識別子 @returns なし */
  function link(a:string,b:string):void {if(!graph.has(a)||!graph.has(b))return;graph.get(a)!.add(b);graph.get(b)!.add(a);}
  /** 同じ階の床・地下敷地と節点をつなぐ。@param l 階 @param value セル @param id 節点 @returns なし */
  function linkCell(l:number,value:CellKey,id:string):void {link(`${l}:f:${value}`,id);link(`${l}:s:${value}`,id);}
  for(const plan of allFloors(root)){
    const l=floorNumber(plan), vertices=new Map<string,string[]>(), roomCells=new Map<CellKey,string[]>();
    for(const value of Object.keys(plan.floors))node(`${l}:f:${value}`);
    if(l===0)for(const value of plan.site)node(`${l}:s:${value}`);
    for(const room of plan.rooms){const id=`${l}:r:${room.id}`;node(id);for(const value of room.cells){const ids=roomCells.get(value)??[];ids.push(id);roomCells.set(value,ids);linkCell(l,value,id);}}
    for(const value of [...Object.keys(plan.floors) as CellKey[],...(l===0?plan.site:[])]){
      const p=cell(value), id=graph.has(`${l}:f:${value}`)?`${l}:f:${value}`:`${l}:s:${value}`;linkCell(l,value,id);
      for(const [dx,dy]of [[1,0],[-1,0],[0,1],[0,-1]])linkCell(l,key(p.x+dx,p.y+dy),id);
    }
    for(const wall of plan.walls){
      if(wall.kind==='fence')continue;
      const id=`${l}:w:${wall.id}`, a=position(wall.start,n), b=position(wall.end,n), dx=Math.sign(b.x-a.x),dy=Math.sign(b.y-a.y),length=Math.abs(b.x-a.x)+Math.abs(b.y-a.y);node(id);
      for(let i=0;i<=length;i++){const x=a.x+dx*i,y=a.y+dy*i,value=key(x,y),ids=vertices.get(value)??[];for(const other of ids)link(id,other);ids.push(id);vertices.set(value,ids);if(i===length)continue;
        const sides=dx?[key(Math.min(x,x+dx),y-1),key(Math.min(x,x+dx),y)]:[key(x-1,Math.min(y,y+dy)),key(x,Math.min(y,y+dy))];
        for(const side of sides){linkCell(l,side,id);for(const roomId of roomCells.get(side)??[])link(id,roomId);}
      }
    }
  }
  for(const plan of allFloors(root)){
    const l=floorNumber(plan);
    for(const pillar of plan.pillars??[]){
      const id=`${l}:p:${pillar.id}`,b=pillarBounds(pillar,n);node(id);
      for(const value of pillarCells(pillar,n))linkCell(l,value,id);
      for(const wall of plan.walls){const a=position(wall.start,n),end=position(wall.end,n);
        const overlaps=a.y===end.y?a.y>b.y&&a.y<b.y+b.height&&Math.max(a.x,end.x)>b.x&&Math.min(a.x,end.x)<b.x+b.width:a.x>b.x&&a.x<b.x+b.width&&Math.max(a.y,end.y)>b.y&&Math.min(a.y,end.y)<b.y+b.height;
        if(overlaps)link(id,`${l}:w:${wall.id}`);
      }
    }
  }
  for(const c of root.connections??[]){const id=`c:${c.id}`;node(id);for(const l of [c.sourceLevel,c.target]){const values=c.layoutVersion===2?layoutLevelCells(c,l,n):l===0?initialExcavation(c,n):connectionCells(c,n);for(const value of values)linkCell(l,value,id);}if(c.parentWallId)link(id,`${c.sourceLevel}:w:${c.parentWallId}`);if(c.generatedWallId)link(id,`${c.target}:w:${c.generatedWallId}`);}
  const seed=pillarId?`${level}:p:${pillarId}`:wallId?`${level}:w:${wallId}`:`${level}:f:${key(Math.floor(at.x),Math.floor(at.y))}`;
  const actualSeed=graph.has(seed)?seed:level===0&&graph.has(`${level}:s:${key(Math.floor(at.x),Math.floor(at.y))}`)?`${level}:s:${key(Math.floor(at.x),Math.floor(at.y))}`:seed;
  if(!graph.has(actualSeed))return null;
  const chosen=new Set([actualSeed]),queue=[actualSeed];for(let i=0;i<queue.length;i++)for(const id of graph.get(queue[i])??[])if(!chosen.has(id)){chosen.add(id);queue.push(id);}
  const selection:StructureSelection={levels:{},connections:[],count:0};
  for(const plan of allFloors(root)){
    const l=floorNumber(plan), floors=Object.keys(plan.floors).filter(/** 選択床を取る。@param value セル @returns 選択中か */value=>chosen.has(`${l}:f:${value}`)) as CellKey[],walls=plan.walls.filter(/** 選択壁を取る。@param wall 壁 @returns 選択中か */wall=>chosen.has(`${l}:w:${wall.id}`)).map(/** IDを取る。@param wall 壁 @returns ID */wall=>wall.id),rooms=plan.rooms.filter(/** 選択部屋を取る。@param room 部屋 @returns 選択中か */room=>chosen.has(`${l}:r:${room.id}`)),area=new Set(floors),wallIds=new Set(walls);
    for(const room of rooms)for(const value of room.cells)area.add(value);
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;for(const wall of plan.walls)if(wallIds.has(wall.id)){const a=position(wall.start,n),b=position(wall.end,n);minX=Math.min(minX,a.x,b.x);minY=Math.min(minY,a.y,b.y);maxX=Math.max(maxX,a.x,b.x);maxY=Math.max(maxY,a.y,b.y);}

    /** 形状が選択床・選択壁に囲まれた空間に含まれるか調べる。@param values セル @param name 種別 @returns 同伴するか */
    function contained(values:CellKey[],name:string):boolean {
      let selected=0;
      for(const value of values){if(area.has(value)){selected++;continue;}const p=cell(value);if(p.x<minX||p.y<minY||p.x>=maxX||p.y>=maxY)continue;const found=detectRoom(plan,p,false);if(found&&found.portions.length&&found.portions.every(/** 全外周が選択壁か調べる。@param portion 壁区間 @returns 選択中か */portion=>wallIds.has(portion.wallId))){for(const enclosed of found.cells)area.add(enclosed);selected++;}}
      if(selected&&selected!==values.length)throw new Error(`${name}が別の構造にもまたがっています。全体を同時に扱えません。`);return selected>0;
    }
    const objects=plan.objects.filter(/** 床上の家具と構造内の景観を同伴する。@param item 設置物 @returns 選択するか */item=>contained(objectCells(item,n),'家具・景観')).map(/** IDを取る。@param item 設置物 @returns ID */item=>item.id),pillars=(plan.pillars??[]).filter(/** 柱を同伴する。@param item 柱 @returns 選択するか */item=>chosen.has(`${l}:p:${item.id}`)).map(/** IDを取る。@param item 柱 @returns ID */item=>item.id),labels=(plan.labels??[]).filter(/** 名称を同伴する。@param label 名称 @returns 選択するか */label=>contained(label.cells,'名称範囲')).map(/** IDを取る。@param label 名称 @returns ID */label=>label.id),site=l===0?plan.site.filter(/** 地下構造を取る。@param value セル @returns 選択中か */value=>chosen.has(`${l}:s:${value}`)):[];
    selection.levels[l]={floors,walls,objects,pillars,labels,rooms:rooms.map(/** IDを取る。@param room 部屋 @returns ID */room=>room.id),site};selection.count+=floors.length+walls.length+objects.length+pillars.length+labels.length+rooms.length+site.length;
  }
  for(const c of root.connections??[])if(chosen.has(`c:${c.id}`))selection.connections.push(c.id);
  selection.count+=selection.connections.length;return selection;
}
