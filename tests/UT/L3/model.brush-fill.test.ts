/**
 * @file 地図端を含む連続範囲と閉じた形状の塗りつぶしを確認する。
 * @see [ブラシの塗りつぶしと名前付きパレット](../../../docs/specs/L5/editor.brush-fill-and-palettes.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enclosedFill, fillBoundary, blankFillBoundary } from '../../../src/features/brush/fill.ts';
import { MapFill, paintFill } from '../../../src/features/brush/map-fill.ts';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { tileDrawing } from '../../../src/models/tile-layer.ts';
import { hasTrackCell, snapTrackEndpoint } from '../../../src/features/track/geometry.ts';
import { line } from '../../helpers/route-network.ts';
import { key, point } from '../../../src/utils/grid.ts';
import type { CellKey } from '../../../src/models/map.ts';

/** 閉じた範囲・穴・開放・斜めの境界と素材の区別を確認する。@param なし @returns なし */
function filling(): void {
  const paint: Partial<Record<CellKey, 'forest' | 'water'>> = {};
  for (let i = 2; i <= 8; i++) { paint[key(i, 2)] = 'forest'; paint[key(i, 8)] = 'forest'; paint[key(2, i)] = 'forest'; paint[key(8, i)] = 'forest'; }
  paint['5,5'] = 'water';
  const view = { paint, tracks: {} }, boundary = fillBoundary('forest', view);
  assert.equal(enclosedFill({ x: 4, y: 4 }, 16, 16, boundary)!.length, 25);
  assert.equal(enclosedFill({ x: 4, y: 4 }, 16, 16, fillBoundary('water', view)), null);
  assert.deepEqual(enclosedFill({ x: 2, y: 2 }, 16, 16, boundary), []);
  assert.equal(enclosedFill({ x: 0, y: 0 }, 16, 16, boundary), null);
  delete paint['5,2']; assert.equal(enclosedFill({ x: 4, y: 4 }, 16, 16, boundary), null);
  const diamond = new Set<CellKey>(); for (let y = 2; y <= 8; y++) for (let x = 2; x <= 8; x++) if (Math.abs(x - 5) + Math.abs(y - 5) === 3) diamond.add(key(x, y));
  assert.equal(enclosedFill({ x: 5, y: 5 }, 16, 16, fillBoundary('site', view, diamond))!.length, 13);
}
test('同一ブラシ閉塞の塗りつぶし・開放拒否・異素材・斜め境界', filling);

/** 異なる素材で囲まれた空白を認識し、内部の既存領域を避ける。@param なし @returns なし */
function blankFilling(): void {
  const paint: Partial<Record<CellKey, 'forest' | 'water'>> = {};
  for (let i = 2; i <= 8; i++) { paint[key(i, 2)] = 'forest'; paint[key(i, 8)] = 'water'; paint[key(2, i)] = 'forest'; paint[key(8, i)] = 'water'; }
  paint['5,5'] = 'water';
  const occupied = new Set<CellKey>(['4,5', '6,5']), view = { paint, tracks: { '5,6': { kind: 'single' as const } } }, boundary = blankFillBoundary(view, occupied);
  const result = enclosedFill({ x: 3, y: 3 }, 16, 16, boundary)!;
  assert.equal(result.length, 21);
  for (const value of ['5,5', '4,5', '6,5', '5,6'] as CellKey[]) assert.ok(!result.includes(value));
  assert.deepEqual(enclosedFill({ x: 4, y: 5 }, 16, 16, boundary), []);
  delete paint['5,2']; assert.equal(enclosedFill({ x: 3, y: 3 }, 16, 16, boundary), null);
}
test('異素材で閉じた空白の塗りつぶし・内部領域の保護・開放拒否', blankFilling);

test('地図の四隅まで幅1の通路でつながる空白を再利用し、名称・施設・線路で止める', /** タイル化の有無を比較する。@param なし @returns なし */ () => {
  for (const tiled of [false, true]) {
    const doc = createDocument(16, 16);
    for (let y = 0; y < 64; y++) if (y !== 22) doc.paint[key(9, y)] = 'water';
    doc.labels.push({ id: 'l', name: '境界', fontSize: 12, label: point(12, 0, 4), cells: ['12,0'] });
    addFacility(doc, 1, 1);
    doc.tracks['21,0'] = { kind: 'single' };
    if (tiled) tileDrawing(doc);
    const fill = new MapFill(doc);
    const area = fill.at({ x: 0, y: 0 }, 'forest')!;
    assert.equal(area.cells().length, 64 * 64 - 63 - 16 - 2);
    for (const x of [0, 63]) for (const y of [0, 63]) assert.equal(fill.at({ x, y }), area);
    for (const [x, y] of [[12, 0], [4, 4], [21, 0], [9, 0]]) assert.equal(fill.at({ x, y }), null);
    assert.equal(fill.at({ x: -1, y: 1 }), null);
    doc.paint['9,22'] = 'water';
    assert.equal(new MapFill(doc).at({ x: 0, y: 0 })!.has(63, 63), false);
  }
});

test('四方向でつながる同素材を置換し、斜め・別素材・空白を保ち、階段を外す', /** 予告と確定を照合する。@param なし @returns なし */ () => {
  for (const tiled of [false, true]) {
    const doc = createDocument(16, 16);
    doc.paint = { '0,0': 'road', '0,1': 'road', '1,1': 'road', '2,2': 'road', '1,0': 'water' };
    doc.stairs['0,0'] = 'horizontal';
    if (tiled) tileDrawing(doc);
    const fill = new MapFill(doc);
    const area = fill.at({ x: 1, y: 1 }, 'forest')!;
    assert.deepEqual(area.cells().sort(), ['0,0', '0,1', '1,1']);
    assert.equal(fill.at({ x: 0, y: 0 }, 'road'), null);
    assert.equal(fill.at({ x: 0, y: 0 }), null);
    paintFill(doc, area, 'forest');
    assert.equal(doc.stairs['0,0'], undefined);
    assert.deepEqual({ ...doc.paint }, { '0,0': 'forest', '0,1': 'forest', '1,1': 'forest', '2,2': 'road', '1,0': 'water' });
  }
});

test('直線・斜線・分岐の境界が線路の接触判定と一致する', /** 全セルを旧判定と比較する。@param なし @returns なし */ () => {
  const doc = createDocument(16, 16);
  doc.trackLines = [line('a', 0, 3, 63, 3), line('b', 3, 3, 3, 63), line('c', 4, 4, 60, 57), line('d', 57, 5, 20, 61)];
  doc.trackLines[1].startConnection = { trackId: 'a' };
  const fill = new MapFill(doc);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    assert.equal(fill.at({ x, y }) === null, hasTrackCell(doc, key(x, y)), key(x, y));
  }
});

test('駅への接続線は外周と端点を含めて空白から除外する', /** 線路と駅の占有範囲を比較する。@param なし @returns なし */ () => {
  const doc = createDocument(16, 16);
  const station = addFacility(doc, 8, 8, 'station');
  const snap = snapTrackEndpoint(doc, { x: 32, y: 33.5 }, .3);
  assert.deepEqual(snap.connection, { stationId: station.id });
  doc.trackLines = [{ id: 'approach', start: point(20, 33, 4), end: snap.point, endConnection: snap.connection }];
  const area = new MapFill(doc).at({ x: 0, y: 0 })!;
  for (let y = 30; y <= 36; y++) for (let x = 19; x <= 36; x++) {
    const occupied = x >= 32 && x <= 35 && y >= 32 && y <= 35;
    assert.equal(area.has(x, y), !(occupied || hasTrackCell(doc, key(x, y))), key(x, y));
  }
});
