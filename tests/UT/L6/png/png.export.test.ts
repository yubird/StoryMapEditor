import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument } from '../../../../src/features/map/document.ts';
import { exportFrame, CENTER_SIZES } from '../../../../src/features/export/frame.ts';
import { CANVAS_METRICS, scaledPixels, exportScale } from '../../../../src/features/canvas/metrics.ts';

/** PNGの原寸・縮小で出力上限と文字比率を守る。@param なし @returns なし */
function exportInvariant(): void {
  for (const [cols, rows] of [[16,16], [120,120], [2048,2048], [2048,16], [16,2048]]) {
    const scale = exportScale(cols, rows); assert.ok(cols * scale <= CANVAS_METRICS.export.maxImagePx); assert.ok(rows * scale + CANVAS_METRICS.export.footerPx <= CANVAS_METRICS.export.maxImagePx);
    assert.equal(scaledPixels(20, scale) / scale, 20 / CANVAS_METRICS.baseCellPx);
  }
  assert.equal(exportScale(120, 120, true), CANVAS_METRICS.baseCellPx);
}
test('PNG出力の縮小も共通換算で上限と図面上の文字比率を守る', exportInvariant);

/** モード・段階・倍率ごとの出力中心と画素寸法を確認する。@param なし @returns なし */
function centeredFrames(): void {
  const doc = {cols:32,rows:48}, center = {x:1.25,y:2.75};
  for (const mode of ['world','region','floorplan'] as const) {
    for (const size of ['近傍','周辺','広域'] as const) {
      const frame = exportFrame(mode, doc, {kind:'center',center,size,zoom:2});
      assert.equal(frame.width,CENTER_SIZES[mode][size]*(mode==='world' ? 16 : 32)*2);
      assert.equal(frame.area.x+frame.area.width/2,center.x);
      assert.equal(frame.area.y+frame.area.height/2,center.y);
    }
  }
  assert.throws(/** 不正範囲を指定する。@param なし @returns 描画条件 */ () => exportFrame('region',doc,{kind:'area',area:{x:31,y:0,width:2,height:1}}));
}
test('PNG中心指定は端でも対象中心を維持し、3モードの段階と倍率を適用する',centeredFrames);

/** 座標で指定した矩形の原点と原寸の画素数を確認する。@param なし @returns なし */
function areaFrames(): void {
  const area = { x:2, y:3, width:3, height:2 };
  for (const mode of ['world','region','floorplan'] as const) {
    const frame = exportFrame(mode, { cols:16, rows:16 }, { kind:'area', area });
    assert.deepEqual(frame.area, area);
    assert.deepEqual([frame.width,frame.height], mode === 'world' ? [48,32] : [96,64]);
  }
}
test('座標指定は3モードとも指定矩形を100%の倍率で描画する', areaFrames);

/** 地域端の指定範囲・原寸と範囲上限を確認する。@param なし @returns なし */
function exportData(): void {
  const doc = createDocument(2048, 2048);
  const area = { x: 1928, y: 1928, width: 120, height: 120 };
  const frame = exportFrame('region', doc, { kind:'area', area });
  assert.deepEqual(frame.area, area);
  assert.equal(frame.width, 3840);
  assert.equal(frame.height, 3840);
  for (const invalid of [{ ...area, x:1929 }, { ...area, y:1929 }, { ...area, x:0, width:121 }, { ...area, y:0, height:121 }]) {
    assert.throws(/** 範囲外または上限超過を指定する。@param なし @returns 描画条件 */ () => exportFrame('region', doc, { kind:'area', area:invalid }));
  }
}
test('地域端の指定範囲PNGは原寸と120列・行の上限を守る', exportData);
