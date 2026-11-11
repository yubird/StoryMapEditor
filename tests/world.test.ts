import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { worldCreationError } from '../src/features/world/model.ts';
import { travelTime } from '../src/features/world/travel.ts';

test('ワールドの寸法・縮尺・広域承認を検証する', /** 境界値と不正な入力を検証する。@param なし @returns なし */ () => {
  assert.equal(worldCreationError('作品', 64, 2048, 2, false), '');
  assert.notEqual(worldCreationError('作品', 2049, 64, 2, false), '');
  assert.equal(worldCreationError('作品', 4096, 4096, 16, true), '');
  for (const [name, x, y, km] of [[' ', 64, 64, 2], ['作品', 63, 64, 2], ['作品', 4097, 64, 2], ['作品', 64.5, 64, 2], ['作品', 64, 64, 3]] as const) assert.notEqual(worldCreationError(name, x, y, km, true), '');
});

test('移動時間を縮尺と速度から計算する', /** 代表的な所要時間を検証する。@param なし @returns なし */ () => {
  assert.equal(travelTime(4, 4), '1時間'); assert.equal(travelTime(4, 10), '24分'); assert.equal(travelTime(2, 40), '3分');
});

import { extendWorld, needsWideApproval, worldState, worldStroke } from '../src/features/world/editing.ts';
import { History } from '../src/features/history/history.ts';
import { point } from '../src/utils/grid.ts';
import { roadDotSpacing } from '../src/features/tunnel/road-guide.ts';
import { tunnelGaps } from '../src/features/tunnel/render.ts';
import { roadTunnel } from '../src/features/tunnel/geometry.ts';

/** 小さなワールドを作る。@param cols 列数 @returns 編集状態 */
function fixture(cols = 256) { return worldState({ name: '作品', cols, rows: 256, cellKilometers: 4, north: 'top', wideWorldApproved: false }); }

test('左上の拡張は地形・軌道・名称範囲を基準セル単位で追従させる', /** 座標と履歴の整合性を検証する。@param なし @returns なし */ () => {
  const state = fixture(); state.drawing.paint['2,3'] = 'road';
  state.drawing.trackLines = [{ id: 'line', start: point(1, 2, 1), end: point(5, 2, 1) }];
  state.drawing.labels = [{ id: 'name', name: '国', cells: ['2,3'], label: point(2, 3, 1), fontSize: 20 }];
  const before = structuredClone(state), history = new History<typeof state>();
  extendWorld(state, 'left', 3); extendWorld(state, 'top', 2);
  assert.equal(state.drawing.paint['5,5'], 'road'); assert.equal(state.drawing.paint['2,3'], undefined);
  assert.deepEqual(state.drawing.trackLines[0].start, { X: 4, Y: 4, SX: 0, SY: 0 });
  assert.deepEqual(state.drawing.labels[0].cells, ['5,5']); assert.equal(state.info.cols, 259); assert.equal(state.drawing.rows, 258);
  history.record(before, state); assert.deepEqual(history.undo(state), before);
});

test('広域承認と各辺の上限を確認し、拒否時に変更しない', /** 拡張の境界を検証する。@param なし @returns なし */ () => {
  const state = fixture(2048), original = structuredClone(state);
  assert.equal(needsWideApproval(state, 'right', 1), true); assert.throws(/** 不正な拡張を試みる。@param なし @returns なし */ () => extendWorld(state, 'right', 1), /承認/); assert.deepEqual(state, original);
  extendWorld(state, 'right', 1, true); assert.equal(state.info.wideWorldApproved, true); assert.equal(needsWideApproval(state, 'right', 1), false);
  extendWorld(state, 'right', 2047); assert.equal(state.info.cols, 4096);
  assert.throws(/** 不正な拡張を試みる。@param なし @returns なし */ () => extendWorld(state, 'right', 1), /4096/); assert.throws(/** 不正な拡張を試みる。@param なし @returns なし */ () => extendWorld(state, 'bottom', .5), /4096/);
});

test('ブラシの通過セルとワールドの隧道描画間隔を確認する', /** 長距離でもメートル数に比例してガイドを増やさない。@param なし @returns なし */ () => {
  assert.deepEqual(worldStroke({ x: 0, y: 0 }, { x: 3, y: 0 }), [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }]);
  const state = fixture(); for (let x = 1; x <= 12; x++) state.drawing.paint[`${x},2`] = 'road';
  const tunnel = roadTunnel(state.drawing, { x: 1.5, y: 2.5 }, { x: 11.5, y: 2.5 }); assert.ok(tunnel);
  assert.equal(roadDotSpacing(state.drawing), 1); assert.ok(tunnelGaps(tunnel, state.drawing, .1).length < 50);
  const oldY = tunnel.path[0].y; state.drawing.tunnels = [tunnel]; extendWorld(state, 'top', 3); assert.equal(state.drawing.tunnels[0].path[0].y, oldY + 3);
  assert.ok(state.drawing.tunnels[0].cells.every(/** 移動後に負座標がないか確認する。@param at セル @returns 有効か */ at => Number(at.split(',')[1]) >= 3));
});

import { landmarkAt } from '../src/features/world/landmarks.ts';
import { defaultWorldPalette, validateWorldPalette } from '../src/features/world/palette.ts';

test('目印の位置・色IDと拡張・Undoを扱い、施設や間取りを作らない', /** 独立した目印モデルを検証する。@param なし @returns なし */ () => {
  const state = fixture(); state.landmarks.push({ id: 'marker', name: '関所', subtitle: '国境', paletteId: 'standard', position: point(5, 6, 1) });
  const before = structuredClone(state), history = new History<typeof state>(); extendWorld(state, 'left', 2); extendWorld(state, 'top', 3);
  assert.deepEqual(state.landmarks[0].position, { X: 7, Y: 9, SX: 0, SY: 0 }); assert.equal(landmarkAt(state.landmarks, { x: 7.8, y: 9.1 })?.id, 'marker');
  assert.equal(landmarkAt(state.landmarks, { x: 7, y: 9 }, 'marker'), undefined); assert.equal(state.drawing.facilities.length, 0);
  history.record(before, state); assert.deepEqual(history.undo(state), before); assert.equal(state.landmarks[0].paletteId, 'standard');
});

test('ワールド用パレットは標準色固定で40色まで', /** 上限と固定項目、不正な参照用IDを検証する。@param なし @returns なし */ () => {
  const entries = [...defaultWorldPalette(), ...Array.from({ length: 39 }, /** 試験色を作る。@param unused 未使用 @param index 色番号 @returns 色 */ (_unused, index) => ({ id: `color${index}`, name: `色${index}`, color: '#123456' }))];
  assert.equal(validateWorldPalette(entries).length, 40);
  assert.throws(/** 上限を超える色を検証する。@param なし @returns 検証済み配列 */ () => validateWorldPalette([...entries, { id: 'over', name: '超過', color: '#112233' }]), /40/);
  assert.throws(/** 標準色の変更を検証する。@param なし @returns 検証済み配列 */ () => validateWorldPalette([{ id: 'standard', name: '標準色', color: '#123456' }]), /変更/);
  assert.throws(/** 重複IDを検証する。@param なし @returns 検証済み配列 */ () => validateWorldPalette([...defaultWorldPalette(), ...defaultWorldPalette()]), /ID/);
});
