import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addEdge, addFacility, changeDivision, connectedPaint, createDocument, deleteLine, facilityCells, recenterFacility } from '../src/features/map/document.ts';
import { addEntrance, entranceOnBoundary, nearestEntrance } from '../src/features/placed-assets/entrances.ts';
import { placementError, roadPassable, stationError, stationsError } from '../src/features/brush/tracks.ts';
import { paintStairs, paintTerrain } from '../src/features/brush/stairs.ts';
import { parseDocument } from '../src/features/persistence/files.ts';
import { History } from '../src/features/history/history.ts';
import { center, key, point } from '../src/utils/grid.ts';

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
function compact(): void { const doc = createDocument(); const f = addFacility(doc, 4, 4); deleteLine(doc, 'x', 2); deleteLine(doc, 'y', 2); assert.equal(f.origin.X, 3); assert.equal(f.origin.Y, 3); assert.equal(doc.cols, 49); assert.equal(doc.rows, 49); }
/** 基準上限・下限が強制されることを確認する。@param なし @returns なし */
function limits(): void {
  const doc = createDocument(256, 16); assert.throws(tooMany, /追加数/); assert.throws(tooFew, /16未満/);
  /** 上限以上の列追加を試す。@param なし @returns なし */
  function tooMany(): void { addEdge(doc, 'right', 1); }
  /** 下限未満の行削除を試す。@param なし @returns なし */
  function tooFew(): void { deleteLine(doc, 'y', 0); }
}
/** 分割変更で塗り状態と施設形状を維持する。@param なし @returns なし */
function divisions(): void {
  const doc = createDocument(16, 16, 5, 2); doc.paint['0,0'] = 'water'; const f = addFacility(doc, 2, 2);
  const fine = changeDivision(doc, 4); assert.equal(Object.keys(fine.paint).length, 4); assert.equal(fine.facilities[0].cells.length, 16);
  const restored = changeDivision(fine, 2); assert.deepEqual(restored.paint, doc.paint); assert.deepEqual(restored.facilities[0].origin, f.origin);
  fine.paint['1,1'] = 'road'; const original = JSON.stringify(fine); assert.throws(mixed, /再配置不可/); assert.equal(JSON.stringify(fine), original);
  /** 混在した領域の分割縮小を試す。@param なし @returns なし */
  function mixed(): void { changeDivision(fine, 2); }
}
/** 固定原点から左に伸びる形状を変換できる。@param なし @returns なし */
function negativeShape(): void { const doc = createDocument(16, 16, 5, 2), f = addFacility(doc, 3, 3); f.brushed = true; f.cells.push('-1,0'); const next = changeDivision(doc, 4); assert.equal(next.facilities[0].origin.X, 3); assert.equal(next.facilities[0].cells.length, 20); assert.equal(facilityCells(next.facilities[0], 4).includes('10,12'), true); }
/** 接続選択は上下左右の同種セルだけを含める。@param なし @returns なし */
function connection(): void { const doc = createDocument(); doc.paint['0,0'] = 'water'; doc.paint['1,0'] = 'water'; doc.paint['2,1'] = 'water'; doc.paint['0,1'] = 'road'; assert.deepEqual(connectedPaint(doc, '0,0'), ['0,0', '1,0']); }
/** 保存・再読込と不正入力拒否を確認する。@param なし @returns なし */
function persistence(): void {
  const doc = createDocument(), f = addFacility(doc, 3, 4); f.cells.push('-1,0'); f.brushed = true;
  doc.labels.push({ id: 'label', name: '<script>川</script>', cells: [key(3, 4)], label: center(['3,4'], 4), fontSize: 18 });
  assert.deepEqual(parseDocument(JSON.stringify(doc)), doc); const invalid = structuredClone(doc); invalid.facilities[0].origin.X = 500; assert.throws(bad, /不正/);
  /** 範囲外の保存データを読む。@param なし @returns なし */
  function bad(): void { parseDocument(JSON.stringify(invalid)); }
}
/** UndoとRedoが独立した保存状態を返す。@param なし @returns なし */
function history(): void { const history = new History(), doc = createDocument(); history.record(doc); doc.paint['0,0'] = 'water'; const undo = history.undo(doc); assert.equal(undo.paint['0,0'], undefined); const redo = history.redo(undo); assert.equal(redo.paint['0,0'], 'water'); }
/** ラベル位置が分割変更で丸められないことを確認する。@param なし @returns なし */
function preserveLabelPosition(): void {
  const doc = createDocument(), f = addFacility(doc, 2, 2); f.label = point(9, 9, 4);
  const coarse = changeDivision(doc, 2); assert.equal(coarse.facilities[0].label.SX, .5);
  const restored = parseDocument(JSON.stringify(coarse)); assert.deepEqual(changeDivision(restored, 4).facilities[0].label, f.label);
}
test('全要素が左・上の追加に追従する', offsetAll);
test('一部でも占有された行・列は削除できない', rejectOccupied);
test('途中の空白行・列を詰める', compact);
test('16〜256の上下限', limits);
test('分割変換は状態を維持し混在を拒否する', divisions);
test('ブラシ形状は固定原点より左にも伸ばせる', negativeShape);
test('連続した同種ブラシだけを選ぶ', connection);
test('保存形式を検証し復元する', persistence);
test('編集履歴を復元する', history);
test('分割変更で手動ラベル位置を維持する', preserveLabelPosition);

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
  const divided = createDocument(16, 16, 5, 2), dividedFacility = addFacility(divided, 2, 2);
  dividedFacility.entrances[0] = nearestEntrance(dividedFacility, 2, { x: 0, y: .25 });
  const finer = changeDivision(divided, 4); assert.deepEqual(finer.facilities[0].entrances, dividedFacility.entrances);
  assert.deepEqual(changeDivision(finer, 1).facilities[0].entrances, [{ x: 0, y: .5, side: 'left', automatic: false }]);
  assert.deepEqual(parseDocument(JSON.stringify(doc)), doc);
  const raw = JSON.parse(JSON.stringify(doc)); delete raw.facilities[0].entrances;
  assert.equal(parseDocument(JSON.stringify(raw)).facilities[0].entrances[0].automatic, true);
  raw.facilities[0].entrances = [{ side: 'bottom', x: .5, y: .5, automatic: false }]; assert.throws(badEntrance, /境界上/);
  /** 施設内部の出入り口を保存値として読み込む。@param なし @returns なし */
  function badEntrance(): void { parseDocument(JSON.stringify(raw)); }
}
test('施設出入り口の方向・上限・形状追従・保存互換', entrances);

/** すべての分割数で半刻みスナップと奇数幅の中央配置を検証する。@param なし @returns なし */
function entranceSnap(): void {
  for (const n of [1, 2, 4] as const) {
    const doc = createDocument(16, 16, 5, n), f = addFacility(doc, 4, 4);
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
    assert.equal(parseDocument(JSON.stringify(raw)).facilities[0].entrances[0].x, -1.5 / n);
  }
}
test('出入り口は各分割の半刻みにスナップし奇数幅でも中央配置', entranceSnap);

/** 道の上の軌道と分断設定・分割変換・行列編集を検証する。@param なし @returns なし */
function trackData(): void {
  const doc = createDocument(20, 20, 5, 2); doc.paint['4,4'] = 'road'; doc.tracks['4,4'] = { kind: 'single', blocksRoad: false };
  assert.equal(roadPassable(doc, '4,4'), true); doc.tracks['4,4']!.blocksRoad = true; assert.equal(roadPassable(doc, '4,4'), true);
  assert.equal(doc.paint['4,4'], 'road'); assert.throws(deleteTrackColumn, /削除できません/);
  /** 軌道のある列を削除する。@param なし @returns なし */
  function deleteTrackColumn(): void { deleteLine(doc, 'x', 2); }
  const fine = changeDivision(doc, 4); assert.equal(Object.keys(fine.tracks).length, 4);
  assert.deepEqual(changeDivision(fine, 2), doc); fine.tracks['9,9']!.kind = 'double'; assert.throws(coarsenMixed, /再配置不可/);
  /** 線路種別の混在したセルを粗くする。@param なし @returns なし */
  function coarsenMixed(): void { changeDivision(fine, 2); }
  addEdge(doc, 'left', 1); addEdge(doc, 'top', 1); assert.equal(doc.tracks['6,6']!.blocksRoad, true);
  const restored = parseDocument(JSON.stringify(doc)); assert.equal(restored.tracks['6,6']!.blocksRoad, false);
}
/** 駅の部分重なり・軌道外・施設衝突・形状編集の条件を検証する。@param なし @returns なし */
function stationData(): void {
  const doc = createDocument(); doc.tracks['8,8'] = { kind: 'double', blocksRoad: false };
  const station = addFacility(doc, 2, 2, 'station'); assert.equal(station.cells.length, 16); assert.equal(stationError(doc, station), undefined);
  assert.match(placementError(doc, { ...station, origin: point(16, 8, 4) })!, /軌道/);
  assert.throws(offTrack, /軌道/);
  /** 軌道のない位置へ駅を置く。@param なし @returns なし */
  function offTrack(): void { addFacility(doc, 4, 4, 'station'); }
  const facility = addFacility(doc, 4, 2); doc.tracks['16,8'] = { kind: 'single', blocksRoad: true };
  assert.match(placementError(doc, { ...station, origin: facility.origin })!, /他の施設/);
  assert.match(placementError(doc, { ...facility, origin: station.origin })!, /他の施設/);
  assert.match(placementError(doc, { ...station, cells: ['4,4'] })!, /軌道/);
  station.cells.push('-1,0'); recenterFacility(station, 4); assert.equal(stationError(doc, station), undefined);
  assert.throws(coarsenStation, /再配置不可/);
  /** 半分割に収まらない軌道と駅形状の縮小を試す。@param なし @returns なし */
  function coarsenStation(): void { changeDivision(doc, 2); }
  delete doc.tracks['8,8']; assert.match(stationsError(doc)!, /軌道/);
}
/** 旧データの読み込みと軌道・駅の不正値拒否を検証する。@param なし @returns なし */
function trackPersistence(): void {
  const doc = createDocument(); addFacility(doc, 2, 2);
  const raw = JSON.parse(JSON.stringify(doc)); delete raw.tracks; delete raw.facilities[0].kind;
  assert.deepEqual(parseDocument(JSON.stringify(raw)), doc);
  raw.tracks = { '8,8': { kind: 'single', axis: 'y', blocksRoad: false } };
  assert.deepEqual(parseDocument(JSON.stringify(raw)).tracks, { '8,8': { kind: 'single', blocksRoad: false } });
  raw.tracks = { '8,8': { kind: 'triple', blocksRoad: false } }; assert.throws(badTrack, /軌道/);
  /** 不正な線路種別を読み込む。@param なし @returns なし */
  function badTrack(): void { parseDocument(JSON.stringify(raw)); }
  raw.tracks = {}; raw.facilities[0].kind = 'station'; assert.throws(badTrack, /軌道/);
}
test('軌道は道を分断せず、旧設定の読込・分割・行列編集に対応', trackData);
test('駅は部分的な軌道重なりを許し軌道外と施設衝突を拒否', stationData);
test('軌道・駅の保存検証と旧形式の互換', trackPersistence);

/** 北方向の4択保存・旧形式の既定値・不正値を検証する。@param なし @returns なし */
function orientationData(): void {
  const doc = createDocument(); assert.equal(doc.north, 'top'); addFacility(doc, 3, 3);
  for (const value of ['4,4', '4,5', '5,4', '5,5'] as const) doc.paint[value] = 'water';
  for (const north of ['top', 'right', 'bottom', 'left'] as const) {
    doc.north = north; assert.deepEqual(parseDocument(JSON.stringify(doc)), doc);
    assert.equal(changeDivision(doc, 2).north, north); const extended = structuredClone(doc); addEdge(extended, 'left', 1); assert.equal(extended.north, north);
  }
  const raw = JSON.parse(JSON.stringify(doc)); delete raw.north; assert.equal(parseDocument(JSON.stringify(raw)).north, 'top');
  for (const value of ['north', 90, null]) { raw.north = value; assert.throws(invalidNorth, /北の向き/); }
  /** 不正な方位値を読み込む。@param なし @returns なし */
  function invalidNorth(): void { parseDocument(JSON.stringify(raw)); }
}
test('北方向の4択保存・旧形式・不正値・行列分割での維持', orientationData);

/** 階段の下地制限・保存互換・行列追従・分割適合を検証する。@param なし @returns なし */
function stairsWorkflow(): void {
  const doc = createDocument();
  for (const [at, terrain] of [['8,8', 'road'], ['9,8', 'street'], ['10,8', 'stone'], ['11,8', 'water']] as const) {
    paintTerrain(doc, at, terrain); paintStairs(doc, at, 'horizontal');
  }
  paintStairs(doc, '12,8', 'vertical'); assert.deepEqual(Object.keys(doc.stairs), ['8,8', '9,8', '10,8']);
  paintStairs(doc, '9,8', 'vertical'); assert.equal(doc.paint['9,8'], 'street');
  assert.deepEqual(parseDocument(JSON.stringify(doc)), doc);
  const legacy = JSON.parse(JSON.stringify(doc)); delete legacy.stairs; assert.deepEqual(parseDocument(JSON.stringify(legacy)).stairs, {});
  legacy.stairs = { '11,8': 'horizontal' }; assert.throws(invalidBase, /階段/);
  /** 水域上の階段を読み込む。@param なし @returns なし */
  function invalidBase(): void { parseDocument(JSON.stringify(legacy)); }
  const fine = changeDivision(doc, 4); assert.throws(coarsen, /再配置不可/);
  /** 階段が混在した分割を粗くする。@param なし @returns なし */
  function coarsen(): void { changeDivision(fine, 2); }
  const expanded = changeDivision(doc, 4); addEdge(expanded, 'left', 1); addEdge(expanded, 'top', 1);
  assert.equal(expanded.stairs['12,12'], 'horizontal'); deleteLine(expanded, 'x', 0); deleteLine(expanded, 'y', 0); assert.deepEqual(expanded.stairs, doc.stairs);
  paintTerrain(doc, '8,8', 'stone'); assert.equal(doc.stairs['8,8'], 'horizontal');
  paintTerrain(doc, '9,8', 'earth'); assert.equal(doc.stairs['9,8'], undefined);
  paintTerrain(doc, '10,8'); assert.equal(doc.stairs['10,8'], undefined);
  const uniform = createDocument(16, 16, 5, 1); paintTerrain(uniform, '0,0', 'road'); paintStairs(uniform, '0,0', 'vertical');
  assert.deepEqual(changeDivision(changeDivision(uniform, 4), 1), uniform);
}
test('階段の下地制限・保存互換・行列追従・分割適合', stairsWorkflow);
