/**
 * @file MCPの画像照会で描画範囲や倍率、表示対象の指定と、取消・時間切れ時の応答を確認する。
 * @see [MCPの画像照会](../../../../docs/specs/L6/mcp/mcp.render-map.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument } from '../../../../src/features/map/document.ts';
import { activeFilter, imageFilter, objectVisibility } from '../../../../src/features/mcp/object-visibility.ts';
import { RenderCache } from '../../../../src/features/mcp/render-cache.ts';
import { waitForQuery } from '../../../../src/features/mcp/worker-query.ts';
import { renderMap, type RenderArgs } from '../../../../src/features/mcp/render.ts';
import {checkImagePoint,effectiveZoomPercent,imageView,pixelDistanceMeters,pixelRect,imageSizes} from '../../../../src/features/mcp/image-frame.ts';
import {clipSegment} from '../../../../src/features/mcp/pixel-path.ts';
import {routeDetails} from '../../../../src/features/mcp/routes.ts';
import {walking} from '../../../../src/features/routing/travel-mode.ts';

test('選択フィルターの全項目で適用モードと本体・名称指定の優先範囲を区別する',
  /** すべてオフの取得結果で、初回と再描画の優先関係を照合する。@param なし @returns なし */
  () => {
    const ids=objectVisibility([]).map(/** 全項目を対象外にする。@param item 公開項目 @returns 項目ID */ item=>item.id);
    assert.equal(ids.length,35);
    assert.equal(new Set(ids).size,ids.length);
    const states=objectVisibility(ids);
    const grass=states.find(/** 草の公開項目を探す。@param item 項目 @returns 草か */ item=>item.id==='grass');
    assert.deepEqual(grass, {id:'grass',label:'草',group:'地形',modes:['world','region','floorplan'],override:null,scope:'none',selectable:false});
    const direct=['track','set-route','comment'];
    const names=['facility','station','region','landmark','direction','tunnel','name-place','room','furniture','landscape'];
    for (const item of states) {
      assert.equal(item.selectable,false);
      assert.equal(item.scope,direct.includes(item.id)?'object':names.includes(item.id)?'names':'none');
    }
    for (const mode of ['world','region','floorplan'] as const) {
      const viewport={diagram:{workId:'work',mode},area:{x:0,y:0,width:3,height:3},pixelsPerCell:32,excludedObjects:ids};
      const first=imageFilter({viewport,useEditorVisibility:true},mode)!;
      const normal=imageFilter({viewport},mode);
      assert.equal(activeFilter(normal),undefined);
      assert.deepEqual(imageFilter({useEditorVisibility:true},mode,normal),first);
      const disabled=imageFilter({useEditorVisibility:false},mode,first);
      assert.deepEqual(disabled,normal);
      assert.deepEqual(imageFilter({},mode,disabled),normal);
      assert.deepEqual(imageFilter({useEditorVisibility:true},mode,disabled),first);
      const override:RenderArgs={includeTracks:true,includeComments:true,includeRoutes:true,includeRoomNames:true,
        includeObjectNames:true,includeFacilityNames:true,includeLandmarkNames:true,includeRegionNames:true,
        includeLabelNames:true,includeTunnelNames:true,includeDirectionNames:true};
      const next=imageFilter(override,mode,first)!;
      assert.deepEqual(imageFilter({...override,viewport,useEditorVisibility:true},mode),next);
      assert.deepEqual(imageFilter({},mode,next),next);
      const overridden=imageFilter({...override,useEditorVisibility:false},mode,first);
      assert.equal(activeFilter(overridden),undefined);
      assert.deepEqual(imageFilter({useEditorVisibility:true},mode,overridden),next);
      assert.deepEqual(imageFilter({resetOverrides:false},mode,next),next);
      assert.deepEqual(imageFilter({resetOverrides:true},mode,next),first);
      assert.deepEqual(imageFilter({resetOverrides:true},mode,overridden),normal);
      assert.deepEqual(imageFilter({resetOverrides:true,useEditorVisibility:true},mode,overridden),first);
      assert.deepEqual(imageFilter({resetOverrides:true,includeComments:true},mode,next),
        imageFilter({includeComments:true},mode,first));
      assert.deepEqual(next.filter.excluded,ids);
      for (const {id,modes} of states) {
        assert.equal(first.filter.dimmed.includes(id),modes.includes(mode));
        assert.equal(next.filter.dimmed.includes(id),modes.includes(mode) && !direct.includes(id));
      }
    }
  });

/** 範囲の競合と、単独の範囲に付いた中心指定専用の引数を区別する。@param なし @returns 検証完了 */
async function renderArguments():Promise<void> {
  const cache=new RenderCache(), signal=new AbortController().signal;
  const data={mode:'region' as const,drawing:createDocument(16,16),palette:[]};
  const diagram={mode:'region' as const,workId:'work',regionId:'region'};
  const context={diagram,revision:0,modes:[],markers:[]};
  const area={x:0,y:0,width:4,height:4},viewport={diagram,area,pixelsPerCell:32};
  for (const args of [{diagram},{diagram,kind:'whole',area},{area,viewport}]) {
    await assert.rejects(renderMap(cache,data,args,signal,undefined,null,context),/いずれか一つ/);
  }
  const ranges:RenderArgs[]=[{diagram,kind:'whole'},{diagram,area},{viewport}];
  for (const args of ranges) {
    await assert.rejects(renderMap(cache,data,{...args,resetOverrides:true},signal,undefined,null,context),/resetOverrides.*renderId/);
    await assert.rejects(renderMap(cache,data,{...args,zoom:1},signal,undefined,null,context),/zoomは中心指定/);
    await assert.rejects(renderMap(cache,data,{...args,point:{x:0,y:0}},signal,undefined,null,context),/renderId/);
  }
  cache.dispose();
}
test('render_mapは範囲の競合と中心指定専用の引数を区別して案内する',renderArguments);

test('描画開始前と応答待ちの中断で時間切れと取消の理由を保持する',/** 中断理由と開始回数を確認する。@param なし @returns 検証完了 */ async ()=>{
  for (const name of ['TimeoutError','AbortError']) {
    const controller=new AbortController(),reason=new DOMException('中断',name);
    let started=0;
    /** 応答を保留して開始を数える。@param なし @returns なし */
    function hold():void { started++; }
    const pending=waitForQuery(controller.signal,hold);
    controller.abort(reason);
    await assert.rejects(pending,{name});
    await assert.rejects(waitForQuery(controller.signal,hold),{name});
    assert.equal(started,1);
  }
});

test('画像の目標サイズ・相対ズーム・標準復帰と図面端',/** 表示枠を確認する。引数なし。@returns なし */ ()=>{
  const doc={cols:256,rows:256},c={x:128,y:128};
  for (const imageSize of Object.keys(imageSizes) as (keyof typeof imageSizes)[]) {
    const view=imageView('region',doc,{imageSize},c);
    assert.equal(view.frame.width,imageSizes[imageSize]);
  }
  const first=imageView('region',doc,{zoom:1},c);
  assert.equal(first.frame.width,768);
  const second=imageView('region',doc,{zoom:1},undefined,first);
  assert.ok(Math.abs(second.frame.scale-38.4)<1e-8);
  assert.deepEqual(imageView('region',doc,{includeGrid:true},undefined,first),first);
  assert.equal(imageView('region',doc,{zoom:0},undefined,second).frame.scale,32);
  assert.equal(imageView('region',doc,{zoom:30},c).frame.scale,96);
  assert.equal(imageView('world',{cols:8,rows:8},{zoom:-30},{x:4,y:4}).frame.width,1);
  assert.equal(imageView('region',doc,{}, {x:0,y:128}).frame.width,384);
});
test('実効倍率は図面の標準を100%とし、表示用の丸めを再描画に持ち込まない',/** 自動縮小からの相対倍率と上下限を確認する。引数なし。@returns なし */ ()=>{
  const doc={cols:154,rows:100};
  const whole=imageView('region',doc,{kind:'whole'});
  const next=imageView('region',doc,{zoom:1},undefined,whole);
  assert.equal(effectiveZoomPercent('region',whole.frame.scale),15.58);
  assert.equal(effectiveZoomPercent('region',next.frame.scale),25.58);
  assert.ok(Math.abs(next.frame.scale-(768/154+3.2))<1e-10);
  for (const mode of ['world','region','floorplan'] as const) {
    for (const [zoom,percent] of [[-30,0.2],[0,100],[1,110],[30,300]]) {
      const view=imageView(mode,doc,{zoom},{x:70,y:50});
      assert.equal(effectiveZoomPercent(mode,view.frame.scale),percent);
    }
  }
});
test('画像の境界と有効画素を区別し、両端込みの幅とは別に二点間を測る',/** 小数位置と画素中心の距離を確認する。引数なし。@returns なし */ ()=>{
  const frame={width:512,height:414};
  checkImagePoint({x:511.99,y:413.99},frame);
  for (const point of [{x:410.4,y:414},{x:512,y:0},{x:928.51,y:464.94},{x:-.1,y:1}]) {
    assert.throws(/** 画像外の座標を検査する。引数なし。@returns なし */ ()=>checkImagePoint(point,frame),/0 ≤ x < 512、0 ≤ y < 414/);
  }
  const p1={x:508,y:409},p2={x:511,y:413};
  assert.equal(pixelDistanceMeters({p1,p2},.25),1.25);
  assert.equal(pixelDistanceMeters({p1:p2,p2:p1},.25),1.25);
  assert.equal(pixelDistanceMeters({p1,p2:p1},.25),0);
  assert.equal(pixelDistanceMeters({p1,p2:{x:509,y:409}},.25),.25);
});
test('対角画素と切断区間を元のPNG座標で扱う',/** 境界・順不同・線分を調べる。引数なし。@returns なし */ ()=>{
  const doc={cols:64,rows:64},view=imageView('region',doc,{}, {x:32,y:32});
  const p1={x:319,y:159},p2={x:0,y:0},rect={p1,p2};
  assert.deepEqual(pixelRect(rect,view.frame),{x:0,y:0,width:320,height:160});
  assert.deepEqual(pixelRect({p1:p2,p2},view.frame),{x:0,y:0,width:1,height:1});
  assert.throws(/** 範囲外を指定する。引数なし。@returns 矩形 */ ()=>pixelRect({p1:{x:768,y:0},p2},view.frame));
  const {frame}=imageView('region',doc,{rect},undefined,view);
  assert.deepEqual(frame.area,{x:20,y:20,width:10,height:5});
  assert.equal(frame.height,384);
  let crop=imageView('region',doc,{rect:{p1:{x:511,y:255},p2}},undefined,view);
  for (const scale of [48,51.2,54.4]) {
    assert.equal(crop.frame.width,768);
    assert.equal(crop.frame.height,384);
    assert.ok(Math.abs(crop.frame.scale-scale)<1e-8);
    crop=imageView('region',doc,{zoom:1},undefined,crop);
  }
  assert.deepEqual(clipSegment({x:-1,y:0},{x:21,y:0},{width:20,height:20}),{startPixel:p2,endPixel:{x:20,y:0},startClipped:true,endClipped:true});
});
test('同じ目印で分岐した馬車と徒歩をルートごとに比較する',/** 分岐先と区間時間を確認する。引数なし。@returns なし */ ()=>{
  const doc:import('../../../../src/models/map.ts').MapDrawing={...createDocument(32,32),cellMeters:1000,division:1};
  const m={x:3.5,y:1.5,landmarkId:'m'},b={x:7.5,y:1.5,regionId:'b'};
  const first={id:'1',travelModeId:'walk',speedPercent:100,points:[{x:1.5,y:1.5},m]};
  const cart={...first,id:'2',travelModeId:'cart',points:[{...m},b]};
  const walk={...first,id:'3',points:[{...m},{x:3.5,y:3.5},{x:7.5,y:3.5},{...b}]};
  doc.routes=[first,cart,walk];
  const modes=[walking,{id:'cart',name:'馬車',instant:false,speeds:[6,8,10]}];
  assert.deepEqual(routeDetails(first,doc,modes).vertices[1].connections,[
    {routeId:'2',vertexIndex:0,kind:'start'},{routeId:'3',vertexIndex:0,kind:'start'}]);
  assert.equal(routeDetails(cart,doc,modes).travelReference.estimates[1].minutes,30);
  const detail=routeDetails(walk,doc,modes);
  assert.equal(detail.travelReference.estimates[1].minutes,120);
  assert.equal(detail.segments[1].distanceMeters,4000);
  assert.equal(detail.segments[1].travelReference.estimates[1].minutes,60);
  modes[1].instant=true;
  assert.equal(routeDetails(cart,doc,modes).travelReference.estimates[1].minutes,0);
});
