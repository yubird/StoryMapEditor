/**
 * @file 行程の距離と所要時間が境界値で正しく表示されることを確認する。
 * @see [ワールド・地域のルート設定と探索](../../../docs/specs/L5/editor.route-search.md)
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatRouteDistance, formatRouteTime } from '../../../src/features/routing/format.ts';

test('行程表示は合計時間に応じて四捨五入し、日・週間へ繰り上げる',/** 境界前後と下位単位の省略を確認する。@param なし @returns なし */ ()=>{
  for(const [minutes,label] of [
    [1,'約1分'],[59,'約59分'],[60,'約1時間'],[64,'約1時間'],[65,'約1時間10分'],
    [83,'約1時間20分'],[127,'約2時間10分'],[621,'約10時間20分'],
    [1434,'約23時間50分'],[1435,'約1日'],[1439,'約1日'],[1440,'約1日'],
    [1469,'約1日'],[1470,'約1日と1時間'],[1630,'約1日と3時間'],
    [10049,'約6日と23時間'],[10050,'約1週間'],[10080,'約1週間'],
    [10799,'約1週間'],[10800,'約1週間と1日'],[14400,'約1週間と3日'],
    [43200,'約4週間と2日'],[525600,'約52週間と1日']
  ] as const)assert.equal(formatRouteTime(minutes),label,String(minutes));
});

test('行程の距離表示は1,000m以上でkmに切り替える',/** メートルの精度とキロメートルの丸めを確認する。@param なし @returns なし */ ()=>{
  assert.equal(formatRouteDistance(999.999),'999.999m');
  assert.equal(formatRouteDistance(1000),'1km');
  assert.equal(formatRouteDistance(31048.349),'31.05km');
  assert.equal(formatRouteDistance(5000000),'5,000km');
});
