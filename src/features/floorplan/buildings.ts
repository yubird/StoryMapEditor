import type { Cell, CellKey } from '../../models/map.ts';
import type { StructureSelection } from './structure-selection.ts';
import type { Floorplan } from './model.ts';
import { selectStructure } from './structure-selection.ts';
import type { MapDocument } from '../../models/map.ts';
import { allFloors, floorAt, floorNumber } from './floors.ts';
import { cell, center, key, position } from '../../utils/grid.ts';
import { objectCells } from '../placed-assets/objects.ts';
import { pillarCells } from './pillars.ts';

/** 1階を基準に登録した建物。範囲は最後に確認した時点のもの。 */
export interface PlanBuilding {
  id: string;
  name: string;
  subtitle: string;
  anchor: Cell;
  anchorWallId?: string;
  selection: StructureSelection;
  needsReview: boolean;
  fontSize: number;
  label: Cell;
}

/** 1階の通常床を優先し、穴を避けた範囲内の中央に名称を置く。@param root 1階 @param selection 登録範囲 @returns 名称の分割座標 */
export function buildingLabelCenter(root:Floorplan,selection:StructureSelection):Cell{
  const part=selection.levels[1],cells=new Set<CellKey>();
  for(const at of part?.floors??[])if(root.floors[at]&&root.floors[at]!=='hole')cells.add(at);
  if(!cells.size)for(const room of root.rooms)if(part?.rooms.includes(room.id))for(const at of room.cells)cells.add(at);
  if(!cells.size)for(const at of buildingCells(root,selection,1))cells.add(at);
  return position(center([...cells],root.division),root.division);
}

/** 確認済み範囲だけを操作対象として返す。@param building 建物 @returns 登録範囲 */
export function confirmedBuildingSelection(building: PlanBuilding): StructureSelection {
  if (building.needsReview) throw new Error('建物の範囲を確認・更新してください。');
  return structuredClone(building.selection);
}

/** 建物を必ず1階の基準位置から再検出する。@param root 敷地の1階 @param building 建物 @returns 検出範囲 */
export function detectBuilding(root: Floorplan, building: PlanBuilding): StructureSelection {
  const selection = selectStructure(root, 1, building.anchor, building.anchorWallId);
  if (!selection) throw new Error('1階の基準位置が見つかりません。1階で基準を選び直してください。');
  return selection;
}

/** 別の建物との構造要素の共有を調べる。@param selection 再検出範囲 @param building 比較先 @returns 接続しているか */
export function connectsBuilding(selection: StructureSelection, building: PlanBuilding): boolean {
  for (const [level, selected] of Object.entries(selection.levels)) {
    const registered = building.selection.levels[Number(level)];
    if (!registered) continue;
    for (const kind of ['floors', 'walls', 'pillars'] as const) {
      const ids = new Set(registered[kind]);
      for (const id of selected[kind]) if (ids.has(id)) return true;
    }
  }
  return false;
}

/** 範囲の更新を確定し、明示的に指定された建物だけを併合する。@param root 1階 @param id 更新する建物 @param mergeIds 併合を承認した建物ID @param candidate 確認済みの候補、省略時は再探索 @returns なし */
export function updateBuilding(root: Floorplan, id: string, mergeIds: readonly string[] = [], candidate?:StructureSelection): void {
  const building = root.buildings?.find(/** 対象IDを照合する。@param item 建物 @returns 一致か */ item => item.id === id);
  if (!building) throw new Error('建物が見つかりません。');
  const selection = candidate??detectBuilding(root, building), merged = new Set(mergeIds);
  for (const other of root.buildings ?? []) {
    if (other.id !== id && connectsBuilding(selection, other) && !merged.has(other.id)) throw new Error(`建物「${other.name}」に接続しています。接続の解消または併合が必要です。`);
  }
  for (const mergeId of merged) {
    const other = root.buildings?.find(/** 併合相手を照合する。@param item 建物 @returns 一致か */ item => item.id === mergeId);
    if (!other || other.id === id || !connectsBuilding(selection, other)) throw new Error('併合対象が現在の構造と一致しません。');
  }
  validateBuildingOverlap(root,selection,new Set([id,...mergeIds]));
  building.selection = selection;
  building.needsReview = false;
  root.buildings = root.buildings!.filter(/** 併合した登録を除く。@param item 建物 @returns 残すか */ item => !merged.has(item.id));
}

/** 登録範囲のセルと壁沿いのセルを得る。@param root 1階 @param selection 構造範囲 @param level 対象階 @returns 占有セル */
export function buildingCells(root: Floorplan, selection: StructureSelection, level: number): Set<CellKey> {
  const selected=selection.levels[level],plan=floorAt(root,level),result=new Set<CellKey>([...selected?.floors??[],...selected?.site??[]]);
  if(!selected||!plan)return result;
  for(const pillar of plan.pillars??[])if(selected.pillars.includes(pillar.id))for(const at of pillarCells(pillar,root.division))result.add(at);
  for(const wall of plan.walls)if(selected.walls.includes(wall.id)){
    const a=position(wall.start,root.division),b=position(wall.end,root.division),dx=Math.sign(b.x-a.x),dy=Math.sign(b.y-a.y),length=Math.abs(b.x-a.x)+Math.abs(b.y-a.y);
    for(let i=0;i<length;i++){
      const x=a.x+i*dx,y=a.y+i*dy;
      const sides=dx?[key(Math.min(x,x+dx),y-1),key(Math.min(x,x+dx),y)]:[key(x-1,Math.min(y,y+dy)),key(x,Math.min(y,y+dy))];
      if(!sides.some(/** 既存の選択床側を探す。@param at セル @returns 床側か */at=>result.has(at)))for(const at of sides){const p=cell(at);if(p.x>=0&&p.y>=0&&p.x<root.cols*root.division&&p.y<root.rows*root.division)result.add(at);}
    }
  }
  return result;
}
/** 全階を平面に投影し他建物との重なりを検査する。@param root 1階 @param selection 候補範囲 @param excluded 比較対象から除く建物ID @returns なし */
export function validateBuildingOverlap(root: Floorplan,selection:StructureSelection,excluded:ReadonlySet<string>=new Set()):void {
  const cells=new Set<CellKey>();for(const level of Object.keys(selection.levels))for(const at of buildingCells(root,selection,Number(level)))cells.add(at);
  for(const other of root.buildings??[]){if(excluded.has(other.id))continue;
    for(const level of Object.keys(other.selection.levels))for(const at of buildingCells(root,other.selection,Number(level)))if(cells.has(at))throw new Error(`建物「${other.name}」の範囲と平面上で重なっています。`);
  }
}
/** 選択地点が前回の登録範囲に属する建物を得る。@param root 1階 @param level 選択階 @param at 地点 @param wallId 壁ID @returns 建物またはundefined */
export function buildingAt(root:Floorplan,level:number,at:Cell,wallId?:string):PlanBuilding|undefined {
  const value=key(Math.floor(at.x),Math.floor(at.y));
  for(const building of root.buildings??[]){const part=building.selection.levels[level];if(part&&(part.floors.includes(value)||part.site.includes(value)||wallId&&part.walls.includes(wallId)))return building;}
  return undefined;
}
/** 編集で変わった要素のセルを収集する。@param old 編集前階 @param next 編集後階 @returns 変更セル */
function changedCells(old:Floorplan|undefined,next:Floorplan|undefined):Set<CellKey>{
  const result=new Set<CellKey>();
  if(!old&&!next)return result;
  if(old?.level==='地下1階'||next?.level==='地下1階'){const previous=new Set(old?.site??[]),current=new Set(next?.site??[]);for(const at of previous)if(!current.has(at))result.add(at);for(const at of current)if(!previous.has(at))result.add(at);}
  for(const kind of ['floors'] as const)for(const at of new Set([...Object.keys(old?.[kind]??{}),...Object.keys(next?.[kind]??{})]))if(old?.[kind][at as CellKey]!==next?.[kind][at as CellKey])result.add(at as CellKey);
  for(const kind of ['walls','pillars','objects','rooms','labels','fixtures'] as const){
    const previous=new Map<string,unknown>();for(const item of old?.[kind]??[])previous.set(item.id,item);
    const current=new Map<string,unknown>();for(const item of next?.[kind]??[])current.set(item.id,item);
    for(const id of new Set([...previous.keys(),...current.keys()]))if(JSON.stringify(previous.get(id))!==JSON.stringify(current.get(id))){
      for(const plan of [old,next]){if(!plan)continue;
        if(kind==='walls'||kind==='fixtures'){
          const source=kind==='walls'?id:plan.fixtures.find(/** 建具を照合する。@param item 建具 @returns 一致か */item=>item.id===id)?.parentId;
          const wall=plan.walls.find(/** 壁を照合する。@param item 壁 @returns 一致か */item=>item.id===source);if(!wall||wall.kind==='fence')continue;
          const a=position(wall.start,plan.division),b=position(wall.end,plan.division),dx=Math.sign(b.x-a.x),dy=Math.sign(b.y-a.y),length=Math.abs(b.x-a.x)+Math.abs(b.y-a.y);
          for(let i=0;i<=length;i++){const x=a.x+dx*i,y=a.y+dy*i;for(const value of [key(x,y),key(x-1,y),key(x,y-1),key(x-1,y-1)])result.add(value);}
        }else if(kind==='pillars'){for(const item of plan.pillars??[])if(item.id===id)for(const value of pillarCells(item,plan.division))result.add(value);}
        else if(kind==='objects'){for(const item of plan.objects)if(item.id===id)for(const value of objectCells(item,plan.division))result.add(value);}
        else for(const item of plan[kind]??[])if(item.id===id)for(const value of item.cells)result.add(value);
      }
    }
  }
  return result;
}
/** 局所的な編集箇所と登録範囲を比較し再探索せず確認待ちにする。@param before 編集前 @param after 編集後 @returns 新たな確認待ちがあるか */
export function reviewEditedBuildings(before:MapDocument,after:MapDocument):boolean {
  let changed=false;
  for(const facility of after.facilities){const root=facility.floorplan,old=before.facilities.find(/** 元施設を探す。@param item 施設 @returns 一致か */item=>item.id===facility.id)?.floorplan;if(!root?.buildings?.length||!old)continue;
    // 描画域の行列変更は全階の空白に限定され、登録範囲も座標補正済みなので確認状態を維持する。
    if(root.division===old.division&&(root.cols!==old.cols||root.rows!==old.rows))continue;
    const changes=new Map<number,Set<CellKey>>();
    for(const floor of [...allFloors(old),...allFloors(root)]){const level=floorNumber(floor);if(!changes.has(level))changes.set(level,changedCells(floorAt(old,level),floorAt(root,level)));}
    const previousConnections=new Map<string,string>(),currentConnections=new Map<string,string>();for(const connection of old.connections??[])previousConnections.set(connection.id,JSON.stringify(connection));for(const connection of root.connections??[])currentConnections.set(connection.id,JSON.stringify(connection));
    for(const plan of [old,root])for(const connection of plan.connections??[]){if(previousConnections.get(connection.id)===currentConnections.get(connection.id))continue;for(const level of [connection.sourceLevel,connection.target]){const set=changes.get(level)??new Set<CellKey>();const x=Math.floor(connection.origin.x*root.division),y=Math.floor(connection.origin.y*root.division);set.add(key(x,y));changes.set(level,set);}}

    for(const building of root.buildings){const previous=old.buildings?.find(/** 元登録を探す。@param item 建物 @returns 一致か */item=>item.id===building.id);if(!previous||building.needsReview||JSON.stringify(previous)!==JSON.stringify(building))continue;
      let affected=root.division!==old.division;
      for(const [level,values]of changes){const cells=buildingCells(old,previous.selection,level);for(const value of values){const at=cell(value);for(const near of [value,key(at.x-1,at.y),key(at.x+1,at.y),key(at.x,at.y-1),key(at.x,at.y+1)])if(cells.has(near))affected=true;}}
      if(affected){building.needsReview=true;changed=true;}
    }
  }
  return changed;
}

/** 元の登録範囲から接続が失われた要素を階ごとに得る。@param before 元範囲 @param after 再検出範囲 @returns 切り離された範囲 */
export function disconnectedSelection(before:StructureSelection,after:StructureSelection):StructureSelection{
  const result:StructureSelection={levels:{},connections:[],count:0};
  for(const [level,part]of Object.entries(before.levels)){
    const next=after.levels[Number(level)],lost:StructureSelection['levels'][number]={floors:[],walls:[],objects:[],pillars:[],rooms:[],labels:[],site:[]};
    for(const kind of ['floors','walls','objects','pillars','rooms','labels','site'] as const){const kept=new Set(next?.[kind]??[]);for(const id of part[kind])if(!kept.has(id)){(lost[kind] as string[]).push(id);result.count++;}}
    result.levels[Number(level)]=lost;
  }
  const kept=new Set(after.connections);for(const id of before.connections)if(!kept.has(id))result.connections.push(id);
  return result;
}
