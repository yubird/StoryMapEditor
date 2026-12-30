/**
 * @file 間取りの駅に出入り口を作成せず、読込と保存でも残さないことを確認する。
 * @see [家具・景観・駅と光源](../../../docs/specs/L5/editor.placed-objects.md)
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decodeFixture} from '../../helpers/package-codec.ts';
import {roomGroupDocument} from '../../helpers/room-group.ts';
import {parseMapModel} from '../../../src/features/persistence/map-reader.ts';
import {addFacility} from '../../../src/features/map/document.ts';
import {landscape} from '../../../src/features/floorplan/environment.ts';
import {addEntrance, defaultEntrance} from '../../../src/features/placed-assets/entrances.ts';
import { encodePackage } from '../../../src/features/persistence/package-file.ts';
import { readPackageModel } from '../../helpers/package.ts';
/** 間取り駅の新規作成と旧データの読込・保存で出入り口を除き、地域の駅は保持する。@param なし @returns 完了 */
async function stationEntrances():Promise<void>{
 const doc=roomGroupDocument(),plan=doc.facilities[0].floorplan!;const station=addFacility(landscape(plan),12,12,'station','floorplan');assert.deepEqual(station.entrances,[]);
 const region=addFacility(doc,20,20,'station');assert.deepEqual(region.entrances,[]);addEntrance(region,doc.division);assert.equal(region.entrances.length,1);
 station.entrances=[defaultEntrance(station,plan.division)];const read=parseMapModel(JSON.stringify(doc));assert.deepEqual(read.facilities[0].floorplan!.stations[0].entrances,[]);assert.deepEqual(read.facilities[1].entrances,region.entrances);
 const blob=await encodePackage(doc, new Map()),raw=JSON.parse((await decodeFixture(new Uint8Array(await blob.arrayBuffer()))).toString());assert.deepEqual(raw.facilities[0].floorplan.stations[0].entrances,[]);assert.equal(station.entrances.length,1);assert.deepEqual((await readPackageModel(blob)).facilities[0].floorplan!.stations[0].entrances,[]);
}
test('間取り駅の出入り口は作成せず既存データも読込保存で除去する',stationEntrances);
