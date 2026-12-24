/**
 * @file 地域図面の寸法や形状を変更しても配置要素の座標と参照が整合することを確認する。
 * @see [編集モデル](../../../docs/specs/L3/model.document.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addEdge, addFacility, connectedPaint, createDocument, deleteLine, facilityCells, recenterFacility } from '../../../src/features/map/document.ts';
import { addEntrance, entranceOnBoundary, nearestEntrance } from '../../../src/features/placed-assets/entrances.ts';
import { placementError, roadPassable, stationError, stationsError } from '../../../src/features/brush/tracks.ts';
import { paintStairs, paintTerrain } from '../../../src/features/brush/stairs.ts';
import { parseMapModel } from '../../../src/features/persistence/files.ts';
import { History } from '../../../src/features/history/history.ts';
import { center, key, point } from '../../../src/utils/grid.ts';

/** 左・上の追加で位置が揃って移ることを確認する。@param なし @returns なし */
function offsetAll(): void {
  const doc = createDocument(16, 16), f = addFacility(doc, 2, 3); doc.paint['0,0'] = 'water';
  doc.labels.push({ id: 'name', name: '川', cells: ['0,0'], label: point(0, 0, 4), fontSize: 18 });
  addEdge(doc, 'left', 2); addEdge(doc, 'top', 1);
  assert.equal(doc.paint['8,4'], 'water'); assert.deepEqual(f.origin, { X: 4, Y: 4, SX: 0, SY: 0 });
  assert.deepEqual(doc.labels[0].cells, ['8,4']); assert.equal(f.cells.length, 16);
}
/** 部分的な塗り・跨る施設・名称範囲の削除拒否を確認する。@param なし @returns なし */
function rejectOccupied(): void {
  const doc = createDocument(); doc.paint['7,2'] = 'water'; assert.throws(deletePainted, /削除できません/);
  /** 塗られた列を削除する。@param なし @returns なし */
  function deletePainted(): void { deleteLine(doc, 'x', 1); }
  delete doc.paint['7,2']; const f = addFacility(doc, 1, 0); f.cells.push('4,0'); assert.throws(deleteCrossing, /削除できません/);
  /** 跨った施設の列を削除する。@param なし @returns なし */
  function deleteCrossing(): void { deleteLine(doc, 'x', 2); }
  doc.facilities = []; doc.labels.push({ id: 'name', name: '川', cells: ['8,0'], label: point(8, 0, 4), fontSize: 18 }); assert.throws(deleteCrossing, /削除できません/);
}
/** 途中の空白を削除すると右側・下側が詰まることを確認する。@param なし @returns なし */
function compact(): void { const doc = createDocument(); const f = addFacility(doc, 4, 4); deleteLine(doc, 'x', 2); deleteLine(doc, 'y', 2); assert.equal(f.origin.X, 3); assert.equal(f.origin.Y, 3); assert.equal(doc.cols, 127); assert.equal(doc.rows, 127); }
/** 基準上限・下限が強制されることを確認する。@param なし @returns なし */
function limits(): void {
  const doc = createDocument(2048, 16); assert.throws(tooMany, /追加数/); assert.throws(tooFew, /16未満/);
  /** 上限以上の列追加を試す。@param なし @returns なし */
  function tooMany(): void { addEdge(doc, 'right', 1); }
  /** 下限未満の行削除を試す。@param なし @returns なし */
  function tooFew(): void { deleteLine(doc, 'y', 0); }
}
/** 固定原点から左に伸びる形状を保持する。@param なし @returns なし */
function negativeShape(): void { const doc = createDocument(16, 16), f = addFacility(doc, 3, 3); f.cells.push('-1,0'); assert.equal(f.origin.X, 3); assert.equal(f.cells.length, 17); assert.equal(facilityCells(f, 4).includes('11,12'), true); }
/** 接続選択は上下左右の同種セルだけを含める。@param なし @returns なし */
function connection(): void { const doc = createDocument(); doc.paint['0,0'] = 'water'; doc.paint['1,0'] = 'water'; doc.paint['2,1'] = 'water'; doc.paint['0,1'] = 'road'; assert.deepEqual(connectedPaint(doc, '0,0'), ['0,0', '1,0']); }
/** 保存・再読込と不正入力拒否を確認する。@param なし @returns なし */
function persistence(): void {
  const doc = createDocument(), f = addFacility(doc, 3, 4); f.cells.push('-1,0');
  doc.labels.push({ id: 'label', name: '<script>川</script>', cells: [key(3, 4)], label: center(['3,4'], 4), fontSize: 18 });
  assert.deepEqual(parseMapModel(JSON.stringify(doc)), doc); const invalid = structuredClone(doc); invalid.facilities[0].origin.X = 5000; assert.throws(bad, /不正/);
  /** 範囲外の保存データを読む。@param なし @returns なし */
  function bad(): void { parseMapModel(JSON.stringify(invalid)); }
}
/** UndoとRedoが独立した保存状態を返す。@param なし @returns なし */
function history(): void { const history = new History(), doc = createDocument(); const before = structuredClone(doc); doc.paint['0,0'] = 'water'; history.record(before, doc); const undo = history.undo(doc); assert.equal(undo.paint['0,0'], undefined); const redo = history.redo(undo); assert.equal(redo.paint['0,0'], 'water'); }
/** ラベル位置が保存で維持されることを確認する。@param なし @returns なし */
function preserveLabelPosition(): void {
  const doc = createDocument(), f = addFacility(doc, 2, 2); f.label = point(9, 9, 4);
  assert.deepEqual(parseMapModel(JSON.stringify(doc)).facilities[0].label, f.label);
}
test('全要素が左・上の追加に追従する', offsetAll);
test('一部でも占有された行・列は削除できない', rejectOccupied);
test('途中の空白行・列を詰める', compact);
test('地域マップ16〜2048の上下限', limits);
test('ブラシ形状は固定原点より左にも伸ばせる', negativeShape);
test('連続した同種ブラシだけを選ぶ', connection);
test('保存形式を検証し復元する', persistence);
test('編集履歴を復元する', history);
test('保存で手動ラベル位置を維持する', preserveLabelPosition);

/** 出入り口の初期位置・辺・上限・形状追従と座標維持を検証する。@param なし @returns なし */
function entrances(): void {
  const doc = createDocument(), f = addFacility(doc, 3, 3);
  assert.deepEqual(f.entrances, [{ x: .5, y: 1, side: 'bottom', automatic: true }]);
  for (const side of ['right', 'left', 'top', 'bottom'] as const) {
    const target = { x: side === 'right' ? 2 : side === 'left' ? -1 : .5, y: side === 'top' ? -1 : side === 'bottom' ? 2 : .5 };
    const entrance = nearestEntrance(f, 4, target); assert.equal(entrance.side, side); assert.equal(entranceOnBoundary(f, 4, entrance), true);
  }
  addEntrance(f, 4); addEntrance(f, 4); addEntrance(f, 4); assert.equal(f.entrances.length, 4); assert.throws(tooManyEntrances, /最大3/);
  /** 上限を超えて追加する。@param なし @returns なし */
  function tooManyEntrances(): void { addEntrance(f, 4); }
  f.cells.push('-1,0'); recenterFacility(f, 4);
  for (const entrance of f.entrances) assert.equal(entranceOnBoundary(f, 4, entrance), true);
  f.entrances[0] = nearestEntrance(f, 4, { x: -1, y: .125 });
  const offsets = structuredClone(f.entrances); addEdge(doc, 'left', 2); deleteLine(doc, 'x', 0); assert.deepEqual(f.entrances, offsets);
  assert.deepEqual(parseMapModel(JSON.stringify(doc)), doc);
  const raw = JSON.parse(JSON.stringify(doc)); delete raw.facilities[0].entrances;
  assert.throws(badEntrance);
  raw.facilities[0].entrances = [{ side: 'bottom', x: .5, y: .5, automatic: false }]; assert.throws(badEntrance, /境界上/);
  /** 施設内部の出入り口を保存値として読み込む。@param なし @returns なし */
  function badEntrance(): void { parseMapModel(JSON.stringify(raw)); }
}
test('施設出入り口の方向・上限・形状追従・保存検証', entrances);

/** 4分割で半刻みスナップと奇数幅の中央配置を検証する。@param なし @returns なし */
function entranceSnap(): void {
  for (const n of [4] as const) {
    const doc = createDocument(16, 16, n), f = addFacility(doc, 4, 4);
    const right = nearestEntrance(f, n, { x: 1.03, y: .37 });
    assert.equal(right.side, 'right'); assert.equal(right.y, Math.round(.37 * n * 2) / (n * 2));
    const bottom = nearestEntrance(f, n, { x: .37, y: 1.03 });
    assert.equal(bottom.side, 'bottom'); assert.equal(bottom.x, Math.round(.37 * n * 2) / (n * 2));
    f.cells = ['0,0', '1,0', '2,0']; recenterFacility(f, n);
    assert.deepEqual(f.entrances[0], { x: 1.5 / n, y: 1 / n, side: 'bottom', automatic: true });
    f.cells = ['-3,0', '-2,0', '-1,0']; recenterFacility(f, n);
    assert.equal(f.entrances[0].x, -1.5 / n);
    f.entrances[0] = nearestEntrance(f, n, { x: -1.3 / n, y: 1 / n });
    assert.equal(f.entrances[0].x, -1.5 / n);
    const raw = JSON.parse(JSON.stringify(doc)); raw.facilities[0].entrances[0].x = -1.37 / n;
    assert.throws(invalidSnap, /半刻み/);
    /** 刻み外の出入り口を読む。@param なし @returns なし */
    function invalidSnap(): void { parseMapModel(JSON.stringify(raw)); }
  }
}
test('出入り口は4分割の半刻みにスナップし奇数幅でも中央配置', entranceSnap);

/** 道の上の線路と分断設定・行列編集を検証する。@param なし @returns なし */
function trackData(): void {
  const doc = createDocument(20, 20); doc.paint['4,4'] = 'road'; doc.trackLines = [{ id: 'rail', start: point(4, 4, 4), end: point(5, 4, 4) }];
  assert.equal(roadPassable(doc, '4,4'), true);
  assert.equal(doc.paint['4,4'], 'road'); assert.throws(deleteTrackColumn, /削除できません/);
  /** 線路のある列を削除する。@param なし @returns なし */
  function deleteTrackColumn(): void { deleteLine(doc, 'x', 1); }
  addEdge(doc, 'left', 1); addEdge(doc, 'top', 1); assert.deepEqual(doc.trackLines![0].start, point(8, 8, 4));
  const restored = parseMapModel(JSON.stringify(doc)); assert.deepEqual(restored, doc);
}
/** 駅の自由配置と施設衝突・範囲外の制約を検証する。@param なし @returns なし */
function stationData(): void {
  const doc = createDocument();
  const station = addFacility(doc, 2, 2, 'station'); assert.equal(station.cells.length, 16); assert.deepEqual(station.entrances, []); assert.equal(stationError(doc, station), undefined);
  assert.equal(placementError(doc, { ...station, origin: point(16, 8, 4) }), undefined);
  const offTrack = addFacility(doc, 4, 4, 'station'); assert.equal(stationError(doc, offTrack), undefined);
  const facility = addFacility(doc, 4, 2);
  assert.match(placementError(doc, { ...station, origin: facility.origin })!, /他の施設/);
  assert.match(placementError(doc, { ...facility, origin: station.origin })!, /他の施設/);
  assert.equal(placementError(doc, { ...station, cells: ['4,4'] }), undefined);
  assert.match(placementError(doc, { ...station, origin: point(-1, 8, 4) })!, /範囲外/);
  station.cells.push('-1,0'); recenterFacility(station, 4); assert.equal(stationError(doc, station), undefined);
  assert.equal(stationsError(doc), undefined);
}
/** モデルの項目省略と線路・駅の不正値拒否を検証する。@param なし @returns なし */
function trackPersistence(): void {
  const doc = createDocument(); addFacility(doc, 2, 2);
  const raw = JSON.parse(JSON.stringify(doc)); delete raw.tracks; delete raw.facilities[0].kind;
  assert.throws(badTrack); raw.facilities[0].kind = 'facility';
  raw.tracks = { '8,8': { kind: 'single', axis: 'y' } };
  assert.deepEqual(parseMapModel(JSON.stringify(raw)).tracks, { '8,8': { kind: 'single' } });
  raw.tracks = { '8,8': { kind: 'triple' } }; assert.throws(badTrack, /線路/);
  /** 不正な線路種別を読み込む。@param なし @returns なし */
  function badTrack(): void { parseMapModel(JSON.stringify(raw)); }
  raw.tracks = {}; raw.facilities[0].kind = 'station'; assert.equal(parseMapModel(JSON.stringify(raw)).facilities[0].kind, 'station');
}
test('線路は道を分断せず、現形式の読込・行列編集に対応', trackData);
test('駅は線路外に配置でき施設衝突と範囲外を拒否', stationData);
test('線路・駅の保存検証と項目省略の拒否', trackPersistence);

/** 北方向の4択保存・項目省略の拒否・不正値を検証する。@param なし @returns なし */
function orientationData(): void {
  const doc = createDocument(); assert.equal(doc.north, 'top'); addFacility(doc, 3, 3);
  for (const value of ['4,4', '4,5', '5,4', '5,5'] as const) doc.paint[value] = 'water';
  for (const north of ['top', 'right', 'bottom', 'left'] as const) {
    doc.north = north; assert.deepEqual(parseMapModel(JSON.stringify(doc)), doc);
    const extended = structuredClone(doc); addEdge(extended, 'left', 1); assert.equal(extended.north, north);
  }
  const raw = JSON.parse(JSON.stringify(doc)); delete raw.north; assert.throws(invalidNorth, /北の向き/);
  for (const value of ['north', 90, null]) { raw.north = value; assert.throws(invalidNorth, /北の向き/); }
  /** 不正な方位値を読み込む。@param なし @returns なし */
  function invalidNorth(): void { parseMapModel(JSON.stringify(raw)); }
}
test('北方向の4択保存・項目省略と不正値の拒否・行列編集での維持', orientationData);

/** 階段の下地制限・保存検証・行列追従を検証する。@param なし @returns なし */
function stairsWorkflow(): void {
  const doc = createDocument();
  for (const [at, terrain] of [['8,8', 'road'], ['9,8', 'street'], ['10,8', 'stone'], ['11,8', 'water']] as const) {
    paintTerrain(doc, at, terrain); paintStairs(doc, at, 'horizontal');
  }
  paintStairs(doc, '12,8', 'vertical'); assert.deepEqual(Object.keys(doc.stairs), ['8,8', '9,8', '10,8']);
  paintStairs(doc, '9,8', 'vertical'); assert.equal(doc.paint['9,8'], 'street');
  assert.deepEqual(parseMapModel(JSON.stringify(doc)), doc);
  const legacy = JSON.parse(JSON.stringify(doc)); delete legacy.stairs; assert.throws(invalidBase);
  legacy.stairs = { '11,8': 'horizontal' }; assert.throws(invalidBase, /段差/);
  /** 水域上の階段を読み込む。@param なし @returns なし */
  function invalidBase(): void { parseMapModel(JSON.stringify(legacy)); }
  const expanded = structuredClone(doc); addEdge(expanded, 'left', 1); addEdge(expanded, 'top', 1);
  assert.equal(expanded.stairs['12,12'], 'horizontal'); deleteLine(expanded, 'x', 0); deleteLine(expanded, 'y', 0); assert.deepEqual(expanded.stairs, doc.stairs);
  paintTerrain(doc, '8,8', 'stone'); assert.equal(doc.stairs['8,8'], 'horizontal');
  paintTerrain(doc, '9,8', 'earth'); assert.equal(doc.stairs['9,8'], undefined);
  paintTerrain(doc, '10,8'); assert.equal(doc.stairs['10,8'], undefined);

}
test('階段の下地制限・保存検証・行列追従', stairsWorkflow);
