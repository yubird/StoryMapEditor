/**
 * @file 間取りの出入り口が敷地の境界に沿い、移動や再取得で番号と方向を保つ条件を確認する。
 * @see [地域・間取りの基本編集](../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan, addPlanEdge } from '../../../src/features/floorplan/document.ts';
import { inheritPlanEntrances, refreshPlanEntrances, movePlanEntrance, validatePlanEntrances } from '../../../src/features/floorplan/entrances.ts';
import { parseFloorplan } from '../../../src/features/floorplan/persistence.ts';
import { rectangle } from '../../../src/utils/grid.ts';

/** 同じ方向の出入り口を逆番号順に持つ資料を作る。@param なし @returns 地図・施設・間取り */
function fixture() {
  const doc = createDocument(), facility = addFacility(doc, 2, 2);
  facility.entrances = [{ side: 'bottom', x: .875, y: 1, automatic: false }, { side: 'bottom', x: .125, y: 1, automatic: false }, { side: 'top', x: .5, y: 0, automatic: false }, { side: 'right', x: 1, y: .5, automatic: false }];
  return { doc, facility, plan: createFloorplan(doc, facility, true) };
}
/** 全方向の初期配置・逆番号順・半刻みと独立保存を検証する。@param なし @returns なし */
function initial(): void {
  const { facility, plan } = fixture(); assert.equal(plan.entrances.length, 4);
  assert.ok(plan.entrances[1].x! < plan.entrances[0].x!); assert.equal(plan.entrances[0].side, 'bottom'); validatePlanEntrances(plan);
  const old = structuredClone(plan); facility.entrances.splice(1); assert.deepEqual(plan, old); assert.deepEqual(parseFloorplan(plan), plan);
  for (const side of ['top', 'bottom', 'left', 'right'] as const) { facility.entrances[0].side = side; const next = inheritPlanEntrances(plan, facility)[0]; assert.equal(next.side, side); }
}
/** 同方向と順序の移動制限、中央配置、行列の追従を検証する。@param なし @returns なし */
function movement(): void {
  const { facility, plan } = fixture(), original = structuredClone(facility);
  movePlanEntrance(plan, plan.entrances[0].id, { x: -100, y: -100 }); assert.equal(plan.entrances[0].side, 'bottom'); assert.ok(plan.entrances[0].x! > plan.entrances[1].x!); assert.equal(plan.entrances[0].y, 9);
  movePlanEntrance(plan, plan.entrances[1].id, { x: 4.03, y: 9 }); assert.ok(plan.entrances[1].x! < plan.entrances[0].x!); validatePlanEntrances(plan); assert.deepEqual(facility, original);
  const fine = structuredClone(plan); validatePlanEntrances(fine); const x = fine.entrances[0].x!; addPlanEdge(fine, 'left', 2); assert.equal(fine.entrances[0].x, x + 2); validatePlanEntrances(fine);
}
/** 空白敷地の待機・敷地拡張・位置保持・配置不能の拒否を検証する。@param なし @returns なし */
function siteChanges(): void {
  const { doc, facility } = fixture(), plan = createFloorplan(doc, facility, false); assert.equal(plan.entrances[0].x, null); assert.deepEqual(parseFloorplan(plan), plan);
  plan.site = rectangle({ x: 2, y: 2 }, { x: 4, y: 4 }); refreshPlanEntrances(plan); validatePlanEntrances(plan);
  const before = structuredClone(plan.entrances); plan.site = rectangle({ x: 2, y: 1 }, { x: 4, y: 4 }); refreshPlanEntrances(plan); assert.deepEqual(plan.entrances[0], before[0]); assert.equal(plan.entrances[2].y, .25);
  const moved = structuredClone(plan.entrances); plan.site = []; assert.throws(
    /** 敷地を全消去して再配置する。@param なし @returns なし */
    () => refreshPlanEntrances(plan), /配置できません/); assert.deepEqual(plan.entrances, moved);
}
/** 個別削除の欠番・再取得の復元と保存不正値を検証する。@param なし @returns なし */
function restore(): void {
  const { facility, plan } = fixture(); plan.entrances.splice(1, 1); assert.deepEqual(plan.entrances.map(
    /** 番号を抽出する。@param e 出入り口 @returns 番号 */
    (e) => e.number), [1, 3, 4]); assert.deepEqual(parseFloorplan(plan), plan);
  plan.entrances = inheritPlanEntrances(plan, facility); assert.equal(plan.entrances.length, 4);
  for (const invalid of ['number', 'side', 'position', 'order', 'pending']) { const bad = structuredClone(plan);
    if (invalid === 'number') bad.entrances[1].number = 1;
    else if (invalid === 'side') bad.entrances[0].side = 'top';
    else if (invalid === 'position') bad.entrances[0].x = 1.03;
    else if (invalid === 'order') bad.entrances[1].order = bad.entrances[0].order;
    else { bad.entrances[0].x = null; bad.entrances[0].y = null; }
    assert.throws(
      /** 不正な出入り口を読み込む。@param なし @returns なし */
      () => parseFloorplan(bad), /出入り口/);
  }
}
test('全出入り口の番号・方向・並び順を取得し、マップ変更から独立', initial);
test('出入り口は同方向の境界・半刻み・並び順を保って移動', movement);
test('空白敷地では待機し、敷地変更は有効位置を維持して同方向へ再配置', siteChanges);
test('個別削除で欠番を保持、再取得で復元、不正な番号・位置・順序を拒否', restore);

/** 凹凸・分離境界を使い、配置候補が不足する場合は元の一覧を変えない。@param なし @returns なし */
function polygons(): void {
  const { facility, plan } = fixture();
  plan.site = ['8,8', '9,8', '8,9', '16,8']; plan.entrances = inheritPlanEntrances(plan, facility); validatePlanEntrances(plan);
  movePlanEntrance(plan, plan.entrances[0].id, { x: 4, y: 2 }); validatePlanEntrances(plan); assert.equal(plan.entrances[0].side, 'bottom');
  for (const entry of facility.entrances) entry.side = 'bottom';
  plan.site = ['0,0']; const before = structuredClone(plan);
  assert.throws(
    /** 1セルの3候補へ同方向の4つを取得する。@param なし @returns 一覧 */
    () => inheritPlanEntrances(plan, facility), /配置できません/); assert.deepEqual(plan, before);
}
test('多角形・分離境界でも方向を維持し、配置候補不足は無変更で拒否', polygons);
