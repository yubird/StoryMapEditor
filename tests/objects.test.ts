import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../src/features/map/document.ts';
import { createFloorplan, changePlanDivision, addPlanEdge, deletePlanLine } from '../src/features/floorplan/document.ts';
import { emptyFloor } from '../src/features/floorplan/floors.ts';
import { canPlaceConnection, validateLevels } from '../src/features/floorplan/levels.ts';
import { canWalkBetween } from '../src/features/floorplan/walkability.ts';
import { makeObject, objectPlacementError, objectCells, normalizeObject } from '../src/features/placed-assets/objects.ts';
import { fitObjectName } from '../src/features/placed-assets/object-render.ts';
import { parseDocument } from '../src/features/persistence/files.ts';
import { History } from '../src/features/history/history.ts';
import { key, point, rectangle } from '../src/utils/grid.ts';

/** 設置物の検証用に床と屋外のある間取りを作る。@param なし @returns 文書と間取り */
function setup() { const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false, 2); facility.floorplan = plan; plan.entrances = []; plan.site = rectangle({ x: 2, y: 2 }, { x: 19, y: 19 }); for (const at of plan.site) if (Number(at.split(',')[0]) < 10) plan.floors[at] = 'wood'; return { doc, plan }; }
/** 家具は全階の通常床のみ、景観は地上の敷地内屋外で水域不可。@param なし @returns なし */
function placement(): void {
  const { plan } = setup(), furniture = makeObject('furniture', 2, 2, 2), landscape = makeObject('landscape', 6, 2, 2);
  assert.equal(objectPlacementError(plan, furniture), null); assert.equal(objectPlacementError(plan, landscape), null);
  plan.paint['12,4'] = 'water'; assert.match(objectPlacementError(plan, landscape)!, /水域/); plan.paint['12,4'] = 'gravel'; assert.equal(objectPlacementError(plan, landscape), null);
  assert.match(objectPlacementError(plan, makeObject('furniture', 6, 2, 2))!, /床材/); assert.match(objectPlacementError(plan, makeObject('landscape', 2, 2, 2))!, /屋外/);
  assert.match(objectPlacementError(plan, makeObject('landscape', 0, 0, 2))!, /敷地/);
  for (const level of [0, 2, 5]) { const floor = emptyFloor(plan, level); floor.site = [...plan.site]; assert.match(objectPlacementError(floor, furniture)!, /床材/); for (const at of objectCells(furniture, 2)) floor.floors[at] = 'wood'; assert.equal(objectPlacementError(floor, furniture), null); assert.match(objectPlacementError(floor, landscape)!, /屋外/); floor.floors['4,4'] = 'hole'; assert.match(objectPlacementError(floor, furniture)!, /床材/); }
  plan.objects.push(furniture); assert.match(objectPlacementError(plan, { ...furniture, id: 'another' })!, /重なる/); delete plan.floors['4,4']; assert.throws(/** 下地破壊を検証する。@param なし @returns なし */ () => validateLevels(plan), /床材/);
}
test('家具は全階の床材、景観は敷地内の屋外で水域不可、下地破壊と重複拒否', placement);
/** 保存往復・必須項目・不正値と旧形式の拒否を確認する。@param なし @returns なし */
function persistence(): void {
  const { doc, plan } = setup(), item = makeObject('furniture', 2, 2, 2); item.cells.push('-1,0'); plan.floors['3,4'] = 'wood'; normalizeObject(item, 2); item.writing = 'vertical'; item.name = '卓'; plan.objects.push(item); doc.objectNames.furniture.push('卓'); doc.objectColors = [];
  assert.deepEqual(parseDocument(JSON.stringify(doc)), doc);
  /** 破損データを読み込む。@param change 破損変更 @returns なし */
  function rejects(change: (raw: any) => void): void { const raw = structuredClone(doc); change(raw); assert.throws(/** 破損文書を読む。@param なし @returns 読込結果 */ () => parseDocument(JSON.stringify(raw))); }
  rejects(/** 旧形式を設定する。@param raw 文書 @returns なし */ (raw) => { raw.version = 2; });
  rejects(/** 設置物配列を欠落させる。@param raw 文書 @returns なし */ (raw) => { delete raw.facilities[0].floorplan.objects; });
  rejects(/** 文字方向を不正にする。@param raw 文書 @returns なし */ (raw) => { raw.facilities[0].floorplan.objects[0].writing = 'diagonal'; });
  rejects(/** 色を不正にする。@param raw 文書 @returns なし */ (raw) => { raw.palettes.floorplan[0].color = 'red'; });
  rejects(/** 名称履歴を欠落させる。@param raw 文書 @returns なし */ (raw) => { delete raw.objectNames; });
}
test('家具・景観の保存形式4、名称色履歴、ブラシ形状、必須項目検証', persistence);
/** 分割・行列操作で寸法とラベル・負相対セルを維持する。@param なし @returns なし */
function transforms(): void {
  const { plan } = setup(), item = makeObject('furniture', 2, 2, 2); plan.objects.push(item);
  const fine = changePlanDivision(plan, 4); assert.equal(fine.objects[0].cells.length, 16); assert.deepEqual(changePlanDivision(fine, 2), plan);
  addPlanEdge(fine, 'left', 1); addPlanEdge(fine, 'top', 1); deletePlanLine(fine, 'x', 0); deletePlanLine(fine, 'y', 0); assert.deepEqual(changePlanDivision(fine, 2), plan);
  assert.throws(/** 占有列を削除する。@param なし @returns なし */ () => deletePlanLine(plan, 'x', 2));
  fine.objects[0].cells.pop(); assert.throws(/** 不適合な形状を粗くする。@param なし @returns なし */ () => changePlanDivision(fine, 2), /再配置不可/);
}
test('設置物の実寸・名称位置を分割と行列で保持し、不適合な分割を拒否', transforms);
/** 障害物を避ける探索で迂回と遮断を確認する。@param なし @returns なし */
function obstacles(): void {
  const { plan } = setup(); plan.walkable = rectangle({ x: 4, y: 4 }, { x: 8, y: 8 }); const item = makeObject('furniture', 3, 3, 2); plan.objects.push(item);
  assert.equal(canWalkBetween(plan, { x: 5, y: 6 }, { x: 6, y: 6 }), false);
  /** 通行域を幅優先で探索する。@param なし @returns 目的地へ届くか */
  function reachable(): boolean { const queue = [{ x: 4, y: 6 }], seen = new Set(['4,6']); for (let i = 0; i < queue.length; i++) { const at = queue[i]; if (at.x === 8 && at.y === 6) return true; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const next = { x: at.x + dx, y: at.y + dy }, value = key(next.x, next.y); if (!seen.has(value) && canWalkBetween(plan, at, next)) { seen.add(value); queue.push(next); } } } return false; }
  assert.equal(reachable(), true); item.origin = point(6, 4, 2); item.cells = rectangle({ x: 0, y: 0 }, { x: 0, y: 4 }); assert.equal(reachable(), false);
  const connection = { id: 'ladder', kind: 'ladder' as const, stairKind: 'standard' as const, direction: 'bottom' as const, target: 2, sourceLevel: 1, width: 1 as const, origin: { x: 3, y: 2 }, previousFloors: {} }; assert.equal(canPlaceConnection(plan, connection), false);
}
test('設置物の占有セルは通行を遮断し、迂回可能なら到達、接続配置も衝突拒否', obstacles);
/** 設置物と入力履歴をUndo／Redoで一括復元する。@param なし @returns なし */
function history(): void { const { doc, plan } = setup(), before = structuredClone(doc), history = new History(); plan.objects.push(makeObject('landscape', 6, 2, 2)); doc.objectNames.landscape.push('植木'); doc.objectColors.push('#86ab70'); const after = structuredClone(doc); history.record(before, after); const undo = history.undo(doc); assert.deepEqual(undo, before); assert.deepEqual(history.redo(undo), after); }
test('設置物・名称履歴・色履歴をUndo／Redoでまとめて復元', history);
/** 縦横の省略はUnicode文字境界を維持する。@param なし @returns なし */
function ellipsis(): void { const ctx = { measureText: measure } as unknown as CanvasRenderingContext2D; assert.equal(fitObjectName('長い家具名称', 35, ctx, false, 10), '長い…'); assert.equal(fitObjectName('家具名称', 30, ctx, true, 10), '家具…'); assert.equal(fitObjectName('家具', 20, ctx, true, 10), '家具'); assert.equal(fitObjectName('家具', 5, ctx, true, 10), ''); }
/** テスト用の文字幅を返す。@param value 文字列 @returns 幅 */
function measure(value: string): TextMetrics { return { width: Array.from(value).length * 10 } as TextMetrics; }
test('横書き・縦書きで収まらない名称を省略', ellipsis);

/** 部屋の家具を移動・コピーして元形状と名称位置を維持する。@param なし @returns 完了 */
async function roomObjects(): Promise<void> {
  const { registerRoom } = await import('../src/features/floorplan/rooms.ts'), { placeRegisteredRoom } = await import('../src/features/floorplan/room-placement.ts');
  const { plan } = setup(); for (const at of plan.site) delete plan.floors[at]; plan.walls = [];
  for (const [start, end] of [[[2, 2], [8, 2]], [[8, 2], [8, 8]], [[8, 8], [2, 8]], [[2, 8], [2, 2]]] as [number[], number[]][]) plan.walls.push({ id: crypto.randomUUID(), kind: 'wall', start: point(start[0], start[1], 2), end: point(end[0], end[1], 2) });
  for (const at of rectangle({ x: 2, y: 2 }, { x: 7, y: 7 })) plan.floors[at] = 'wood'; const room = registerRoom(plan, { x: 4, y: 4 }, '室'), item = makeObject('furniture', 2, 2, 2); plan.objects.push(item);
  const moved = placeRegisteredRoom(plan, room.id, { x: 8, y: 0 }, false, true, false).plan; assert.equal(moved.objects.length, 1); assert.equal(moved.objects[0].origin.X, 6); assert.equal(moved.objects[0].label.X, item.label.X); assert.equal(plan.objects[0].origin.X, 2);
  const copied = placeRegisteredRoom(plan, room.id, { x: 8, y: 0 }, true, true, false).plan; assert.equal(copied.objects.length, 2); assert.notEqual(copied.objects[0].id, copied.objects[1].id);
}
test('部屋を移動・コピーすると家具も一緒に移動・複製する', roomObjects);

/** 旧フラグの値と有無を無視し、施設・間取り駅・設置物の次回保存から除去する。@param なし @returns なし */
function ignoreLegacyBrushFlag(): void {
  const { doc, plan } = setup(); plan.objects.push(makeObject('furniture',2,2,2));
  const station = structuredClone(doc.facilities[0]); delete station.floorplan; station.id = 'legacy-station'; station.kind = 'station'; station.entrances = []; station.origin = point(24,24,2); station.label = point(25,25,2); plan.cols = 20; plan.rows = 20; plan.stations = [station]; plan.tracks['24,24'] = { kind: 'single' };
  const raw = JSON.parse(JSON.stringify(doc));
  raw.facilities[0].brushed = true;
  raw.facilities[0].floorplan.objects[0].brushed = false;
  raw.facilities[0].floorplan.stations[0].brushed = 'legacy-ignored';
  const loaded = parseDocument(JSON.stringify(raw));
  assert.equal(JSON.stringify(loaded).includes('"brushed"'),false);
  assert.deepEqual(parseDocument(JSON.stringify(loaded)),loaded);
}
test('旧brushedフラグを無視し次回保存から省く', ignoreLegacyBrushFlag);
