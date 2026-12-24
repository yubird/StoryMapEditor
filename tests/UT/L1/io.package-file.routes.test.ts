/**
 * @file 作品のルートと移動手段の組み合わせが保存形式の制約を満たすことを確認する。
 * @see [保存・読み込みと互換処理](../../../docs/specs/L1/io.package-file.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPackageZip } from '../../../src/features/persistence/package-zip.ts';
import { extendWorld } from '../../../src/features/world/editing.ts';
import { addEdge } from '../../../src/features/map/document.ts';
import { WorkPackage } from '../../../src/features/persistence/work-package.ts';
import { solidPng } from '../../helpers/package-codec.ts';
import { sampleFiles } from '../../helpers/package-sample.ts';

test('14.0の標準移動手段を保存せず、ワールドと地域のルートを再編集して保存する', /** 共有頂点とプリセットの参照を保存往復する。@param なし @returns 完了 */ async () => {
  const files = sampleFiles(0, 13), work = await WorkPackage.open(await createPackageZip(files));
  const state = work.drawingBase(), id = work.regions[0].id;
  assert.equal(state.travelModes.length, 2);
  assert.equal(state.travelModes[0].id, 'walk');
  assert.equal(state.drawing.routes![0].points[0].regionId, id);
  assert.deepEqual(state.drawing.routes![0].points[1], state.drawing.routes![1].points[0]);
  assert.equal(state.drawing.routes![1].points[1].landmarkId, state.landmarks[1].id);
  assert.equal(state.travelModes[1].instant,false);
  state.travelModes[1].instant = true;
  state.travelModes[1].name = '改称した渡し船';
  state.travelModes[1].speeds = [4, 5.5, 20];
  state.drawing.routes![1].speedPercent = 400;
  const {document} = await work.loadRegion(id);
  assert.equal(document.routes![0].travelModeId, state.travelModes[1].id);
  document.routes![0].speedPercent = 10;
  const worldX = state.drawing.routes![0].points[0].x, regionY = document.routes![0].points[0].y;
  extendWorld(state, 'left', 2);
  addEdge(document, 'top', 1);
  assert.equal(state.drawing.routes![0].points[0].x, worldX + 2);
  assert.deepEqual(state.drawing.routes![0].points[1], state.drawing.routes![1].points[0]);
  assert.equal(document.routes![0].points[0].y, regionY + document.division);
  const thumbnail = new Uint8Array(solidPng(document.cols, document.rows));
  const saved = await WorkPackage.open(await work.encodeRegion(id, document, new Map(), new Map(), thumbnail, new Date().toISOString(), state));
  const presets = JSON.parse(new TextDecoder().decode((await saved.copyFiles()).get('travel-presets.json')));
  assert.deepEqual(presets, {presets: [state.travelModes[1]]});
  assert.deepEqual(saved.travelModes, state.travelModes);
  assert.deepEqual(saved.drawingBase().drawing.routes, state.drawing.routes);
  assert.deepEqual((await saved.loadRegion(id)).document.routes, document.routes);
  const restored = saved.drawingBase();
  restored.travelModes[1].instant = false;
  const normal = await WorkPackage.open(await saved.encodeWorld(restored,new Date().toISOString()));
  assert.deepEqual(normal.travelModes, restored.travelModes);
  assert.deepEqual(normal.travelModes[1].speeds, [4,5.5,20]);
  assert.equal((await normal.loadRegion(id)).document.routes![0].speedPercent,10);
  state.drawing.routes = [state.drawing.routes![0]];
  document.routes = [];
  state.travelModes.splice(1);
  const standard = await WorkPackage.open(await saved.encodeRegion(id, document, new Map(), new Map(), await saved.thumbnailBytes(id), new Date().toISOString(), state));
  assert.deepEqual(JSON.parse(new TextDecoder().decode((await standard.copyFiles()).get('travel-presets.json'))), {presets: []});
  assert.equal(standard.drawingBase().drawing.routes![0].travelModeId, 'walk');
  assert.deepEqual((await standard.loadRegion(id)).document.routes, []);
});

test('14.0は必須配列の欠落、標準の上書き、不正な速度・形状・接続を拒否する', /** 読み込み時に欠損を初期値で補わないことを検証する。@param なし @returns 完了 */ async () => {
  const files = sampleFiles(0, 13), decoder = new TextDecoder(), encoder = new TextEncoder();
  const world = JSON.parse(decoder.decode(files.get('world.json'))), [a,b] = world.drawingData.routes;
  const path = 'travel-presets.json', [mode] = JSON.parse(decoder.decode(files.get(path))).presets;
  for (const instant of [false,true]) {
    for (const speeds of [undefined,[1,2,1225],[1,2,100.1],[1,2,10_010_000],[3,3,4]]) {
      const invalid = new Map(files);
      invalid.set(path,encoder.encode(JSON.stringify({presets:[{...mode,instant,speeds}]})));
      await assert.rejects(WorkPackage.open(await createPackageZip(invalid)),/移動手段/);
    }
  }
  for (const instant of [undefined,null,0,'false']) {
    const invalid = new Map(files);
    invalid.set(path,encoder.encode(JSON.stringify({presets:[{...mode,instant}]})));
    await assert.rejects(WorkPackage.open(await createPackageZip(invalid)),/移動手段/);
  }
  const missing = new Map(files); missing.delete(path);
  await assert.rejects(WorkPackage.open(await createPackageZip(missing)), /ファイル/);
  for (const value of [{}, {presets:null}, {presets:[mode,mode]}, {presets:[{...mode,id:'walk'}]}, {presets:[{...mode,name:' '}]},
    ...[[1,1,3],[1,3,2],[0,1,2],[1,2],[1,2,3,4],[1,2,3.01]].map(/** 不正な速度を用意する。@param speeds 速度 @returns 保存値 */ speeds => ({presets:[{...mode,speeds}]}))]) {
    const bad = new Map(files); bad.set(path,encoder.encode(JSON.stringify(value)));
    await assert.rejects(WorkPackage.open(await createPackageZip(bad)), /移動手段/);
  }
  const first = a.points[0], last = a.points[2];
  for (const routes of [undefined,null,[a,a],[{...a,id:'x'}],[{...a,travelModeId:undefined}],[{...a,travelModeId:'missing'}],
    ...[undefined,0,15,410,'100'].map(/** 不正な速度比率を作る。@param speedPercent 比率 @returns ルート配列 */ speedPercent => [{...a,speedPercent}]),
    ...[[first],[first,first],[{...first,x:3},last],[{...first,landmarkId:last.landmarkId},last],[{x:-1,y:2},last],[{x:256,y:2},last],
      [{x:1,y:1},{x:4,y:4},{x:1,y:4},{x:4,y:1}]].map(/** 不正な頂点を作る。@param points 頂点 @returns ルート配列 */ points => [{...a,points}]),
    [a,{...b,points:[{x:first.x,y:first.y},b.points[1]]}]]) {
    const bad = new Map(files);
    bad.set('world.json',encoder.encode(JSON.stringify({...world,drawingData:{...world.drawingData,routes}})));
    await assert.rejects(WorkPackage.open(await createPackageZip(bad)), /ルート/);
  }
  const id = first.regionId, regionPath = `regions/${id}/region.json`, region = JSON.parse(decoder.decode(files.get(regionPath)));
  for (const routes of [undefined,null,[a],[{...b,travelModeId:'missing'}]]) {
    region.drawingData.routes = routes;
    const bad = new Map(files); bad.set(regionPath, encoder.encode(JSON.stringify(region)));
    const work = await WorkPackage.open(await createPackageZip(bad));
    await assert.rejects(work.loadRegion(id), /ルート/);
  }
  const floorFiles = sampleFiles(), floorPath = [...floorFiles.keys()].find(/** 間取りを抽出する。@param key 項目名 @returns 対象か */ key => key.startsWith('regions/') && key.includes('/floorplans/'))!;
  const floor = JSON.parse(decoder.decode(floorFiles.get(floorPath))); floor.floorplan.routes = [];
  floorFiles.set(floorPath,encoder.encode(JSON.stringify(floor)));
  const work = await WorkPackage.open(await createPackageZip(floorFiles)), store = await work.regionStore(id);
  await assert.rejects(store.floorplan(floor.id, floor.facilityId), /ルート/);
});
