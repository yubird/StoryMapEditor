import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDocument,addFacility} from '../src/features/map/document.ts';
import {createFloorplan} from '../src/features/floorplan/document.ts';
import {makeObject,objectCells} from '../src/features/placed-assets/objects.ts';
import {objectPasteCandidate,objectPasteIssue} from '../src/features/placed-assets/paste-preview.ts';
import {point,position,rectangle} from '../src/utils/grid.ts';
/** 床・敷地とコピー元を作る。@param なし @returns 間取りとコピー元 */
function setup(){const doc=createDocument(),root=createFloorplan(doc,addFacility(doc,2,2),false);root.cols=16;root.rows=16;root.site=rectangle({x:0,y:0},{x:63,y:63});for(const at of root.site)root.floors[at]='wood';root.entrances=[];const source=makeObject('furniture',2,2,4);root.objects=[source];return{root,source};}
/** 元形状の原点に左右されず左上を同じ刻みへ配置する。@param なし @returns なし */
function guideGeometry():void{const{root,source}=setup();source.cells=['-1,0','0,0'];const before=structuredClone(source),candidate=objectPasteCandidate(source,4,root,{x:22.7,y:21.8});assert.deepEqual(objectCells(candidate,4),['22,21','23,21']);assert.notEqual(candidate.id,source.id);assert.deepEqual(source,before);assert.deepEqual(position(candidate.origin,4),{x:23,y:21});}
test('ペーストガイドの左上は刻みに揃い、通常操作で分割セルに揃い負の形状原点にも対応する',guideGeometry);
/** 障害物・壁・床なしをガイド時点で拒否する。@param なし @returns なし */
function collisions():void{const{root,source}=setup(),overlap=objectPasteCandidate(source,4,root,{x:8,y:8});assert.match(objectPasteIssue(root,root,overlap)!,/重なる/);const free=objectPasteCandidate(source,4,root,{x:20,y:20});assert.equal(objectPasteIssue(root,root,free),null);root.walls=[{id:'wall',kind:'wall',start:point(21,19,4),end:point(21,26,4)}];assert.match(objectPasteIssue(root,root,free)!,/壁/);root.walls=[];delete root.floors['20,20'];assert.match(objectPasteIssue(root,root,free)!,/床材/);}
test('ペースト候補は家具・壁の障害物と床なしを配置前に拒否する',collisions);
