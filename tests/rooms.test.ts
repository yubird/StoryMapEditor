import { placeRegisteredRoom } from '../src/features/floorplan/room-placement.ts';
import { addPlanEdge, changePlanDivision, deletePlanLine } from '../src/features/floorplan/document.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../src/features/map/document.ts';
import { createFloorplan, makeFixture } from '../src/features/floorplan/document.ts';
import { detectRoom, registerRoom, roomMatches, roomContents, validateRoomPlacement } from '../src/features/floorplan/rooms.ts';
import { mergeRoomWalls } from '../src/features/floorplan/room-merge.ts';
import { parseDocument } from '../src/features/persistence/files.ts';
import { key, point, position } from '../src/utils/grid.ts';
import type { Floorplan, PlanWall } from '../src/features/floorplan/model.ts';
/** サブガイド座標の壁を作る。@param id ID @param ax 始点X @param ay 始点Y @param bx 終点X @param by 終点Y @returns 壁 */
function wall(id: string, ax: number, ay: number, bx: number, by: number): PlanWall { return { id, kind: 'wall', start: point(ax, ay, 4), end: point(bx, by, 4) }; }
/** 2室が長い上下壁と中央壁を共有する間取りを作る。@param なし @returns 間取り */
function twoRooms(): Floorplan {
  const doc = createDocument(), f = addFacility(doc, 2, 2), plan = createFloorplan(doc, f, false);
  for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) plan.site.push(key(x, y));
  plan.entrances = [];
  plan.walls = [wall('top', 4, 4, 12, 4), wall('right', 12, 4, 12, 8), wall('bottom', 12, 8, 4, 8), wall('left', 4, 8, 4, 4), wall('shared', 8, 8, 8, 4)];
  plan.fixtures = [makeFixture(plan.walls[4], 4, 'door', 1, 2), makeFixture(plan.walls[0], 4, 'window', 1, 2)];
  plan.floors['5,5'] = 'tatami'; plan.floors['9,5'] = 'wood'; registerRoom(plan, { x: 5, y: 5 }, '左室'); registerRoom(plan, { x: 9, y: 5 }, '右室'); return plan;
}
/** 閉塞認識、共有壁コピー、逆向き親の建具、無変更と保存を確認する。@param なし @returns なし */
function sharedRoom(): void {
  const source = twoRooms(), before = structuredClone(source), room = detectRoom(source, { x: 5, y: 5 })!;
  assert.equal(room.cells.length, 16); assert.equal(room.portions.filter(shared).length, 1);
  /** 共有部分を選ぶ。@param p 区間 @returns 共有か */
  function shared(p: { shared: boolean }): boolean { return p.shared; }
  const delta = { x: 16, y: 8 }, { stationary, moving } = roomContents(source, room, delta, true);
  validateRoomPlacement(source, room, delta, stationary, moving, false);
  assert.equal(stationary.floors['5,5'], undefined); assert.equal(stationary.floors['9,5'], 'wood'); assert.equal(moving.floors['21,13'], 'tatami');
  assert.equal(detectRoom(stationary, { x: 9, y: 5 })!.cells.length, 16); assert.equal(detectRoom(stationary, { x: 5, y: 5 }), null);
  assert.equal(moving.walls.length, 4); assert.equal(stationary.fixtures.length, 1); assert.equal(moving.fixtures.length, 2);
  const copy = moving.fixtures.find(door)!; assert.notEqual(copy.id, source.fixtures[0].id);
  /** 戸を選ぶ。@param f 建具 @returns 戸か */
  function door(f: { kind: string }): boolean { return f.kind === 'door'; }
  const parent = moving.walls.find(matchesParent)!;
  /** コピー建具の親を選ぶ。@param w 壁 @returns 親か */
  function matchesParent(w: PlanWall): boolean { return w.id === copy.parentId; }
  const origin = position(parent.start, 4), offset = position(copy.start, 4); assert.deepEqual({ x: origin.x + offset.x, y: origin.y + offset.y }, { x: 24, y: 15 });
  assert.deepEqual(source, before);
  stationary.walls.push(...moving.walls); stationary.fixtures.push(...moving.fixtures); Object.assign(stationary.floors, moving.floors);
  const doc = createDocument(), facility = addFacility(doc, 2, 2); facility.floorplan = stationary; assert.deepEqual(parseDocument(JSON.stringify(doc)), JSON.parse(JSON.stringify(doc)));
  const noCopy = roomContents(source, room, delta, false); assert.equal(detectRoom(noCopy.stationary, { x: 9, y: 5 }), null); assert.equal(noCopy.moving.fixtures[0].id, source.fixtures[1].id);
}
/** 未閉塞と描画端で実際に閉塞した部屋を確認する。@param なし @returns なし */
function boundaries(): void {
  const plan = twoRooms(); plan.walls = [wall('a', 0, 0, 4, 0), wall('b', 4, 0, 4, 4), wall('c', 4, 4, 0, 4), wall('d', 0, 4, 0, 0)]; plan.fixtures = [];
  assert.equal(detectRoom(plan, { x: 0, y: 0 })!.cells.length, 16); plan.walls.pop(); assert.equal(detectRoom(plan, { x: 1, y: 1 }), null);
}
/** 移動先の重複壁を逆向きでも統合し、建具の絶対位置を保つ。@param なし @returns なし */
function destinationMerge(): void {
  const source = twoRooms(); source.walls.push(wall('destination', 24, 16, 24, 12));
  source.fixtures.push(makeFixture(source.walls[5], 4, 'window', 0, 1));
  const room = detectRoom(source, { x: 5, y: 5 })!, delta = { x: 16, y: 8 }, { stationary, moving } = roomContents(source, room, delta, true);
  /** マージを許可せず重複配置する。@param なし @returns なし */
  function reject(): void { validateRoomPlacement(source, room, delta, stationary, moving, false); }
  assert.throws(reject, /マージ/); validateRoomPlacement(source, room, delta, stationary, moving, true);
  stationary.walls.push(...moving.walls); stationary.fixtures.push(...moving.fixtures); const ids = new Set<string>(); for (const w of moving.walls) ids.add(w.id);
  const result = mergeRoomWalls(stationary, ids); assert.equal(result.walls.length, stationary.walls.length - 1);
  let children = 0; for (const f of result.fixtures) if (f.parentId === 'destination') children++; assert.equal(children, 2);
  const doc = createDocument(), f = addFacility(doc, 2, 2); f.floorplan = result; assert.deepEqual(parseDocument(JSON.stringify(doc)), JSON.parse(JSON.stringify(doc)));
  const conflict = structuredClone(stationary); conflict.fixtures.push(makeFixture(source.walls[5], 4, 'window', 1, 2));
  /** 建具が競合する統合を試す。@param なし @returns なし */
  function overlapping(): void { mergeRoomWalls(conflict, ids); }
  assert.throws(overlapping, /建具が重な/);
}
/** 敷地外・既存床・内部壁・境界建具の失敗で元データを保つ。@param なし @returns なし */
function rejected(): void {
  const source = twoRooms(), room = detectRoom(source, { x: 5, y: 5 })!, before = structuredClone(source);
  const delta = { x: 50, y: 0 }, contents = roomContents(source, room, delta, true);
  /** 敷地外へ移動する。@param なし @returns なし */
  function outside(): void { validateRoomPlacement(source, room, delta, contents.stationary, contents.moving, false); }
  assert.throws(outside, /敷地外/);
  const other = roomContents(source, room, { x: 4, y: 0 }, true);
  /** 床がある隣室へ移動する。@param なし @returns なし */
  function occupied(): void { validateRoomPlacement(source, room, { x: 4, y: 0 }, other.stationary, other.moving, true); }
  assert.throws(occupied, /床/); assert.deepEqual(source, before);
  source.fixtures.push(makeFixture(source.walls[0], 4, 'door', 3, 2));
  /** 部屋区間の切れ目をまたぐ建具を分割する。@param なし @returns なし */
  function straddled(): void { roomContents(source, room, { x: 16, y: 8 }, true); }
  assert.throws(straddled, /またぐ建具/);
}
test('閉塞部屋と共有壁コピー・床・逆向き建具・保存', sharedRoom);
test('開いた部屋と描画端の閉塞認識', boundaries);
test('設置先の壁のマージと建具の競合', destinationMerge);
test('部屋配置不可条件と無変更', rejected);

/** 凹形と穴のある閉塞範囲も床の有無に依存せず認識する。@param なし @returns なし */
function irregular(): void {
  const plan = twoRooms(); plan.fixtures = []; plan.floors = {}; plan.rooms = [];
  plan.walls = [wall('a', 4, 4, 12, 4), wall('b', 12, 4, 12, 8), wall('c', 12, 8, 8, 8), wall('d', 8, 8, 8, 12), wall('e', 8, 12, 4, 12), wall('f', 4, 12, 4, 4)];
  assert.equal(detectRoom(plan, { x: 5, y: 5 })!.cells.length, 48);
  plan.walls = [wall('a', 4, 4, 12, 4), wall('b', 12, 4, 12, 12), wall('c', 12, 12, 4, 12), wall('d', 4, 12, 4, 4), wall('e', 6, 6, 8, 6), wall('f', 8, 6, 8, 8), wall('g', 8, 8, 6, 8), wall('h', 6, 8, 6, 6)];
  plan.floors['6,6'] = 'wood'; registerRoom(plan, { x: 6, y: 6 }, '内部室');
  const room = detectRoom(plan, { x: 5, y: 5 })!; assert.equal(room.cells.length, 60); assert.equal(room.cells.includes('6,6'), false); assert.equal(room.portions.length, 8);
  const delta = { x: 16, y: 16 }, result = roomContents(plan, room, delta, true); validateRoomPlacement(plan, room, delta, result.stationary, result.moving, false);
  assert.equal(detectRoom(result.moving, { x: 21, y: 21 })!.cells.length, 60); assert.equal(detectRoom(result.stationary, { x: 6, y: 6 })!.cells.length, 4);
}
test('凹形と内部に穴を持つ部屋の認識・境界部分の移動', irregular);

/** 廊下・閉じた敷地・連続する側壁を残さず、2室間の区切りだけコピーする。@param なし @returns なし */
function partitionOnly(): void {
  const plan = twoRooms(); plan.walls = [wall('top', 8, 4, 12, 4), wall('right', 12, 4, 12, 12), wall('bottom', 12, 12, 8, 12), wall('left', 8, 12, 8, 4), wall('partition', 8, 8, 12, 8), wall('hall-left', 4, 4, 4, 12), wall('hall-top', 4, 4, 8, 4), wall('hall-bottom', 4, 12, 8, 12), wall('outer-top', 0, 0, 36, 0), wall('outer-right', 36, 0, 36, 36), wall('outer-bottom', 36, 36, 0, 36), wall('outer-left', 0, 36, 0, 0)];
  plan.floors = {};
  for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) plan.floors[key(x, y)] = x < 8 ? 'wood' : 'tatami';
  plan.fixtures = [makeFixture(plan.walls[3], 4, 'door', 1, 2), makeFixture(plan.walls[1], 4, 'window', 5, 2), makeFixture(plan.walls[4], 4, 'door', 1, 2)];
  plan.rooms = []; registerRoom(plan, { x: 9, y: 5 }, '上室'); registerRoom(plan, { x: 9, y: 9 }, '下室');
  const original = structuredClone(plan), room = detectRoom(plan, { x: 9, y: 9 })!; let shared = 0;
  for (const portion of room.portions) if (portion.shared) { shared++; assert.equal(portion.wallId, 'partition'); }
  assert.equal(shared, 1);
  for (const copy of [true, false]) {
    const delta = { x: 0, y: 12 }, { stationary, moving } = roomContents(plan, room, delta, copy);
    validateRoomPlacement(plan, room, delta, stationary, moving, false);
    assert.equal(moving.walls.length, 4); assert.equal(moving.fixtures.length, 3); assert.equal(Object.keys(moving.floors).length, 16);
    assert.equal(Object.keys(stationary.floors).length, 48); assert.equal(stationary.floors['9,9'], undefined); assert.equal(stationary.floors['9,5'], 'tatami'); assert.equal(stationary.floors['5,9'], 'wood');
    let retainedPartition = false;
    for (const w of stationary.walls) {
      if (w.id === 'partition') retainedPartition = true;
      const a = position(w.start, 4), b = position(w.end, 4);
      if (a.x === b.x && (a.x === 8 || a.x === 12)) assert.ok(Math.max(a.y, b.y) <= 8);
      assert.notEqual(w.id, 'bottom');
    }
    assert.equal(retainedPartition, copy); assert.equal(stationary.fixtures.length, copy ? 1 : 0);
    for (const f of moving.fixtures) {
      let parent: PlanWall | undefined; for (const w of moving.walls) if (w.id === f.parentId) parent = w;
      const origin = position(parent!.start, 4), at = position(f.start, 4); assert.ok(origin.y + at.y >= 20);
    }
    assert.equal(detectRoom(stationary, { x: 9, y: 5 })!.cells.length === 16, copy);
  }
  assert.deepEqual(plan, original);
  delete plan.floors['9,5']; for (let y = 4; y < 8; y++) for (let x = 8; x < 12; x++) delete plan.floors[key(x, y)];
  const blankNeighbor = detectRoom(plan, { x: 9, y: 9 })!; let stillShared = 0; for (const p of blankNeighbor.portions) if (p.shared) stillShared++; assert.equal(stillShared, 1);
}
test('区切り壁のみ共有扱い・廊下と閉じた敷地と連続側壁は移動', partitionOnly);

/** 登録は床なし・廊下でも可能で、閉塞の変更と名前更新を検証する。@param なし @returns なし */
function registration(): void {
  const plan = twoRooms(); plan.rooms = []; plan.floors = {};
  const left = registerRoom(plan, { x: 5, y: 5 }, '空室'); plan.floors['9,5'] = 'wood'; const right = registerRoom(plan, { x: 9, y: 5 }, '廊下室');
  assert.equal(plan.rooms.length, 2); assert.equal(registerRoom(plan, { x: 5, y: 5 }, '改名').id, left.id); assert.equal(plan.rooms.length, 2);
  let shared = 0; for (const p of detectRoom(plan, { x: 5, y: 5 })!.portions) if (p.shared) shared++; assert.equal(shared, 1);
  plan.walls.pop(); assert.equal(roomMatches(plan, left), false); assert.equal(roomMatches(plan, right), false);
  /** 境界の変更後に移動を試す。@param なし @returns なし */
  function stale(): void { placeRegisteredRoom(plan, left.id, { x: 16, y: 8 }, false, true, false); }
  assert.throws(stale, /再設定/); registerRoom(plan, { x: 5, y: 5 }, '一室'); assert.equal(plan.rooms.length, 1); assert.equal(plan.rooms[0].cells.length, 32);
  plan.walls.pop(); const snapshot = structuredClone(plan);
  /** 開いた範囲を登録する。@param なし @returns なし */
  function open(): void { registerRoom(plan, { x: 5, y: 5 }, '未閉塞'); }
  assert.throws(open, /閉塞/); assert.deepEqual(plan, snapshot);
}
/** 移動は隣室の登録解除、コピーは元の全要素保持と独立IDを検証する。@param なし @returns なし */
function registeredPlacement(): void {
  const source = twoRooms(); source.walkable = ['5,5', '9,5']; const original = structuredClone(source), id = source.rooms[0].id, delta = { x: 16, y: 8 };
  const retained = placeRegisteredRoom(source, id, delta, false, true, false); assert.equal(retained.plan.rooms.length, 2); assert.deepEqual(retained.released, []); assert.deepEqual(new Set(retained.plan.walkable), new Set(['9,5', '21,13']));
  const removed = placeRegisteredRoom(source, id, delta, false, false, false); assert.equal(removed.plan.rooms.length, 1); assert.deepEqual(removed.released, ['右室']); assert.equal(removed.plan.floors['9,5'], 'wood');
  const copied = placeRegisteredRoom(source, id, delta, true, false, false); assert.equal(copied.plan.rooms.length, 3); assert.deepEqual(copied.released, []);
  assert.deepEqual(new Set(copied.plan.walkable), new Set(['5,5', '9,5', '21,13'])); assert.equal(copied.plan.floors['5,5'], 'tatami'); assert.equal(copied.plan.floors['21,13'], 'tatami');
  assert.deepEqual(copied.plan.walls.slice(0, source.walls.length), source.walls); assert.deepEqual(copied.plan.fixtures.slice(0, source.fixtures.length), source.fixtures); assert.deepEqual(copied.plan.rooms.slice(0, 2), source.rooms);
  assert.notEqual(copied.plan.rooms[2].id, id); for (const room of copied.plan.rooms) assert.equal(roomMatches(copied.plan, room), true);
  assert.deepEqual(source, original);
  const doc = createDocument(), f = addFacility(doc, 2, 2); f.floorplan = copied.plan; assert.deepEqual(parseDocument(JSON.stringify(doc)), JSON.parse(JSON.stringify(doc)));
}
/** 部屋範囲の保存検証・ID・重複・分割・行列変換を確認する。@param なし @returns なし */
function roomPersistence(): void {
  const plan = twoRooms(); plan.floors = {}; plan.fixtures = []; const original = structuredClone(plan), coarse = changePlanDivision(plan, 2), fine = changePlanDivision(coarse, 4); for (let i = 0; i < plan.rooms.length; i++) { assert.deepEqual(new Set(fine.rooms[i].cells), new Set(plan.rooms[i].cells)); assert.equal(roomMatches(coarse, coarse.rooms[i]), true); }
  addPlanEdge(plan, 'left', 1); addPlanEdge(plan, 'top', 1); for (const room of plan.rooms) assert.equal(roomMatches(plan, room), true);
  deletePlanLine(plan, 'x', 0); deletePlanLine(plan, 'y', 0); assert.deepEqual(plan, original);
  const doc = createDocument(), f = addFacility(doc, 2, 2); f.floorplan = plan;
  const raw = JSON.parse(JSON.stringify(doc)); delete raw.facilities[0].floorplan.rooms; assert.throws(missingRooms);
  /** 部屋配列のない間取りを読む。@param なし @returns なし */
  function missingRooms(): void { parseDocument(JSON.stringify(raw)); }
  const bad = structuredClone(doc); bad.facilities[0].floorplan!.rooms[1].cells.push('5,5');
  /** 重複部屋を読む。@param なし @returns なし */
  function overlap(): void { parseDocument(JSON.stringify(bad)); }
  assert.throws(overlap, /部屋範囲が重複/);
}
test('部屋の明示登録は床材・床の有無によらず、境界変更時は再設定', registration);
test('登録部屋の移動・共有壁による隣室解除・部屋全体コピー', registeredPlacement);
test('部屋登録の保存検証・重複拒否・分割と行列追従', roomPersistence);

/** 部屋ごとのコピーでも設置先壁を統合し、元データを保持する。@param なし @returns なし */
function registeredCopyMerge(): void {
  const plan = twoRooms(); plan.walls.push(wall('target', 24, 16, 24, 12)); plan.fixtures.push(makeFixture(plan.walls[5], 4, 'window', 0, 1)); const snapshot = structuredClone(plan);
  /** マージしないコピーを試す。@param なし @returns なし */
  function noMerge(): void { placeRegisteredRoom(plan, plan.rooms[0].id, { x: 16, y: 8 }, true, false, false); }
  assert.throws(noMerge, /マージ/);
  const result = placeRegisteredRoom(plan, plan.rooms[0].id, { x: 16, y: 8 }, true, false, true); assert.equal(result.plan.rooms.length, 3); assert.equal(result.plan.walls.length, 9); assert.deepEqual(result.released, []); assert.deepEqual(plan, snapshot);
  const doc = createDocument(), f = addFacility(doc, 2, 2); f.floorplan = result.plan; assert.deepEqual(parseDocument(JSON.stringify(doc)), JSON.parse(JSON.stringify(doc)));
}
test('部屋全体コピーの設置先マージ・元データ維持・保存', registeredCopyMerge);
