/**
 * @file 家具の名称候補が保存時に全施設の使用状況に合わせて整理されることを確認する。
 * @see [家具・景観・駅と光源](../../../docs/specs/L5/editor.placed-objects.md)
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDocument,addFacility} from '../../../src/features/map/document.ts';
import {createFloorplan} from '../../../src/features/floorplan/document.ts';
import {emptyFloor} from '../../../src/features/floorplan/floors.ts';
import {makeObject,objectCells} from '../../../src/features/placed-assets/objects.ts';
import {normalizeFurnitureNames} from '../../../src/features/placed-assets/furniture-name-history.ts';
import { encodePackage } from '../../../src/features/persistence/package-file.ts';
import { readPackageModel } from '../../helpers/package.ts';
/** 全施設・地下・上層の同名家具と削除、保存時の古い履歴整理を検証する。@param なし @returns 完了 */
async function names():Promise<void>{
 const doc=createDocument(),f=addFacility(doc,2,2),root=createFloorplan(doc,f,false);f.floorplan=root;root.entrances=[];root.basement=emptyFloor(root,0);root.upperFloors=[emptyFloor(root,2)];
 const desk=makeObject('furniture',2,2,4);desk.name='机';root.objects=[desk];root.basement.objects=[{...structuredClone(desk),id:crypto.randomUUID()}];root.upperFloors[0].objects=[{...structuredClone(desk),id:crypto.randomUUID(),name:'棚'}];
 const other=addFacility(doc,10,10);other.floorplan=createFloorplan(doc,other,false);other.floorplan.objects=[{...structuredClone(desk),id:crypto.randomUUID(),name:'椅子'}];
 doc.objectNames={furniture:['旧名','机','机'],landscape:['庭石']};const snapshot=doc.objectNames;
 normalizeFurnitureNames(doc);assert.deepEqual(doc.objectNames.furniture,['机','棚','椅子']);assert.deepEqual(snapshot.furniture,['旧名','机','机']);root.objects=[];normalizeFurnitureNames(doc);assert.ok(doc.objectNames.furniture.includes('机'));root.basement.objects=[];normalizeFurnitureNames(doc);assert.deepEqual(doc.objectNames.furniture,['棚','椅子']);
 for(const plan of [root.upperFloors[0],other.floorplan]){plan.entrances=[];for(const item of plan.objects)for(const cell of objectCells(item,plan.division)){if(!plan.site.includes(cell))plan.site.push(cell);plan.floors[cell]='wood';}}
 root.site=[...new Set([...root.site,...root.upperFloors[0].site])];
 doc.objectNames.furniture=['削除済み','棚','棚'];const stored=await readPackageModel(await encodePackage(doc, new Map()));assert.deepEqual(stored.objectNames.furniture,['棚','椅子']);assert.deepEqual(stored.objectNames.landscape,['庭石']);assert.deepEqual(doc.objectNames.furniture,['削除済み','棚','棚']);
}
test('家具名は全階・全施設の使用名だけを保持し、保存時に重複と削除済み履歴を正規化する',names);
