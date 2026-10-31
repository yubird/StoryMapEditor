import { adjacentFloor } from '../src/features/floorplan/level-reference.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../src/features/map/document.ts';
import { createFloorplan, changePlanDivision, addPlanEdge, deletePlanLine } from '../src/features/floorplan/document.ts';
import { canPlaceConnection, moveConnection, connectionCells, initialExcavation, installConnection, removeConnection, validateLevels } from '../src/features/floorplan/levels.ts';
import { parseFloorplan } from '../src/features/floorplan/persistence.ts';
import { History } from '../src/features/history/history.ts';
import { key, point } from '../src/utils/grid.ts';
import type { Division, Edge } from '../src/models/map.ts';
import type { Floorplan, LevelConnection } from '../src/features/floorplan/model.ts';

/** 敷地だけを持つ試験用1階を作る。@param division 分割数 @returns 1階 */
function plan(division: Division = 4): Floorplan {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), result = createFloorplan(doc, facility, false, division); result.entrances = [];
  for (let y = division; y < 12 * division; y++) for (let x = division; x < 12 * division; x++) result.site.push(key(x, y));
  return result;
}
/** 配置候補を作る。@param kind 種類 @param direction 取り付け側 @param stairKind 階段種別 @returns 候補 */
function candidate(kind: LevelConnection['kind'] = 'stairs', direction: Edge = 'top', stairKind: LevelConnection['stairKind'] = 'standard'): LevelConnection {
  return { id: crypto.randomUUID(), kind, direction, stairKind, target: 0, sourceLevel: 1, width: 1, origin: { x: 6, y: 6 }, previousFloors: {} };
}
/** 全方向・種別・刻みで穴寸法とセル別床復元・出口の反対方向を確認する。@param なし @returns なし */
function geometryAndRestoration(): void {
  for (const n of [1, 2, 4] as Division[]) for (const direction of ['top', 'bottom', 'left', 'right'] as Edge[]) for (const kind of ['ladder', 'stairs'] as const) for (const stairKind of ['standard', 'steep'] as const) {
    const root = plan(n), c = candidate(kind, direction, stairKind), cells = connectionCells(c, n);
    for (let i = 0; i < cells.length; i++) if (i % 3 !== 2) root.floors[cells[i]] = i % 3 ? 'tatami' : 'wood';
    const original = structuredClone(root.floors); assert.equal(canPlaceConnection(root, c), true); installConnection(root, c);
    assert.equal(cells.length, n * n * (kind === 'ladder' ? 1 : stairKind === 'standard' ? 3 : 2));
    for (const at of cells) assert.equal(root.floors[at], 'hole');
    assert.deepEqual(root.basement!.site, initialExcavation(c, n)); assert.equal(root.basement!.site.length, n * n * (kind === 'ladder' ? 1 : stairKind === 'standard' ? 4 : 3)); validateLevels(root);
    assert.deepEqual(parseFloorplan(JSON.parse(JSON.stringify(root))), root);
    const basement = structuredClone(root.basement); removeConnection(root, c.id); assert.deepEqual(root.floors, original); assert.deepEqual(root.basement, basement); validateLevels(root);
  }
}
/** 敷地だけ・壁内部・出口範囲外・重複の配置は無変更で失敗する。@param なし @returns なし */
function placementRejection(): void {
  const root = plan(), c = candidate(); assert.equal(canPlaceConnection(root, c), false);
  root.floors['24,24'] = 'wood';
  root.walls.push({ id: 'cross', kind: 'wall', start: point(24, 24, 4), end: point(28, 24, 4) }); assert.equal(canPlaceConnection(root, c), false);
  root.walls = [{ id: 'mount', kind: 'wall', start: point(24, 16, 4), end: point(28, 16, 4) }]; assert.equal(canPlaceConnection(root, c), true);
  root.walkable = ['24,24']; assert.equal(canPlaceConnection(root, c), true); root.walkable = [];
  root.paint['24,24'] = 'earth'; assert.equal(canPlaceConnection(root, c), false); root.paint = {};
  const edge = candidate('stairs', 'bottom'); edge.origin = { x: 6, y: 11 }; root.floors['24,44'] = 'wood'; assert.equal(canPlaceConnection(root, edge), false);
  installConnection(root, c); const before = structuredClone(root); assert.equal(canPlaceConnection(root, c), false);
  assert.throws(duplicate, /設置できません/); assert.deepEqual(root, before);
  /** 同じ接続を再設置する。@param なし @returns なし */
  function duplicate(): void { installConnection(root, c); }
}
/** 変換後にも地下・出口・退避床が一致し、混在を勝手に丸めない。@param なし @returns なし */
function transforms(): void {
  const root = plan(1), c = candidate(); root.floors['6,6'] = 'wood'; root.floors['6,5'] = 'stone'; installConnection(root, c);
  const fine = changePlanDivision(root, 4); assert.deepEqual(changePlanDivision(fine, 1), root);
  addPlanEdge(fine, 'left', 2); addPlanEdge(fine, 'top', 1); assert.deepEqual(fine.connections![0].origin, { x: 8, y: 7 }); assert.equal(fine.basement!.cols, fine.cols); validateLevels(fine);
  deletePlanLine(fine, 'x', 0); deletePlanLine(fine, 'x', 0); deletePlanLine(fine, 'y', 0); assert.deepEqual(changePlanDivision(fine, 1), root);
  removeConnection(fine, c.id); assert.equal(fine.floors['24,24'], 'wood'); assert.equal(fine.floors['24,20'], 'stone'); assert.equal(fine.floors['24,16'], undefined);
  const mixed = changePlanDivision(root, 4); mixed.connections![0].previousFloors['24,24'] = 'tatami'; assert.throws(coarse, /再配置不可/);
  /** 混在する退避床の刻みを粗くする。@param なし @returns なし */
  function coarse(): void { changePlanDivision(mixed, 1); }
}
/** 地下の保存検証で敷地外・禁止要素・孤立穴・出口消去・不正退避を拒否する。@param なし @returns なし */
function persistenceConstraints(): void {
  const root = plan(), c = candidate('ladder'); root.floors['24,24'] = 'wood'; installConnection(root, c);
  for (const issue of ['site', 'exit', 'window', 'terrain', 'hole', 'backup', 'nested', 'orphan']) {
    const invalid = structuredClone(root);
    if (issue === 'site') invalid.site = [];
    if (issue === 'exit') invalid.basement!.site = [];
    if (issue === 'window') invalid.basement!.walls = [{ id: 'fence', kind: 'fence', start: point(24, 24, 4), end: point(28, 24, 4) }];
    if (issue === 'terrain') invalid.basement!.paint['24,24'] = 'water';
    if (issue === 'hole') invalid.floors['4,4'] = 'hole';
    if (issue === 'backup') invalid.connections![0].previousFloors['4,4'] = 'wood';
    if (issue === 'orphan') { invalid.connections = []; invalid.floors = {}; }
    if (issue === 'nested') invalid.basement!.basement = structuredClone(root.basement!);
    if(issue==='orphan'){const restored=parseFloorplan(JSON.parse(JSON.stringify(invalid)));assert.deepEqual(restored.basement,invalid.basement);assert.deepEqual(restored.connections,[]);continue;}
    assert.throws(parse);
    /** 不整合な文書を読む。@param なし @returns なし */
    function parse(): void { parseFloorplan(JSON.parse(JSON.stringify(invalid))); }
  }
}
/** 複数接続で地下を共有し、一つの撤去は残りと地下床を保つ。@param なし @returns なし */
function sharedBasement(): void {
  const root = plan(), first = candidate('ladder'), second = candidate('stairs', 'right', 'steep'); second.origin = { x: 9, y: 8 };
  root.floors['24,24'] = 'wood'; root.floors['36,32'] = 'earth'; installConnection(root, first); root.basement!.site.push('24,28'); root.basement!.floors['24,28'] = 'stone'; const id = root.basement!.id;
  installConnection(root, second); assert.equal(root.basement!.id, id); assert.equal(root.connections!.length, 2); validateLevels(root);
  removeConnection(root, first.id); assert.equal(root.basement!.floors['24,28'], 'stone'); assert.equal(root.floors['36,32'], 'hole'); validateLevels(root);
}
/** 接続・地下・退避床を履歴として一括で戻す。@param なし @returns なし */
function history(): void {
  const doc = createDocument(), facility = addFacility(doc, 2, 2); facility.floorplan = plan(); facility.floorplan.floors['24,24'] = 'wood';
  const before = structuredClone(doc), ledger = new History(); installConnection(facility.floorplan, candidate('ladder')); const after = structuredClone(doc); ledger.record(before, after);
  const undone = ledger.undo(doc); assert.deepEqual(undone, before); assert.deepEqual(ledger.redo(undone), after);
}
test('地下接続の全方向・占有寸法・セル別床復元・保存', geometryAndRestoration);
test('地下接続の建築・内部壁・出口・重複拒否は無変更', placementRejection);
test('地下と退避床の分割・行列変換と混在拒否', transforms);
test('地下の保存制約と不正な接続・退避床の拒否', persistenceConstraints);
test('複数接続は同じ地下を共有し撤去で地下床を保持', sharedBasement);
test('階層接続・地下・元床材のUndo／Redo', history);

/** 指定された2・5・8とB出口、梯子2だけの配置を確認する。@param なし @returns なし */
function requestedPositions(): void {
  const root = plan(1); root.site = []; for (let y = 0; y < 4; y++) for (let x = 0; x < 3; x++) root.site.push(key(x, y)); root.floors['1,0'] = 'wood';
  const stairs = candidate('stairs', 'bottom'); stairs.origin = { x: 1, y: 0 }; installConnection(root, stairs);
  assert.deepEqual(Object.keys(root.floors), ['1,0', '1,1', '1,2']); assert.deepEqual(root.basement!.site, ['1,0', '1,1', '1,2', '1,3']);
  removeConnection(root, stairs.id); delete root.basement;
  const ladder = candidate('ladder', 'bottom'); ladder.origin = { x: 1, y: 0 }; installConnection(root, ladder); assert.deepEqual(root.basement!.site, ['1,0']); assert.equal(root.floors['1,0'], 'hole');
}
test('指定例の標準階段は2・5・8と出口B、梯子は2のみを掘る', requestedPositions);

/** 地下と上階がそれぞれ建物中心側の隣接階を参照する。@param なし @returns なし */
function adjacentReferences(): void {
  const levels = new Map([[-2, '地下2階'], [-1, '地下1階'], [0, '1階'], [1, '2階'], [2, '3階']]);
  assert.equal(adjacentFloor(levels, -1), '1階'); assert.equal(adjacentFloor(levels, -2), '地下1階'); assert.equal(adjacentFloor(levels, 1), '1階'); assert.equal(adjacentFloor(levels, 2), '2階'); assert.equal(adjacentFloor(levels, 0), undefined);
  assert.equal(adjacentFloor(new Map([[2, '3階']]), 2), undefined);
}
test('隣接階の参考表示は地下1階→1階・2階→1階・3階→2階', adjacentReferences);

/** 半幅の全方向、保存、床復元、隣接配置と分割変更を確認する。@param なし @returns なし */
function halfWidthGeometry(): void {
  for (const n of [2, 4] as Division[]) for (const direction of ['top', 'bottom', 'left', 'right'] as Edge[]) for (const kind of ['stairs', 'ladder'] as const) {
    const root = plan(n), c = candidate(kind, direction); c.width = 0.5; c.origin = { x: 6.5, y: 6.5 };
    const cells = connectionCells(c, n); for (const at of cells) root.floors[at] = 'wood'; const floors = structuredClone(root.floors);
    assert.equal(cells.length, n * n / 2 * (kind === 'stairs' ? 3 : 1)); installConnection(root, c); validateLevels(root);
    assert.deepEqual(parseFloorplan(JSON.parse(JSON.stringify(root))), root);
    const resized = changePlanDivision(root, n === 2 ? 4 : 2); validateLevels(resized);
    assert.throws(coarse, /半幅/);
    /** 半幅を表現できない刻みへの変換を試す。@param なし @returns なし */
    function coarse(): void { changePlanDivision(root, 1); }
    removeConnection(root, c.id); assert.deepEqual(root.floors, floors);
  }
  const root = plan(4), a = candidate('stairs', 'bottom'), b = candidate('stairs', 'top'); a.width = b.width = 0.5; b.origin = { x: 6.5, y: 8 };
  for (const c of [a, b]) for (const at of connectionCells(c, 4)) root.floors[at] = 'wood';
  installConnection(root, a); assert.equal(canPlaceConnection(root, b), true); installConnection(root, b); validateLevels(root);
  const edgeRoot = plan(2), edge = candidate('ladder', 'top'); edge.width = 0.5; edge.origin = { x: edgeRoot.cols - 0.5, y: 6 };
  for (const at of connectionCells(edge, 2)) { edgeRoot.site.push(at); edgeRoot.floors[at] = 'wood'; }
  installConnection(edgeRoot, edge); assert.deepEqual(parseFloorplan(JSON.parse(JSON.stringify(edgeRoot))), edgeRoot);
  const invalid = plan(1), half = candidate(); half.width = 0.5; invalid.floors['6,6'] = 'wood'; assert.equal(canPlaceConnection(invalid, half), false);
}
test('半幅の占有・隣接する逆向き階段・保存・分割変更・撤去', halfWidthGeometry);

/** 接続移動の床保持・重複・壁・戸・出口・敷地制約を検証する。@param なし @returns なし */
function connectionMovement(): void {
  for (const kind of ['stairs', 'ladder'] as const) for (const width of [1, 0.5] as const) {
    const root = plan(4), c = candidate(kind, 'bottom'); c.width = width;
    for (const at of connectionCells(c, 4)) root.floors[at] = 'wood'; installConnection(root, c);
    const target = { ...c, origin: { x: 8.5, y: 6 } }; if (width === 1) target.origin.x = 8;
    for (const at of initialExcavation(target, 4)) { root.basement!.site.push(at); root.basement!.floors[at] = 'stone'; }
    for (const at of connectionCells(target, 4)) root.floors[at] = 'tatami';
    const before = structuredClone(root), moved = moveConnection(root, c.id, target.origin);
    assert.deepEqual(root, before); assert.deepEqual(moved.basement!.floors, root.basement!.floors);
    for (const at of connectionCells(c, 4)) assert.equal(moved.floors[at], 'wood');
    for (const at of connectionCells(target, 4)) assert.equal(moved.floors[at], 'hole');
    assert.deepEqual(parseFloorplan(JSON.parse(JSON.stringify(moved))), moved);
    const returned = moveConnection(moved, c.id, c.origin); for (const at of connectionCells(target, 4)) assert.equal(returned.floors[at], 'tatami');
  }
  const root = plan(4), c = candidate('stairs', 'bottom'); root.floors['24,24'] = 'wood'; installConnection(root, c);
  const other = candidate('ladder'); other.origin = { x: 8, y: 9 }; root.floors['32,36'] = 'wood'; installConnection(root, other);
  assert.throws(exitCollision, /別の階段/);
  /** 階段出口に別の梯子がある移動を試す。@param なし @returns なし */
  function exitCollision(): void { moveConnection(root, c.id, { x: 8, y: 6 }); }
  for (let y = 4; y < 44; y++) for (let x = 4; x < 44; x++) if (!root.basement!.site.includes(key(x, y))) root.basement!.site.push(key(x, y));
  root.basement!.walls.push({ id: 'blocking-wall', kind: 'wall', start: point(29, 24, 4), end: point(29, 28, 4) });
  const blocked = structuredClone(root); assert.throws(wallCollision, /遮蔽物/); assert.deepEqual(root, blocked);
  /** 内部壁への移動を試す。@param なし @returns なし */
  function wallCollision(): void { moveConnection(root, c.id, { x: 7, y: 6 }); }
  root.basement!.walls = [{ id: 'door-wall', kind: 'wall', start: point(28, 24, 4), end: point(32, 24, 4) }];
  root.basement!.fixtures.push({ id: 'blocking-door', parentId: 'door-wall', kind: 'door', start: point(0, 0, 4), end: point(4, 0, 4), materialId: 'wood-door', material: '木戸', transparency: 0, fixtureVersion: 1 });
  assert.throws(doorCollision, /戸/);
  /** 移動範囲の境界上の戸への移動を試す。@param なし @returns なし */
  function doorCollision(): void { moveConnection(root, c.id, { x: 7, y: 6 }); }
}
test('接続移動は床材を保持し遮蔽物・別接続・階段出口の衝突を無変更で拒否', connectionMovement);
