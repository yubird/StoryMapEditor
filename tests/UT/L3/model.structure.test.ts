/**
 * @file 各階の構造をたどり、建物を構成する要素をまとめて操作できる条件を確認する。
 * @see [建物の登録と構造選択](../../../docs/specs/L5/editor.structure-selection.md)
 */
import {detectRoom} from '../../../src/features/floorplan/rooms.ts';
import {createDocument,addFacility} from '../../../src/features/map/document.ts';
import {createFloorplan,makeFixture} from '../../../src/features/floorplan/document.ts';
import {point,rectangle} from '../../../src/utils/grid.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { structureDocument } from '../../helpers/structure.ts';
import { detachedLevels, selectStructure } from '../../../src/features/floorplan/structure-selection.ts';
import { placeStructure, deleteStructure } from '../../../src/features/floorplan/structure-edit.ts';
import { floorAt } from '../../../src/features/floorplan/floors.ts';
import { installConnection, removeConnection, validateLevels } from '../../../src/features/floorplan/levels.ts';
import { removeLayout } from '../../../src/features/floorplan/connection-layout.ts';
import { parseMapModel } from '../../../src/features/persistence/map-reader.ts';
import { position } from '../../../src/utils/grid.ts';
/** 全階から同じ連続構造を認識し、別棟・地形を含めない。@param なし @returns なし */
function selection():void{
 const doc=structureDocument(),root=doc.facilities[0].floorplan!;validateLevels(root);parseMapModel(JSON.stringify(doc));const selected=selectStructure(root,1,{x:10,y:10})!;assert.ok(selected);assert.deepEqual(selected.connections,['up','ladder','down']);assert.equal(selected.levels[1].walls.length,4);assert.deepEqual(selected.levels[1].objects,['desk']);assert.deepEqual(selected.levels[1].pillars,['pillar']);assert.equal(selected.levels[1].floors.length,24*24);assert.deepEqual(selectStructure(root,2,{x:10,y:10}),selected);assert.deepEqual(selectStructure(root,0,{x:22,y:26}),selected);assert.deepEqual(selectStructure(root,3,{x:8,y:20},root.connections![1].generatedWallId),selected);assert.equal(selectStructure(root,1,{x:100,y:100}),null);assert.equal(selectStructure(root,1,{x:62,y:10})!.connections.length,0);
}
/** 複数階を一括移動して建具・穴・地下構造と地形を整合させる。@param なし @returns なし */
function move():void{
 const doc=structureDocument(),root=doc.facilities[0].floorplan!,before=structuredClone(root),selected=selectStructure(root,1,{x:10,y:10})!,next=placeStructure(root,selected,{x:48,y:48},false);assert.deepEqual(root,before);assert.equal(next.floors['10,10'],undefined);assert.equal(next.floors['58,58'],'wood');assert.equal(next.floors['60,8'],'stone');assert.equal(next.paint['10,10'],'forest');assert.equal(next.paint['58,58'],undefined);assert.equal(next.paint['100,100'],'forest');assert.equal(next.connections![0].id,'up');assert.deepEqual(next.connections![0].origin,{x:15,y:15});assert.equal(next.connections![0].length,2.25);assert.deepEqual(position(next.objects[1].origin,4),{x:58,y:58});assert.ok(next.basement!.site.includes('68,72'));assert.ok(!next.basement!.site.includes('20,24'));assert.equal(floorAt(next,2)!.floors['60,60'],'hole');assert.equal(floorAt(next,3)!.walls.length,1);validateLevels(next);doc.facilities[0].floorplan=next;assert.doesNotThrow(/** 全文書の再読込を検証する。@param なし @returns 文書 */()=>parseMapModel(JSON.stringify(doc)));
}
/** コピーのIDと親子接続を独立させる。@param なし @returns なし */
function copy():void{
 const root=structureDocument().facilities[0].floorplan!,selected=selectStructure(root,2,{x:10,y:10})!,next=placeStructure(root,selected,{x:48,y:48},true);assert.equal(next.connections!.length,6);assert.equal(next.rooms.length,2);assert.equal(next.rooms[1].name,'本館');assert.notEqual(next.rooms[0].id,next.rooms[1].id);assert.equal(next.floors['10,10'],'wood');assert.equal(next.floors['58,58'],'wood');const ladder=next.connections![4];assert.notEqual(ladder.parentWallId,root.connections![1].parentWallId);assert.ok(floorAt(next,2)!.walls.some(/** 新しい親壁を探す。@param wall 壁 @returns 親か */wall=>wall.id===ladder.parentWallId));assert.ok(floorAt(next,3)!.walls.some(/** 新しい生成壁を探す。@param wall 壁 @returns 生成壁か */wall=>wall.id===ladder.generatedWallId));validateLevels(next);
}
/** 衝突と敷地外を無変更で拒否し、削除では地形と別棟を保つ。@param なし @returns なし */
function removalAndFailures():void{
 const root=structureDocument().facilities[0].floorplan!,selected=selectStructure(root,1,{x:10,y:10})!,before=structuredClone(root);assert.throws(/** 元の床との重複を拒否する。@param なし @returns 配置結果 */()=>placeStructure(root,selected,{x:1,y:0},true),/床材|壁/);assert.throws(/** 敷地外を拒否する。@param なし @returns 配置結果 */()=>placeStructure(root,selected,{x:-40,y:0},false),/敷地外/);assert.deepEqual(root,before);const next=deleteStructure(root,selected);assert.equal(next.connections!.length,0);assert.equal(next.upperFloors!.length,0);assert.equal(next.basement,undefined);assert.equal(next.floors['60,8'],'stone');assert.equal(next.objects[0].id,'tree');assert.deepEqual(next.paint,root.paint);validateLevels(next);
}
test('構造は壁・異素材床・部屋・階層接続を全階でたどる',selection);
test('構造の移動は地下・上階・穴・建具・家具を同伴し配置先の地形だけ消す',move);
test('構造コピーは部屋名を保持し親壁と階層接続のIDを独立させる',copy);
test('構造の不正配置を無変更で拒否し削除は地形と別棟を保持する',removalAndFailures);

/** 地下との接続撤去後、他の構造の削除で地下を残す。@param なし @returns なし */
function detachedBasement():void {
 const doc=structureDocument(),root=doc.facilities[0].floorplan!,connection=root.connections!.find(/** 地下への接続を探す。@param item 接続 @returns 地下接続か */item=>item.id==='down')!;
 removeLayout(root,connection);const basement=structuredClone(root.basement),selected=selectStructure(root,1,{x:62,y:10})!,next=deleteStructure(root,selected);
 assert.deepEqual(next.basement,basement);assert.equal(next.floors['60,8'],undefined);doc.facilities[0].floorplan=next;assert.deepEqual(parseMapModel(JSON.stringify(doc)).facilities[0].floorplan!.basement,basement);
}
test('接続のない地下を残したまま別の構造を削除し保存できる',detachedBasement);

/** 閉じていない壁と異素材の床だけでも構造として扱う。@param なし @returns なし */
function draftStructure():void {
 const doc=createDocument(),root=createFloorplan(doc,addFacility(doc,2,2),false);root.cols=20;root.rows=20;root.site=rectangle({x:0,y:0},{x:79,y:79});root.entrances=[];
 for(const value of rectangle({x:8,y:8},{x:23,y:19}))root.floors[value]=Number(value.split(',')[0])<16?'wood':'tatami';
 root.walls=[{id:'a',kind:'wall',start:point(8,8,4),end:point(24,8,4)},{id:'b',kind:'wall',start:point(24,8,4),end:point(24,20,4)}];
 const selected=selectStructure(root,1,{x:10,y:10})!;assert.deepEqual(selected.levels[1].walls,['a','b']);assert.equal(selected.levels[1].floors.length,16*12);assert.deepEqual(selectStructure(root,1,{x:24,y:10},'b'),selected);assert.equal(selected.levels[1].rooms.length,0);
 const next=placeStructure(root,selected,{x:32,y:32},false);assert.equal(next.walls.length,2);assert.equal(next.floors['40,40'],'wood');assert.equal(next.floors['48,40'],'tatami');assert.equal(next.floors['8,8'],undefined);assert.deepEqual(next.rooms,[]);
}
test('未閉塞・部屋未登録・異素材の床でも接続構造を選択して移動できる',draftStructure);

/** 壁・床・柱に接する塀を経路にせず、移動削除でも塀と門を残す。@param なし @returns なし */
function excludeFences():void{
 const root=structureDocument().facilities[0].floorplan!,baseline=selectStructure(root,1,{x:10,y:10})!;
 const fence={id:'bridge-fence',kind:'fence' as const,start:point(32,8,4),end:point(60,8,4)};root.walls.push(fence);root.fixtures.push(makeFixture(fence,4,'door',8,4));const gate=structuredClone(root.fixtures.at(-1)!);
 for(const at of rectangle({x:44,y:7},{x:45,y:8}))root.floors[at]='wood';root.pillars!.push({id:'fence-pillar',origin:point(44,7,4),width:2,height:2});
 const selected=selectStructure(root,1,{x:10,y:10})!;assert.deepEqual(selected,baseline);assert.equal(selectStructure(root,1,{x:44,y:8},fence.id),null);assert.equal(selectStructure(root,1,{x:62,y:10})!.levels[1].walls.includes('main-top'),false);
 const moved=placeStructure(root,selected,{x:48,y:48},false),removed=deleteStructure(root,selected),copied=placeStructure(root,selected,{x:48,y:48},true);assert.equal(copied.walls.filter(/** 塀の複製数を数える。@param wall 壁・塀 @returns 塀か */wall=>wall.kind==='fence').length,1);assert.equal(copied.fixtures.filter(/** 塀上の戸を数える。@param fixture 建具 @returns 塀の戸か */fixture=>fixture.parentId===fence.id).length,1);for(const next of [moved,removed,copied]){assert.deepEqual(next.walls.find(/** 塀を探す。@param wall 壁・塀 @returns 対象か */wall=>wall.id===fence.id),fence);assert.deepEqual(next.fixtures.find(/** 門を探す。@param fixture 建具 @returns 対象か */fixture=>fixture.id===gate.id),gate);assert.equal(next.floors['60,8'],'stone');assert.ok(next.pillars!.some(/** 塀の柱が残るか見る。@param pillar 柱 @returns 対象か */pillar=>pillar.id==='fence-pillar'));}
 const courtyard=structureDocument().facilities[0].floorplan!;for(const [id,a,b]of [['ft',[80,40],[88,40]],['fr',[88,40],[88,48]],['fb',[88,48],[80,48]],['fl',[80,48],[80,40]]]as[string,number[],number[]][])courtyard.walls.push({id,kind:'fence',start:point(a[0],a[1],4),end:point(b[0],b[1],4)});assert.equal(detectRoom(courtyard,{x:84,y:44})!.cells.length,64);
}
test('塀は壁・床・柱と接しても建物をつながず登録と移動削除に含めず部屋境界は維持する',excludeFences);

test('登録の有無にかかわらず最後の接続を外した階だけをまとめて警告する',
  /** 地下と複数上層を切り離し、残った上層の接続を確認する。@param なし @returns なし */
  () => {
    const root = structureDocument().facilities[0].floorplan!, next = structuredClone(root);
    removeConnection(next,'up');
    assert.deepEqual(detachedLevels(root,next),['2階','3階']);
    removeConnection(next,'down');
    assert.deepEqual(detachedLevels(root,next),['地下1階','2階','3階']);
    assert.equal(next.connections!.length,1);
    assert.equal(next.connections![0].id,'ladder');
    const anchor = {x:10,y:10};
    root.buildings = [{id:'main',name:'本館',label:anchor,anchor,fontSize:12,subtitle:'',needsReview:true,selection:selectStructure(root,1,anchor)!}];
    assert.deepEqual(detachedLevels(root,next),['地下1階','2階','3階']);
    validateLevels(next);
  });

test('同じ構造の別経路が残れば警告せず、離れた棟の接続は代替に数えない',
  /** 同一階にある二つの接続の到達範囲を比べる。@param なし @returns なし */
  () => {
    const root = structureDocument().facilities[0].floorplan!;
    const stairs = {id:'spare',kind:'stairs' as const,stairKind:'steep' as const,length:2,width:1,direction:'right' as const,sourceLevel:1,target:2,previousFloors:{}};
    installConnection(root,{...stairs,origin:{x:3,y:5}});
    const next = structuredClone(root);
    removeConnection(next,'up');
    assert.deepEqual(detachedLevels(root,next),[]);
    removeConnection(root,'spare');
    installConnection(root,{...stairs,origin:{x:15,y:2}});
    const separate = structuredClone(root);
    removeConnection(separate,'up');
    assert.deepEqual(detachedLevels(root,separate),['2階','3階']);
  });

test('床材のない閉塞領域では同じ空間の家具をまとめて同伴し、壁を開くと外す',
  /** 閉塞判定を別の探索に持ち越さず、範囲のまたがりも検出する。@param なし @returns なし */
  () => {
    const root = structureDocument().facilities[0].floorplan!;
    root.rooms = []; root.floors = {}; root.connections = []; root.upperFloors = []; delete root.basement;
    const table = root.objects[0];
    root.objects.push({...table,id:'second',origin:point(22,18,4)});
    const wall = root.walls[0];
    /** 同じ壁を起点に再探索する。@param なし @returns 同伴する設置物のID */
    function objects(): string[] {
      return selectStructure(root,1,{x:8,y:8},wall.id)!.levels[1].objects;
    }
    assert.deepEqual(objects(),['desk','second']);
    table.origin = point(31,10,4);
    assert.throws(objects,/またがっています/);
    root.walls.splice(1,1);
    assert.deepEqual(objects(),[]);
  });
