/**
 * @file 地域と間取り全階から保存色の参照を抽出し、削除色だけを置き換えて他の属性を保つことを確認する。
 * @see [パレットの保存形式](../../../docs/specs/L1/io.palette-file.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { savedPaletteReferences, replaceSavedPaletteReferences } from '../../../src/features/palette/saved-references.ts';

test('保存色の使用箇所は地域と間取り全階の対象要素だけから取得する', /** 階層と外観参照、対象外属性を確認する。@param なし @returns なし */ () => {
  const item = { id: 'a', name: '机', appearance: { type: 'cellShape', paletteId: 'used' } };
  assert.deepEqual(savedPaletteReferences({ objects: [item], basement: { objects: [{ ...item, id: 'b' }] }, upperFloors: [{ labels: [{ id: 'c', name: '部屋', paletteId: 'used' }] }], unrelated: item }, true), [
    { id: 'a', name: '机', paletteId: 'used' }, { id: 'b', name: '机', paletteId: 'used' }, { id: 'c', name: '部屋', paletteId: 'used' }
  ]);
  assert.deepEqual(savedPaletteReferences({ facilities: [{ id: 'f', name: '施設', paletteId: 'used' }, { id: 'default', name: '既定色' }], labels: [], objects: [item] }, false), [{ id: 'f', name: '施設', paletteId: 'used' }]);
});

test('保存色の使用箇所の調査は不正な要素や子階を拒否する', /** 不正データを黙って見落とさないことを確認する。@param なし @returns なし */ () => {
  assert.throws(/** 不正な色IDを調べる。@param なし @returns 調査結果 */ () => savedPaletteReferences({ labels: [{ id: 'x', name: '範囲', paletteId: 1 }] }, false), /色参照/);
  assert.throws(/** 不正な子階を調べる。@param なし @returns 調査結果 */ () => savedPaletteReferences({ upperFloors: {} }, true), /上層階/);
});

test('削除色の置換は全階へ適用し別の色と対象外属性を維持する', /** 保存データの参照置換を確認する。@param なし @returns なし */ () => {
  const data = { objects: [{ id: 'a', name: '机', appearance: { type: 'cellShape', paletteId: 'used' } }], upperFloors: [{ labels: [{ id: 'b', name: '範囲', paletteId: 'other' }] }], unrelated: { paletteId: 'used' } };
  assert.equal(replaceSavedPaletteReferences(data, true, new Set(['used']), 'standard'), true);
  assert.equal(data.objects[0].appearance.paletteId, 'standard');
  assert.equal(data.upperFloors[0].labels[0].paletteId, 'other');
  assert.equal(data.unrelated.paletteId, 'used');
  assert.equal(replaceSavedPaletteReferences(data, true, new Set(['used']), 'standard'), false);
});
