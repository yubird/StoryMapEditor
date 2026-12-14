import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument } from '../../../../src/features/map/document.ts';
import { RenderCache } from '../../../../src/features/mcp/render-cache.ts';
import { renderMap, type RenderArgs } from '../../../../src/features/mcp/render.ts';

/** 範囲の競合と、単独の範囲に付いた中心指定専用の引数を区別する。@param なし @returns 検証完了 */
async function renderArguments():Promise<void> {
  const cache=new RenderCache(), signal=new AbortController().signal;
  const data={mode:'region' as const,drawing:createDocument(16,16),palette:[]};
  const diagram={mode:'region' as const,workId:'work',regionId:'region'};
  const area={x:0,y:0,width:4,height:4},viewport={diagram,area,pixelsPerCell:32};
  for (const args of [{diagram},{diagram,kind:'whole',area},{area,viewport}]) {
    await assert.rejects(renderMap(cache,data,args,signal),/いずれか一つ/);
  }
  const ranges:RenderArgs[]=[{diagram,kind:'whole'},{diagram,area},{viewport}];
  for (const args of ranges) {
    await assert.rejects(renderMap(cache,data,{...args,zoomPercent:100},signal),/zoomPercent は中心指定.*省略/);
    await assert.rejects(renderMap(cache,data,{...args,size:'近傍'},signal),/size は中心指定.*省略/);
    await assert.rejects(renderMap(cache,data,{...args,size:'周辺',zoomPercent:200},signal),/zoomPercent と size は中心指定.*省略/);
  }
  cache.dispose();
}
test('render_mapは範囲の競合と中心指定専用の引数を区別して案内する',renderArguments);
