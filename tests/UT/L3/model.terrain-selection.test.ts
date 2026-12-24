/**
 * @file 地形の選択範囲が上下左右に連続する同種のセルに限られることを確認する。
 * @see [地形の連続範囲から名称範囲への変換](../../../docs/specs/L5/editor.terrain-to-name-range.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectedPaint, createDocument } from '../../../src/features/map/document.ts';

/** 接続選択は上下左右の同種セルだけを含める。@param なし @returns なし */
function connection(): void { const doc = createDocument(); doc.paint['0,0'] = 'water'; doc.paint['1,0'] = 'water'; doc.paint['2,1'] = 'water'; doc.paint['0,1'] = 'road'; assert.deepEqual(connectedPaint(doc, '0,0'), ['0,0', '1,0']); }
test('連続した同種ブラシだけを選ぶ', connection);
