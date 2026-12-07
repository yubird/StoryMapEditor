import type { Cell } from '../../models/map.ts';
import { key, position } from '../../utils/grid.ts';
import type { Light } from '../lights/model.ts';
import { FIXTURE_CEILING_HEIGHT_CM, MATERIALS } from '../fixture-presets/model.ts';
import { fixtureOffsets, wallLength } from '../floorplan/document.ts';
import { shapeMembership } from '../canvas/shape-index.ts';
import type { Floorplan, PlanWall, PlanFixture } from '../floorplan/model.ts';
import { bearing } from './bearing.ts';
import type { Place, PlaceData } from './places.ts';

export const FIXTURE_REFERENCE_NOTE = '素材は上段から順に記載。光透過率・風透過率は0〜1（1は100%）、光拡散はnone・low・highで表したアプリの参考値です。室内の照度・室温・風量は算出していません。本体と雨戸の開閉状態は保存値で、現在のアプリでは操作できません。';

/** MCP照会用に設置時の数値と位置を返す。@param light 配置光源 @param division 分割数 @returns 照会データ */
export function describeLight(light: Light, division: number) {
  return {id:light.id,presetName:light.name,surface:light.surface,position:{x:light.cell.x/division,y:light.cell.y/division},
    equivalentLedWatts:light.watts,heightCm:light.surface === '天井' ? FIXTURE_CEILING_HEIGHT_CM : light.height,
    ...(light.surface === '天井' ? {heightIsReference:true} : {})};
}

/** 光源を床材と登録部屋に対応付ける。@param light 配置光源 @param division 分割数 @param plan 所属階 @returns 設置設定と同じセルの所属情報 */
export function lightLocation(light: Light, division: number, plan?: Floorplan) {
  const value = key(light.cell.x,light.cell.y);
  const room = plan?.rooms.find(/** 設置側のセルが属する部屋を探す。@param item 部屋 @returns 範囲に含むか */ item => shapeMembership(item.cells).has(value));
  return {...describeLight(light,division), ...(plan && {
    registeredRoom:room ? {id:room.id,name:room.name} : null, floorMaterial:plan.floors[value] ?? null
  })};
}

/** 親壁からの相対位置を図面上の基準セル座標へ変換する。@param fixture 建具 @param wall 親壁 @param division 分割数 @returns 始点と終点 */
export function fixtureSpan(fixture:PlanFixture, wall:PlanWall, division:number) {
  const origin = position(wall.start,division);
  /** 建具上の一点を図面へ移す。@param point 親壁からの相対位置 @returns 図面座標 */
  function absolute(point:PlanFixture['start']):Cell {
    const offset = position(point,division);
    return {x:(origin.x+offset.x)/division,y:(origin.y+offset.y)/division};
  }
  return {start:absolute(fixture.start),end:absolute(fixture.end)};
}

interface Portion {wallId:string; kind:string; start:Cell; end:Cell; direction:string; sharedWith:string|null; lengthMeters:number}
/** 建具に保存されている素材構成と実際の設置区間を返す。@param fixture 建具 @param start 両端の始点 @param end 終点 @param directions 部屋から見た方角 @returns 建具の明細 */
export function describeFixture(fixture:PlanFixture,start:Cell,end:Cell,directions:string[]) {
  const config=fixture.configuration;
  const segments = config?.treatment === 'materials' ? config.segments.map(
    /** 設置された段の寸法に素材表の参考値を添える。@param segment 上から順に並ぶ素材の一段 @returns 素材名・寸法・透過と拡散の参考値 */
    segment => {
      const material = MATERIALS[segment.materialId];
      return {...segment, name:material.name, lightTransmission:material.light, lightDiffusion:material.diffusion, windTransmission:material.wind};
    }
  ) : undefined;
  return {id:fixture.id,parentWallId:fixture.parentId,kind:fixture.kind,start,end,directions,widthMeters:Math.hypot(end.x-start.x,end.y-start.y),
    treatment:config?.treatment,segments,material:config ? undefined : fixture.material,bodyState:fixture.bodyState,
    sillHeightCm:config?.sillHeightCm ?? fixture.sillHeightCm,openingHeightCm:config?.openingHeightCm ?? fixture.openingHeightCm,
    ...(fixture.kind==='window' && {shutters:fixture.shutters,shutterState:fixture.shutterState})};
}
/** 指定した部屋に実際に掛かる壁・塀の区間と建具を集計する。@param subject 登録部屋 @param data 現在階のスナップショット @returns 接する壁・開口・隣室 */
export function roomStructure(subject:Place,data:PlaceData) {
  const n=data.division, roomsByCell=new Map<string,Place>(), own=new Set(subject.cells);
  for (const room of data.places) if (room.kind==='room' && room.id!==subject.id) for (const value of room.cells ?? []) roomsByCell.set(value,room);
  const walls:Portion[]=[], fixtures:ReturnType<typeof describeFixture>[]=[], adjacent=new Map<string,{id:string;name:string}>();
  const lights = [];
  for (const light of data.lights ?? []) if (own.has(key(light.cell.x,light.cell.y))) lights.push(describeLight(light,n));
  const counts={walls:0,fences:0,doors:0,windows:0,lights:lights.length};
  const byWall=new Map<string,PlanFixture[]>();
  for (const fixture of data.fixtures) {
    const list=byWall.get(fixture.parentId) ?? []; list.push(fixture); byWall.set(fixture.parentId,list);
  }
  for (const wall of data.walls) {
    const a=position(wall.start,n), b=position(wall.end,n), dx=Math.sign(b.x-a.x),dy=Math.sign(b.y-a.y);
    /** 親壁上のオフセットを基準セルに戻す。@param offset 分割セル距離 @returns 図面座標 */
    function at(offset:number):Cell {return {x:(a.x+dx*offset)/n,y:(a.y+dy*offset)/n};}
    const length=wallLength(wall,n), runs:{from:number;to:number;direction:string;sharedWith:string|null}[]=[];
    for (let offset=0;offset<length;offset++) {
      const x=a.x+dx*offset+Math.min(0,dx),y=a.y+dy*offset+Math.min(0,dy);
      const first=key(x-(dy?1:0),y-(dx?1:0)), second=key(x,y);
      const before=own.has(first),after=own.has(second);
      if (!before && !after) continue;
      const other=before===after ? undefined : roomsByCell.get(before ? second : first);
      if (other) adjacent.set(other.id,{id:other.id,name:other.name});
      const sign=before?1:-1;
      const direction=before===after?'室内':bearing(dy?sign:0,dx?sign:0,data.north);
      const sharedWith=other?.id ?? null,last=runs.at(-1);
      if (last && last.to===offset && last.direction===direction && last.sharedWith===sharedWith) last.to++;
      else runs.push({from:offset,to:offset+1,direction,sharedWith});
    }
    if (!runs.length) continue;
    counts[wall.kind==='wall'?'walls':'fences']++;
    for (const run of runs) walls.push({wallId:wall.id,kind:wall.kind,start:at(run.from),end:at(run.to),direction:run.direction,sharedWith:run.sharedWith,lengthMeters:(run.to-run.from)/n});
    for (const fixture of byWall.get(wall.id) ?? []) {
      const range=fixtureOffsets(fixture,n), directions=new Set<string>();
      for (const run of runs) if (range.start<run.to && range.end>run.from) directions.add(run.direction);
      if (!directions.size) continue;
      counts[fixture.kind==='door'?'doors':'windows']++;
      fixtures.push(describeFixture(fixture,at(range.start),at(range.end),[...directions]));
    }
  }
  return {counts,walls,fixtures,lights,adjacentRooms:[...adjacent.values()]};
}
