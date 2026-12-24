/**
 * @file PNGの出力項目と階ごとの選択条件、フッターを含む寸法と倍率の計算を確認する。
 * @see [PNG出力](../../../../docs/specs/L6/png/png.export.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contentKeys, emptyContent } from '../../../../src/features/export/content.ts';
import { createDocument } from '../../../../src/features/map/document.ts';
import { exportFrame, CENTER_SIZES } from '../../../../src/features/export/frame.ts';
import { CANVAS_METRICS, scaledPixels, exportScale, exportFooterHeight } from '../../../../src/features/canvas/metrics.ts';

/** 出力項目の初期値と階別の対象を検証する。@param なし @returns なし */
function exportContent():void {
  const flags=emptyContent();
  assert.equal(Object.keys(flags).length,16);
  assert.ok(!Object.values(flags).includes(true));
  assert.deepEqual(new Set([...contentKeys('world'),...contentKeys('region'),...contentKeys('floorplan')]),new Set(Object.keys(flags)));
  for (const floor of [0,1,2]) {
    const keys=contentKeys('floorplan',floor);
    assert.ok(keys.includes('includeHighResolution'));
    assert.ok(keys.includes('includeBrand') && !keys.includes('includeCoordinates'));
    assert.equal(keys.includes('includeTracks'),floor===1);
    assert.equal(keys.includes('includeFacilityNames'),floor===1);
    assert.ok(keys.includes('includeBuildingNames') && !keys.includes('includeRoutes'));
  }
  flags.includeGrid=true;
  assert.equal(emptyContent().includeGrid,false);
}
test('掲載用PNGは16項目すべてオフから開始し表示階で項目を絞る',exportContent);

/** 高精細化の画素比と上限、通常の倍率・構図の維持を検証する。@param なし @returns なし */
function highResolution():void {
  const doc={cols:16,rows:24}, area={x:2.25,y:3.5,width:907/32,height:699/32};
  for (const mode of ['world','region','floorplan'] as const) {
    assert.ok(contentKeys(mode).includes('includeHighResolution'));
    for (const request of [{kind:'whole'},{kind:'view',view:{area,scale:32}},{kind:'center',center:{x:4,y:5},size:'近傍',zoom:1}] as const) {
      for (const includeBrand of [false,true]) {
        const normal=exportFrame(mode,doc,request,{includeBrand});
        const high=exportFrame(mode,doc,request,{includeBrand,includeHighResolution:true});
        assert.deepEqual(normal.pixels,{width:normal.width,height:normal.height+normal.footer,ratio:1});
        assert.deepEqual(high.area,normal.area);
        assert.deepEqual([high.scale,high.footer],[normal.scale,normal.footer]);
        const {width,height,ratio}=high.pixels;
        assert.ok(ratio>1);
        assert.equal(Math.max(width,height),4096);
        assert.equal(width,Math.round(normal.width*ratio));
        assert.equal(height,Math.round((normal.height+normal.footer)*ratio));
        if (request.kind==='view' && includeBrand) assert.deepEqual([width,height],[4096,3373]);
      }
    }
    const big={cols:512,rows:512};
    assert.deepEqual(exportFrame(mode,big,{kind:'whole'},{includeHighResolution:true,includeBrand:true}),
      exportFrame(mode,big,{kind:'whole'},{includeBrand:true}));
  }
  const fractional=exportFrame('region',doc,{kind:'whole'},{zoom:0.1874,includeHighResolution:true});
  assert.deepEqual([fractional.pixels.width,fractional.pixels.height],[2731,4096]);
  assert.ok(fractional.scale<6);
}
test('高精細化は通常の倍率と範囲を維持し、フッター込みの長辺を4096pxにする',highResolution);

/** 座標概要とアプリ名の組み合わせに応じて一つのフッターを確保する。@param なし @returns なし */
function footerOptions():void {
  const doc={cols:256,rows:256};
  for (const mode of ['world','region','floorplan'] as const) {
    for (const includeCoordinates of [false,true]) for (const includeBrand of [false,true]) {
      const frame=exportFrame(mode,doc,{kind:'whole'},{includeCoordinates,includeBrand});
      const coordinates=mode!=='floorplan' && includeCoordinates;
      assert.equal(frame.coordinates,coordinates);
      assert.equal(frame.brand,includeBrand);
      assert.deepEqual([frame.width,frame.footer],coordinates || includeBrand?[3913,183]:[4096,0]);
      assert.equal(frame.height+frame.footer,4096);
    }
  }
}
test('座標概要とアプリ名は独立して選択でき、両方オフなら図面だけを出力する',footerOptions);

/** 本体の倍率指定は範囲を変えず、概要込みで上限に収まる。@param なし @returns なし */
function exportZoom():void {
  const doc={cols:160,rows:160}, area={x:4.25,y:2,width:120,height:144};
  for (const mode of ['world','region','floorplan'] as const) {
    const base=mode==='world'?16:32;
    for (const request of [{kind:'whole'},{kind:'view',view:{area,scale:2}},{kind:'center',center:{x:1,y:1},size:'広域',zoom:1}] as const) {
      const frame=exportFrame(mode,doc,request,{zoom:6/base});
      assert.equal(frame.scale,6);
      const high=exportFrame(mode,doc,request,{zoom:3,includeBrand:true});
      assert.deepEqual(high.area,frame.area);
      assert.equal(high.footer,Math.max(48,Math.round(high.width*48/1024)));
      if (high.scale<3*base) assert.equal(Math.max(high.width,high.height+high.footer),4096);
      assert.ok(high.width<=4096 && high.height+high.footer<=4096);
    }
  }
}
test('3モードの出力倍率を範囲から独立させフッター込みで縮小する',exportZoom);

/** PNGの原寸・縮小で出力上限と文字比率を守る。@param なし @returns なし */
function exportInvariant(): void {
  for (const [cols, rows] of [[16,16], [120,120], [2048,2048], [2048,16], [16,2048]]) {
    const scale = exportScale(cols, rows, CANVAS_METRICS.baseCellPx, true);
    assert.ok(cols * scale <= CANVAS_METRICS.export.maxImagePx);
    assert.ok(Math.round(rows * scale) + exportFooterHeight(Math.round(cols * scale)) <= CANVAS_METRICS.export.maxImagePx);
    assert.equal(scaledPixels(20, scale) / scale, 20 / CANVAS_METRICS.baseCellPx);
  }
  assert.equal(exportScale(120, 120, CANVAS_METRICS.baseCellPx, true), CANVAS_METRICS.baseCellPx);
}
test('PNG出力の縮小も共通換算で上限と図面上の文字比率を守る', exportInvariant);

/** フッターの下限・幅比例・縮小後の丸めと概要なしの出力を確認する。@param なし @returns なし */
function proportionalFooter():void {
  for (const [width,height] of [[512,48],[1024,48],[2048,96],[3072,144],[4096,192]]) {
    const frame=exportFrame('region',{cols:width/32,rows:16},{kind:'whole'},{includeBrand:true});
    assert.deepEqual([frame.width,frame.height,frame.footer],[width,512,height]);
  }
  const doc={cols:128,rows:128};
  const square=exportFrame('region',doc,{kind:'whole'},{includeBrand:true});
  assert.deepEqual([square.width,square.height,square.footer],[3913,3913,183]);
  const plain=exportFrame('region',doc,{kind:'whole'});
  assert.deepEqual([plain.width,plain.height,plain.footer],[4096,4096,0]);
  for (let cols=32;cols<=160;cols++) {
    const frame=exportFrame('region',{cols,rows:128},{kind:'whole'},{includeBrand:true});
    assert.ok(frame.height+frame.footer<=4096);
    assert.equal(frame.footer,Math.max(48,Math.round(frame.width*48/1024)));
  }
}
test('概要の高さは幅1024pxまで48pxを保ち、以降は出力幅に比例する',proportionalFooter);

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
