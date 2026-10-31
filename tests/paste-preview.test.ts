import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDocument,addFacility} from '../src/features/map/document.ts';
import {createFloorplan} from '../src/features/floorplan/document.ts';
import {makeObject,objectCells} from '../src/features/placed-assets/objects.ts';
import {objectPasteCandidate,objectPasteIssue,pillarPasteCandidate,pillarPasteIssue} from '../src/features/placed-assets/paste-preview.ts';
import {point,position,rectangle} from '../src/utils/grid.ts';
/** 床・敷地とコピー元を作る。@param なし @returns 間取りとコピー元 */
function setup(){const doc=createDocument(),root=createFloorplan(doc,addFacility(doc,2,2),false);root.cols=16;root.rows=16;root.site=rectangle({x:0,y:0},{x:63,y:63});for(const at of root.site)root.floors[at]='wood';root.entrances=[];const source=makeObject('furniture',2,2,4);root.objects=[source];return{root,source};}
/** 元形状の原点に左右されず左上を同じ刻みへ配置する。@param なし @returns なし */
function guideGeometry():void{const{root,source}=setup();source.cells=['-1,0','0,0'];const before=structuredClone(source),candidate=objectPasteCandidate(source,4,root,{x:22.7,y:21.8});assert.deepEqual(objectCells(candidate,4),['22,21','23,21']);assert.notEqual(candidate.id,source.id);assert.deepEqual(source,before);assert.deepEqual(position(candidate.origin,4),{x:23,y:21});}
test('ペーストガイドの左上は刻みに揃い、通常操作で分割セルに揃い負の形状原点にも対応する',guideGeometry);
/** 障害物・壁・床なしをガイド時点で拒否する。@param なし @returns なし */
function collisions():void{const{root,source}=setup(),overlap=objectPasteCandidate(source,4,root,{x:8,y:8});assert.match(objectPasteIssue(root,root,overlap)!,/重なる/);const free=objectPasteCandidate(source,4,root,{x:20,y:20});assert.equal(objectPasteIssue(root,root,free),null);root.walls=[{id:'wall',kind:'wall',start:point(21,19,4),end:point(21,26,4)}];assert.match(objectPasteIssue(root,root,free)!,/壁/);root.walls=[];delete root.floors['20,20'];assert.match(objectPasteIssue(root,root,free)!,/床材/);}
test('ペースト候補は家具・壁の障害物と床なしを配置前に拒否する',collisions);

/** 柱の半セル貼付・分割変換・独立ID・配置制約を検証する。@param なし @returns なし */
function pillarGuide():void{const{root}=setup(),source={id:'source',origin:point(8.5,8.5,4),width:1.5,height:2.5},before=structuredClone(source),copy=pillarPasteCandidate(source,4,root,{x:22.7,y:21.8});assert.deepEqual(position(copy.origin,4),{x:22.5,y:21.5});assert.equal(copy.width,1.5);assert.notEqual(copy.id,source.id);assert.deepEqual(source,before);assert.equal(pillarPasteIssue(root,root,copy),null);root.pillars=[{...copy,id:'obstacle'}];assert.match(pillarPasteIssue(root,root,copy)!,/重なる/);root.pillars=[];delete root.floors['22,21'];assert.match(pillarPasteIssue(root,root,copy)!,/床材/);const coarse={...root,division:2 as const};assert.throws(/** 表現不能な幅を拒否する。@param なし @returns 候補 */()=>pillarPasteCandidate(source,4,coarse,{x:10,y:10}),/表現できません/);const fine=pillarPasteCandidate({...source,width:2,height:4},4,coarse,{x:10.4,y:11.7});assert.equal(fine.width,1);assert.equal(fine.height,2);}
test('柱ペーストは半セル・分割変換・独立IDと床や柱の障害物を扱う',pillarGuide);
