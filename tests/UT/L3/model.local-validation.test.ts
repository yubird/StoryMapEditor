/**
 * @file 間取りの変更に関係する範囲だけを検査して衝突を見落とさないことを確認する。
 * @see [間取りの局所検証](../../../docs/specs/L3/model.local-validation.md)
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {roomGroupDocument} from '../../helpers/room-group.ts';
import {structureDocument} from '../../helpers/structure.ts';
import {validateLocalConstruction} from '../../../src/features/floorplan/local-validation.ts';
import {validateLevels} from '../../../src/features/floorplan/levels.ts';
import {floorAt} from '../../../src/features/floorplan/floors.ts';
import {syncWallLadders} from '../../../src/features/floorplan/connection-layout.ts';
import {boundsIntersect,point,rectangle} from '../../../src/utils/grid.ts';
import {objectPlacementError} from '../../../src/features/placed-assets/objects.ts';
/** ブロック境界の反対側にいる家具との衝突も検出する。@param なし @returns なし */
function boundary():void{const root=roomGroupDocument().facilities[0].floorplan!,before=structuredClone(root);root.objects.push({...structuredClone(root.objects[0]),id:'neighbor',origin:point(18,9,4),cells:['0,0']});root.objects[0].origin=point(16.5,9,4);assert.throws(/** 境界をまたぐ衝突を拒否する。@param なし @returns 検証結果 */()=>validateLocalConstruction(root,before,1,{objects:['desk']}),/重なる/);assert.throws(/** 全体検証と同じ不正を拒否する。@param なし @returns なし */()=>validateLevels(root),/重なる/);}
/** 移動元・移動先の間にある要素や無関係な階を走査しない。@param なし @returns なし */
function separateAreas():void{const root=roomGroupDocument().facilities[0].floorplan!;for(const value of rectangle({x:39,y:29},{x:41,y:31}))root.floors[value]='wood';root.objects.push({...structuredClone(root.objects[0]),id:'between',origin:point(40,30,4),cells:['0,0']});const before=structuredClone(root);for(const value of rectangle({x:59,y:49},{x:63,y:53}))root.floors[value]='wood';root.objects[0].origin=point(60,50,4);const result=validateLocalConstruction(root,before,1,{objects:['desk']});assert.deepEqual(result.levels,[1]);assert.equal(result.objects,1);assert.equal(result.connections,0);validateLevels(root);
 const multi=structureDocument().facilities[0].floorplan!,original=structuredClone(multi);Object.defineProperty(floorAt(multi,3)!,'objects',{get:/** 無関係な階の検証を検出する。@param なし @returns 到達しない */()=>{throw new Error('unrelated floor');}});multi.walls.push({id:'new',kind:'wall',start:point(80,10,4),end:point(88,10,4)});assert.deepEqual(validateLocalConstruction(multi,original,1,{walls:['new']}).levels,[1]);}
/** 壁の中間に接する建具と柱の競合をブロック端点以外でも検出する。@param なし @returns なし */
function longWall():void{const root=roomGroupDocument().facilities[0].floorplan!;root.pillars=[];root.walls.push({id:'long',kind:'wall',start:point(30,25,4),end:point(80,25,4)});root.fixtures.push({id:'window-long',parentId:'long',kind:'window',start:point(18,0,4),end:point(22,0,4),material:'格子',materialId:'lattice-window',transparency:.5,sillHeightCm:80,openingHeightCm:60,shutters:true});for(const value of rectangle({x:49,y:19},{x:50,y:20}))root.floors[value]='wood';root.pillars.push({id:'far-pillar',origin:point(49,19.5,4),width:1,height:1});const before=structuredClone(root);root.walls[root.walls.length-1]={...root.walls.at(-1)!,start:point(30,20,4),end:point(80,20,4)};assert.throws(/** 長い壁の途中の競合を拒否する。@param なし @returns 検証結果 */()=>validateLocalConstruction(root,before,1,{walls:['long']}),/開口/);}
/** 階段本体に壁を引く操作を局所検証でも拒否する。@param なし @returns なし */
function stairs():void{const root=structureDocument().facilities[0].floorplan!,before=structuredClone(root);root.walls.push({id:'block',kind:'wall',start:point(14,12,4),end:point(14,16,4)});assert.throws(/** 階段内の壁を拒否する。@param なし @returns 検証結果 */()=>validateLocalConstruction(root,before,1,{walls:['block']}),/階層接続|階段/);}
/** 梯子の親壁移動では接続先だけも確認する。@param なし @returns なし */
function ladder():void{const root=structureDocument().facilities[0].floorplan!,before=structuredClone(root),upper=floorAt(root,2)!,wall=upper.walls.find(/** 親壁を探す。@param item 壁 @returns 親か */item=>item.id==='upper-left')!;wall.start=point(9,32,4);wall.end=point(9,8,4);syncWallLadders(root,before);const result=validateLocalConstruction(root,before,2,{walls:[wall.id]});assert.deepEqual(result.levels,[2,3]);assert.equal(result.connections,1);}
/** 共有壁に接する部屋を取得し、所属索引は敷地置換でも追従する。@param なし @returns なし */
function roomsAndSite():void{const root=roomGroupDocument().facilities[0].floorplan!,before=structuredClone(root),wall=root.walls.find(/** 共有壁を取る。@param item 壁 @returns 対象か */item=>item.id==='shared')!;wall.start=point(17,16,4);wall.end=point(17,8,4);const result=validateLocalConstruction(root,before,1,{walls:['shared']});assert.equal(result.rooms.size,2);const item=root.objects[0];assert.equal(objectPlacementError(root,item),null);const site=root.site;root.site=site.filter(/** 家具の敷地セルを除く。@param value セル @returns 残すか */value=>value!=='10,10');assert.match(objectPlacementError(root,item)!,/敷地/);root.site=site;assert.equal(objectPlacementError(root,item),null);}
test('局所検証はマクロブロック境界をまたぐ家具衝突を拒否する',boundary);
test('移動元と移動先だけを調べ、中間と無関係な階を走査しない',separateAreas);
test('長い壁の中間にある建具と柱の競合も局所検証で拒否する',longWall);
test('局所検証でも階段を塞ぐ壁を拒否する',stairs);
test('梯子親壁の移動では接続する階だけへ検証を広げる',ladder);
test('変更壁に接する部屋と敷地置換後の所属を検証する',roomsAndSite);

test('壁・塀の新しい重なりは拒否し、接触・離脱・撤去では家具の実寸を保つ',
  /** 編集前の重なりを広げない変更は許す。@param なし @returns なし */
  () => {
    const plan=roomGroupDocument().facilities[0].floorplan!;
    plan.fixtures=[];
    const desk=plan.objects[0];
    desk.origin=point(10.375,10,4);
    desk.cells=rectangle({x:0,y:0},{x:5,y:2});
    desk.rectTrim={right:.75,bottom:0};
    const initial=structuredClone(plan),wall=plan.walls[4];
    /** 縦壁を移して検証する。@param x 壁芯 @returns なし */
    function move(x:number):void{
      plan.walls=[...initial.walls.slice(0,4),{...wall,start:point(x,8,4),end:point(x,15,4)}];
      validateLocalConstruction(plan,initial,1,{walls:[wall.id]});
    }
    move(16);
    move(17);
    assert.throws(/** 右端を侵す。@param なし @returns なし */()=>move(15),/家具・景観/);
    const previous=structuredClone(plan);
    plan.walls=[...plan.walls,{id:'fence',kind:'fence',start:point(9,11,4),end:point(18,11,4)}];
    assert.throws(/** 塀を追加する。@param なし @returns 結果 */()=>validateLocalConstruction(plan,previous,1,{walls:['fence']}),/家具・景観/);
    plan.walls=[...previous.walls.slice(0,4),{...previous.walls[4],end:point(15,12,4)}];
    validateLocalConstruction(plan,previous,1,{walls:[wall.id]});
    plan.walls=plan.walls.slice(0,4);
    validateLocalConstruction(plan,initial,1,{walls:[wall.id]});
    assert.deepEqual(plan.objects,initial.objects);
  });

test('局所検証の外接矩形は辺・角・幅のない壁を含め、離れた範囲を除く', /** 接触と離隔を両方向で確認する。@param なし @returns なし */ () => {
  const area = { x: 3, y: 2, width: 4, height: 2 };
  for (const [x, y, width, height, expected] of [
    [7, 3, 2, 1, true], [7, 4, 1, 1, true], [4, 1, 0, 4, true], [4, 3, 1, 0.5, true],
    [7.01, 3, 1, 1, false], [3, 4.01, 2, 1, false],
  ] as const) {
    const other = { x, y, width, height };
    assert.equal(boundsIntersect(area, other), expected);
    assert.equal(boundsIntersect(other, area), expected);
  }
});
