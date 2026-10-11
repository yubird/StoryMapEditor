import { refreshPlanEntrances } from '../src/features/floorplan/entrances.ts';
import { connectWalls } from '../src/features/floorplan/connect.ts';
import { crossesWall, parallelTooClose, translateWall } from '../src/features/floorplan/walls.ts';
import { FIXTURE_MATERIALS } from '../src/features/floorplan/materials.ts';
import { cutWall, eraseWallSegment } from '../src/features/floorplan/erase.ts';
import { lineInsideSite, strandsConstruction } from '../src/features/floorplan/site.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../src/features/map/document.ts';
import { addPlanEdge, deletePlanLine, changePlanDivision, createFloorplan, makeFixture } from '../src/features/floorplan/document.ts';
import { parseDocument } from '../src/features/persistence/files.ts';
import { key, point, position } from '../src/utils/grid.ts';
import type { PlanWall } from '../src/features/floorplan/model.ts';

/** 凹凸・穴・負の相対セルの実寸換算と方向取得を確認する。@param なし @returns なし */
function inherit(): void {
  const doc = createDocument(), f = addFacility(doc, 4, 4); f.cells = ['-1,0', '0,0', '2,0', '0,1']; f.entrances[0] = { side: 'bottom', x: .125, y: .5, automatic: false }; doc.paint['16,18'] = 'road';
  const plan = createFloorplan(doc, f, true); assert.equal(plan.site.length, 100); assert.equal(plan.site.includes('9,4'), true); assert.equal(plan.site.includes('14,4'), false);
  assert.equal(plan.entrances[0].side, 'bottom'); assert.equal(plan.entrances[0].number, 1); assert.ok(Object.values(plan.paint).includes('road'));
  f.floorplan = plan; const initial = structuredClone(plan); f.cells.push('1,0'); f.entrances[0] = { side: 'right', x: .25, y: .375, automatic: false }; delete doc.paint['16,18']; assert.deepEqual(f.floorplan, initial);
  assert.deepEqual(parseDocument(JSON.stringify(doc)), doc);
}
/** 刻みと実寸上限の失敗で元の文書を変えない。@param なし @returns なし */
function rejected(): void {
  const doc = createDocument(), f = addFacility(doc, 2, 2);
  assert.equal(createFloorplan(doc, f, true, 1).site.length, 25); assert.equal(createFloorplan(doc, f, true, 2).site.length, 100);
  const originalEntrance = structuredClone(f.entrances[0]); f.entrances[0].x = .125;
  assert.equal(createFloorplan(doc, f, true, 2).entrances[0].number, 1); f.entrances[0] = originalEntrance;
  f.cells = ['0,0']; f.entrances[0] = { x: .125, y: .25, side: 'bottom', automatic: false }; const snapshot = JSON.stringify(doc);
  assert.throws(coarse, /刻み/); assert.equal(JSON.stringify(doc), snapshot); assert.equal(createFloorplan(doc, f, false, 1).site.length, 0);
  /** 不適合な刻みで引き継ぐ。@param なし @returns なし */
  function coarse(): void { createFloorplan(doc, f, true, 2); }
  f.cells = ['0,0', '205,0']; assert.throws(tooWide, /上限/);
  /** 上限を超える幅を引き継ぐ。@param なし @returns なし */
  function tooWide(): void { createFloorplan(doc, f, true); }
  f.cells = []; for (let x = 0; x < 80; x++) f.cells.push(key(x, 0)); const expanded = createFloorplan(doc, f, true); assert.equal(expanded.cols, 102);
}
/** 壁・建具・敷地・出入り口が分割と行列に追従する。@param なし @returns なし */
function transforms(): void {
  const doc = createDocument(), f = addFacility(doc, 2, 2), plan = createFloorplan(doc, f, false, 1);
  plan.site = ['2,2']; refreshPlanEntrances(plan); plan.walkable = ['2,2']; plan.floors['2,2'] = 'wood';
  const wall: PlanWall = { id: 'wall', kind: 'wall', start: point(2, 2, 1), end: point(5, 2, 1) }; plan.walls.push(wall); plan.fixtures.push(makeFixture(wall, 1, 'door', 1, 1));
  const fine = changePlanDivision(plan, 4); assert.equal(fine.site.length, 16); assert.deepEqual(changePlanDivision(fine, 1), plan);
  addPlanEdge(fine, 'left', 1); addPlanEdge(fine, 'top', 1); assert.equal(fine.walls[0].start.X, 3); assert.equal(fine.fixtures[0].start.X, 1);
  deletePlanLine(fine, 'x', 0); deletePlanLine(fine, 'y', 0); assert.deepEqual(changePlanDivision(fine, 1), plan);
  assert.throws(occupied, /削除できません/);
  /** 境界上の壁の左隣の列を削る。@param なし @returns なし */
  function occupied(): void { deletePlanLine(plan, 'x', 1); }
  fine.floors['8,8'] = 'tatami'; assert.throws(mixed, /再配置不可/);
  /** 混在した床の刻みを粗くする。@param なし @returns なし */
  function mixed(): void { changePlanDivision(fine, 1); }
  f.floorplan = fine; assert.deepEqual(parseDocument(JSON.stringify(doc)), doc);
}
/** 壁から離れた建具・不適合な出入り口・対角壁などを拒否する。@param なし @returns なし */
function validation(): void {
  const doc = createDocument(), f = addFacility(doc, 2, 2), plan = createFloorplan(doc, f, false); f.floorplan = plan;
  const w: PlanWall = { id: 'w', kind: 'wall', start: point(8, 8, 4), end: point(24, 8, 4) }; plan.walls.push(w); plan.fixtures.push(makeFixture(w, 4, 'window', 4, 4));
  assert.deepEqual(parseDocument(JSON.stringify(doc)), doc);
  plan.fixtures[0].end = point(100, 0, 4); assert.throws(parse, /範囲外/); plan.fixtures = [];
  w.end = point(24, 9, 4); assert.throws(parse, /方向/); w.end = point(24, 8, 4);
  plan.entrances[0].x = .03; plan.entrances[0].y = 1; assert.throws(parse, /刻み/);
  /** 現在の文書を読む。@param なし @returns なし */
  function parse(): void { parseDocument(JSON.stringify(doc)); }
}
test('引き継ぎは凹凸・穴・負のセルと道路を維持し出入り口方向を取得', inherit);
test('引き継ぎの刻み・上限を検証し、必要な領域を確保', rejected);
test('間取りの分割・行列編集と占有拒否・親子相対座標', transforms);
test('間取りを保存復元し不正な壁・建具・出入り口を拒否', validation);

/** 敷地境界を許可し、穴や凹みを横切る線と床を残した敷地消去を拒否する。@param なし @returns なし */
function siteConstraints(): void {
  const doc = createDocument(), f = addFacility(doc, 2, 2), plan = createFloorplan(doc, f, false);
  for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) plan.site.push(key(x, y));
  const wall: PlanWall = { id: 'boundary', kind: 'fence', start: point(4, 4, 4), end: point(12, 4, 4) };
  assert.equal(lineInsideSite(wall, 4, new Set(plan.site)), true);
  assert.equal(lineInsideSite({ ...wall, start: wall.end, end: wall.start }, 4, new Set(plan.site)), true);
  assert.equal(lineInsideSite({ ...wall, end: point(13, 4, 4) }, 4, new Set(plan.site)), false);
  const crossing = { ...wall, start: point(4, 8, 4), end: point(12, 8, 4) };
  const hole = new Set(plan.site); hole.delete('7,7'); hole.delete('7,8');
  assert.equal(lineInsideSite(crossing, 4, hole), false);
  assert.equal(lineInsideSite({ ...wall, start: point(4, 4, 4), end: point(4, 12, 4) }, 4, new Set(plan.site)), true);
  plan.walls.push(wall); const erased = structuredClone(plan); erased.site = [];
  assert.equal(strandsConstruction(plan, erased), true);
  plan.walls = []; erased.walls = []; plan.floors['6,6'] = 'tatami'; erased.floors['6,6'] = 'tatami'; assert.equal(strandsConstruction(plan, erased), true);
  plan.floors = {}; erased.floors = {}; assert.equal(strandsConstruction(plan, erased), false);
}
test('敷地境界上の建築・穴を横断する線・床や壁が残る敷地消去', siteConstraints);

/** 全方向の端削除・途中分割で建具の絶対位置と属性を保持する。@param なし @returns なし */
function segmentErasure(): void {
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const doc = createDocument(), f = addFacility(doc, 2, 2), plan = createFloorplan(doc, f, false);
    const wall: PlanWall = { id: 'parent', kind: 'wall', start: point(24, 24, 4), end: point(24 + dx * 16, 24 + dy * 16, 4) };
    plan.walls.push(wall); const first = makeFixture(wall, 4, 'door', 2, 2), last = makeFixture(wall, 4, 'window', 10, 3); delete last.materialId; last.material = '検証用素材'; last.transparency = .75; plan.fixtures.push(first, last);
    const snapshot = structuredClone(plan);
    for (const offset of [0, 15, 7.5]) {
      const result = eraseWallSegment(plan, wall.id, offset); assert.equal(result.removedFixtures, 0); assert.equal(result.plan.walls.length, offset === 7.5 ? 2 : 1);
      for (const fixture of result.plan.fixtures) {
        const original = plan.fixtures.find(matchesId)!, parent = result.plan.walls.find(matchesParent)!;
        /** 元の建具を照合する。@param item 建具 @returns 同じIDか */
        function matchesId(item: { id: string }): boolean { return item.id === fixture.id; }
        /** 編集後の親を照合する。@param item 壁 @returns 親か */
        function matchesParent(item: PlanWall): boolean { return item.id === fixture.parentId; }
        for (const field of ['start', 'end'] as const) {
          const a = position(wall.start, 4), b = position(original[field], 4), c = position(parent.start, 4), d = position(fixture[field], 4);
          assert.deepEqual({ x: a.x + b.x, y: a.y + b.y }, { x: c.x + d.x, y: c.y + d.y });
        }
        assert.equal(fixture.material, original.material); assert.equal(fixture.transparency, original.transparency);
      }
      f.floorplan = result.plan; assert.deepEqual(parseDocument(JSON.stringify(doc)), doc);
    }
    const overlapping = eraseWallSegment(plan, wall.id, 3); assert.equal(overlapping.removedFixtures, 1); assert.equal(overlapping.plan.fixtures[0].id, last.id); assert.deepEqual(plan, snapshot);
    plan.walls[0].end = point(24 + dx, 24 + dy, 4); plan.fixtures = []; assert.equal(eraseWallSegment(plan, wall.id, 1).plan.walls.length, 0);
  }
}
test('壁・塀の1区間削除は全方向で建具の絶対位置を保ち、途中を分割し重なる建具だけ削除', segmentErasure);

/** カットは形状と建具位置を維持し、建具内部では拒否する。@param なし @returns なし */
function cutAndMove(): void {
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const doc = createDocument(), f = addFacility(doc, 2, 2), plan = createFloorplan(doc, f, false);
    const wall: PlanWall = { id: 'parent', kind: 'wall', start: point(24, 24, 4), end: point(24 + dx * 16, 24 + dy * 16, 4) };
    plan.walls.push(wall); plan.fixtures.push(makeFixture(wall, 4, 'window', 10, 3));
    const snapshot = structuredClone(plan), cut = cutWall(plan, wall.id, 8); assert.equal(cut.walls.length, 2); assert.deepEqual(cut.walls[0].end, cut.walls[1].start);
    const parent = cut.walls[1], fixture = cut.fixtures[0], origin = position(parent.start, 4), local = position(fixture.start, 4);
    assert.deepEqual({ x: origin.x + local.x, y: origin.y + local.y }, { x: 24 + dx * 10, y: 24 + dy * 10 });
    const moved = translateWall(parent, { x: 8, y: -8 }, 4), movedOrigin = position(moved.start, 4);
    assert.deepEqual({ x: movedOrigin.x + local.x, y: movedOrigin.y + local.y }, { x: 32 + dx * 10, y: 16 + dy * 10 });
    assert.equal(moved.id, parent.id); assert.deepEqual(plan, snapshot);
    assert.throws(inside, /建具の途中/); assert.throws(endpoint, /端点以外/);
    /** 建具内部でカットする。@param なし @returns なし */
    function inside(): void { cutWall(plan, wall.id, 11); }
    /** 壁の端点でカットする。@param なし @returns なし */
    function endpoint(): void { cutWall(plan, wall.id, 0); }
    f.floorplan = cut; assert.deepEqual(parseDocument(JSON.stringify(doc)), doc);
  }
}
/** 間隔1セル・重複・端接続・内部交差の違いを検証する。@param なし @returns なし */
function wallCollisions(): void {
  const wall: PlanWall = { id: 'h', kind: 'wall', start: point(4, 8, 4), end: point(20, 8, 4) };
  const parallel: PlanWall = { ...wall, id: 'other', kind: 'fence' };
  assert.equal(parallelTooClose(wall, [parallel], 4), true); assert.equal(parallelTooClose(translateWall(wall, { x: 0, y: 1 }, 4), [parallel], 4), false);
  assert.equal(parallelTooClose({ ...wall, start: wall.end, end: point(24, 8, 4) }, [parallel], 4), false);
  const vertical: PlanWall = { ...parallel, start: point(12, 4, 4), end: point(12, 16, 4) };
  assert.equal(crossesWall(wall, [vertical], 4), true); assert.equal(crossesWall({ ...wall, end: point(12, 8, 4) }, [vertical], 4), false);
  assert.equal(crossesWall(wall, [{ ...vertical, start: point(12, 8, 4) }], 4), false);
}
/** 素材定義IDの種類と名称を検証し旧自由名を保持する。@param なし @returns なし */
function materialValidation(): void {
  const doc = createDocument(), f = addFacility(doc, 2, 2), plan = createFloorplan(doc, f, false); f.floorplan = plan;
  const wall: PlanWall = { id: 'w', kind: 'wall', start: point(4, 4, 4), end: point(20, 4, 4) }; plan.walls.push(wall);
  const fixture = makeFixture(wall, 4, 'door', 2, 4); plan.fixtures.push(fixture); assert.equal(fixture.materialId, 'wood-door'); assert.equal(fixture.material, FIXTURE_MATERIALS['wood-door'].name);
  assert.deepEqual(parseDocument(JSON.stringify(doc)), doc); fixture.materialId = 'lattice-window'; assert.throws(parse, /素材/);
  delete fixture.materialId; fixture.material = '旧自由入力'; fixture.transparency = .27; assert.deepEqual(parseDocument(JSON.stringify(doc)), doc);
  /** 素材付き文書を読む。@param なし @returns なし */
  function parse(): void { parseDocument(JSON.stringify(doc)); }
}
test('カットは建具位置を維持し全方向で別々に移動でき、建具内部を拒否', cutAndMove);
test('壁と塀の平行間隔・同一直線重複・交差と端接続', wallCollisions);
test('素材定義ID・種類・名称を検証し旧自由名を保持', materialValidation);

/** 任意方向の連続線を明示的に接続し建具位置と属性を維持する。@param なし @returns なし */
function explicitConnections(): void {
  for (const horizontal of [true, false]) for (const reverse of [true, false]) {
    const doc = createDocument(), f = addFacility(doc, 2, 2), plan = createFloorplan(doc, f, false); f.floorplan = plan;
    for (let i = 0; i < 3; i++) {
      const start = reverse !== (i === 1) ? 20 + (i + 1) * 8 : 20 + i * 8, end = reverse !== (i === 1) ? 20 + i * 8 : 20 + (i + 1) * 8;
      const wall: PlanWall = { id: `wall${i}`, kind: 'wall', start: point(horizontal ? start : 24, horizontal ? 24 : start, 4), end: point(horizontal ? end : 24, horizontal ? 24 : end, 4) };
      plan.walls.push(wall); plan.fixtures.push(makeFixture(wall, 4, i === 1 ? 'door' : 'window', 2, 3));
    }
    plan.walls.reverse(); const original = structuredClone(plan), result = connectWalls(plan); assert.equal(result.count, 3); assert.equal(result.groups, 1); assert.equal(result.plan.walls.length, 1); assert.equal(result.plan.walls[0].id, plan.walls[0].id);
    const merged = result.plan.walls[0], origin = position(merged.start, 4);
    for (let i = 0; i < plan.fixtures.length; i++) {
      const old = plan.fixtures[i], fixture = result.plan.fixtures[i]; let parent: PlanWall | undefined;
      for (const wall of plan.walls) if (wall.id === old.parentId) parent = wall;
      const oldOrigin = position(parent!.start, 4), a = position(old.start, 4), b = position(old.end, 4), c = position(fixture.start, 4), d = position(fixture.end, 4);
      const oldLo = horizontal ? Math.min(oldOrigin.x + a.x, oldOrigin.x + b.x) : Math.min(oldOrigin.y + a.y, oldOrigin.y + b.y);
      const oldHi = horizontal ? Math.max(oldOrigin.x + a.x, oldOrigin.x + b.x) : Math.max(oldOrigin.y + a.y, oldOrigin.y + b.y);
      const newLo = horizontal ? Math.min(origin.x + c.x, origin.x + d.x) : Math.min(origin.y + c.y, origin.y + d.y);
      const newHi = horizontal ? Math.max(origin.x + c.x, origin.x + d.x) : Math.max(origin.y + c.y, origin.y + d.y);
      assert.equal(newLo, oldLo); assert.equal(newHi, oldHi); assert.equal(fixture.id, old.id); assert.equal(fixture.materialId, old.materialId); assert.equal(fixture.transparency, old.transparency);
    }
    assert.deepEqual(plan, original); assert.equal(connectWalls(result.plan).count, 0); f.floorplan = result.plan; assert.deepEqual(parseDocument(JSON.stringify(doc)), doc);
    original.walls[1].kind = 'fence'; assert.equal(connectWalls(original).count, 0);
  }
}
test('接続は明示実行だけ・同種の連続線を統合・逆向き建具位置を維持', explicitConnections);

/** 厚みを持つ旧データを読み込み、属性を破棄して同種の線を接続できる。@param なし @returns なし */
function legacyThickness(): void {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan;
  plan.walls = [{ id: 'a', kind: 'wall', start: point(4, 4, 4), end: point(12, 4, 4) }, { id: 'b', kind: 'wall', start: point(20, 4, 4), end: point(12, 4, 4) }];
  plan.fixtures = [makeFixture(plan.walls[1], 4, 'window', 1, 2)];
  const raw = JSON.parse(JSON.stringify(doc)); raw.facilities[0].floorplan.walls[0].thickness = .15; raw.facilities[0].floorplan.walls[1].thickness = .7;
  const restored = parseDocument(JSON.stringify(raw)); assert.deepEqual(restored, doc); assert.equal(JSON.stringify(restored).includes('thickness'), false);
  const merged = connectWalls(restored.facilities[0].floorplan!); assert.equal(merged.count, 2); assert.equal(merged.plan.walls.length, 1); assert.equal(merged.plan.fixtures[0].parentId, 'a');
}
test('旧データの厚みを破棄し再保存せず、旧厚みが異なっても同種なら接続', legacyThickness);
