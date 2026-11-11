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
