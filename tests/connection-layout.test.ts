import { emptyFloor } from '../src/features/floorplan/floors.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDocument,addFacility} from '../src/features/map/document.ts';
import {createFloorplan,changePlanDivision} from '../src/features/floorplan/document.ts';
import {canPlaceConnection,installConnection,removeConnection,moveConnection,validateLevels} from '../src/features/floorplan/levels.ts';
import {layoutCells,layoutBounds,syncWallLadders} from '../src/features/floorplan/connection-layout.ts';
import {point,rectangle} from '../src/utils/grid.ts';
import {parseDocument} from '../src/features/persistence/files.ts';
import {duplicatePlaced} from '../src/features/placed-assets/duplicate.ts';
import type {LevelConnection} from '../src/features/floorplan/model.ts';
/** 全面床の1階を作る。@param なし @returns 文書と階 */
function setup(){const doc=createDocument(),facility=addFacility(doc,2,2),root=createFloorplan(doc,facility,false);facility.floorplan=root;root.entrances=[];root.site=rectangle({x:0,y:0},{x:63,y:63});for(const at of root.site)root.floors[at]='wood';return{doc,facility,root};}
/** 分割位置から右向きの新階段を作る。@param なし @returns 候補 */
function stairs():LevelConnection{return{id:'stairs',layoutVersion:2,kind:'stairs',stairKind:'steep',width:1,direction:'right',sourceLevel:1,target:2,origin:{x:2.25,y:3.25},previousFloors:{}};}
/** 幅・方向・長さ・接続先出口・床材必須・保存を検証する。@param なし @returns なし */
function staircase():void{for(const direction of ['right','left','top','bottom'] as const)for(const width of [.25,.5,.75,1,1.25,1.5,1.75,2]){const{doc,root}=setup(),c={...stairs(),direction,width,origin:{x:6.25,y:6.25}};root.rooms=[{id:'room',name:'室',cells:[...root.site]}];root.paint['25,25']='forest';assert.equal(canPlaceConnection(root,c),true);assert.equal(layoutCells(c,4).length,2*width*16);installConnection(root,c);const landing=layoutCells(c,4,true);assert.equal(landing.length,(width*4)**2);for(const at of landing)assert.equal(root.upperFloors![0].floors[at],'wood');validateLevels(root);assert.deepEqual(parseDocument(JSON.stringify(doc)),doc);removeConnection(root,c.id);for(const at of landing)assert.equal(root.upperFloors![0].floors[at],'wood');}
 const{root}=setup(),c=stairs();delete root.floors[layoutCells(c,4)[0]];assert.equal(canPlaceConnection(root,c),false);root.floors[layoutCells(c,4)[0]]='wood';root.walls=[{id:'cross',kind:'fence',start:point(12,8,4),end:point(12,24,4)}];assert.equal(canPlaceConnection(root,c),false);root.walls=[];installConnection(root,c);const moved=moveConnection(root,c.id,{x:2.5,y:4});assert.equal(moved.connections![0].origin.x,2.5);validateLevels(moved);assert.throws(/** .25幅を粗い分割へ変更できない。@param なし @returns 変換結果 */()=>changePlanDivision({...root,connections:[{...c,width:.25}]},2));}
test('新階段は分割原点・可変幅・四方向・出口床・部屋と地形・保存と移動に対応',staircase);
/** 地下の出口は幅と同じ正方形だけを初期掘削する。@param なし @returns なし */
function basement():void{const{root}=setup(),c={...stairs(),target:0,width:.75};installConnection(root,c);assert.equal(root.basement!.site.length,9);assert.deepEqual(new Set(root.basement!.site),new Set(layoutCells(c,4,true)));assert.equal(Object.keys(root.basement!.floors).length,0);validateLevels(root);}
test('地下階段は終点の先を幅×幅だけ掘削し床材を自動追加しない',basement);
/** 壁付属梯子の取り付け・移動・親壁の追従と削除を検証する。@param なし @returns なし */
function ladders():void{const{doc,facility,root}=setup();root.walls=[{id:'wall',kind:'wall',start:point(8,8,4),end:point(8,40,4)}];const c:LevelConnection={...stairs(),id:'ladder',kind:'ladder',width:.5,parentWallId:'wall',origin:{x:2,y:3}};assert.equal(canPlaceConnection(root,c),true);assert.equal(layoutCells(c,4).length,4);installConnection(root,c);assert.equal(root.upperFloors![0].walls.length,1);assert.equal(Object.values(root.upperFloors![0].floors).includes('wood'),false);validateLevels(root);assert.deepEqual(parseDocument(JSON.stringify(doc)),doc);const copy=duplicatePlaced(facility,4,4,{x:24,y:24});validateLevels(copy.floorplan!);assert.notEqual(copy.floorplan!.connections![0].parentWallId,'wall');assert.throws(/** 壁から離れる移動は拒否。@param なし @returns 移動結果 */()=>moveConnection(root,c.id,{x:2.25,y:3}));const moved=moveConnection(root,c.id,{x:2,y:3.25});validateLevels(moved);const before=structuredClone(root);root.walls[0].start=point(12,8,4);root.walls[0].end=point(12,40,4);syncWallLadders(root,before);assert.equal(root.connections![0].origin.x,3);syncWallLadders(root,before);assert.equal(root.connections![0].origin.x,3);validateLevels(root);const old=structuredClone(root);root.walls=[];syncWallLadders(root,old);assert.equal(root.connections!.length,0);}
test('梯子は壁に所属し上階壁だけ生成・壁沿い移動・親追従・削除・独立コピーに対応',ladders);

/** 新旧接続の混在読み込みと床欠損・重複データの拒否を確認する。@param なし @returns なし */
function mixedAndInvalid():void{const{doc,root}=setup(),{layoutVersion,...legacy}=stairs();installConnection(root,{...legacy,id:'legacy',kind:'stairs',stairKind:'standard',width:1,target:0,origin:{x:10,y:10}});installConnection(root,stairs());assert.deepEqual(parseDocument(JSON.stringify(doc)),doc);const broken=structuredClone(root);delete broken.floors[layoutCells(stairs(),4)[0]];assert.throws(/** 接地床の消失を拒否する。@param なし @returns なし */()=>validateLevels(broken),/床材/);const overlap=structuredClone(root);overlap.connections!.push({...overlap.connections![1],id:'duplicate'});assert.throws(/** 重複接続を拒否する。@param なし @returns なし */()=>validateLevels(overlap),/重な/);const raw=JSON.parse(JSON.stringify(doc));raw.facilities[0].floorplan.connections[1].layoutVersion=99;assert.throws(/** 未対応形式を拒否する。@param なし @returns 文書 */()=>parseDocument(JSON.stringify(raw)),/未対応/);}
test('旧階段との混在保存を維持し新形式の床消失・接続重複・未知形式を拒否する',mixedAndInvalid);

/** 地下から上る階段は地下の本体全体を使用する。@param なし @returns なし */
function fromBasement():void{const{doc,root}=setup();root.basement=emptyFloor(root,0);root.basement.site=[...root.site];for(const at of root.site)root.basement.floors[at]='wood';const c={...stairs(),sourceLevel:0,target:1};assert.equal(canPlaceConnection(root,c),true);installConnection(root,c);validateLevels(root);assert.deepEqual(parseDocument(JSON.stringify(doc)),doc);}
test('地下から1階への階段も本体の床・出口・保存が整合する',fromBasement);

/** 分割刻みの階段長さを四方向の本体・出口・保存・移動へ反映する。@param なし @returns なし */
function fractionalLengths():void {
 for(const length of [2,2.25,2.5,2.75,3])for(const direction of ['left','right','top','bottom']as const){
  const {doc,root}=setup(),c={...stairs(),length,direction,origin:{x:6,y:6}};
  assert.equal(layoutCells(c,4).length,length*16);const b=layoutBounds(c);assert.equal(direction==='left'||direction==='right'?b.width:b.height,length);
  const landing=layoutBounds(c,true);assert.equal(direction==='right'?landing.x:direction==='left'?landing.x+landing.width:direction==='bottom'?landing.y:landing.y+landing.height,direction==='right'||direction==='bottom'?6+length:6-length);
  installConnection(root,c);validateLevels(root);assert.deepEqual(parseDocument(JSON.stringify(doc)),doc);const moved=moveConnection(root,c.id,{x:6.25,y:6.25});assert.equal(moved.connections![0].length,length);validateLevels(moved);
 }
 const {root}=setup();for(const length of [1.75,3.25,2.1,NaN])assert.equal(canPlaceConnection(root,{...stairs(),length}),false);
 installConnection(root,{...stairs(),length:2.25});assert.throws(/** 長さを表せない分割への変更を拒否する。@param なし @returns 変更結果 */()=>changePlanDivision(root,2));
}
test('階段長さは2〜3基準セルの分割刻みで四方向・出口・保存・移動を維持する',fractionalLengths);
