/**
 * @file 検証マークが占有セルと画面の両方に収まり、小さい敷地の同時検証でも識別できることを確認する。
 * @see [地域と間取りの入場制限](../../../docs/specs/L4/ui.region-entry.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { validationLayout } from '../../../src/features/map/plan-validation-layout.ts';
import type { Cell } from '../../../src/models/map.ts';
import { key } from '../../../src/utils/grid.ts';

test('20pxを上限に14pxまで縮小し、14px未満は20pxの引き出し表示にする',
  /** 分割セルをまとめた敷地の表示寸法を変える。@param なし @returns なし */
  () => {
    const doc = createDocument(16, 16);
    const site = addFacility(doc, 3, 2);
    for (const scale of [32, 20.01, 20, 19.99, 16, 14.01, 14, 13.99, 8]) {
      const marker = validationLayout(doc, [site], scale, 64, 64, 400, 300).get(site)!;
      const expected = scale < 14 ? 20 : Math.min(20, scale);
      assert.ok(Math.abs(marker.size - expected) < 1e-8);
      assert.equal(!!marker.anchor, scale < 14);
      const {x, y} = marker.anchor ?? marker;
      const r = marker.anchor ? 0 : marker.size / 2;
      assert.ok(x - r >= 64 + 3*scale - 1e-8 && x + r <= 64 + 4*scale + 1e-8);
      assert.ok(y - r >= 64 + 2*scale - 1e-8 && y + r <= 64 + 3*scale + 1e-8);
    }
  });

test('細長い敷地・穴・凹形は矩形のくぼみを除き、複数の分割セルをまたいで配置する',
  /** 8pxの分割セルを組み合わせる。@param なし @returns なし */
  () => {
    const doc = createDocument(16, 16);
    const site = addFacility(doc, 2, 2);
    site.cells = ['0,0','1,0','1,1','0,1','0,2','1,2','0,3','1,3'];
    const layout = /** 表示位置を取得する。@param なし @returns 検証マーク */ () => validationLayout(doc, [site], 32, 0, 0, 256, 256).get(site)!;
    assert.equal(layout().size, 16);
    site.cells = ['0,0','1,0','2,0','0,1','2,1','0,2','1,2','2,2'];
    const hole = layout();
    assert.ok(hole.anchor);
    assert.ok(site.cells.includes(key(Math.floor((hole.anchor.x-64)/8), Math.floor((hole.anchor.y-64)/8))));
    site.cells = ['0,0','0,1','0,2','1,2','2,2','3,2','1,3','2,3','3,3','1,4','2,4','3,4','3,1','3,0'];
    const concave = layout();
    assert.equal(concave.size, 20);
    assert.ok(concave.x - 10 >= 72 && concave.x + 10 <= 96 && concave.y - 10 >= 80 && concave.y + 10 <= 104);
  });

test('画面端では定規を除いた表示部分に置き、画面外の施設には表示しない',
  /** 画面の四隅と部分表示を検証する。@param なし @returns なし */
  () => {
    const doc = createDocument(16, 16);
    const site = addFacility(doc, 0, 0);
    for (const x of [12, 88]) for (const y of [12, 88]) {
      const marker = validationLayout(doc, [site], 24, x, y, 92, 92).get(site)!;
      assert.ok(marker.x >= 42 && marker.y >= 42 && marker.x <= 82 && marker.y <= 82);
      assert.ok(marker.anchor && marker.anchor.x >= 32 && marker.anchor.y >= 32);
      assert.ok(marker.anchor.x > x && marker.anchor.x < x+24 && marker.anchor.y > y && marker.anchor.y < y+24);
    }
    assert.equal(validationLayout(doc, [site], 32, 14, 32, 92, 92).get(site)!.size, 14);
    assert.equal(validationLayout(doc, [site], 32, 0, 32, 92, 92).size, 0);
    addFacility(doc, 1, 0);
    const corner = validationLayout(doc, [site], 8, 36, 36, 240, 112).get(site)!;
    assert.ok(corner.x > 50 && corner.y > 50);
  });

test('同名の隣接3施設で引き出し線が交差せず、他のマークとも重ならない',
  /** 各始点と線分同士の左右関係を照合する。@param なし @returns なし */
  () => {
    const doc = createDocument(16, 16);
    for (let x=2; x<5; x++) addFacility(doc,x,2).name = '工房';
    const layout = validationLayout(doc, doc.facilities, 8, 100, 80, 240, 200);
    assert.equal(layout.size, 3);
    /** 線に対する点の側を調べる。@param a 始点 @param b 終点 @param c 判定点 @returns 左右の符号 */
    function side(a: Cell,b: Cell,c: Cell): number { return Math.sign((b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)); }
    const markers = [...layout.values()];
    assert.ok(markers[0].x < markers[0].anchor!.x && markers[1].x === markers[1].anchor!.x && markers[2].x > markers[2].anchor!.x);
    assert.ok(markers.every(/** 3本とも上へ引く。@param marker 配置 @returns 上向きか */ marker => marker.y < marker.anchor!.y));
    for (const [i, a] of markers.entries()) {
      assert.deepEqual(a.anchor, {x:120+8*i,y:100});
      for (const b of markers.slice(i+1)) {
        assert.ok(Math.abs(a.x-b.x) >= 20 || Math.abs(a.y-b.y) >= 20);
        assert.ok(side(a.anchor,a,b.anchor!)*side(a.anchor,a,b) >= 0 || side(b.anchor!,b,a.anchor)*side(b.anchor!,b,a) >= 0);
      }
    }
  });
