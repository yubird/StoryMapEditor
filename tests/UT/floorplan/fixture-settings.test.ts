import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan, makeFixture } from '../../../src/features/floorplan/document.ts';
import { configureFixture, materialIds, validateFixtureSettings } from '../../../src/features/floorplan/materials.ts';
import { parseMapModel } from '../../../src/features/persistence/files.ts';
import { point } from '../../../src/utils/grid.ts';

/** 壁と塀に戸・窓を配置した文書を作る。@param なし @returns 検証文書 */
function fixtureDocument() {
  const doc=createDocument(),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,true);facility.floorplan=plan;
  plan.walls=[
    {id:'wall',kind:'wall',start:point(4,8,4),end:point(28,8,4)},
    {id:'fence',kind:'fence',start:point(4,16,4),end:point(28,16,4)},
  ];
  plan.fixtures=[makeFixture(plan.walls[0],4,'door',0,4),makeFixture(plan.walls[0],4,'window',8,4),makeFixture(plan.walls[1],4,'door',0,4)];
  return {doc,plan};
}
/** 全種類・標準値・属性切替・保存と不正値の拒否を検証する。@param なし @returns なし */
function settings():void {
  const {doc,plan}=fixtureDocument();assert.equal(materialIds('door').length,8);assert.equal(materialIds('window').length,4);
  assert.equal(plan.fixtures[0].materialId,'wood-door');assert.equal(plan.fixtures[1].sillHeightCm,80);assert.equal(plan.fixtures[1].openingHeightCm,60);assert.equal(plan.fixtures[1].shutters,true);
  for(const id of materialIds('door')) { plan.fixtures[2]=configureFixture(plan.fixtures[2],id);validateFixtureSettings(plan.fixtures[2]);assert.deepEqual(parseMapModel(JSON.stringify(doc)),doc); }
  plan.fixtures[0]=configureFixture(plan.fixtures[0],'shoji-door');plan.fixtures[0].waistHeightCm=70;
  assert.deepEqual(parseMapModel(JSON.stringify(doc)),doc);
  const wood=configureFixture(plan.fixtures[0],'wood-door');assert.equal(wood.waistHeightCm,undefined);
  for(const id of materialIds('window')) { plan.fixtures[1]=configureFixture(plan.fixtures[1],id);plan.fixtures[1].sillHeightCm=100;plan.fixtures[1].openingHeightCm=120;plan.fixtures[1].shutters=false;assert.deepEqual(parseMapModel(JSON.stringify(doc)),doc); }
  plan.fixtures[1]=configureFixture(plan.fixtures[1],'open-window');assert.equal(plan.fixtures[1].material,'なし');assert.equal(plan.fixtures[1].transparency,1);for(const shutters of [true,false]){plan.fixtures[1].shutters=shutters;assert.deepEqual(parseMapModel(JSON.stringify(doc)),doc);}
  plan.fixtures[1].sillHeightCm=120;/** 不正な窓寸法を読み込む。@param なし @returns 検証文書、例外を想定 */
  function invalidWindow() { return parseMapModel(JSON.stringify(doc)); }
  assert.throws(invalidWindow,/220cm/);
}
// 変換処理撤去後は旧形式を受け付けない。
/** 新形式の詳細を保存復元し、個別設定版を持つ旧建具と旧門を拒否する。@param なし @returns なし */
function currentFormatOnly():void {
  const {doc,plan}=fixtureDocument();
  plan.fixtures[0]=configureFixture(plan.fixtures[0],'shoji-door');plan.fixtures[0].waistHeightCm=40;
  plan.fixtures[1].sillHeightCm=100;plan.fixtures[1].openingHeightCm=120;plan.fixtures[1].shutters=false;
  assert.deepEqual(parseMapModel(JSON.stringify(doc)),doc);
  for(const index of [0,1,2]) {
    const raw=JSON.parse(JSON.stringify(doc));raw.facilities[0].floorplan.fixtures[index].fixtureVersion=1;
    /** 個別設定版を持つ旧データを読む。@param なし @returns 文書、例外を想定 */
    function legacy() { return parseMapModel(JSON.stringify(raw)); }
    assert.throws(legacy,/fixtureVersion/);
  }
  const raw=JSON.parse(JSON.stringify(doc));raw.facilities[0].floorplan.fixtures[2].kind='gate';
  /** 旧門の種類を読む。@param なし @returns 文書、例外を想定 */
  function oldGate() { return parseMapModel(JSON.stringify(raw)); }
  assert.throws(oldGate,/建具の種類/);
}
test('戸8種類と窓4処理・高さ上限・設定切替・新形式保存',settings);
test('新形式の建具詳細を保持し旧形式を変換せず拒否する',currentFormatOnly);
