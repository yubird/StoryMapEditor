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

test('標準移動手段を保存せず、ワールドと地域のルートを再編集して保存する', /** 共有頂点とプリセットの参照を保存往復する。@param なし @returns 完了 */ async () => {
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

test('ワールドと地域の通常ルートは軌道用の移動手段を拒否する',
  /** 通常ルートの不正な割り当てを本体と変換アプリで検証する。@param なし @returns 完了 */
  async()=>{
    const {buildCandidate,diagnose,checkForRepairs}=await import('../../../src/features/format-converter/package-file.ts');
    const files=sampleFiles(0,13),encoder=new TextEncoder(),decoder=new TextDecoder();
    const presets=JSON.parse(decoder.decode(files.get('travel-presets.json')));
    presets.presets[0].railEligible=false;
    files.set('travel-presets.json',encoder.encode(JSON.stringify(presets)));
    const work=await WorkPackage.open(await createPackageZip(files));
    const id=work.regions[0].id,state=work.drawingBase(),{document}=await work.loadRegion(id);
    const error=/通常ルートに軌道用/;
    state.travelModes[1].railEligible=true;
    await assert.rejects(work.encodeWorld(state,new Date().toISOString()),error);
    await assert.rejects(work.encodeRegion(id,document,new Map(),new Map(),await work.thumbnailBytes(id),new Date().toISOString(),state),error);
    presets.presets[0].railEligible=true;
    files.set('travel-presets.json',encoder.encode(JSON.stringify(presets)));
    await assert.rejects(WorkPackage.open(await createPackageZip(files)),error);
    const world=JSON.parse(decoder.decode(files.get('world.json')));
    world.drawingData.routes=[];
    files.set('world.json',encoder.encode(JSON.stringify(world)));
    const invalid=await createPackageZip(files);
    await assert.rejects((await WorkPackage.open(invalid)).loadRegion(id),error);
    const {errors,repairs}=await checkForRepairs(invalid);
    assert.match(errors.join(),error);
    assert.deepEqual(repairs,[]);
    const converted=await buildCandidate(invalid,{migrate:false,scale:1,approve:false,check:true});
    assert.match((await diagnose(await WorkPackage.open(converted))).join(),error);
  });

test('ルートの必須配列の欠落、標準移動手段の上書き、不正な速度・形状・接続を拒否する', /** 読み込み時に欠損を初期値で補わないことを検証する。@param なし @returns 完了 */ async () => {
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

/** 走行順、通過と0分停車を区別できる作品を作る。@param なし @returns 保存前後の作品と経路 */
async function railway(){
  const {createDocument,addFacility}=await import('../../../src/features/map/document.ts');
  const {RailNetwork}=await import('../../../src/features/routing/rail-path.ts');
  const {point}=await import('../../../src/utils/grid.ts');
  const {encodeFixture}=await import('../../helpers/package-codec.ts');
  const doc=createDocument(16,16);
  const ids:string[]=[];
  for(const x of [2,5,8]){
    const station=addFacility(doc,x,4,'station');
    if(ids.length)doc.trackLines!.push({id:crypto.randomUUID(),start:point((x-2)*4,17,4),end:point(x*4-1,17,4),startConnection:{stationId:ids.at(-1)!},endConnection:{stationId:station.id}});
    ids.push(station.id);
  }
  const mode={id:crypto.randomUUID(),name:'電車',instant:false,railEligible:true,speeds:[10,20,40]};
  const bytes=await encodeFixture(JSON.stringify(doc),{worldRoutes:[],modes:[mode]});
  const work=await WorkPackage.open(new Blob([new Uint8Array(bytes)]));
  const id=work.regions[0].id;
  const {document}=await work.loadRegion(id);
  const {legs}=new RailNetwork(document).path(ids[0],ids[2])!;
  const rapid={id:crypto.randomUUID(),name:'快速',travelModeId:mode.id,defaultMinutes:2,legs,
    stops:[{stationId:ids[0],pass:false},{stationId:ids[1],pass:true},{stationId:ids[2],pass:false}]};
  const local=structuredClone(rapid);
  local.id=crypto.randomUUID();local.name='普通';
  Object.assign(local.stops[1],{pass:false,minutes:0});
  document.railRoutes=[rapid,local];
  const saved=await work.encodeRegion(id,document,new Map(),new Map(),await work.thumbnailBytes(id),new Date().toISOString());
  return {id,document,saved,work:await WorkPackage.open(saved)};
}

test('軌道ルートの通過と0分停車は別名保存と縮尺変換後も同じ線路を参照する',
  /** 区間の派生座標は作品に含めず再構成する。@param なし @returns 完了 */
  async()=>{
    const {buildCandidate}=await import('../../../src/features/format-converter/package-file.ts');
    const {id,document,saved,work}=await railway();
    const files=await work.copyFiles();
    const raw=JSON.parse(new TextDecoder().decode(files.get('regions/'+id+'/region.json')));
    assert.equal('points' in raw.drawingData.railRoutes[0].legs[0][0],false);
    for(const blob of [saved,await work.encodeWorld(work.drawingBase(),new Date().toISOString()),await buildCandidate(saved,{migrate:false,scale:1,approve:false,check:true})]){
      const restored=await WorkPackage.open(blob);
      assert.deepEqual(restored.format,{formatVersion:15,subsetVersion:1});
      assert.deepEqual((await restored.loadRegion(id)).document.railRoutes,document.railRoutes);
    }
    document.trackLines!.pop();
    await assert.rejects(work.encodeRegion(id,document,new Map(),new Map(),await work.thumbnailBytes(id),new Date().toISOString()),/軌道ルート/);
  });

test('軌道ルートの必須値、駅・線路・手段の参照、重複と旧形式への混入を拒否する',
  /** 読み込みと未表示の地域の保存、変換の検査を照合する。@param なし @returns 完了 */
  async()=>{
    const {buildCandidate}=await import('../../../src/features/format-converter/package-file.ts');
    const {id,work}=await railway();
    const files=await work.copyFiles(),path='regions/'+id+'/region.json';
    const encoder=new TextEncoder(),decoder=new TextDecoder();
    /** 元の作品を変更せずに指定ファイルだけを書き換える。@param name 作品内パス @param data 変更内容 @returns 変更した作品 */
    function changed(name:string,data:unknown){return createPackageZip(new Map(files).set(name,encoder.encode(JSON.stringify(data))));}
    const region=JSON.parse(decoder.decode(files.get(path)));
    const [rapid,local]=region.drawingData.railRoutes;
    for(const invalid of [{id:local.id},{name:''},{travelModeId:'walk'},{travelModeId:crypto.randomUUID()},{defaultMinutes:-1},{defaultMinutes:undefined},{legs:[]},{legs:[[],[]]},{legs:[[{...rapid.legs[0][0],to:rapid.legs[1][0].to}],rapid.legs[1]]},{legs:[[{...rapid.legs[0][0],from:{trackId:rapid.legs[0][0].trackId,end:'start'}}],rapid.legs[1]]},{legs:[[{...rapid.legs[0][0],trackId:crypto.randomUUID()}],rapid.legs[1]]},{stops:local.stops}]){
      const data=structuredClone(region);
      Object.assign(data.drawingData.railRoutes[0],invalid);
      const bad=await WorkPackage.open(await changed(path,data));
      await assert.rejects(bad.loadRegion(id),/軌道ルート/);
    }
    for(const invalid of [{stationId:crypto.randomUUID()},{pass:undefined},{pass:true},{minutes:1.5},{minutes:null}]){
      const data=structuredClone(region);
      Object.assign(data.drawingData.railRoutes[0].stops[0],invalid);
      const bad=await WorkPackage.open(await changed(path,data));
      await assert.rejects(bad.loadRegion(id),/軌道ルート/);
    }
    const world=JSON.parse(decoder.decode(files.get('world.json')));
    world.drawingData.railRoutes=[];
    await assert.rejects(WorkPackage.open(await changed('world.json',world)),/ワールドには軌道ルート/);
    const presets=JSON.parse(decoder.decode(files.get('travel-presets.json')));
    presets.presets[0].railEligible=1;
    await assert.rejects(WorkPackage.open(await changed('travel-presets.json',presets)),/軌道用/);
    delete presets.presets[0].railEligible;
    const manifest=JSON.parse(decoder.decode(files.get('manifest.json')));
    for(const subset of [0,1]){
      manifest.fileInfo.format={formatVersion:14,subsetVersion:subset};
      const old=await changed('manifest.json',manifest);
      await assert.rejects(WorkPackage.open(old),/StoryMapConverter/);
      await assert.rejects(buildCandidate(old,{migrate:true,scale:2,approve:false,check:true}),/軌道用/);
      const copy=new Map(files);
      copy.set('travel-presets.json',encoder.encode(JSON.stringify(presets)));
      copy.set('manifest.json',encoder.encode(JSON.stringify(manifest)));
      const mixed=await createPackageZip(copy);
      await assert.rejects(WorkPackage.open(mixed),/StoryMapConverter/);
      const {openForConversion}=await import('../../../src/features/format-converter/package-file.ts');
      const previous=await openForConversion(mixed);
      await assert.rejects(previous.loadRegion(id),/線路の接続網/);
      await assert.rejects(previous.encodeWorld(previous.drawingBase(),new Date().toISOString()),/軌道ルート/);
      await assert.rejects(buildCandidate(mixed,{migrate:true,scale:2,approve:false,check:true}),/軌道ルート/);
    }
  });
test('v15.1の地域はT字分岐を共有し、駅面と分岐、交差だけの線路を分離して保存する',
  /** 分岐を通るルートを再読込し、接続点の欠落・重複・順序変更も検査する。@param なし @returns 完了 */
  async()=>{
    const {createDocument,addFacility}=await import('../../../src/features/map/document.ts');
    const {RailNetwork}=await import('../../../src/features/routing/rail-path.ts');
    const {point}=await import('../../../src/utils/grid.ts');
    const {encodeFixture}=await import('../../helpers/package-codec.ts');
    const doc=createDocument(24,20);
    const a=addFacility(doc,2,8,'station'),b=addFacility(doc,18,8,'station'),c=addFacility(doc,10,16,'station');
    doc.trackLines=[
      {id:'main',start:point(12,33,4),end:point(71,33,4),startConnection:{stationId:a.id},endConnection:{stationId:b.id}},
      {id:'branch',start:point(41,33,4),end:point(41,63,4),startConnection:{trackId:'main'},endConnection:{stationId:c.id}},
      {id:'cross',start:point(25,15,4),end:point(25,45,4)},
      {id:'near',start:point(12,33,4),end:point(12,15,4),startConnection:{trackId:'main'}},
    ];
    const mode={id:crypto.randomUUID(),name:'電車',instant:false,railEligible:true,speeds:[10,20,40]};
    const bytes=await encodeFixture(JSON.stringify(doc),{worldRoutes:[],modes:[mode]});
    const work=await WorkPackage.open(new Blob([new Uint8Array(bytes)]));
    const id=work.regions[0].id, path='regions/'+id+'/region.json';
    const {document}=await work.loadRegion(id);
    const {legs}=new RailNetwork(document).path(a.id,c.id)!;
    document.railRoutes=[{id:crypto.randomUUID(),name:'支線',travelModeId:mode.id,defaultMinutes:2,legs,
      stops:[{stationId:a.id,pass:false},{stationId:c.id,pass:false}]}];
    const saved=await work.encodeRegion(id,document,new Map(),new Map(),await work.thumbnailBytes(id),new Date().toISOString());
    const reopened=await WorkPackage.open(saved);
    const restored=(await reopened.loadRegion(id)).document;
    assert.deepEqual(restored.trackLines,doc.trackLines);
    assert.deepEqual(restored.railRoutes,document.railRoutes);
    const files=await reopened.copyFiles();
    const raw=JSON.parse(new TextDecoder().decode(files.get(path)));
    const {nodes,lines}=raw.drawingData.trackGraph;
    assert.equal('trackLines' in raw.drawingData,false);
    assert.deepEqual(lines[0].nodes,['main:start','near:start','branch:start','main:end']);
    assert.deepEqual(lines[2].nodes,['cross:start','cross:end']);
    assert.equal(lines[1].nodes[0],lines[0].nodes[2]);
    const leg=raw.drawingData.railRoutes[0].legs[0];
    assert.equal(leg[0].from,'main:start');
    assert.equal(leg.at(-1).from,'branch:start');
    assert.equal(leg.at(-1).to,'branch:end');
    for(const graph of [
      {nodes:nodes.slice(1),lines},{nodes:[...nodes,nodes[0]],lines},
      {nodes,lines:[{...lines[0],nodes:['main:start','branch:start','near:start','main:end']},...lines.slice(1)]},
      {nodes,lines:[lines[0],{...lines[1],startOn:'missing'},...lines.slice(2)]},
      {nodes,lines:[{...lines[0],nodes:['main:start','main:end']},...lines.slice(1)]},
    ]){
      raw.drawingData.trackGraph=graph;
      files.set(path,new TextEncoder().encode(JSON.stringify(raw)));
      const invalid=await WorkPackage.open(await createPackageZip(files));
      await assert.rejects(invalid.loadRegion(id),/線路/);
    }
  });
test('未表示地域の軌道ルートを削除して保存し、履歴から接続点と停車設定を復元する',
  /** ワールドからの差分保存だけで削除と復元を行う。@param なし @returns 完了 */
  async()=>{
    const {saveRailRoutes}=await import('../../../src/features/routing/rail-persistence.ts');
    const {id,document,saved}=await railway();
    const routes=saveRailRoutes(document.railRoutes!);
    const snapshot=structuredClone(routes);
    const original=await WorkPackage.open(saved);
    const time=new Date().toISOString();
    const removed=await WorkPackage.open(await original.encodeWorld(
      original.drawingBase(),time,new Map(),undefined,new Map([[id,[]]])));
    const restored=await WorkPackage.open(await removed.encodeWorld(
      removed.drawingBase(),time,new Map(),undefined,new Map([[id,routes]])));
    assert.deepEqual(routes,snapshot);
    /** 照合する保存済みの地域だけを取得する。@param work 対象作品 @returns 地域の描画データ */
    async function drawing(work:WorkPackage){
      return JSON.parse(new TextDecoder().decode(await work.regionBytes(id))).drawingData;
    }
    const before=await drawing(original),after=await drawing(removed);
    assert.equal('railRoutes' in after,false);
    assert.deepEqual(after.trackGraph,before.trackGraph);
    assert.deepEqual(await drawing(restored),before);
    assert.deepEqual((await restored.loadRegion(id)).document.railRoutes,document.railRoutes);
  });
test('保存した迂回経路は読み込みだけで変更せず、再編集の確定時に最短経路へ更新する',
  /** 同一の停車駅間に距離の異なる線路を設け、保存参照と再計算結果を比較する。@param なし @returns 完了 */
  async()=>{
    const {RailNetwork}=await import('../../../src/features/routing/rail-path.ts');
    const {RailDraft}=await import('../../../src/features/routing/rail-draft.ts');
    const {point}=await import('../../../src/utils/grid.ts');
    const {id,document,work}=await railway();
    const local=document.railRoutes![1];
    const original=structuredClone(local);
    const from=local.stops[0].stationId,to=local.stops[1].stationId;
    const detour=[
      {id:crypto.randomUUID(),start:point(12,18,4),end:point(15,22,4),startConnection:{stationId:from}},
      {id:crypto.randomUUID(),start:point(15,22,4),end:point(19,18,4),endConnection:{stationId:to}},
    ];
    local.legs[0]=new RailNetwork({...document,trackLines:detour}).path(from,to)!.legs[0];
    document.trackLines!.push(...detour);
    const blob=await work.encodeRegion(id,document,new Map(),new Map(),await work.thumbnailBytes(id),new Date().toISOString());
    const restored=(await (await WorkPackage.open(blob)).loadRegion(id)).document;
    assert.deepEqual(restored.railRoutes![1],local);
    const draft=new RailDraft(new RailNetwork(restored),restored.railRoutes![1]);
    const result=draft.confirm(restored.railRoutes!,new Set([local.travelModeId]));
    assert.deepEqual(result,{route:original});
    assert.deepEqual(restored.railRoutes![1],local);
  });
test('駅の出入り口への明示接続と同じ座標の未接続を保存し分け、参照切れと旧形式への混入を拒否する',
  /** 本体と変換処理に同じ地域を渡し、位置、出入り口ID、駅種別、対象図面を検証する。@param なし @returns 完了 */
  async()=>{
    const {createDocument,addFacility}=await import('../../../src/features/map/document.ts');
    const {addEntrance}=await import('../../../src/features/placed-assets/entrances.ts');
    const {encodeFixture}=await import('../../helpers/package-codec.ts');
    const {buildCandidate,openForConversion}=await import('../../../src/features/format-converter/package-file.ts');
    const {restoreRegionGraph}=await import('../../../src/features/track/graph-file.ts');
    const doc=createDocument(16,16),station=addFacility(doc,5,5,'station');
    addEntrance(station,4);addEntrance(station,4);
    const entranceId=station.entrances[0].id=crypto.randomUUID(),link={stationId:station.id,entranceId};
    const route={id:crypto.randomUUID(),points:[{x:22,y:9},{x:22,y:24,stationEntrance:link},{x:35,y:35}],speedPercent:120,travelModeId:'walk'};
    doc.routes=[route];
    const original=new Blob([new Uint8Array(await encodeFixture(JSON.stringify(doc)))]);
    const work=await WorkPackage.open(original),id=work.regions[0].id;
    const {document}=await work.loadRegion(id);
    assert.deepEqual(document.routes,doc.routes);
    const files=await work.copyFiles(),path='regions/'+id+'/region.json',decoder=new TextDecoder(),encoder=new TextEncoder();
    const raw=JSON.parse(decoder.decode(files.get(path)));
    /** 作品の地域だけを差し替える。@param region 検証する地域 @param base 作品内のファイル @returns 作品 */
    function replace(region:unknown,base=files){return createPackageZip(new Map(base).set(path,encoder.encode(JSON.stringify(region))));}
    for(const connected of [true,false]){
      if(!connected)delete document.routes![0].points[1].stationEntrance;
      const saved=await work.encodeRegion(id,document,new Map(),new Map(),await work.thumbnailBytes(id),new Date().toISOString());
      for(const blob of [saved,await buildCandidate(saved,{migrate:false,scale:1,approve:false,check:true})]){
        const copy=await WorkPackage.open(blob);
        const restored=(await copy.loadRegion(id)).document;
        assert.deepEqual(restored.routes,document.routes);
        assert.deepEqual(restored.facilities[0].entrances,station.entrances);
      }
    }
    for(const invalid of [{x:22.5},{stationEntrance:null},{stationEntrance:{}},{stationEntrance:{...link,stationId:crypto.randomUUID()}},{stationEntrance:{...link,entranceId:crypto.randomUUID()}},{stationEntrance:{...link,entranceId:1}},{regionId:id}]){
      const data=structuredClone(raw);
      Object.assign(data.drawingData.routes[0].points[1],invalid);
      const bad=await WorkPackage.open(await replace(data));
      await assert.rejects(bad.loadRegion(id),/ルート/);
    }
    for(const change of ['missing','duplicate','invalid','facility']){
      const data=structuredClone(raw),asset=data.drawingData.facilities[0];
      if(change==='duplicate')asset.entrances[1].id=entranceId;
      if(change==='missing')delete asset.entrances[0].id;
      if(change==='invalid')asset.entrances[0].id='1';
      if(change==='facility')asset.kind='facility';
      const bad=await WorkPackage.open(await replace(data));
      await assert.rejects(bad.loadRegion(id),/出入り口/);
    }
    const world=JSON.parse(decoder.decode(files.get('world.json')));
    world.drawingData.routes=[route];
    await assert.rejects(WorkPackage.open(await createPackageZip(new Map(files).set('world.json',encoder.encode(JSON.stringify(world))))),/出入り口/);
    document.routes![0].points[1].stationEntrance={...link,stationId:'missing'};
    await assert.rejects(work.encodeRegion(id,document,new Map(),new Map(),await work.thumbnailBytes(id),new Date().toISOString()),/出入り口/);
    const manifest=JSON.parse(decoder.decode(files.get('manifest.json')));
    manifest.fileInfo.format={formatVersion:14,subsetVersion:1};
    const legacy=new Map(files).set('manifest.json',encoder.encode(JSON.stringify(manifest)));
    restoreRegionGraph(raw);
    for(const part of ['id','reference']){
      const data=structuredClone(raw);
      if(part==='id')delete data.drawingData.routes[0].points[1].stationEntrance;
      else delete data.drawingData.facilities[0].entrances[0].id;
      const previous=await replace(data,legacy);
      const old=await openForConversion(previous);
      await assert.rejects(old.loadRegion(id),/出入り口/);
      await assert.rejects(old.encodeWorld(old.drawingBase(),new Date().toISOString()),/出入り口/);
      await assert.rejects(buildCandidate(previous,{migrate:true,scale:2,approve:false,check:true}),/出入り口/);
    }
    delete raw.drawingData.facilities[0].entrances[0].id;
    delete raw.drawingData.routes[0].points[1].stationEntrance;
    const crossing=await openForConversion(await replace(raw,legacy));
    await assert.rejects(crossing.loadRegion(id),/横切/);
  });
