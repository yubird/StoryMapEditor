/**
 * @file 地域と間取りで名称に適用する文字サイズの下限を確認する。
 * @see [文字表示と行き先の設定](../../../docs/specs/L5/editor.text-settings.md)
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {roomGroupDocument} from '../../helpers/room-group.ts';
import {parseMapModel} from '../../../src/features/persistence/map-reader.ts';
import {addFacility} from '../../../src/features/map/document.ts';
import {landscape} from '../../../src/features/floorplan/environment.ts';
/** 間取りの各種文字と地域の駅・名称を用意する。@param なし @returns 文書 */
function fixture(){const doc=roomGroupDocument(),plan=doc.facilities[0].floorplan!;addFacility(landscape(plan),12,12,'station','floorplan');addFacility(doc,20,20,'station');doc.labels=[{id:'map-label',name:'地域名',cells:['0,0'],label:{X:0,Y:0,SX:.5,SY:.5},fontSize:20}];return doc;}
/** 間取りの4〜72を往復し、4未満・非整数・上限超過を拒否する。@param なし @returns なし */
function floorplanMinimum():void{for(const size of [4,5,7,8,72]){const doc=fixture(),plan=doc.facilities[0].floorplan!;plan.rooms[0].fontSize=size;plan.objects[0].fontSize=size;plan.labels![0].fontSize=size;plan.stations[0].fontSize=size;const restored=parseMapModel(JSON.stringify(doc)).facilities[0].floorplan!;assert.equal(restored.rooms[0].fontSize,size);assert.equal(restored.objects[0].fontSize,size);assert.equal(restored.labels![0].fontSize,size);assert.equal(restored.stations[0].fontSize,size);}
 for(const kind of ['room','object','label','station'])for(const size of [3,4.5,73]){const doc=fixture(),plan=doc.facilities[0].floorplan!,item=kind==='room'?plan.rooms[0]:kind==='object'?plan.objects[0]:kind==='label'?plan.labels![0]:plan.stations[0];item.fontSize=size;assert.throws(/** 保存値の境界を確認する。@param なし @returns 文書 */()=>parseMapModel(JSON.stringify(doc)));}}
/** マップの施設・駅・名称の下限は8のまま維持する。@param なし @returns なし */
function mapMinimum():void{for(const kind of ['facility','station','label']){const doc=fixture(),item=kind==='facility'?doc.facilities[0]:kind==='station'?doc.facilities[1]:doc.labels[0];item.fontSize=4;assert.throws(/** マップの4を拒否する。@param なし @returns 文書 */()=>parseMapModel(JSON.stringify(doc)));item.fontSize=8;assert.doesNotThrow(/** マップの8を許可する。@param なし @returns 文書 */()=>parseMapModel(JSON.stringify(doc)));}}
test('間取りの部屋・家具・名称・駅は最小4で保存できる',floorplanMinimum);
test('マップの施設・駅・名称は最小8を維持する',mapMinimum);
