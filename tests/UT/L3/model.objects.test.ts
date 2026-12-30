/**
 * @file 家具と景観の配置条件と、編集後も保持する形状や名称の情報を確認する。
 * @see [家具・景観・駅と光源](../../../docs/specs/L5/editor.placed-objects.md)
 * @see [部屋群の配置判定](../../../docs/specs/L3/model.move-room.md)
 */
import { registerRoom } from '../../../src/features/floorplan/rooms.ts';
import { placeRoomGroup } from '../../../src/features/floorplan/room-group.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan, addPlanEdge, deletePlanLine } from '../../../src/features/floorplan/document.ts';
import { emptyFloor } from '../../../src/features/floorplan/floors.ts';
import { canPlaceConnection, validateLevels } from '../../../src/features/floorplan/levels.ts';
import { makeObject, objectPlacementError, objectCells, normalizeObject } from '../../../src/features/placed-assets/objects.ts';
import { fitObjectName, objectDisplayName, fitCenteredObjectName } from '../../../src/features/placed-assets/object-name.ts';
import { parseMapModel } from '../../../src/features/persistence/map-reader.ts';
import { History } from '../../../src/features/history/history.ts';
import { point, position, rectangle } from '../../../src/utils/grid.ts';

/** 設置物の検証用に床と屋外のある間取りを作る。@param なし @returns 文書と間取り */
function setup() { const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan; plan.entrances = []; plan.site = rectangle({ x: 4, y: 4 }, { x: 39, y: 39 }); for (const at of plan.site) if (Number(at.split(',')[0]) < 20) plan.floors[at] = 'wood'; return { doc, plan }; }
/** 家具は全階の通常床のみ、景観は地上の敷地内屋外で水域不可。@param なし @returns なし */
function placement(): void {
  const { plan } = setup(), furniture = makeObject('furniture', 2, 2, 4), landscape = makeObject('landscape', 6, 2, 4);
  assert.equal(objectPlacementError(plan, furniture), null); assert.equal(objectPlacementError(plan, landscape), null);
  plan.paint['24,8'] = 'water'; assert.match(objectPlacementError(plan, landscape)!, /水域/); plan.paint['24,8'] = 'gravel'; assert.equal(objectPlacementError(plan, landscape), null);
  assert.match(objectPlacementError(plan, makeObject('furniture', 6, 2, 4))!, /床材/); assert.match(objectPlacementError(plan, makeObject('landscape', 2, 2, 4))!, /屋外/);
  assert.match(objectPlacementError(plan, makeObject('landscape', 0, 0, 4))!, /敷地/);
  for (const level of [0, 2, 5]) { const floor = emptyFloor(plan, level); floor.site = [...plan.site]; assert.match(objectPlacementError(floor, furniture)!, /床材/); for (const at of objectCells(furniture, 4)) floor.floors[at] = 'wood'; assert.equal(objectPlacementError(floor, furniture), null); assert.match(objectPlacementError(floor, landscape)!, /屋外/); floor.floors['8,8'] = 'hole'; assert.match(objectPlacementError(floor, furniture)!, /床材/); }
  plan.objects.push(furniture); assert.match(objectPlacementError(plan, { ...furniture, id: 'another' })!, /重なる/); delete plan.floors['8,8']; assert.throws(/** 下地破壊を検証する。@param なし @returns なし */ () => validateLevels(plan), /床材/);
}
test('家具は全階の床材、景観は敷地内の屋外で水域不可、下地破壊と重複拒否', placement);
/** 保存往復・必須項目・不正値と旧形式の拒否を確認する。@param なし @returns なし */
function persistence(): void {
  const { doc, plan } = setup(), item = makeObject('furniture', 2, 2, 4); item.cells.push('-1,0'); plan.floors['7,8'] = 'wood'; normalizeObject(item, 4); item.writing = 'vertical'; item.name = '卓'; plan.objects.push(item); doc.objectNames.furniture.push('卓'); doc.objectColors = [];
  assert.deepEqual(parseMapModel(JSON.stringify(doc)), doc);
  /** 破損データを読み込む。@param change 破損変更 @returns なし */
  function rejects(change: (raw: any) => void): void { const raw = structuredClone(doc); change(raw); assert.throws(/** 破損文書を読む。@param なし @returns 読込結果 */ () => parseMapModel(JSON.stringify(raw))); }
  rejects(/** 旧形式を設定する。@param raw 文書 @returns なし */ (raw) => { raw.version = 2; });
  rejects(/** 設置物配列を欠落させる。@param raw 文書 @returns なし */ (raw) => { delete raw.facilities[0].floorplan.objects; });
  rejects(/** 文字方向を不正にする。@param raw 文書 @returns なし */ (raw) => { raw.facilities[0].floorplan.objects[0].writing = 'diagonal'; });
  rejects(/** 色を不正にする。@param raw 文書 @returns なし */ (raw) => { raw.palettes.floorplan[0].color = 'red'; });
  rejects(/** 名称履歴を欠落させる。@param raw 文書 @returns なし */ (raw) => { delete raw.objectNames; });
}
test('家具・景観の現行モデル往復、名称色履歴、ブラシ形状、必須項目検証', persistence);
/** 行列操作で寸法とラベル・負相対セルを維持する。@param なし @returns なし */
function transforms(): void {
  const { plan } = setup(), item = makeObject('furniture', 2, 2, 4); plan.objects.push(item);
  const fine = structuredClone(plan); assert.equal(fine.objects[0].cells.length, 16);
  addPlanEdge(fine, 'left', 1); addPlanEdge(fine, 'top', 1); deletePlanLine(fine, 'x', 0); deletePlanLine(fine, 'y', 0); assert.deepEqual(fine, plan);
  assert.throws(/** 占有列を削除する。@param なし @returns なし */ () => deletePlanLine(plan, 'x', 2));
}
test('設置物の実寸・名称位置を行列で保持し、占有列の削除を拒否', transforms);
/** 家具の占有セルと階層接続の衝突を確認する。@param なし @returns なし */
function obstacles(): void {
  const { plan } = setup(); const item = makeObject('furniture', 3, 3, 4); item.origin = point(6, 6, 4); item.cells = rectangle({ x: 0, y: 0 }, { x: 1, y: 1 }); plan.objects.push(item);
  item.origin = point(6, 4, 4); item.cells = rectangle({ x: 0, y: 0 }, { x: 0, y: 4 });
  const connection = { id: 'ladder', kind: 'ladder' as const, stairKind: 'standard' as const, direction: 'bottom' as const, target: 2, sourceLevel: 1, width: 1 as const, origin: { x: 1.5, y: 1 }, previousFloors: {} }; assert.equal(canPlaceConnection(plan, connection), false);
}
test('設置物の占有セルへの接続配置を拒否する', obstacles);
/** 設置物と入力履歴をUndo／Redoで一括復元する。@param なし @returns なし */
function history(): void { const { doc, plan } = setup(), before = structuredClone(doc), history = new History(); plan.objects.push(makeObject('landscape', 6, 2, 4)); doc.objectNames.landscape.push('植木'); doc.objectColors.push('#86ab70'); const after = structuredClone(doc); history.record(before, after); const undo = history.undo(doc); assert.deepEqual(undo, before); assert.deepEqual(history.redo(undo), after); }
test('設置物・名称履歴・色履歴をUndo／Redoでまとめて復元', history);
/** 縦横の省略はUnicode文字境界を維持する。@param なし @returns なし */
function ellipsis(): void { const ctx = { measureText: measure } as unknown as CanvasRenderingContext2D; assert.equal(fitObjectName('長い家具名称', 35, ctx, false, 10), '長い…'); assert.equal(fitObjectName('家具名称', 30, ctx, true, 10), '家具…'); assert.equal(fitObjectName('家具', 20, ctx, true, 10), '家具'); assert.equal(fitObjectName('家具', 5, ctx, true, 10), ''); }
/** テスト用の文字幅を返す。@param value 文字列 @returns 幅 */
function measure(value: string): TextMetrics { return { width: Array.from(value).length * 10 } as TextMetrics; }
test('横書き・縦書きで収まらない名称を省略', ellipsis);

/** 穴を含む形状で、名称中心から両側に収まる文字だけを表示する。@param なし @returns なし */
function irregularNames(): void {
  const ctx = { measureText: measure } as unknown as CanvasRenderingContext2D;
  for (const kind of ['furniture', 'landscape'] as const) {
    const item = makeObject(kind, 1, 1, 4);
    item.name = 'あいうえお';
    item.cells = rectangle({ x: 0, y: 0 }, { x: 6, y: 6 }).filter(
      /** 名称右側の一部を穴にする。@param at セル @returns 残すか */
      at => at !== '4,3');
    assert.equal(objectDisplayName(ctx, item, { x: 2.4, y: 3 }, 10, 10), 'あい…');
    assert.equal(objectDisplayName(ctx, item, { x: 4.5, y: 3.5 }, 10, 10), '');
    item.writing = 'vertical';
    assert.equal(objectDisplayName(ctx, item, { x: 2.4, y: 3 }, 10, 10), item.name);
    assert.equal(objectDisplayName(ctx, item, { x: 4, y: 1.5 }, 10, 10), 'あ…');
  }
}
test('家具・景観の名称は小数中心と書字方向に応じて穴の手前で省略する', irregularNames);

/** 段付き家具の中央で消えていた一文字を収まる位置へ戻す。@param なし @returns なし */
function steppedName(): void {
  const ctx = { measureText: measure, save: noop, restore: noop } as unknown as CanvasRenderingContext2D;
  /** 計測用コンテキストの状態操作。@param なし @returns なし */
  function noop(): void {}
  for (const writing of ['horizontal', 'vertical'] as const) {
    const item = makeObject('furniture', 0, 0, 4);
    item.name = '机'; item.fontSize = 10; item.writing = writing;
    item.cells = ['1,0','0,1','1,1','0,2','1,2','0,3','1,3','2,3','0,4','1,4','2,4'];
    item.label = point(1.5, 2.5, 4);
    assert.equal(objectDisplayName(ctx, item, { x: 1.5, y: 2.5 }, 8, 10), '');
    fitCenteredObjectName(ctx, item, 4);
    assert.equal(objectDisplayName(ctx, item, position(item.label, 4), 8, 10), '机');
  }
}
test('段付き家具の中央復帰で横書き・縦書きの名称を表示する', steppedName);

/** 部屋の家具を移動・コピーして元形状と名称位置を維持する。@param なし @returns なし */
function roomObjects(): void {
  const { plan } = setup(); for (const at of plan.site) delete plan.floors[at]; plan.walls = [];
  for (const [start, end] of [[[2, 2], [8, 2]], [[8, 2], [8, 8]], [[8, 8], [2, 8]], [[2, 8], [2, 2]]] as [number[], number[]][]) plan.walls.push({ id: crypto.randomUUID(), kind: 'wall', start: point(start[0] * 2, start[1] * 2, 4), end: point(end[0] * 2, end[1] * 2, 4) });
  for (const at of rectangle({ x: 4, y: 4 }, { x: 15, y: 15 })) plan.floors[at] = 'wood'; const room = registerRoom(plan, { x: 8, y: 8 }, '室'), item = makeObject('furniture', 2, 2, 4); plan.objects.push(item);
  const moved = placeRoomGroup(plan, [room.id], { x: 16, y: 0 }, null, false, true, false).plan; assert.equal(moved.objects.length, 1); assert.equal(moved.objects[0].origin.X, 6); assert.equal(moved.objects[0].label.X, item.label.X); assert.equal(plan.objects[0].origin.X, 2);
  const copied = placeRoomGroup(plan, [room.id], { x: 16, y: 0 }, null, true, true, false).plan; assert.equal(copied.objects.length, 2); assert.notEqual(copied.objects[0].id, copied.objects[1].id);
}
test('部屋を移動・コピーすると家具も一緒に移動・複製する', roomObjects);

/** 旧フラグの値と有無を無視し、施設・間取り駅・設置物の次回保存から除去する。@param なし @returns なし */
function ignoreLegacyBrushFlag(): void {
  const { doc, plan } = setup(); plan.objects.push(makeObject('furniture',2,2,4));
  const station = structuredClone(doc.facilities[0]); delete station.floorplan; station.id = 'legacy-station'; station.kind = 'station'; station.entrances = []; station.origin = point(24,24,4); station.label = point(25,25,4); plan.cols = 20; plan.rows = 20; plan.stations = [station]; plan.tracks['24,24'] = { kind: 'single' };
  const raw = JSON.parse(JSON.stringify(doc));
  raw.facilities[0].brushed = true;
  raw.facilities[0].floorplan.objects[0].brushed = false;
  raw.facilities[0].floorplan.stations[0].brushed = 'legacy-ignored';
  const loaded = parseMapModel(JSON.stringify(raw));
  assert.equal(JSON.stringify(loaded).includes('"brushed"'),false);
  assert.deepEqual(parseMapModel(JSON.stringify(loaded)),loaded);
}
test('旧brushedフラグを無視し次回保存から省く', ignoreLegacyBrushFlag);
