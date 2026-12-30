/**
 * @file 地域の施設出入り口が外形と分割位置に沿い、配置制約を保存後も満たすことを確認する。
 * @see [地域・間取りの基本編集](../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addEdge, addFacility, createDocument, deleteLine, recenterFacility } from '../../../src/features/map/document.ts';
import { addEntrance, entranceOnBoundary, nearestEntrance } from '../../../src/features/placed-assets/entrances.ts';
import { parseMapModel } from '../../../src/features/persistence/map-reader.ts';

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
