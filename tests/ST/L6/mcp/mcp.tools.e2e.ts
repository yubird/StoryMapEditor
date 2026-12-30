/**
 * @file 製品版のMCP接続と認証、編集中の作品の照会、古い計算結果の破棄と再起動後の再接続を確認する。
 * @see [MCPの接続・認証と共通の応答形式](../../../../docs/specs/L6/mcp/mcp.protocol.md)
 * @see [MCPツール一覧](../../../../docs/specs/L6/mcp/README.md)
 */
import { expectPoint, recordPointLabels } from '../../../helpers/pointing.ts';
import { encodeTilePng } from '../../../../src/features/persistence/tile-png.ts';
import { openContent } from '../../../helpers/png.ts';
import { createEndpointTunnel, setTunnelPath } from '../../../../src/features/tunnel/endpoints.ts';
import { pngPath } from '../../../helpers/evidence.ts';
import { clickCell } from '../../../helpers/floorplan-editor.ts';
import { selectStructure } from '../../../../src/features/floorplan/structure-selection.ts';
import { enclosure, structureDocument, fixtureReviewDocument } from '../../../helpers/structure.ts';
import { installConnection } from '../../../../src/features/floorplan/levels.ts';
import { test, expect, _electron } from '@playwright/test';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { createDocument, addFacility, recenterFacility } from '../../../../src/features/map/document.ts';
import { makeObject, setObjectSize } from '../../../../src/features/placed-assets/objects.ts';
import { applyPalette } from '../../../../src/features/palette/palette.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { refreshPlanEntrances } from '../../../../src/features/floorplan/entrances.ts';
import { point, rectangle } from '../../../../src/utils/grid.ts';
import { clickWorld, dragWorld } from '../../../helpers/world-editor.ts';
import { encodeFixture, makeTestFixture, TEST_REGION_ID } from '../../../helpers/package-codec.ts';
import {branchedRailJourney} from '../../../helpers/rail-journey.ts';
import {saveRailRoutes} from '../../../../src/features/routing/rail-persistence.ts';
import { canvasPoint, enterRegionFromWorld, selectFacility, selectCanvasAt, enterFloorplan } from '../../../helpers/canvas.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { focusPage, approveSave, savedNativeDocument, waitForNativeMenu, invokeMenu, quitApp, replayNativeHistory } from '../../../helpers/desktop-editor.ts';

/** ローカル試験専用の空きポートを取得する。@param なし @returns 解放済みのポート番号 */
async function availablePort(): Promise<number> {
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const address = probe.address();
  if (!address || typeof address === 'string') throw new Error('試験ポートがありません。');
  const closed = once(probe, 'close');
  probe.close();
  await closed;
  return address.port;
}

/** 専用Workerの応答を保留し、切断・取消と編集画面・サーバーそれぞれのタイムアウトを確認する。@param page 製品画面 @param endpoint 接続先 @param token 試験用認証値 @param diagram 図面 @param init 初期化引数 @returns 完了 */
async function verifyCancellation(page:import('@playwright/test').Page,endpoint:string,token:string,diagram:unknown,init:unknown):Promise<void> {
  const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
  /** MCP要求を送信する。@param body JSON-RPCメッセージ @param session セッションID @param signal クライアント切断 @returns HTTP応答 */
  function send(body:object,session?:string,signal?:AbortSignal) {
    return fetch(endpoint,{method:'POST',headers:{...headers,...(session && {'Mcp-Session-Id':session})},body:JSON.stringify({jsonrpc:'2.0',...body}),signal});
  }
  const first=(await send({method:'initialize',params:init,id:1})).headers.get('Mcp-Session-Id')!;
  const other=(await send({method:'initialize',params:init,id:1})).headers.get('Mcp-Session-Id')!;
  expect(first).toBeTruthy();
  expect(other).not.toBe(first);
  await page.evaluate(/** 試験対象の場所照会とPNGの返信を保留し、実Workerの終了を数える。@param なし @returns なし */ ()=>{
    const originalPost=Worker.prototype.postMessage,originalEnd=Worker.prototype.terminate,held=new WeakSet<Worker>();
    const counts=document.body.dataset;
    counts.held=counts.ended='0';
    Worker.prototype.postMessage=/** 試験対象の要求を識別する。@param message 照会 @param options 転送指定 @returns なし */ function(message,options) {
      if (message?.name==='find_places' || message?.job?.frame) {held.add(this);counts.held=String(Number(counts.held)+1);return;}
      Reflect.apply(originalPost,this,[message,options]);
    };
    Worker.prototype.terminate=/** 終了を記録する。@param なし @returns なし */ function() {
      if (held.delete(this)) counts.ended=String(Number(counts.ended)+1);
      originalEnd.call(this);
    };
  });
  const query={id:2,method:'tools/call',params:{name:'find_places',arguments:{diagram}}};
  const controller=new AbortController();
  const render={...query,params:{name:'render_map',arguments:{diagram,area:{x:0,y:0,width:2,height:2}}}};
  const disconnected=send(render,other,controller.signal).catch(/** クライアント切断を受け取る。@param なし @returns 応答なし */ ()=>null);
  const cancelled=send(query,first);
  await expect(page.locator('body')).toHaveAttribute('data-held','2');
  expect((await send({method:'notifications/cancelled',params:{requestId:2}},first)).status).toBe(202);
  expect((await (await cancelled).json()).result).toMatchObject({isError:true,content:[{text:expect.stringMatching(/^\[MCP_CANCELLED\].*取り消/)}]});
  await expect(page.locator('body')).toHaveAttribute('data-ended','1',{timeout:1500});
  controller.abort();
  expect(await disconnected).toBeNull();
  await expect(page.locator('body')).toHaveAttribute('data-ended','2',{timeout:1500});
  const editorTimeout=send(render,first);
  await expect(page.locator('body')).toHaveAttribute('data-held','3');
  await page.evaluate(/** 次の照会だけ編集画面側の期限を止め、サーバー側の期限まで保留する。@param なし @returns なし */ ()=>{
    const timeout=AbortSignal.timeout;
    AbortSignal.timeout=/** 照会以外のタイマーは変更しない。@param ms 待機時間 @returns 期限の通知 */ (ms)=>{
      if (ms!==4500) return timeout.call(AbortSignal,ms);
      AbortSignal.timeout=timeout;
      return new AbortController().signal;
    };
  });
  const serverTimeout=send(render,other);
  await expect(page.locator('body')).toHaveAttribute('data-held','4');
  expect((await (await editorTimeout).json()).result).toMatchObject({isError:true,content:[{text:expect.stringMatching(/^\[MCP_TIMEOUT\].*編集画面.*タイムアウト.*4\.5秒.*再試行/)}]});
  expect((await (await serverTimeout).json()).result).toMatchObject({isError:true,content:[{text:expect.stringMatching(/^\[MCP_TIMEOUT\].*MCPサーバー.*タイムアウト.*5秒.*再試行/)}]});
  await expect(page.locator('body')).toHaveAttribute('data-ended','4',{timeout:1500});
}
/** ローカルMCPの初期化・認証・未保存状態と終了後の再接続を確認する。@param なし @returns 完了 */
async function inspectEditor(): Promise<void> {
  const address = await availablePort();
  const endpoint = 'http://127.0.0.1:' + address + '/mcp';
  const token = randomBytes(32).toString('hex');
  const env: Record<string,string> = {STORYMAP_SETTINGS_DIR:test.info().outputPath('settings'), STORYMAP_MCP_TOKEN:token, STORYMAP_MCP_PORT:String(address)};
  for (const [key,value] of Object.entries(process.env)) if (!(key in env) && key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const init = {protocolVersion:'2025-11-25', capabilities:{}, clientInfo:{name:'StoryMapEditor integration test', version:'1'}};
  let id = 0;
  /** 通常のHTTP接続でJSON-RPC要求を送る。@param method メソッド @param params 引数 @param overrides 検証用のヘッダー @returns HTTP応答 */
  function request(method: string, params = {}, overrides: Record<string,string> = {}) {
    return fetch(endpoint,{method:'POST', headers:{'Content-Type':'application/json', Accept:'application/json, text/event-stream', Authorization:'Bearer '+token,...overrides},
      body:JSON.stringify({jsonrpc:'2.0', id:++id, method, params}), signal:AbortSignal.timeout(6000)});
  }
  /** 公開されたツールを通常の入口から呼ぶ。@param なし @returns ツール結果 */
  async function context() { return (await (await request('tools/call',{name:'get_editor_context',arguments:{}})).json()).result; }
  const doc = createDocument(), facility = addFacility(doc,2,2);
  facility.name = '執筆相談用の寮';
  const large=addFacility(doc,1,12);
  large.name='見切れ確認の施設';
  large.cells=rectangle({x:0,y:0},{x:24*doc.division-1,y:doc.division-1});
  recenterFacility(large,doc.division);
  const hiddenLabel={id:crypto.randomUUID(),name:'旧街道',label:point(16,16,4),cells:rectangle({x:8,y:12},{x:24,y:16}),
    fontSize:16,showRange:false,paletteId:doc.palettes.map[0].id};
  doc.labels.push(hiddenLabel);
  const direction={id:crypto.randomUUID(),name:'街道の行き先',position:point(28,12,4),warning:false,showLabel:true,fontSize:18};
  doc.directions.push(direction);
  for (let x=0;x<=30;x++) doc.paint[`${x},16`]=x<15?'road':'street';
  for (let y=12;y<16;y++) doc.paint[`10,${y}`]='road';
  doc.paint['9,12']='road';
  doc.paint['40,16']='street';
  doc.trackLines=[{id:crypto.randomUUID(),start:point(18,14,4),end:point(18,18,4)}];
  const portalA={x:8,y:7.125},portalB={x:12,y:7.125},bend={x:10,y:8.625},mid={x:9,y:7.875};
  const tunnel=createEndpointTunnel({x:32,y:28.5},{x:48,y:28.5},12);
  setTunnelPath(tunnel,[tunnel.start,{x:40,y:34.5},tunnel.end]);
  tunnel.name='山越え';tunnel.subtitle='旧道';tunnel.portalSize='大';tunnel.label={x:8,y:-8};
  doc.tunnels=[tunnel];
  for(const at of rectangle({x:32,y:25},{x:47,y:36})) doc.paint[at]='mountain';
  doc.paint['31,28']='road';doc.paint['48,28']='road';
  facility.floorplan = createFloorplan(doc,facility,false);
  /** HTTP経由で場所を照会する。@param name ツール @param args 検索条件 @returns ツール応答 */
  async function call(name:string,args:unknown) {return (await (await request('tools/call',{name,arguments:args})).json()).result;}
  const floor=facility.floorplan;
  floor.site=rectangle({x:0,y:0},{x:40,y:24}).filter(/** 敷地の中抜きを作る。@param at 分割セル @returns 残すか */ at=>at!=='38,22');
  refreshPlanEntrances(floor);
  for (const [x,y,xx,yy] of [[4,4,36,4],[36,4,36,20],[36,20,4,20],[4,20,4,4],[20,4,20,20]]) {
    floor.walls.push({id:crypto.randomUUID(),kind:'wall',start:point(x,y,4),end:point(xx,yy,4)});
  }
  const [west,east]=['西棟','東棟'].map(/** 同名で位置の異なる部屋を用意する。@param subtitle 棟名 @param i 位置 @returns 部屋 */ (subtitle,i)=>({
    id:crypto.randomUUID(),name:'自習室',subtitle,cells:rectangle({x:4+16*i,y:4},{x:19+16*i,y:19})}));
  floor.rooms=[west,east];
  const lightId=crypto.randomUUID(), corridorId=crypto.randomUUID();
  for (const value of rectangle({x:4,y:0},{x:35,y:3})) floor.floors[value]='wood';
  const desk=makeObject('furniture',6,0,4);
  setObjectSize(desk,8.25,3.5);
  applyPalette(doc,'floorplan',desk,doc.palettes.floorplan[0].id);
  floor.objects.push(desk);
  const mainId=crypto.randomUUID(), registeredBuilding={id:mainId,name:'母屋',needsReview:false};
  const mainFloorCells=rectangle({x:4,y:0},{x:35,y:3});
  floor.buildings=[{...registeredBuilding,subtitle:'',label:{x:12,y:8},anchor:{x:10,y:1},fontSize:12,
    selection:{levels:{1:{floors:mainFloorCells,rooms:[west.id],site:[],objects:[],pillars:[],labels:[],walls:[]}},connections:[],count:mainFloorCells.length+1}}];
  floor.lights=[{id:corridorId,cell:{x:16,y:2},surface:'地面・床',name:'回廊の行灯',watts:5,height:40,edges:[],insets:{}},
    {id:lightId,cell:{x:19,y:10},surface:'壁・塀',name:'読書灯',watts:5,height:140,edges:['right'],insets:{right:.375}},
    {id:crypto.randomUUID(),cell:{x:11,y:11},surface:'天井',name:'天井灯',watts:20,edges:[],insets:{}}];
  for (const at of rectangle({x:24,y:12},{x:31,y:15})) floor.floors[at]='wood';
  installConnection(floor,{id:crypto.randomUUID(),kind:'stairs',stairKind:'steep',direction:'right',length:2,width:1,origin:{x:6,y:3},sourceLevel:1,target:2,previousFloors:{}});
  const loft=floor.upperFloors![0], loftWalls=enclosure(loft,'loft',12,8,20,16);
  loft.floors['12,8']='wood';
  floor.buildings[0].selection.levels[2]={floors:['12,8'],walls:loftWalls.map(/** 登録壁のIDを取得する。@param wall 壁 @returns ID */ wall=>wall.id),rooms:[],objects:[],site:[],pillars:[],labels:[]};
  const loftLightId=crypto.randomUUID();
  loft.lights=[{id:loftLightId,cell:{x:16,y:11},surface:'天井',name:'吊行灯',watts:5,edges:[],insets:{}}];
  const window=makeTestFixture(floor.walls[0],4,'window',2,4);
  window.configuration={sillHeightCm:80,openingHeightCm:60,treatment:'materials',segments:[{materialId:'shoji',heightCm:30},{materialId:'lattice',heightCm:30}]};
  window.sourcePresetName='格子腰の障子窓';
  window.configuration.handle={id:'wood-pull',side:'right'};
  const windowSummary = {sourcePresetName:'格子腰の障子窓',materials:['障子','格子'],widthMeters:1,sillHeightCm:80,openingHeightCm:60};
  const expectedWindow = {sourcePresetName:'格子腰の障子窓',handle:{id:'wood-pull',name:'木製棒引手',previewSide:'right'}};
  const expectedSegments = [
    {materialId:'shoji',name:'障子',description:'障子紙が光を柔らかく通す面。',heightCm:30,lightTransmission:0.4,lightDiffusion:'high',windTransmission:0},
    {materialId:'lattice',name:'格子',description:'隙間のある格子。',heightCm:30,lightTransmission:0.8,lightDiffusion:'low',windTransmission:0.8},
  ];
  const eastDoor=makeTestFixture(floor.walls[1],4,'door',4,4);
  eastDoor.sourcePresetName='標準的な木戸';
  const leftWindow=makeTestFixture(floor.walls[0],4,'window',22,4);
  leftWindow.configuration!.handle={id:'round',side:'left'};
  const fence = {id:crypto.randomUUID(),kind:'fence' as const,start:point(24,1,4),end:point(32,1,4)};
  floor.walls.push(fence);
  const fenceDoor = makeTestFixture(fence,4,'door',2,4);
  fenceDoor.configuration = {sillHeightCm:0,openingHeightCm:260,fitToCeiling:true,treatment:'materials',segments:[{materialId:'wood-black',heightCm:260}]};
  floor.fixtures=[eastDoor,window,leftWindow,fenceDoor];
  facility.floorplanId=crypto.randomUUID();
  const chapter=crypto.randomUUID(), scene=crypto.randomUUID(), other=crypto.randomUUID();
  const floorMemo={commentId:crypto.randomUUID(),commentTarget:'floorplan' as const,regionId:TEST_REGION_ID,floorplanId:facility.floorplanId,floorId:1,
    scenarioItemId:scene,order:0,memo:'窓辺で待つ。\n雨の音がする。',tags:['再会','雨'],position:point(8,4,4),createdTimestamp:'2026-01-01',updatedTimestamp:'2026-01-01'};
  const worldMemo={commentId:crypto.randomUUID(),commentTarget:'world' as const,scenarioItemId:other,order:0,memo:'',tags:['出発'],position:point(2,2,1),createdTimestamp:'2026-01-01',updatedTimestamp:'2026-01-01'};
  doc.workComments={regionId:TEST_REGION_ID,layers:[{name:'章',type:'integer'},{name:'場面',type:'string',optional:true}],data:{
    scenarioItems:[{id:other,parentId:null,value:2,order:1},{id:chapter,parentId:null,value:1,order:0},{id:scene,parentId:chapter,value:'雨宿り',order:0}],
    comments:[worldMemo,floorMemo]}};
  const mode={id:crypto.randomUUID(),name:'馬車',instant:false, speeds:[6,10,12]};
  const landmark={id:crypto.randomUUID(),name:'峠',subtitle:'',position:point(14,2,1),paletteId:doc.palettes.map[0].id};
  const worldLine={id:crypto.randomUUID(),travelModeId:mode.id,speedPercent:200,
    points:[{x:2.5,y:2.5,regionId:TEST_REGION_ID},{x:8.5,y:2.5},{x:14.5,y:2.5,landmarkId:landmark.id}]};
  const crossing={id:crypto.randomUUID(),travelModeId:'walk',speedPercent:100,points:[{x:11.5,y:.5},{x:11.5,y:6.5}]};
  const regional={id:crypto.randomUUID(),travelModeId:mode.id,speedPercent:200,
    points:[{x:8.5,y:40.5},{x:16.5,y:46.5},{x:24.5,y:40.5}]};
  const gate={id:crypto.randomUUID(),name:'ゲート',instant:true,speeds:[3,4,5]};
  const branch={id:crypto.randomUUID(),travelModeId:gate.id,speedPercent:10,points:[regional.points[1],{x:16.75,y:39.5},{x:16.5,y:38.5}]};
  doc.routes=[regional,branch];
  for(let x=12;x<=16;x++) doc.paint[`${x},39`]='road';
  for(let x=4;x<=8;x++) {doc.paint[`${x},40`]='road';doc.paint[`${x+20},40`]='road';}
  const buffer = await encodeFixture(JSON.stringify(doc),{worldRoutes:[worldLine,crossing],modes:[mode,gate],landmarks:[landmark]});
  for (const restart of [false,true]) {
    const app = await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
    try {
      const page = await app.firstWindow();
      await expect.poll(/** 独立プロセスの待受開始を待つ。@param なし @returns 初期化できたか */ async () => {
        try { return (await (await request('initialize',init)).json()).result.protocolVersion; } catch { return null; }
      }).toBe(init.protocolVersion);
      expect((await context()).isError).toBe(true);
      if (restart) {
        const {doc,options,ids,branch}=branchedRailJourney();
        const unused=addFacility(doc,12,4,'station');
        unused.name='未停車駅';
        const buffer=await encodeFixture(JSON.stringify({...doc,railRoutes:saveRailRoutes(options.railRoutes)}),{worldRoutes:[],modes:options.modes});
        await page.locator('#file').setInputFiles({name:'rail.smepkg',mimeType:'application/x-smepkg',buffer});
        await expect(page.locator('#status')).toContainText('読み込みました');
        await enterRegionFromWorld(page);
        const diagram=(await context()).structuredContent.viewport.diagram;
        const image=(await call('render_map',{diagram,area:{x:4,y:3,width:3,height:3},includeFacilityNames:true})).structuredContent;
        const legend=(await call('get_map_legend',{renderId:image.renderId,point:{x:image.width/2,y:image.height/2}})).structuredContent;
        const station=legend.entries.find(/** 画像中央の駅を特定する。@param entry 凡例 @returns 駅か */(entry:{kind:string})=>entry.kind==='station');
        expect(station).toMatchObject({id:ids[1],name:'中央駅'});
        const details=(await call('get_place',{diagram,id:station.id,details:true})).structuredContent;
        expect(details.entrances).toMatchObject([{number:1,side:'bottom',point:{x:5.5,y:5},roadConnected:true,connectedRouteIds:[]}]);
        expect(details.stoppingRoutes).toMatchObject([
          {name:'普通列車',stopMinutes:3,nextStop:{name:'東駅'}},
          {id:branch.id,name:'北直通',stopMinutes:1,previousStop:{name:'西駅'},nextStop:{name:'北駅'}}
        ]);
        expect(details.passingRoutes).toMatchObject([{name:'快速',stopType:'pass',stopMinutes:null}]);
        const lines=(await call('find_places',{diagram,query:'直通',kind:'railRoute'})).structuredContent;
        expect(lines.places).toMatchObject([{id:details.stoppingRoutes[1].id,name:'北直通',kind:'railRoute'}]);
        const line=(await call('get_place',{diagram,id:lines.places[0].id})).structuredContent;
        expect(line).toMatchObject({bidirectional:true,travelMode:{name:'電車'},defaultMinutes:4,
          stops:[{name:'西駅',stopType:'terminal'},{stationId:station.id,stopMinutes:1},{name:'北駅',stopType:'terminal'}]});
        const start={x:2.625,y:5.125},end={x:8.625,y:5.125};
        const direct={diagram,stops:[start,end]};
        const fast=(await call('get_region_route',direct)).structuredContent;
        expect(fast).toMatchObject({status:'ready',priority:'distance',sections:[
          {kind:'stationWalk',station:{kind:'board',name:'西駅'}},
          {kind:'rail',ride:{name:'快速',trackIds:[doc.trackLines![0].id]}},
          {kind:'rail',ride:{pass:true},waitMinutes:0},
          {kind:'rail',ride:{toName:'東駅'}},
          {kind:'stationWalk',station:{kind:'alight',name:'東駅'}}]});
        expect(fast.sections[1].ride.id).toBe(details.passingRoutes[0].id);
        expect(fast).not.toHaveProperty('includeRail');
        expect(fast).not.toHaveProperty('preferFewerTransfers');
        await selectFacility(page,doc.facilities[1]);
        const selected=(await context()).structuredContent.selection;
        expect(selected).toEqual({kind:'station',id:station.id,name:station.name});
        const via={diagram,priority:'time',stops:[start,{stationId:selected.id},end]};
        const unavailable=(await call('get_region_route',{diagram,stops:[start,{stationId:unused.id},end]})).structuredContent;
        expect(unavailable).toMatchObject({status:'unreachable',reason:'no_stopping_rail_route',stopIndex:1,
          requestedStop:{stationId:unused.id},message:'経由地「未停車駅」に停車する軌道ルートがありません。'});
        const slow=(await call('get_region_route',via)).structuredContent;
        expect(slow.sections[2]).toMatchObject({kind:'rail',ride:{name:'普通列車',pass:false},waitMinutes:3});
        expect(slow.priority).toBe('time');
        const paged=(await call('get_region_route',{...via,offset:2,limit:1})).structuredContent;
        expect(paged).toMatchObject({stopMinutes:3,transferCount:0,transferMinutes:0,railDistanceMeters:40,
          rides:[{routeId:slow.sections[1].ride.id,route:'普通列車',from:'西駅',to:'東駅'}],sections:[slow.sections[2]],nextOffset:3});
        expect(paged.rides).toEqual(slow.rides);
        const firstPage=(await call('get_region_route',{...via,limit:1})).structuredContent;
        expect(firstPage.sections).toMatchObject([{kind:'stationWalk'}]);
        const bySummary=(await call('get_place',{diagram,id:firstPage.rides[0].routeId})).structuredContent;
        const bySection=(await call('get_place',{diagram,id:slow.sections[1].ride.id})).structuredContent;
        expect(bySummary).toMatchObject({kind:'railRoute',name:'普通列車',stops:[{name:'西駅'},{name:'中央駅'},{name:'東駅'}]});
        expect(bySummary).toEqual(bySection);
        const onward={diagram,priority:'time',stops:[end,{stationId:ids[2]},{stationId:station.id},{stationId:branch.stops[2].stationId},{x:5.625,y:2.125}]};
        const transfer=(await call('get_region_route',onward)).structuredContent;
        expect(transfer).toMatchObject({status:'ready',roadWalkingMeters:0,transferCount:1,transferMinutes:4,
          rides:[{route:'普通列車',from:'東駅',to:'中央駅'},{route:branch.name,from:'中央駅',to:'北駅'}]});
        expect((await call('inspect_region_layers',onward)).structuredContent).toEqual(transfer);
        expect(transfer).toMatchObject({rideCount:2,transferCount:1,reboardCount:0});
        const preferredRoutes=[{fromStopIndex:1,toStopIndex:2,routeId:transfer.rides[0].routeId}];
        for(const name of ['get_region_route','inspect_region_layers']){
          const weighted=(await call(name,{...onward,preferredRoutes,limit:1})).structuredContent;
          expect(weighted).toMatchObject({status:'ready',preferredRoutes});
          expect(weighted.legs).toHaveLength(4);
          const automatic={fromStopIndex:1,toStopIndex:3,automatic:true};
          const auto=(await call(name,{...onward,preferredRoutes:[automatic],limit:1})).structuredContent;
          expect(auto).toMatchObject({status:'ready',preferredRoutes:[automatic],transferCount:1,rides:transfer.rides});
          // 東駅前が出発点なので、停車必須でも乗車の構内徒歩は次の区間に含める。
          expect(transfer).not.toHaveProperty('preferredRoutes');
          const neutral=(await call(name,{...onward,preferredRoutes:[]})).structuredContent;
          expect(neutral.preferredRoutes).toEqual([]);
          expect(neutral.sections).toEqual(transfer.sections);
          expect(neutral.legs).toEqual(transfer.legs);
          expect(auto.legs).toEqual(transfer.legs);
          const missing={...onward,stops:[onward.stops[0],onward.stops[1],onward.stops[3],onward.stops[4]],
            preferredRoutes:[{...automatic,toStopIndex:2}]};
          expect(await call(name,missing)).toMatchObject({isError:true,content:[
            {text:expect.stringMatching(/地点1「東駅」 → 地点2「北駅」.*乗り換え駅.*優先指定を外/)}]});
          expect(auto.legs[0]).toMatchObject({distanceMeters:0,travelModes:[]});
          expect(auto.legs[1]).toMatchObject({travelModes:['徒歩','電車'],routeIds:[transfer.rides[0].routeId]});
          expect(auto.distanceMeters).toBe(transfer.distanceMeters);
          expect(auto.legs).toEqual(weighted.legs);
          for(const bad of [{...automatic,routeId:branch.id},{...automatic,automatic:false}]){
            const rejected=await (await request('tools/call',{name,arguments:{...onward,preferredRoutes:[bad]}})).json();
            expect(rejected.error.code).toBe(-32602);
          }
          expect(weighted.legs.at(-1).cumulativeMinutes).toBe(weighted.travelReference.estimates[1].minutes);
        }
        const north=(await call('get_region_route',{diagram,priority:'time',stops:[start,{x:5.625,y:2.125}]})).structuredContent;
        expect(north.sections[1].ride.id).toBe(line.id);
        expect(north.sections).toMatchObject([
          {kind:'stationWalk',station:{kind:'board',name:'西駅'}},
          {kind:'rail',ride:{name:branch.name}},{kind:'rail',ride:{name:branch.name,pass:false},waitMinutes:1},
          {kind:'rail',ride:{name:branch.name,toName:'北駅'}},{kind:'stationWalk',station:{kind:'alight',name:'北駅'}}
        ]);
        expect(slow.travelReference.estimates[1].minutes).toBe(fast.travelReference.estimates[1].minutes+3);
        expect((await call('inspect_region_layers',via)).structuredContent).toEqual(slow);
        await page.getByRole('button',{name:'ルート探索',exact:true}).click();
        for(const at of [start,end]){
          await page.locator('#map-canvas').click({position:{x:32+at.x*32,y:32+at.y*32}});
        }
        await page.keyboard.press('Enter');
        await expect(page.locator('#selection-info')).toContainText('快速');
        // 画面からの探索は優先を選ばなかった場合も空配列を明示する。
        expect(fast).not.toHaveProperty('preferredRoutes');
        expect((await call('get_region_route',{diagram})).structuredContent).toEqual({...fast,source:'editor',preferredRoutes:[]});
        await page.getByRole('radio',{name:'時間優先'}).click();
        await expect(page.locator('#selection-info')).toContainText('快速');
        await page.getByRole('button',{name:'地点を再編集',exact:true}).click();
        const editing=(await call('get_region_route',{diagram})).structuredContent;
        expect(editing).toMatchObject({source:'editor',status:'selecting',stops:[{point:start},{point:end}]});
        expect(editing.sections).toBeUndefined();
        await page.locator('#map-canvas').click({position:{x:32+end.x*32,y:32+end.y*32},button:'right'});
        await page.locator('#map-canvas').click({position:{x:32+20.5*8,y:32+16.5*8}});
        await page.locator('#map-canvas').click({position:{x:32+end.x*32,y:32+end.y*32}});
        await page.keyboard.press('Enter');
        await expect(page.locator('#selection-info')).toContainText('普通列車');
        const displayed=(await call('get_region_route',{diagram})).structuredContent;
        expect(displayed).toMatchObject({source:'editor',priority:'time',sections:slow.sections,distanceMeters:slow.distanceMeters,travelReference:slow.travelReference});
        expect(displayed.stops[1].stationId).toBe(ids[1]);
        continue;
      }
      expect((await request('tools/list',{}, {Authorization:'Bearer invalid'})).status).toBe(401);
      expect((await request('tools/list',{}, {Origin:'https://example.org'})).status).toBe(403);
      const listing = (await (await request('tools/list')).json()).result.tools;
      const routeTool=listing.find(/** 地域行程の公開定義を探す。@param tool ツール @returns 地域行程か */
        (tool:{name:string})=>tool.name==='get_region_route');
      for(const field of ['rides','railDistanceMeters','stopMinutes','transferMinutes','transferCount','reason','stopIndex']){
        expect(routeTool.description).toContain(field);
      }
      for(const name of ['get_region_route','inspect_region_layers']){
        const tool=listing.find(/** 地域の行程を受け取るツールを特定する。@param item 公開定義 @returns 名前が一致するか */
          (item:{name:string})=>item.name===name);
        expect(tool.inputSchema.properties.stops.items.properties).toMatchObject({
          routeId:{type:'string'},vertexIndex:{type:'integer',minimum:0}
        });
        expect(tool.description).toContain('canUseAsWaypoint');
        expect(tool.inputSchema.properties.preferredRoutes.items).toMatchObject({
          required:['fromStopIndex','toStopIndex'],properties:{automatic:{type:'boolean',const:true},routeId:{type:'string'}},
          oneOf:[{required:['automatic']},{required:['routeId']}]
        });
        expect(tool.description).toContain('automatic:true');
        expect(tool.description).toContain('roadChoices');
        expect(tool.description).toContain('往路と復路');
        expect(tool.description).toContain('出入り口の外側');
        expect(tool.description).toContain('乗り換え駅を追加');
      }
      expect(routeTool.description).toContain('find_places');
      expect(routeTool.description).toContain('selecting');
      for(const name of ['get_region_route','get_place']){
        for(const field of ['rides[].routeId','sections[].ride.id']){
          expect(listing).toContainEqual(expect.objectContaining({name,description:expect.stringContaining(field)}));
        }
      }
      expect(listing.map(/** 公開名を取り出す。@param tool ツール定義 @returns 物理名 */ (tool: { name: string }) => tool.name).sort()).toEqual(['find_places','get_comment','get_editor_context','get_fixtures','get_floorplan_overview','get_map_legend','get_place','get_region_route','get_world_route','inspect_region_layers','list_comments','list_nearby','render_fixture','render_map']);
      expect(listing).toContainEqual(expect.objectContaining({name:'get_editor_context',description:expect.stringMatching(/excludedObjects.*種類ID.*objectVisibility/)}));
      expect(listing).toContainEqual(expect.objectContaining({name:'render_map',description:expect.stringMatching(/useEditorVisibility.*diagram・commentId.*renderId.*falseで解除.*rectの範囲.*画素座標/)}));
      expect(listing).toContainEqual(expect.objectContaining({name:'get_map_legend',description:expect.stringMatching(/selectionFilter.excluded.*種類ID.*両方省略.*通常の濃さ/)}));
      expect(listing).toContainEqual(expect.objectContaining({name:'render_map',description:expect.stringMatching(/include各項目.*継承.*useEditorVisibilityでは個別指定は解除されない.*resetOverrides/)}));
      for (const name of ['render_map','get_map_legend']) {
        expect(listing).toContainEqual(expect.objectContaining({name,description:expect.stringMatching(/selectionFilter.dimmed.*設定.*存在するとは限らない.*entries・groups/)}));
      }
      expect(listing).toContainEqual(expect.objectContaining({name:'get_editor_context', annotations:expect.objectContaining({readOnlyHint:true})}));
      for (const name of ['get_fixtures','get_place']) {
        expect(listing).toContainEqual(expect.objectContaining({name,description:expect.stringMatching(/窓のshutters.*雨戸の有無.*開閉状態は返さない/)}));
        expect(listing).not.toContainEqual(expect.objectContaining({name,description:expect.stringContaining('開閉の保存値')}));
      }
      for (const name of ['get_editor_context','get_place']) {
        expect(listing).toContainEqual(expect.objectContaining({name,description:expect.stringMatching(/equivalentLedWatts.*同程度の明るさを持つLEDランプ/)}));
      }
      for (const name of ['render_map','get_map_legend']) {
        expect(listing).toContainEqual(expect.objectContaining({name,description:expect.stringMatching(/直近8件.*5分間.*壁灯.*床側/)}));
      }
      expect(listing).toContainEqual(expect.objectContaining({name:'get_map_legend',description:expect.stringMatching(/visible.*照会範囲.*pointContext.room.*markerVisible/)}));
      expect(listing).toContainEqual(expect.objectContaining({name:'get_map_legend',description:expect.stringMatching(/areaとrectは同じ矩形判定.*straightLineDistanceMeters.*centerPixel.*画像外.*x=width.*y=height/)}));
      expect(listing).toContainEqual(expect.objectContaining({name:'render_map',description:expect.stringMatching(/再描画.*rect.*zoom.*hiddenLayers/)}));
      expect(listing).toContainEqual(expect.objectContaining({name:'render_map',description:expect.stringMatching(/応答専用のzoomPercent.*実効倍率/)}));
      expect(listing).toContainEqual(expect.objectContaining({name:'get_place',description:expect.stringMatching(/各区間.*分単位で切り上げ.*区間を合算せず.*最上位のtravelReference/)}));
      await page.locator('#file').setInputFiles({name:'mcp.smepkg',mimeType:'application/x-smepkg',buffer});
      await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
      await expect(page.locator('#status')).toHaveText('作品を読み込みました。');
      await expect(page.locator('#loading-dialog')).toBeHidden();
      const response = await context();
      expect(response.isError, JSON.stringify(response.content)).toBeFalsy();
      const world = response.structuredContent;
      await page.evaluate(recordPointLabels);
      /** 図面ごとに画面上の記号、MCP座標、画像と編集通番の不変性を確認する。@param なし @returns 完了 */
      async function checkPointing(): Promise<void> {
        const initial = (await context()).structuredContent;
        const { viewport } = initial;
        expect(initial.pointing).toEqual([]);
        const canvas = initial.mode === 'world' ? page.getByLabel('ワールド表示キャンバス') : page.locator('#map-canvas');
        const prior = await call('render_map', { viewport });
        await page.getByRole('button', { name: 'ポインティング', exact: true }).click();
        // 間取りは主入口を基準にスクロールされる。西棟の自習室内の分割線から外れた2点を選ぶ。
        const positions = initial.mode === 'floorplan'
          ? [await canvasPoint(page, { x: 2.09375, y: 2.65625 }), await canvasPoint(page, { x: 4.71875, y: 2.8125 })]
          : [{ x: 83, y: 85 }, { x: 119, y: 89 }];
        for (const [index, position] of positions.entries()) {
          await canvas.click({ position });
          const result = (await context()).structuredContent;
          expect(result.pointing, JSON.stringify({ position, viewport, tool: result.tool })).toHaveLength(index + 1);
          await expectPoint(canvas, position);
        }
        await expect(canvas).toHaveAttribute('data-point-labels', 'AB');
        const current = (await context()).structuredContent;
        expect(current).toMatchObject({ tool: 'pointing', selection: null, viewport });
        expect(current.pointing).toHaveLength(2);
        for (const [i, pos] of positions.entries()) {
          const point = current.pointing[i];
          expect(point.label).toBe('AB'[i]);
          for (const axis of ['x', 'y'] as const) {
            const screen = 32 + (point[axis] - viewport.area[axis]) * viewport.pixelsPerCell;
            expect(Math.abs(screen - pos[axis])).toBeLessThan(1);
          }
        }
        const after = await call('render_map', { viewport: current.viewport });
        expect(imageData(after) === imageData(prior)).toBe(true);
        expect(prior.structuredContent.revision).toEqual(expect.any(Number));
        expect(after.structuredContent.revision).toBe(prior.structuredContent.revision);
        await page.keyboard.press('Escape');
        expect((await context()).structuredContent.pointing).toEqual([]);
        await page.keyboard.press('Escape');
        expect((await context()).structuredContent.tool).toBe('select');
      }
      expect(world).toMatchObject({mode:'world',work:{name:'試験ワールド'}, selection:null});
      expect(world.viewport.diagram).toEqual({workId:world.work.id, mode:'world'});
      expect(world.viewport.pixelWidth).toBe(await page.locator('.world-stage').evaluate(/** 定規を除いた表示幅を読む。@param stage 表示領域 @returns 幅 */ stage => stage.clientWidth-32));
      expect((await call('find_places',{diagram:world.viewport.diagram,kind:'region'})).structuredContent.total).toBe(1);
      await expect(page.locator('.world-region-validation.checking')).toHaveCount(0);
      const issues=await page.locator('.world-region-validation.error').evaluateAll(/** 作品検証時のエラーを読む。@param markers 失敗表示 @returns エラー各件 */ markers=>markers.map(/** 詳細を取得する。@param marker 表示 @returns 詳細 */ marker=>marker.getAttribute('aria-label')));
      expect(issues).toEqual([]);
      await checkPointing();
      const worldQuery={diagram:world.viewport.diagram};
      for (const args of [{...worldQuery,kind:'whole',zoomPercent:200},{viewport:world.viewport,size:'近傍'},{...worldQuery,kind:'whole',imageSize:'超大'}]) {
        expect((await (await request('tools/call',{name:'render_map',arguments:args})).json()).error.code).toBe(-32602);
      }
      for (const args of [{...worldQuery,kind:'whole',zoom:1},{...worldQuery,area:{x:0,y:0,width:4,height:4},zoom:1},{viewport:world.viewport,zoom:1}]) {
        expect(await call('render_map',args)).toMatchObject({isError:true,content:[{text:expect.stringMatching(/zoomは中心指定/)}]});
      }
      expect((await call('find_places',{...worldQuery,kind:'route'})).structuredContent.places).toEqual(
        expect.arrayContaining([expect.objectContaining({id:worldLine.id}),expect.objectContaining({id:crossing.id})]));
      const viaCrossing = [{regionId:TEST_REGION_ID},{x:11.5,y:2.5},{x:11.5,y:6.5}];
      expect((await call('get_world_route',{...worldQuery,stops:viaCrossing})).structuredContent.status).toBe('unreachable');
      expect((await call('get_world_route',{...worldQuery,stops:viaCrossing.slice(1)})).structuredContent).toMatchObject({
        status:'ready',distanceMeters:8000,sections:[{kind:'route',routeId:crossing.id}]});
      const lineDetail=(await call('get_place',{...worldQuery,id:worldLine.id})).structuredContent;
      expect(lineDetail).toMatchObject({kind:'route',distanceMeters:24000,travelMode:mode,speedPercent:200,
        vertices:[{index:0,kind:'start',regionId:TEST_REGION_ID},{index:1,kind:'control'},{index:2,kind:'end'}]});
      expect(lineDetail.vertices[0]).not.toHaveProperty('canUseAsWaypoint');
      expect(lineDetail.vertices[0].objectName).toBe(doc.name);
      expect(lineDetail.vertices[2].objectName).toBe(landmark.name);
      expect(lineDetail.travelReference.estimates[1].minutes).toBe(72);
      expect(lineDetail.vertices[1].connections).toEqual([]);
      const crossed=(await call('render_map',{...worldQuery,area:{x:11,y:2,width:1,height:1},includeRoutes:false})).structuredContent;
      expect(crossed.zoomPercent).toBe(100);
      expect(crossed.hiddenLayers).toContain('includeRoutes');
      const lines=(await call('render_map',{renderId:crossed.renderId,includeRoutes:true})).structuredContent;
      const intersection=(await call('get_map_legend',{renderId:lines.renderId,point:{x:8,y:8}})).structuredContent;
      expect(intersection.entries).toEqual(expect.arrayContaining([
        expect.objectContaining({id:worldLine.id,travelModeName:'馬車',segments:[expect.objectContaining({fromVertexIndex:1,toVertexIndex:2})]}),
        expect.objectContaining({id:crossing.id,travelModeName:'徒歩'})]));
      const worldTrip=(await call('get_world_route',{...worldQuery,stops:[{regionId:TEST_REGION_ID},{landmarkId:landmark.id}]})).structuredContent;
      expect(worldTrip).toMatchObject({status:'ready',source:'requested',distanceMeters:24000,
        travelReference:{estimates:[{minutes:120},{minutes:72},{minutes:60}]},
        sections:[{kind:'route',routeId:worldLine.id,direction:'forward',fromVertexIndex:0,toVertexIndex:2,travelMode:mode,speedPercent:200}]});
      expect((await call('get_world_route',{...worldQuery,stops:[{x:45,y:45},{x:8.5,y:2.5}]})).structuredContent.status).toBe('noRoute');
      await page.locator('.world-tools [data-world-tool=route]').click();
      await clickWorld(page,2,2);await clickWorld(page,14,2);
      expect((await call('get_world_route',worldQuery)).structuredContent).toMatchObject({source:'editor',status:'selecting'});
      await page.keyboard.press('Enter');
      await expect(page.locator('.world-info')).toContainText('約1時間10分');
      expect((await call('get_world_route',worldQuery)).structuredContent).toMatchObject({...worldTrip,source:'editor'});
      await page.locator('.world-tools [data-world-tool=select]').click();
      await dragWorld(page,[2,2],[3,2]);
      await expect(page.locator('.world-status')).toContainText('1基準セル以内');
      expect((await call('get_world_route',{...worldQuery,stops:[{regionId:TEST_REGION_ID},{landmarkId:landmark.id}]})).structuredContent).toEqual(worldTrip);
      await dragWorld(page,[2,2],[4,2]);
      const movedTrip = (await call('get_world_route',{...worldQuery,stops:[{regionId:TEST_REGION_ID},{landmarkId:landmark.id}]})).structuredContent;
      expect(movedTrip).toMatchObject({status:'ready',distanceMeters:20000,stops:[{point:{x:4.5,y:2.5}},{point:{x:14.5,y:2.5}}]});
      await replayNativeHistory(app,page,'undo');
      await page.keyboard.press('Escape');
      expect((await call('get_world_route',{...worldQuery,stops:[{regionId:TEST_REGION_ID},{landmarkId:landmark.id}]})).structuredContent).toEqual(worldTrip);
      const panel=page.locator('#extension-panel'), travelToggle=page.locator('[data-panel=travel-modes]');
      await travelToggle.click();
      await panel.locator('.fixture-preset-name').filter({hasText:'馬車'}).click();
      for(const instant of [true,false]){
        await panel.getByRole('button',{name:'編集',exact:true}).click();
        await panel.locator('.travel-instant-toggle').click();
        await panel.getByRole('button',{name:'確定',exact:true}).click();
        const trip=(await call('get_world_route',{...worldQuery,stops:[{landmarkId:landmark.id},{regionId:TEST_REGION_ID}]})).structuredContent;
        expect(trip).toMatchObject({status:'ready',distanceMeters:24000,
          travelReference:instant ? {estimates:[{minutes:0},{minutes:0},{minutes:0}]} : worldTrip.travelReference,
          sections:[{direction:'reverse',travelMode:{...mode,instant},speedPercent:200}]});
      }
      await travelToggle.click();
      const workId=world.work.id;
      const listed=(await call('list_comments',{workId,limit:1})).structuredContent;
      expect(listed).toMatchObject({total:2,nextOffset:1,comments:[{commentId:floorMemo.commentId,scenario:[{id:chapter},{id:scene}]}]});
      expect((await call('list_comments',{workId,scenarioItemId:chapter})).structuredContent.total).toBe(1);
      expect((await call('list_comments',{workId,offset:1})).structuredContent.comments[0].commentId).toBe(worldMemo.commentId);
      const detailReply=await call('get_comment',{workId,commentId:floorMemo.commentId});
      expect(detailReply.isError,JSON.stringify(detailReply.content)).toBeFalsy();
      const destination=detailReply.structuredContent.destination;
      expect(detailReply.structuredContent).toMatchObject({memo:floorMemo.memo,tags:floorMemo.tags,
        destination:{status:'ready',facilityName:facility.name,floorName:'1階',center:{x:2.125,y:1.125},diagram:{facilityId:facility.id,regionId:TEST_REGION_ID,floorNumber:1}}});
      expect((await call('get_comment',{workId:'old',commentId:floorMemo.commentId})).isError).toBe(true);
      expect((await call('get_comment',{workId,commentId:'deleted'})).isError).toBe(true);
      const image=await call('render_map',{workId,commentId:floorMemo.commentId});
      expect(image.isError,JSON.stringify(image.content).slice(0,500)).toBeFalsy();
      const png=Buffer.from(image.content.find(/** PNGを取得する。@param item MCP内容 @returns 画像か */ (item:{type:string})=>item.type==='image').data,'base64');
      expect(png.subarray(0,8)).toEqual(Buffer.from([137,80,78,71,13,10,26,10]));
      expect([png.readUInt32BE(16),png.readUInt32BE(20)]).toEqual([452,420]);
      const {renderId}=image.structuredContent;
      expect(image.structuredContent).toMatchObject({diagram:destination.diagram,center:destination.center,imageSize:'中',pixelsPerCell:32,targetClipped:false});
      const legend=await call('get_map_legend',{renderId,point:{x:64,y:32}});
      const fixtureDiagram = legend.structuredContent.diagram;
      expect(fixtureDiagram).toEqual(image.structuredContent.diagram);
      const discovered = legend.structuredContent.entries.find(/** 凡例から窓を探す。@param entry 凡例 @returns 窓か */ (entry:{kind:string}) => entry.kind==='window');
      expect(discovered).toMatchObject({id:window.id,...windowSummary,shutters:true});
      expect(discovered).not.toHaveProperty('segments');
      expect(discovered).not.toHaveProperty('handle');
      const note = legend.structuredContent.fixtureReferenceNote;
      for (const text of ['開口全体の幅','幅5m','複数枚']) expect(note).toContain(text);
      const batch = await call('get_fixtures',{diagram:fixtureDiagram,ids:[leftWindow.id,discovered.id,eastDoor.id,fenceDoor.id]});
      expect(batch.content).toHaveLength(1);
      expect(batch.structuredContent.fixtures).toMatchObject([
        {id:leftWindow.id,sourcePresetName:null,handle:{id:'round',name:'丸引手',previewSide:'left'}},
        {id:window.id,...expectedWindow,segments:expectedSegments,shutters:true},
        {id:eastDoor.id,sourcePresetName:eastDoor.sourcePresetName,handle:{id:'wood-pull',name:'木製棒引手',previewSide:'right'},widthMeters:1},
        {id:fenceDoor.id,segments:[{materialId:'wood-black',name:'木板（墨黒）',heightCm:260,lightTransmission:0,windTransmission:0}]},
      ]);
      for (const text of ['アプリの参考値','previewSide','代表正面図','幅5m']) expect(batch.structuredContent.fixtureReferenceNote).toContain(text);
      const ten = Array(10).fill(window.id);
      expect((await call('get_fixtures',{diagram:fixtureDiagram,ids:ten})).structuredContent.fixtures).toHaveLength(10);
      for (const ids of [[],[...ten,eastDoor.id],[null]]) {
        const invalid=await (await request('tools/call',{name:'get_fixtures',arguments:{diagram:fixtureDiagram,ids}})).json();
        expect(invalid.error.code).toBe(-32602);
        if (ids.length>10) expect(invalid.error.message).toContain('分けて');
      }
      expect((await call('get_fixtures',{diagram:fixtureDiagram,ids:[window.id,west.id]})).isError).toBe(true);
      expect((await call('render_fixture',{diagram:{...fixtureDiagram,floorNumber:2},id:window.id})).isError).toBe(true);
      const front=await call('render_fixture',{diagram:fixtureDiagram,id:discovered.id});
      expect(front.isError,front.content[0].text).toBeFalsy();
      expect(front.structuredContent).toMatchObject({id:window.id,kind:'window',sourcePresetName:window.sourcePresetName,widthMeters:1,sillHeightCm:80,openingHeightCm:60,ceilingHeightCm:220});
      expect(front.structuredContent).not.toHaveProperty('renderId');
      expect(front.structuredContent).not.toHaveProperty('segments');
      for (const response of [front, batch]) for (const text of ['作品設定や本文', '基準となる状態', '場面ごとの開閉状態', '素通し']) {
        expect(response.structuredContent.fixtureReferenceNote).toContain(text);
      }
      expect(front.content).toHaveLength(2);
      expect(front.content[1]).toMatchObject({type:'image',mimeType:'image/png'});
      const frontBytes=Buffer.from(front.content[1].data,'base64');
      await writeFile(pngPath('mcp-window.png'),frontBytes);
      expect([frontBytes.readUInt32BE(16),frontBytes.readUInt32BE(20)]).toEqual([front.structuredContent.width,front.structuredContent.height]);
      const surfaces=await app.evaluate(/** 開口背景だけの画像を検出する。@param electron 画像復号API @param data 窓のPNG @returns 各段内側の色数 */
        ({nativeImage},data:string) => {
          const front=nativeImage.createFromBuffer(Buffer.from(data,'base64'));
          const {width,height}=front.getSize();
          const bitmap=front.toBitmap();
          /** 各段の枠を除き、中央付近の色を数える。@param y 開口段の中心の高さ @returns 色数 */
          function colors(y:number) {
            const values=new Set<number>();
            for (let row=y-15; row<y+15; row++) {
              for (let x=width/3; x<width*2/3; x++) values.add(bitmap.readUInt32LE((row*width+x)*4));
            }
            return values.size;
          }
          return [colors(height/2-45),colors(height/2+45)];
        },front.content[1].data);
      for (const count of surfaces) expect(count).toBeGreaterThan(5);
      const gateFront=await call('render_fixture',{diagram:fixtureDiagram,id:fenceDoor.id});
      expect(gateFront.structuredContent).toMatchObject({id:fenceDoor.id,openingHeightCm:260,ceilingHeightCm:null,previewCeilingHeightCm:null,
        fixtureReferenceNote:expect.stringContaining('塀の戸は上部開放')});
      await writeFile(pngPath('mcp-fence-door.png'),Buffer.from(gateFront.content[1].data,'base64'));
      const doorFront=await call('render_fixture',{diagram:fixtureDiagram,id:eastDoor.id});
      expect(doorFront.structuredContent).toMatchObject({id:eastDoor.id,kind:'door',sourcePresetName:eastDoor.sourcePresetName});
      await writeFile(pngPath('mcp-door.png'),Buffer.from(doorFront.content[1].data,'base64'));
      expect((await call('get_map_legend',{renderId,id:window.id})).structuredContent.total).toBe(1);
      expect((await call('get_map_legend',{renderId,point:{x:500,y:100}})).isError).toBe(true);
      expect((await call('get_map_legend',{renderId:'missing'})).isError).toBe(true);
      expect((await call('find_places',{diagram:destination.diagram,kind:'room'})).structuredContent.total).toBe(2);
      expect((await context()).structuredContent).toEqual(world);
      expect(world.objectVisibility).toHaveLength(35);
      expect(world.objectVisibility).toEqual(expect.arrayContaining([
        expect.objectContaining({id:'grass',label:'草',group:'地形',modes:['world','region','floorplan'],override:null,scope:'none',selectable:true}),
        expect.objectContaining({id:'water',label:'水域',group:'地形',modes:['world','region','floorplan'],override:null,scope:'none',selectable:true}),
        expect.objectContaining({id:'facility',modes:['region'],override:'includeFacilityNames',scope:'names'}),
        expect.objectContaining({id:'station',modes:['region','floorplan'],override:'includeFacilityNames',scope:'names'}),
        expect.objectContaining({id:'set-route',override:'includeRoutes',scope:'object'}),
        expect.objectContaining({id:'pillar',modes:['floorplan'],override:null}),
      ]));
      /** 確定値で画像を取得し、画面のリセット後も元画像の条件を照会する。@param labels オフにする項目名 @returns 確定時の表示範囲と画像 */
      async function captureFilter(labels:string[]) {
        await focusPage(app,page);
        await waitForNativeMenu(app,'selection-filter');
        const opened=app.waitForEvent('window');
        await app.evaluate(invokeMenu,'selection-filter');
        const filterPanel=await opened;
        for (const label of labels) await filterPanel.locator('section > wa-checkbox').filter({hasText:label}).click({timeout:4000});
        expect((await context()).structuredContent.viewport.excludedObjects).toEqual([]);
        const confirm=filterPanel.getByRole('button',{name:'確定'});
        await confirm.click();
        await expect(confirm).toBeDisabled();
        const captured=(await context()).structuredContent;
        for (const label of labels) expect(captured.objectVisibility).toContainEqual(expect.objectContaining({label,selectable:false}));
        expect(captured.viewport.excludedObjects).toHaveLength(labels.length);
        const image=await call('render_map',{viewport:captured.viewport,useEditorVisibility:true});
        expect(image.structuredContent.selectionFilter.excluded).toEqual(captured.viewport.excludedObjects);
        expect((await context()).structuredContent).toEqual(captured);
        await filterPanel.getByRole('button',{name:'リセット'}).click();
        await expect.poll(/** 本体で確定したリセットを待つ。@param なし @returns 対象外ID */ async ()=>(await context()).structuredContent.viewport.excludedObjects).toEqual([]);
        await expect(filterPanel.getByRole('checkbox',{name:labels[0],exact:true})).toBeChecked();
        const closed=filterPanel.waitForEvent('close');
        await (await app.browserWindow(filterPanel)).evaluate(/** 通常のウィンドウ操作で閉じる。@param win フィルター @returns なし */ win=>win.close());
        await closed;
        await focusPage(app,page);
        return {viewport:captured.viewport,image};
      }
      const {viewport:worldView,image:dimWorld}=await captureFilter(['地域','設定ルート','コメント']);
      const originalLegend=(await call('get_map_legend',{renderId:dimWorld.structuredContent.renderId})).structuredContent;
      expect(originalLegend.entries).toContainEqual(expect.objectContaining({kind:'route',filterId:'set-route',dimmed:true}));
      const worldFilter=await call('render_map',{viewport:worldView,useEditorVisibility:true,includeRoutes:true,includeComments:false});
      expect(worldFilter.structuredContent.selectionFilter.dimmed).toEqual(['region']);
      const worldFilterLegend=(await call('get_map_legend',{renderId:worldFilter.structuredContent.renderId})).structuredContent;
      expect(worldFilterLegend.entries).toEqual(expect.arrayContaining([
        expect.objectContaining({kind:'region',dimmed:true,excluded:true}),
        expect.objectContaining({kind:'route',dimmed:false,excluded:true})]));
      expect(worldFilterLegend.hiddenLayers).toContain('includeComments');
      const keptWorld=await call('render_map',{renderId:worldFilter.structuredContent.renderId,useEditorVisibility:true,resetOverrides:false});
      expect(imageData(keptWorld)===imageData(worldFilter)).toBe(true);
      const resetWorld=await call('render_map',{renderId:keptWorld.structuredContent.renderId,resetOverrides:true});
      expect(imageData(resetWorld)===imageData(dimWorld)).toBe(true);
      const resetLegend=(await call('get_map_legend',{renderId:resetWorld.structuredContent.renderId})).structuredContent;
      expect(resetLegend).toMatchObject({layers:originalLegend.layers,entries:originalLegend.entries,groups:originalLegend.groups});
      expect((await call('render_map',{viewport:worldView,resetOverrides:true})).isError).toBe(true);
      expect((await context()).structuredContent).toEqual(world);
      const travelPanel = page.locator('[data-panel=travel-modes]');
      await travelPanel.click();
      await page.locator('#extension-panel').getByRole('button',{name:'馬車を削除'}).click();
      await page.locator('dialog:modal').getByRole('button',{name:'削除',exact:true}).click();
      await page.locator('#extension-panel').getByRole('button',{name:'確定'}).click();
      await travelPanel.click();
      const hiddenLine = {diagram:{mode:'region',workId,regionId:TEST_REGION_ID},id:regional.id};
      for (const query of [{...worldQuery,id:worldLine.id},hiddenLine]) {
        expect((await call('get_place',query)).structuredContent).toMatchObject({travelMode:{id:'walk'},speedPercent:200});
      }
      await replayNativeHistory(app,page,'undo');
      expect((await call('get_place',hiddenLine)).structuredContent).toMatchObject({travelMode:mode,speedPercent:200});
      await clickWorld(page,8,2);
      expect((await context()).structuredContent.selection).toEqual({kind:'route',id:worldLine.id});
      await clickWorld(page,8,6);
      await enterRegionFromWorld(page);
      await selectChoice(page.locator('#north'),'right');
      await checkPointing();
      const regionDiagram=(await context()).structuredContent.viewport.diagram;
      const {viewport:captured,image:faded}=await captureFilter(['施設','線路','街道']);
      const normal=await call('render_map',{viewport:captured});
      expect(normal.structuredContent).not.toHaveProperty('selectionFilter');
      expect(imageData(await call('render_map',{viewport:captured,useEditorVisibility:false}))).toBe(imageData(normal));
      expect(imageData(await call('render_map',{viewport:captured,useEditorVisibility:true}))===imageData(faded)).toBe(true);
      expect(faded.structuredContent.selectionFilter.dimmed).toEqual(['road','track','facility']);
      expect(imageData(faded)===imageData(normal)).toBe(false);
      const filteredId=faded.structuredContent.renderId;
      const fadedLegend=(await call('get_map_legend',{renderId:filteredId})).structuredContent;
      expect(fadedLegend.selectionFilter).toEqual(faded.structuredContent.selectionFilter);
      expect(fadedLegend.hiddenLayers).not.toContain('includeTracks');
      expect(fadedLegend.entries).toEqual(expect.arrayContaining([
        expect.objectContaining({kind:'terrain',brush:'road',dimmed:true}),
        expect.objectContaining({kind:'track',dimmed:true}),
        expect.objectContaining({kind:'facility',id:facility.id,dimmed:true,excluded:true,textVisible:true})]));
      expect(fadedLegend.groups).toContainEqual(expect.objectContaining({kind:'track',dimmed:true,count:1}));
      const suppressed=(await call('render_map',{renderId:filteredId,includeTracks:false,includeFacilityNames:false})).structuredContent;
      expect(suppressed.hiddenLayers).toEqual(expect.arrayContaining(['includeTracks','includeFacilityNames']));
      const shapes=(await call('get_map_legend',{renderId:suppressed.renderId})).structuredContent;
      expect(shapes.groups).not.toContainEqual(expect.objectContaining({kind:'track'}));
      expect(shapes.entries).toContainEqual(expect.objectContaining({id:facility.id,dimmed:true,shapeVisible:true,textVisible:false}));
      const restored=(await call('render_map',{renderId:suppressed.renderId,includeTracks:true,includeFacilityNames:true})).structuredContent;
      const restoredLegend=(await call('get_map_legend',{renderId:restored.renderId})).structuredContent;
      expect(restoredLegend.entries).toEqual(expect.arrayContaining([
        expect.objectContaining({kind:'track',excluded:true,dimmed:false}),
        expect.objectContaining({id:facility.id,dimmed:true,textVisible:true})]));
      expect(imageData(await call('render_map',{renderId:filteredId}))===imageData(faded)).toBe(true);
      const toggled=await call('render_map',{renderId:normal.structuredContent.renderId,useEditorVisibility:true});
      expect(imageData(toggled)===imageData(faded)).toBe(true);
      const focus=fadedLegend.entries.find(/** 切り出す施設を探す。@param item 凡例 @returns 対象施設か */ (item:{id?:string})=>item.id===facility.id).centerPixel;
      const filterRect={p1:{x:Math.max(0,Math.floor(focus.x)-60),y:Math.max(0,Math.floor(focus.y)-60)},
        p2:{x:Math.floor(focus.x)+60,y:Math.floor(focus.y)+60}};
      const cropped=await call('render_map',{renderId:toggled.structuredContent.renderId,rect:filterRect,includeFacilityNames:false});
      const {renderId:cropId,area:cropArea,width:cropWidth,height:cropHeight,pixelsPerCell:cropScale}=cropped.structuredContent;
      expect(cropScale).toBeGreaterThan(captured.pixelsPerCell);
      const unfiltered=await call('render_map',{renderId:cropId,useEditorVisibility:false});
      expect(unfiltered.structuredContent).toMatchObject({area:cropArea,width:cropWidth,height:cropHeight,pixelsPerCell:cropScale,layers:{includeFacilityNames:false}});
      expect(unfiltered.structuredContent).not.toHaveProperty('selectionFilter');
      expect(imageData(unfiltered)===imageData(cropped)).toBe(false);
      const clearId=unfiltered.structuredContent.renderId;
      const plainLegend=(await call('get_map_legend',{renderId:clearId,id:facility.id})).structuredContent;
      expect(plainLegend).not.toHaveProperty('selectionFilter');
      expect(plainLegend.entries[0]).toMatchObject({kind:'facility',shapeVisible:true,textVisible:false});
      expect(plainLegend.entries[0]).not.toHaveProperty('dimmed');
      const inherited=await call('render_map',{renderId:clearId});
      expect(imageData(inherited)===imageData(unfiltered)).toBe(true);
      const reapplied=await call('render_map',{renderId:inherited.structuredContent.renderId,useEditorVisibility:true});
      expect(imageData(reapplied)===imageData(cropped)).toBe(true);
      for (const ref of [cropId,reapplied.structuredContent.renderId]) {
        const legend=(await call('get_map_legend',{renderId:ref,id:facility.id})).structuredContent;
        expect(legend.entries[0]).toMatchObject({kind:'facility',dimmed:true,excluded:true,textVisible:false});
      }
      const baselineCrop=await call('render_map',{renderId:toggled.structuredContent.renderId,rect:filterRect});
      const hiddenCrop=await call('render_map',{renderId:reapplied.structuredContent.renderId,includeTracks:false,includeGrid:false,useEditorVisibility:false});
      const resetCrop=await call('render_map',{renderId:hiddenCrop.structuredContent.renderId,resetOverrides:true,useEditorVisibility:true});
      expect(resetCrop.structuredContent).toMatchObject({area:cropArea,width:cropWidth,height:cropHeight,pixelsPerCell:cropScale,
        layers:baselineCrop.structuredContent.layers,selectionFilter:faded.structuredContent.selectionFilter});
      expect(imageData(resetCrop)===imageData(baselineCrop)).toBe(true);
      const resetNames=await call('render_map',{renderId:hiddenCrop.structuredContent.renderId,resetOverrides:true,useEditorVisibility:true,includeFacilityNames:false});
      expect(imageData(resetNames)===imageData(cropped)).toBe(true);
      const legacyImage=(await call('render_map',{viewport:{...captured,excludedObjects:undefined}})).structuredContent;
      expect((await call('render_map',{renderId:legacyImage.renderId,useEditorVisibility:true})).content[0].text).toMatch(/viewport.*renderId/);
      for (const invalid of [{workId,commentId:worldMemo.commentId},{diagram:regionDiagram,kind:'whole'},{viewport:{...captured,excludedObjects:undefined}},
          {viewport:{...captured,excludedObjects:['unknown']}},{viewport:{...captured,excludedObjects:['track','track']}}]) {
        expect((await call('render_map',{...invalid,useEditorVisibility:true})).isError).toBe(true);
      }
      expect((await context()).structuredContent.viewport.excludedObjects).toEqual([]);
      await page.locator('#map-tools').getByRole('button',{name:'光源',exact:true}).click();
      await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:7.125,y:6.125})});
      await page.getByRole('dialog',{name:'光源を設置'}).getByRole('button',{name:'標準的な光源',exact:true}).click();
      expect((await context()).structuredContent).toMatchObject({mode:'region',selection:{kind:'light',presetName:'標準的な光源',equivalentLedWatts:20,heightCm:140,position:{x:7,y:6}}});
      const outdoor=(await call('list_nearby',{diagram:regionDiagram,area:{x:7,y:6,width:1,height:1},kind:'light'})).structuredContent.places;
      expect(outdoor).toMatchObject([{name:'標準的な光源',equivalentLedWatts:20}]);
      const broad=(await call('render_map',{diagram:regionDiagram,kind:'whole',includeFacilityNames:false})).structuredContent;
      expect(broad.zoomPercent).toBeCloseTo(100*768/(32*Math.max(doc.cols,doc.rows)),2);
      const spot={x:(7.125-broad.area.x)*broad.pixelsPerCell,y:(6.125-broad.area.y)*broad.pixelsPerCell};
      const zoomSpot=(await call('render_map',{renderId:broad.renderId,point:spot,zoom:10})).structuredContent;
      expect(zoomSpot.zoomPercent).toBeCloseTo(broad.zoomPercent+100,2);
      expect(zoomSpot.hiddenLayers).toContain('includeLights');
      const spotVisible=(await call('render_map',{renderId:zoomSpot.renderId,includeLights:true})).structuredContent;
      expect(spotVisible.area).toEqual(zoomSpot.area);
      expect(spotVisible.zoomPercent).toBe(zoomSpot.zoomPercent);
      expect(spotVisible.hiddenLayers).not.toContain('includeLights');
      expect((await call('get_map_legend',{renderId:spotVisible.renderId,id:outdoor[0].id})).structuredContent.total).toBe(1);
      expect((await call('get_map_legend',{renderId:zoomSpot.renderId,rect:{p1:{x:0,y:0},p2:{x:8,y:8}}})).structuredContent.hiddenLayers).not.toContain('includeLights');
      const outdoorImage=(await call('render_map',{diagram:regionDiagram,id:outdoor[0].id,includeLights:true})).structuredContent;
      expect((await call('get_map_legend',{renderId:outdoorImage.renderId,id:outdoor[0].id})).structuredContent.entries).toMatchObject([{kind:'light',markerVisible:true}]);
      await page.getByRole('button',{name:'光源を削除'}).click();
      const authoredPoint={x:7.125,y:6.125}, patch={diagram:regionDiagram,area:{x:7,y:6,width:1,height:1}};
      const beforePaint=(await call('render_map',patch)).structuredContent;
      const probePaint={renderId:beforePaint.renderId,point:{x:4,y:4}};
      const initialPaint=(await call('get_map_legend',probePaint)).structuredContent;
      expect(initialPaint).toMatchObject({changedSinceRender:false,revision:beforePaint.revision});
      expect(initialPaint.entries).not.toContainEqual(expect.objectContaining({brush:'grass'}));
      const allLayers=(await call('render_map',{renderId:beforePaint.renderId,includeGrid:true,includeComments:true,includeLights:true})).structuredContent;
      expect(allLayers.hiddenLayers).toEqual([]);
      expect((await call('get_map_legend',{renderId:allLayers.renderId})).structuredContent.hiddenLayers).toEqual([]);
      for (const [brush,name,color] of [['forest','森林','#91c58f'],['mountain','山','#768ca1']]) {
        await page.getByRole('button',{name,exact:true}).click();
        await page.locator('#brush-size').fill('1');
        await page.locator('#map-canvas').click({position:await canvasPoint(page,authoredPoint)});
        const legend=(await call('get_map_legend',probePaint)).structuredContent;
        expect(legend.entries).toContainEqual(expect.objectContaining({brush,name,color}));
        await page.locator('#undo').click();
      }
      await page.getByRole('button',{name:'草',exact:true}).click();
      await page.locator('#brush-size').fill('1');
      await page.locator('#map-canvas').click({position:await canvasPoint(page,authoredPoint)});
      const nextPage=(await call('get_map_legend',{renderId:spotVisible.renderId,offset:1,limit:1})).structuredContent;
      expect(nextPage.changedSinceRender).toBe(true);
      expect(nextPage.revision).toBeGreaterThan(spotVisible.revision);
      const afterPaint=(await call('render_map',patch)).structuredContent;
      const currentColors=(await call('get_map_legend',{renderId:afterPaint.renderId,point:{x:4,y:4}})).structuredContent.entries;
      expect(currentColors).toContainEqual(expect.objectContaining({brush:'grass',name:'草',color:'#d2e69d'}));
      const earlier=(await call('get_map_legend',probePaint)).structuredContent;
      expect(earlier).toMatchObject({changedSinceRender:true,sourceRenderedAt:beforePaint.queriedAt,revision:afterPaint.revision});
      expect(earlier.entries).toEqual(currentColors);
      const redraw=(await call('render_map',{renderId:beforePaint.renderId})).structuredContent;
      expect(redraw).toMatchObject({changedSinceRender:true,area:beforePaint.area,revision:earlier.revision});
      expect(redraw.renderId).not.toBe(beforePaint.renderId);
      const probeRedraw={...probePaint,renderId:redraw.renderId};
      expect((await call('get_map_legend',probeRedraw)).structuredContent).toMatchObject({
        changedSinceRender:false,sourceRenderedAt:redraw.queriedAt,revision:redraw.revision,entries:currentColors});
      await page.locator('#undo').click();
      const undone=(await call('get_map_legend',probeRedraw)).structuredContent;
      expect(undone).toMatchObject({changedSinceRender:true,entries:initialPaint.entries});
      expect(undone.revision).toBeGreaterThan(redraw.revision);
      await page.locator('#redo').click();
      const redone=(await call('get_map_legend',probeRedraw)).structuredContent;
      expect(redone).toMatchObject({changedSinceRender:true,entries:currentColors});
      expect(redone.revision).toBeGreaterThan(undone.revision);
      await page.locator('#undo').click();
      const start={x:.125,y:4.125},end={x:7.625,y:4.125},via={x:2.625,y:3.125};
      const part=await call('render_map',{diagram:regionDiagram,area:{x:0,y:0,width:8,height:5}});
      expect(part.structuredContent).toMatchObject({width:256,height:160,north:'right'});
      const mapLegend=(await call('get_map_legend',{renderId:part.structuredContent.renderId,point:{x:148,y:132}})).structuredContent;
      const rect={p1:{x:148,y:132},p2:{x:148,y:132}};
      const same=(await call('get_map_legend',{renderId:part.structuredContent.renderId,rect})).structuredContent;
      expect(same.straightLineDistanceMeters).toBe(0);
      expect(mapLegend).not.toHaveProperty('straightLineDistanceMeters');
      expect(same).toMatchObject({entries:mapLegend.entries,groups:mapLegend.groups,hiddenLayers:mapLegend.hiddenLayers,changedSinceRender:false});
      expect(mapLegend.entries).toEqual(expect.arrayContaining([
        expect.objectContaining({kind:'terrain',brush:'street'}),expect.objectContaining({kind:'track',id:doc.trackLines![0].id}),
        expect.objectContaining({kind:'label',id:hiddenLabel.id,background:'hidden',palette:{...doc.palettes.map[0]}})]));
      const textArea={x:8,y:2,width:3,height:2};
      const textOnly=(await call('render_map',{diagram:regionDiagram,area:textArea})).structuredContent;
      expect((await call('get_map_legend',{renderId:textOnly.renderId,id:direction.id})).structuredContent.entries)
        .toMatchObject([{kind:'direction',markerVisible:false,textVisible:true}]);
      const selectedBox={renderId:part.structuredContent.renderId,rect:{p1:{x:231,y:103},p2:{x:216,y:88}}};
      const boxLegend=(await call('get_map_legend',selectedBox)).structuredContent;
      expect(boxLegend.straightLineDistanceMeters).toBeCloseTo(Math.hypot(15,15)*part.structuredContent.metersPerPixel);
      const boxImage=(await call('render_map',selectedBox)).structuredContent;
      expect(boxImage.area).toEqual(boxLegend.area);
      expect(boxImage.pixelsPerCell).toBe(96);
      expect(boxImage.zoomPercent).toBe(300);
      const measured=(await call('get_map_legend',{renderId:boxImage.renderId,rect:{p1:{x:0,y:0},p2:{x:3,y:4}}})).structuredContent;
      expect(measured.pixelArea).toEqual({x:0,y:0,width:4,height:5});
      expect(measured.straightLineDistanceMeters).toBeCloseTo(5*boxImage.metersPerPixel);
      expect((await call('render_map',{...selectedBox,zoom:1})).isError).toBe(true);
      const crop=(await call('get_map_legend',{renderId:part.structuredContent.renderId,area:{x:216,y:88,width:16,height:16}})).structuredContent;
      expect(crop).not.toHaveProperty('straightLineDistanceMeters');
      expect(boxLegend).toMatchObject({entries:crop.entries,hiddenLayers:crop.hiddenLayers,total:crop.total,groups:crop.groups});
      expect(crop.entries).toContainEqual(expect.objectContaining({kind:'direction',id:direction.id,markerVisible:true,textVisible:false}));
      expect(crop.entries).not.toContainEqual(expect.objectContaining({kind:'track'}));
      const noNames=(await call('render_map',{diagram:regionDiagram,kind:'whole',includeDirectionNames:false,includeTracks:false,includeTunnelNames:false})).structuredContent;
      expect(noNames.hiddenLayers).toEqual(expect.arrayContaining(['includeDirectionNames','includeTracks','includeTunnelNames']));
      const more=(await call('render_map',{renderId:noNames.renderId,includeTracks:true})).structuredContent;
      expect(more).toMatchObject({layers:{includeTracks:true,includeDirectionNames:false},area:noNames.area,changedSinceRender:false});
      expect(more.hiddenLayers).not.toContain('includeTracks');
      expect((await call('get_map_legend',{renderId:more.renderId,id:doc.trackLines![0].id})).structuredContent.total).toBe(1);
      expect((await call('get_map_legend',{renderId:noNames.renderId,id:direction.id})).structuredContent.entries)
        .toMatchObject([{kind:'direction',markerVisible:true,textVisible:false}]);
      expect((await call('get_map_legend',{renderId:noNames.renderId,id:doc.trackLines![0].id})).structuredContent.total).toBe(0);
      expect((await call('get_map_legend',{renderId:noNames.renderId,id:tunnel.id})).structuredContent.entries)
        .toMatchObject([{parts:['path','start','end'],textVisible:false}]);
      const worldImage=await call('render_map',{workId,commentId:worldMemo.commentId});
      expect(worldImage.structuredContent).toMatchObject({diagram:world.viewport.diagram,center:{x:2.5,y:2.5}});
      const worldLegend=await call('get_map_legend',{renderId:worldImage.structuredContent.renderId,id:TEST_REGION_ID});
      expect(worldLegend.structuredContent.entries[0]).toMatchObject({kind:'region',name:doc.name});
      expect(worldImage.structuredContent.layers).toMatchObject({includeComments:false,includeGrid:false,includeRegionNames:true});
      const annotatedWorld=(await call('render_map',{viewport:world.viewport,includeRegionNames:false,includeRoutes:false})).structuredContent;
      const worldEntries=(await call('get_map_legend',{renderId:annotatedWorld.renderId,limit:100})).structuredContent.entries;
      expect(worldEntries).toContainEqual(expect.objectContaining({kind:'comment',id:worldMemo.commentId,markerVisible:true}));
      expect(worldEntries).toContainEqual(expect.objectContaining({kind:'region',markerVisible:true,textVisible:false}));
      expect(worldEntries).not.toContainEqual(expect.objectContaining({kind:'route'}));
      expect((await call('get_map_legend',{renderId:worldImage.structuredContent.renderId,id:worldMemo.commentId})).structuredContent.total).toBe(0);
      for (const [pixelsPerCell,gridDivision] of [[5.99,0],[6,1],[23.99,1],[24,4]]) {
        const viewport={diagram:regionDiagram,area:{x:0,y:0,width:4,height:4},pixelsPerCell};
        const legacy=(await call('render_map',{viewport})).structuredContent;
        expect(legacy.zoomPercent).toBeCloseTo(pixelsPerCell/32*100,2);
        expect(legacy).toMatchObject({gridDivision,layers:{includeGrid:true,includeLights:false,includeComments:true}});
        const entries=(await call('get_map_legend',{renderId:legacy.renderId})).structuredContent.entries;
        if (gridDivision) expect(entries).toContainEqual(expect.objectContaining({kind:'grid',base:true,subdivision:gridDivision===4}));
        else expect(entries).not.toContainEqual(expect.objectContaining({kind:'grid'}));
      }
      const target={diagram:regionDiagram,id:large.id};
      const near=(await call('render_map',target)).structuredContent;
      expect(near).toMatchObject({id:large.id,targetClipped:false,imageSize:'中',width:768});
      const zoomed=(await call('render_map',{renderId:near.renderId,zoom:10})).structuredContent;
      expect(zoomed).toMatchObject({area:{width:12},center:near.center,width:768,pixelsPerCell:64});
      const closer=(await call('render_map',{...target,zoom:10})).structuredContent;
      expect(closer).toMatchObject({targetClipped:true,area:zoomed.area});
      const wider=(await call('render_map',{renderId:zoomed.renderId,zoom:0})).structuredContent;
      expect(wider).toMatchObject({center:near.center,area:near.area,pixelsPerCell:32,zoomPercent:100});
      const shifted=(await call('render_map',{renderId:near.renderId,point:{x:32,y:64},zoom:1})).structuredContent;
      expect(shifted).toMatchObject({center:{x:near.area.x+1,y:near.area.y+2},pixelsPerCell:35.2,zoomPercent:110});
      expect(part.structuredContent).not.toHaveProperty('targetClipped');
      const routeQuery={diagram:regionDiagram};
      expect((await call('get_world_route',routeQuery)).isError).toBe(true);
      const routeDetail=(await call('get_place',{...routeQuery,id:regional.id})).structuredContent;
      expect(routeDetail).toMatchObject({distanceMeters:40,travelMode:mode,vertices:[
        {index:0,roadConnected:true},{index:1,roadConnected:false,connectedRouteIds:[branch.id]},{index:2,roadConnected:true}]});
      expect(routeDetail.vertices).toMatchObject([{canUseAsWaypoint:true},{canUseAsWaypoint:true},{canUseAsWaypoint:true}]);
      const branchDetail=(await call('get_place',{...routeQuery,id:branch.id})).structuredContent;
      expect(branchDetail.vertices[1]).toMatchObject({kind:'control',roadConnected:true,canUseAsWaypoint:false});
      expect(routeDetail.vertices[1].connections).toContainEqual(expect.objectContaining({routeId:branch.id,vertexIndex:0,kind:'start'}));
      expect(routeDetail.segments[0]).toMatchObject({fromVertexIndex:0,toVertexIndex:1,distanceMeters:20,travelModeName:mode.name});
      expect(routeDetail.travelReference.estimates[1].minutes).toBe(1);
      expect(routeDetail.segments).toHaveLength(2);
      for (const segment of routeDetail.segments) expect(segment.travelReference.estimates[1].minutes).toBe(1);
      const from={x:5.125,y:10.875},to={x:3.125,y:10.875},control={x:4.125,y:11.625};
      expect((await call('inspect_region_layers',{...routeQuery,point:from})).structuredContent.routes).toEqual([{id:regional.id,vertexIndices:[]}]);
      expect((await call('list_nearby',{...routeQuery,kind:'route',area:{...from,width:.125,height:.125}})).structuredContent.total).toBe(1);
      const routeImage=(await call('render_map',{...routeQuery,id:regional.id})).structuredContent;
      expect((await call('get_map_legend',{renderId:routeImage.renderId,id:regional.id})).structuredContent.entries).toMatchObject([{kind:'route',speedPercent:200}]);
      const clipped=(await call('render_map',{...routeQuery,area:{x:3,y:10,width:1,height:2}})).structuredContent;
      const routePart=(await call('get_map_legend',{renderId:clipped.renderId,id:regional.id})).structuredContent.entries[0];
      expect(routePart).toMatchObject({travelModeName:mode.name,segments:[{fromVertexIndex:0,toVertexIndex:1,startClipped:true,endClipped:true}]});
      expect(routePart.segments[0].startPixel.x).toBeCloseTo(0);
      expect(routePart.segments[0].endPixel.x).toBeCloseTo(32);
      const edge=routePart.segments[0].endPixel;
      for (const tool of ['get_map_legend','render_map']) {
        const outside=await call(tool,{renderId:clipped.renderId,point:{x:clipped.width,y:edge.y}});
        expect(outside).toMatchObject({isError:true,content:[{text:expect.stringMatching(/0 ≤ x < 32、0 ≤ y < 64/)}]});
      }
      const lastColumn=(await call('get_map_legend',{renderId:clipped.renderId,point:{x:clipped.width-1,y:edge.y}})).structuredContent;
      expect(lastColumn.entries).toContainEqual(expect.objectContaining({kind:'route',id:regional.id}));
      const reverseLine=(await call('get_region_route',{...routeQuery,stops:[from,to]})).structuredContent;
      expect(reverseLine).toMatchObject({status:'ready',distanceMeters:20,sections:[{kind:'route',direction:'reverse',routeId:regional.id,
        fromVertexIndex:null,toVertexIndex:null,from,to,path:[from,control,to],distanceMeters:20,travelMode:mode,speedPercent:200}]});
      const jump=(await call('get_region_route',{...routeQuery,stops:[{x:4.125,y:9.625},{x:4.125,y:11.625}]})).structuredContent;
      expect(jump).toMatchObject({status:'ready',travelReference:{estimates:[{minutes:0},{minutes:0},{minutes:0}]},
        sections:[{kind:'route',routeId:branch.id,travelMode:gate,speedPercent:10}]});
      const connected=(await call('get_region_route',{...routeQuery,stops:[{x:3.125,y:9.875},from]})).structuredContent;
      expect(connected).toMatchObject({status:'ready',routeAccessMeters:.5,sections:[{kind:'road'},{kind:'routeAccess',distanceMeters:.5},
        {kind:'route',routeId:branch.id,fromVertexIndex:1,toVertexIndex:0,direction:'reverse'},
        {kind:'route',routeId:regional.id,fromVertexIndex:1,toVertexIndex:null,direction:'forward'}]});
      await page.getByRole('button',{name:'選択',exact:true}).click();
      await clickMap(from);
      expect((await context()).structuredContent.selection).toEqual({kind:'route',id:regional.id});
      const mixedStops=[{x:1.125,y:10.125},{x:7.125,y:10.125}];
      const mixed=(await call('get_region_route',{...routeQuery,stops:mixedStops})).structuredContent;
      expect(mixed).toMatchObject({status:'ready',distanceMeters:56,roadWalkingMeters:16,routeDistanceMeters:40,rides:[],sections:[{kind:'road'},{kind:'route',routeId:regional.id,
        fromVertexIndex:0,toVertexIndex:2,distanceMeters:40},{kind:'road'}]});
      const waypoint={routeId:routeDetail.id,vertexIndex:routeDetail.vertices[1].index};
      const vertexStops=[mixedStops[0],waypoint,mixedStops[1]];
      for(const name of ['get_region_route','inspect_region_layers']){
        const trip=(await call(name,{...routeQuery,stops:vertexStops})).structuredContent;
        expect(trip).toMatchObject({source:'requested',status:'ready',stops:[{point:mixedStops[0]},
          {...waypoint,point:control},{point:mixedStops[1]}],sections:mixed.sections,distanceMeters:56});
        const bad={...routeQuery,stops:[mixedStops[0],{routeId:branch.id,vertexIndex:1},mixedStops[1]]};
        expect(await call(name,bad)).toMatchObject({isError:true,content:[{text:expect.stringContaining('canUseAsWaypoint')}]});
        const invalid={...routeQuery,stops:[mixedStops[0],{...waypoint,vertexIndex:-1}]};
        expect((await (await request('tools/call',{name,arguments:invalid})).json()).error.code).toBe(-32602);
      }
      await page.getByRole('button',{name:'ルート探索',exact:true}).click();
      for (const stop of mixedStops) await clickMap(stop);
      await page.keyboard.press('Enter');
      await expect(page.locator('#selection-info')).toContainText('行程 56m');
      expect((await call('get_region_route',routeQuery)).structuredContent).toMatchObject({...mixed,source:'editor'});
      await page.getByRole('button',{name:'選択',exact:true}).click();
      expect((await call('get_region_route',routeQuery)).structuredContent.status).toBe('inactive');
      await page.getByRole('button',{name:'ルート探索',exact:true}).click();
      for (const point of [start,end]) await page.locator('#map-canvas').click({position:await canvasPoint(page,point)});
      await page.keyboard.press('Enter');
      await expect(page.locator('#selection-info')).toContainText('行程 60m');
      const displayed=(await call('get_region_route',routeQuery)).structuredContent;
      expect(displayed).toMatchObject({source:'editor',status:'ready',stops:[{point:start},{point:end}],distanceMeters:60,
        walkingReference:{source:'StoryMapEditor',assumption:expect.stringContaining('参考値'),estimates:[
          {name:'ゆっくり目',speedKmh:3,minutes:2},{name:'普通',speedKmh:4,minutes:1},{name:'早足',speedKmh:5,minutes:1}]}});
      for (const estimate of displayed.walkingReference.estimates) await expect(page.locator('#selection-info')).toContainText(
        `${estimate.name}：約${estimate.minutes}分（${estimate.speedKmh}km/h）`);
      const detour=(await call('get_region_route',{...routeQuery,stops:[start,via,end]})).structuredContent;
      expect(detour).toMatchObject({source:'requested',status:'ready',stops:[{point:start},{point:via},{point:end}]});
      expect(detour.distanceMeters).toBeCloseTo(60+8*Math.SQRT2,9);
      expect((await call('inspect_region_layers',routeQuery)).structuredContent.sections).toEqual([
        expect.objectContaining({terrain:expect.objectContaining({name:'街道'}),trackIds:[]}),
        expect.objectContaining({terrain:expect.objectContaining({name:'その他の道'}),trackIds:[]}),
        expect.objectContaining({terrain:expect.objectContaining({name:'その他の道'}),trackIds:[doc.trackLines![0].id]}),
        expect.objectContaining({terrain:expect.objectContaining({name:'その他の道'}),trackIds:[]})]);
      const trackOnly={x:4.625,y:3.625};
      expect((await call('inspect_region_layers',{...routeQuery,point:trackOnly})).structuredContent).toMatchObject({terrain:{kind:null,walkable:false},trackIds:[doc.trackLines[0].id]});
      expect((await call('inspect_region_layers',{...routeQuery,area:{x:4.5,y:3.5,width:.25,height:.75}})).structuredContent).toMatchObject({
        terrains:[{name:'その他の道',subcells:1},{name:'未塗り',subcells:2}],trackIds:[doc.trackLines[0].id]});
      expect((await call('get_region_route',{...routeQuery,stops:[start,trackOnly]})).structuredContent.status).toBe('noRoad');
      expect((await call('get_region_route',{...routeQuery,stops:[start,{x:10.125,y:4.125}]})).structuredContent.status).toBe('unreachable');
      const entrance=(await call('get_region_route',{...routeQuery,stops:[{facilityId:facility.id},end]})).structuredContent;
      expect(entrance.roadChoices[0]).toEqual({stopIndex:0,options:entrance.options});
      expect(entrance).toMatchObject({status:'chooseRoad',stopIndex:0,options:expect.arrayContaining([expect.objectContaining({facilityId:facility.id,entrance:1,point:via})])});
      expect((await call('get_region_route',routeQuery)).structuredContent).toEqual(displayed);
      await page.getByRole('button',{name:'ルート探索を解除',exact:true}).click();
      expect((await call('get_region_route',routeQuery)).structuredContent.status).toBe('inactive');
      const tunnelQuery={diagram:regionDiagram,id:tunnel.id};
      const a={x:7.875,y:7.125},b={x:12.125,y:7.125};
      /** 地域の図面上で指定した位置を選ぶ。@param point 基準セル座標 @returns 完了 */
      async function clickMap(point:{x:number;y:number}) {
        await page.locator('#map-canvas').click({position:await canvasPoint(page,point)});
      }
      await page.getByRole('button',{name:'選択',exact:true}).click();
      for(const [position,part] of [[portalA,'start'],[portalB,'end'],[{x:10,y:5.125},'whole']] as const) {
        await clickMap(position);
        expect((await context()).structuredContent.selection).toMatchObject({id:tunnel.id,kind:'tunnel',name:'山越え',part});
      }
      expect((await call('get_place',tunnelQuery)).structuredContent).toMatchObject({id:tunnel.id,start:portalA,end:portalB,controls:[bend],portalSize:'大',subtitle:'旧道'});
      expect((await call('find_places',{...routeQuery,query:'旧道',kind:'tunnel'})).structuredContent.places).toMatchObject([{id:tunnel.id}]);
      const emptyArea={x:10,y:7.125,width:.125,height:.125};
      expect((await call('list_nearby',{...routeQuery,area:emptyArea,kind:'tunnel'})).structuredContent.total).toBe(0);
      expect((await call('list_nearby',{...routeQuery,area:{...bend,width:.125,height:.125},kind:'tunnel'})).structuredContent.total).toBe(1);
      expect((await call('inspect_region_layers',{...routeQuery,point:bend})).structuredContent).toMatchObject({terrain:{kind:'mountain',walkable:false},tunnels:[{id:tunnel.id,parts:['path']}]});
      expect((await call('inspect_region_layers',{...routeQuery,area:emptyArea})).structuredContent.tunnels).toEqual([]);
      const photo=(await call('render_map',tunnelQuery)).structuredContent;
      expect((await call('get_map_legend',{renderId:photo.renderId,id:tunnel.id})).structuredContent.entries).toMatchObject([{id:tunnel.id,parts:['path','start','end','name','subtitle']}]);
      const labelCrop=(await call('render_map',{...routeQuery,area:{x:9,y:5,width:2,height:1}})).structuredContent;
      expect((await call('get_map_legend',{renderId:labelCrop.renderId,id:tunnel.id})).structuredContent.entries).toMatchObject([{id:tunnel.id,parts:['name','subtitle']}]);
      const pathCrop=(await call('render_map',{...routeQuery,area:{x:9,y:7,width:1,height:2}})).structuredContent;
      expect((await call('get_map_legend',{renderId:pathCrop.renderId,id:tunnel.id})).structuredContent.entries).toMatchObject([{id:tunnel.id,parts:['path']}]);
      // 始点から56画素進んだ点線の描画部。画像は基準セル32画素。
      expect((await call('get_map_legend',{renderId:pathCrop.renderId,point:{x:13,y:38}})).structuredContent.entries).toContainEqual(expect.objectContaining({id:tunnel.id,parts:['path']}));
      await page.getByRole('button',{name:'ルート探索',exact:true}).click();
      await clickMap(a);await clickMap(b);
      await page.keyboard.press('Enter');
      await expect(page.locator('#selection-info')).toContainText('行程 42m');
      const full=(await call('get_region_route',routeQuery)).structuredContent;
      expect(full.sections).toMatchObject([{kind:'road'},{kind:'portalAccess',distanceMeters:1},{kind:'tunnel',tunnelId:tunnel.id,direction:'forward',path:[portalA,bend,portalB],distanceMeters:40},{kind:'portalAccess',distanceMeters:1},{kind:'road'}]);
      expect((await call('get_region_route',{...routeQuery,stops:[a,b]})).structuredContent).toMatchObject({distanceMeters:42,sections:full.sections,walkingReference:full.walkingReference});
      expect((await call('inspect_region_layers',{...routeQuery,stops:[b,a],limit:1,offset:2})).structuredContent).toMatchObject({distanceMeters:42,nextOffset:3,sections:[{direction:'reverse',path:[portalB,bend,portalA],tunnelId:tunnel.id}]});
      const partial=(await call('get_region_route',{...routeQuery,stops:[a,bend,mid]})).structuredContent;
      expect(partial).toMatchObject({distanceMeters:31,sections:[{kind:'road'},{kind:'portalAccess'},{kind:'tunnel',direction:'forward',from:portalA,to:bend},{kind:'tunnel',direction:'reverse',path:[bend,mid],distanceMeters:10}]});
      expect((await call('get_region_route',{...routeQuery,stops:[bend,mid]})).structuredContent).toMatchObject({status:'ready',distanceMeters:10,totalSections:1});
      expect((await call('get_region_route',routeQuery)).structuredContent).toEqual(full);
      await page.getByRole('button',{name:'ルート探索を解除',exact:true}).click();
      await page.getByRole('button',{name:'ルート探索',exact:true}).click();
      await clickMap(a);await clickMap(mid);
      await page.keyboard.press('Enter');
      await expect(page.locator('#selection-info')).toContainText('行程 11m');
      await page.getByRole('button',{name:'地点を再編集',exact:true}).click();
      await page.locator('#map-canvas').click({position:await canvasPoint(page,mid),button:'right'});
      await clickMap(bend);await clickMap(mid);
      await page.keyboard.press('Enter');
      await expect(page.locator('#selection-info')).toContainText('行程 31m');
      expect((await call('get_region_route',routeQuery)).structuredContent).toMatchObject({sections:partial.sections,stops:partial.stops,walkingReference:partial.walkingReference});
      await page.getByRole('button',{name:'ルート探索を解除',exact:true}).click();
      await page.getByRole('button',{name:'選択',exact:true}).click();await clickMap(portalA);
      await page.getByRole('button',{name:'トンネルを削除',exact:true}).click();
      expect((await call('get_place',tunnelQuery)).isError).toBe(true);
      expect((await call('get_map_legend',{renderId:photo.renderId,id:tunnel.id})).structuredContent).toMatchObject({total:0,changedSinceRender:true});
      await selectFacility(page,facility,doc.division);
      const region = (await context()).structuredContent;
      expect(region).toMatchObject({work:world.work,mode:'region', north:'right', selection:{kind:'facility',id:facility.id,name:facility.name}});
      const building=(await call('get_place',{diagram:region.viewport.diagram,id:region.selection.id})).structuredContent;
      expect(building).toMatchObject({childDiagram:destination.diagram,id:facility.id,kind:'facility',name:facility.name,north:'right',cellMeters:8});
      const stage = page.locator('#stage');
      await stage.evaluate(/** 地域をパンする。@param el 表示領域 @returns なし */ el => el.scrollBy(64,32));
      const moved = (await context()).structuredContent;
      expect(moved.selection).toEqual(region.selection);
      expect(moved.viewport.area.x).toBeCloseTo(region.viewport.area.x + 64 / region.viewport.pixelsPerCell);
      expect(moved.viewport.area.y).toBeCloseTo(region.viewport.area.y + 32 / region.viewport.pixelsPerCell);
      const defaults=(await call('render_map',{viewport:moved.viewport})).structuredContent;
      expect(defaults.layers).toMatchObject({...moved.viewport.layers,includeGrid:true,includeComments:true,includeRoutes:true,includeTracks:true});
      const displayedMap=await call('render_map',{viewport:moved.viewport,includeComments:false,includeLights:false,includeGrid:false});
      expect(displayedMap.structuredContent.layers).toMatchObject({includeGrid:false,includeComments:false,includeTracks:true,includeRoutes:true});
      expect(displayedMap.structuredContent).toMatchObject({width:moved.viewport.pixelWidth,height:moved.viewport.pixelHeight,area:moved.viewport.area});
      const viewportPath = pngPath(`mcp-viewport-${crypto.randomUUID()}.png`);
      await app.evaluate(/** PNG保存先を試験領域に固定する。@param electron Electron @param path 試験用パス @returns なし */ ({dialog},path)=>{
        dialog.showSaveDialog=/** 保存を確定する。@param なし @returns 試験用保存先 */ async ()=>({canceled:false,filePath:path});
      },viewportPath);
      await page.getByRole('button',{name:'PNG出力',exact:true}).click();
      const options=page.getByRole('dialog',{name:'PNG出力'});
      await selectChoice(options.getByLabel('出力方法',{exact:true}),'現在の表示範囲');
      const settings=await openContent(page);
      for (const label of ['行き先名','名称範囲名','施設・駅名','トンネル名','線路','ルート']) await settings.getByRole('switch',{name:label,exact:true}).press('Space');
      await settings.getByRole('button',{name:'確定'}).click();
      await options.getByRole('button',{name:'参照…'}).click();
      await options.getByRole('button',{name:'確定'}).click();
      await expect.poll(/** PNGの書き込みを待つ。@param なし @returns ファイル長 */ async ()=> (await stat(viewportPath).catch(/** 未作成を検出する。@param なし @returns 空値 */ ()=>null))?.size ?? 0).toBeGreaterThan(0);
      const pngData=displayedMap.content.find(/** 画像を選ぶ。@param item 内容 @returns PNGか */ (item:{type:string})=>item.type==='image').data;
      const samePixels=await app.evaluate(/** 両PNGをデコードして画素を照合する。@param electron Electron @param images 画像の保存値 @returns 全画素一致とルート色の有無 */ ({nativeImage},images)=>{
        const pixels=nativeImage.createFromPath(images.path).toBitmap();
        return {same:pixels.equals(nativeImage.createFromBuffer(Buffer.from(images.mcp,'base64')).toBitmap()),
          route:pixels.includes(Buffer.from([0x18,0x45,0xb7,0xff]))};
      },{mcp:pngData,path:viewportPath});
      expect(samePixels).toEqual({same:true,route:true});
      await enterFloorplan(page);
      await checkPointing();
      const plan = (await context()).structuredContent;
      expect(plan).toMatchObject({work:world.work,mode:'floorplan',north:'right',facility:{id:facility.id,name:facility.name}, floor:{number:1,name:'1階'}});
      const diagram=plan.viewport.diagram;
      expect((await call('get_place',{diagram,id:desk.id})).structuredContent).toMatchObject({
        bounds:{x:6,y:0,width:2.0625,height:.875},center:{x:7.03125,y:.4375},
        widthMeters:2.0625,heightMeters:.875,areaSquareMeters:1.8046875});
      for(const [x,total] of [[8,1],[8.0625,0]]){
        expect((await call('list_nearby',{diagram,kind:'furniture',area:{x,y:0,width:.1,height:.1}})).structuredContent.total).toBe(total);
      }
      const {viewport:floorView,image:dimPlan}=await captureFilter(['板張り','部屋','階段','コメント']);
      expect(imageData(dimPlan)===imageData(await call('render_map',{viewport:floorView}))).toBe(false);
      const planLegend=(await call('get_map_legend',{renderId:dimPlan.structuredContent.renderId,limit:100})).structuredContent;
      expect(planLegend.entries).toEqual(expect.arrayContaining([
        expect.objectContaining({kind:'floor',material:'wood',filterId:'floor-wood',dimmed:true}),
        expect.objectContaining({kind:'stairs',filterId:'level-stairs',dimmed:true}),
        expect.objectContaining({kind:'room',dimmed:true}),
        expect.objectContaining({kind:'comment',dimmed:true})]));
      const snapshot=(await call('render_map',{diagram,kind:'whole',includeGrid:true,includeComments:true,includeRoomNames:false})).structuredContent;
      expect(snapshot.hiddenLayers).toEqual(expect.arrayContaining(['includeRoomNames','includeBuildings','includeLights']));
      expect((await call('get_map_legend',{renderId:snapshot.renderId})).structuredContent.hiddenLayers).toEqual(snapshot.hiddenLayers);
      expect(snapshot).toMatchObject({gridDivision:4,layers:{includeRoomNames:false,includeComments:true,includeGrid:true}});
      const allEntries=[];
      let offset:number|null=0;
      do {
        const section:{total:number;entries:unknown[];nextOffset:number|null}=(await call('get_map_legend',{renderId:snapshot.renderId,offset,limit:9})).structuredContent;
        allEntries.push(...section.entries);
        offset=section.nextOffset;
        if (offset===null) expect(allEntries.length).toBe(section.total);
      } while (offset!==null);
      expect(allEntries).toEqual(expect.arrayContaining([
        expect.objectContaining({kind:'stairs'}),expect.objectContaining({kind:'site'}),
        expect.objectContaining({kind:'grid',base:true,subdivision:true}),

        expect.objectContaining({kind:'comment',id:floorMemo.commentId})]));
      for (const kind of ['room','building','light']) expect(allEntries).not.toContainEqual(expect.objectContaining({kind}));
      expect(allEntries).not.toContainEqual(expect.objectContaining({visible:false}));
      const hiddenPoint=(await call('get_map_legend',{renderId:snapshot.renderId,point:{x:48,y:48}})).structuredContent.pointContext;
      expect(hiddenPoint).not.toHaveProperty('room');
      expect(hiddenPoint).not.toHaveProperty('building');
      for (const level of hiddenPoint.verticalContext.levels) {
        expect(level).not.toHaveProperty('enclosingBuilding');
        expect(level).not.toHaveProperty('inRegisteredRoom');
      }
      const roomImage=(await call('render_map',{diagram,area:{x:0,y:0,width:6,height:6},includeLights:true})).structuredContent;
      const roomLegend=await call('get_map_legend',{renderId:roomImage.renderId,id:west.id});
      expect(roomLegend.structuredContent.entries).toContainEqual(expect.objectContaining({kind:'room',id:west.id,visible:true,nameVisible:true}));
      const corner=(await call('get_map_legend',{renderId:roomImage.renderId,point:{x:48,y:48}})).structuredContent;
      expect(corner.pointContext.room.id).toBe(west.id);
      expect(corner.entries).not.toContainEqual(expect.objectContaining({kind:'room',id:west.id}));
      const wallCell=(await call('get_map_legend',{renderId:roomImage.renderId,point:{x:159,y:84}})).structuredContent;
      expect(wallCell.entries).toContainEqual(expect.objectContaining({kind:'light',id:lightId,markerVisible:true,surface:'壁・塀'}));
      const overview=(await call('get_floorplan_overview',{includeSiteShape:true})).structuredContent;
      expect(overview).toMatchObject({buildings:[{...registeredBuilding,floors:[{number:1,rooms:[{id:west.id}]},{number:2,rooms:[]}]}],
        floors:[{number:1,unassignedRooms:[{id:east.id}]},{number:2,unassignedRooms:[]}],site:{areaSquareMeters:(41*25-1)/16,bounds:{x:0,y:0,width:10.25,height:6.25}}});
      expect(overview.site.shape).toContainEqual({x:9.75,y:5.5,width:.5,height:.25});
      expect((await call('find_places',{diagram,kind:'building',query:'母屋'})).structuredContent.places).toMatchObject([{id:mainId,name:'母屋'}]);
      expect((await call('get_place',{diagram,id:mainId})).structuredContent.floors).toEqual(overview.buildings[0].floors);
      expect((await call('get_place',{diagram,id:east.id})).structuredContent.registeredBuilding).toBeNull();
      const first=(await call('find_places',{diagram,query:'自習',kind:'room',limit:1})).structuredContent;
      expect(first).toMatchObject({total:2,nextOffset:1,places:[{id:west.id,subtitle:'西棟'}]});
      expect((await call('find_places',{diagram,offset:first.nextOffset})).structuredContent.places[0].id).toBe(east.id);
      await selectCanvasAt(page,{x:3,y:3});
      const selected=(await context()).structuredContent;
      expect(selected.selection).toMatchObject({kind:'room',id:west.id});
      const detail=(await call('get_place',{diagram,id:selected.selection.id,details:true})).structuredContent;
      expect(detail).toMatchObject({registeredBuilding,fixtureReferenceNote:legend.structuredContent.fixtureReferenceNote,region:region.region,facility:plan.facility,areaSquareMeters:16,center:{x:3,y:3},widthMeters:4,heightMeters:4,
        lights:[{id:lightId,presetName:'読書灯',equivalentLedWatts:5,heightCm:140},{heightIsReference:false,heightCm:220}],counts:{walls:4,doors:0,windows:1,lights:2},adjacentRooms:[{id:east.id}],fixtures:[{id:window.id,directions:['西'],
          ...windowSummary,shutters:true}]});
      expect(detail.fixtures[0]).not.toHaveProperty('segments');
      expect(detail.fixtures[0]).not.toHaveProperty('handle');
      const roomFixture=await call('get_fixtures',{diagram:detail.diagram,ids:[detail.fixtures[0].id]});
      expect(roomFixture.structuredContent.fixtures).toEqual([batch.structuredContent.fixtures[1]]);
      expect(overview.ceilingRule).toContain('直上階の通常の床材は直下階の天井');
      const distribution=detail.verticalContext.levels[0].groups;
      expect(distribution).toEqual(expect.arrayContaining([
        expect.objectContaining({ceiling:'直上階の床が天井',subcells:1}),
        expect.objectContaining({ceiling:expect.stringContaining('吹き抜けの可能性'),subcells:63}),
        expect.objectContaining({ceiling:'屋根下の天井',subcells:192})]));
      const upperDiagram={...diagram,floorNumber:2};
      const reference=(await call('render_map',{diagram:upperDiagram,kind:'whole',includeAdjacentWalls:true})).structuredContent;
      expect(reference.layers).toMatchObject({includeAdjacentWalls:true,includeTracks:false,includeFacilityNames:false});
      expect((await call('get_map_legend',{renderId:reference.renderId,limit:100})).structuredContent.entries)
        .toContainEqual(expect.objectContaining({kind:'adjacentWall',floorNumber:1}));
      const loftLight=(await call('get_place',{diagram:upperDiagram,id:loftLightId})).structuredContent;
      expect(loftLight.verticalContext.levels).toMatchObject([
        {floorNumber:1,ceiling:expect.stringContaining('吹き抜けの可能性')},
        {floorNumber:2,floorMaterial:null,enclosedByWalls:true,enclosingBuilding:registeredBuilding,ceiling:'屋根下の天井'}]);
      const loftRender=await call('render_map',{diagram:upperDiagram,id:loftLightId,includeLights:true,includeBuildings:true});
      expect(loftRender.isError,loftRender.content[0]?.text).toBeFalsy();
      const loftImage=loftRender.structuredContent;
      const loftLegend=(await call('get_map_legend',{renderId:loftImage.renderId,point:{x:(loftImage.center.x-loftImage.area.x)*loftImage.pixelsPerCell,y:(loftImage.center.y-loftImage.area.y)*loftImage.pixelsPerCell}})).structuredContent;
      expect(loftLegend.pointContext.verticalContext).toEqual(loftLight.verticalContext);
      const corridor={x:1,y:0,width:8,height:1};
      const lamps=(await call('list_nearby',{diagram,id:west.id,kind:'light'})).structuredContent.places;
      expect(lamps).toContainEqual(expect.objectContaining({id:corridorId,registeredRoom:null,floorMaterial:'wood',equivalentLedWatts:5}));
      expect(lamps).toContainEqual(expect.objectContaining({id:lightId,registeredRoom:{id:west.id,name:west.name}}));
      expect((await call('list_nearby',{diagram,area:corridor,kind:'light'})).structuredContent.places).toMatchObject([{id:corridorId}]);
      expect((await call('get_place',{diagram,id:corridorId,details:true})).structuredContent).toMatchObject({name:'回廊の行灯',heightCm:40});
      expect((await call('list_nearby',{diagram,id:corridorId,kind:'window'})).structuredContent.places).toContainEqual(expect.objectContaining({id:window.id,kind:'window'}));
      const direct=(await call('get_place',{diagram,id:window.id,details:true})).structuredContent;
      expect(direct).toMatchObject({kind:'window',...windowSummary,fixtureReferenceNote:note});
      expect(direct).not.toHaveProperty('segments');
      expect(direct).not.toHaveProperty('handle');
      const matching=(await call('find_places',{diagram,query:'格子腰',kind:'window'})).structuredContent;
      expect(matching.places).toMatchObject([{id:window.id,name:'窓',sourcePresetName:window.sourcePresetName}]);
      const nearby=(await call('list_nearby',{diagram,area:{x:1,y:0,width:2,height:2},kind:'window'})).structuredContent;
      expect(nearby.places).toMatchObject([{id:window.id,...windowSummary}]);
      for (const item of [nearby.places[0], direct, detail.fixtures[0], discovered, batch.structuredContent.fixtures[1]]) {
        expect(item.shutters).toBe(true);
        expect(item).not.toHaveProperty('bodyState');
        expect(item).not.toHaveProperty('shutterState');
      }
      expect(nearby.places[0]).not.toHaveProperty('segments');
      const doors=(await call('list_nearby',{diagram,area:{x:8.95,y:2.2,width:.1,height:.1},kind:'door'})).structuredContent.places;
      expect(doors).toMatchObject([{id:eastDoor.id,widthMeters:1}]);
      expect((await call('get_place',{diagram,id:eastDoor.id,details:true})).structuredContent).toMatchObject({kind:'door',widthMeters:1,materials:['木板（白木）'],sourcePresetName:eastDoor.sourcePresetName});
      const baseImage=await call('render_map',{diagram,area:corridor});
      const markedImage=await call('render_map',{diagram,area:corridor,includeLights:true});
      expect(markedImage.isError).toBeFalsy();
      /** MCP応答からPNGの内容を取り出す。@param result レンダー応答 @returns PNGデータ */
      function imageData(result:typeof markedImage):string {return result.content.find(/** 画像を選ぶ。@param entry MCP要素 @returns 画像か */ (entry:{type:string})=>entry.type==='image').data;}
      expect(imageData(markedImage)).not.toEqual(imageData(baseImage));
      const annotated=await call('render_map',{diagram,area:corridor,includeBuildings:true});
      expect(annotated.isError).toBeFalsy();
      expect(imageData(annotated)).not.toEqual(imageData(baseImage));
      expect((await call('get_map_legend',{renderId:annotated.structuredContent.renderId,id:mainId})).structuredContent.entries).toMatchObject([{kind:'building',id:mainId}]);
      const corridorRenderId=markedImage.structuredContent.renderId;
      const lightEntry=(await call('get_map_legend',{renderId:corridorRenderId,id:corridorId})).structuredContent.entries[0];
      expect(lightEntry).toMatchObject({kind:'light',presetName:'回廊の行灯',registeredRoom:null,markerVisible:true});
      const pointLegend=(await call('get_map_legend',{renderId:corridorRenderId,point:lightEntry.centerPixel})).structuredContent;
      expect(pointLegend.pointContext).toMatchObject({verticalContext:{levels:[{floorNumber:1,ceiling:'屋根下の天井'},{floorNumber:2,ceiling:'天井の根拠なし'}]},inSite:true,room:null,floorMaterial:'wood'});
      expect(pointLegend.pointContext).not.toHaveProperty('building');
      const markedBuilding=(await call('render_map',{renderId:corridorRenderId,includeBuildings:true})).structuredContent;
      expect((await call('get_map_legend',{renderId:markedBuilding.renderId,point:lightEntry.centerPixel})).structuredContent.pointContext.building).toEqual(registeredBuilding);
      const probe=pointLegend.entries;
      expect(probe).toContainEqual(expect.objectContaining({id:corridorId}));
      expect(probe).toContainEqual(expect.objectContaining({kind:'floor',material:'wood'}));
      expect(probe).not.toContainEqual(expect.objectContaining({kind:'room'}));
      const corridorLegend=(await call('get_map_legend',{renderId:corridorRenderId})).structuredContent.entries;
      expect(corridorLegend).toContainEqual(expect.objectContaining({kind:'floor',material:'wood',subcells:128}));
      expect(corridorLegend).toContainEqual(expect.objectContaining({id:window.id,kind:'window'}));
      const yard=(await call('render_map',{diagram,area:{x:9,y:5,width:1,height:1},includeBuildings:true})).structuredContent;
      const cutout=(await call('get_map_legend',{renderId:yard.renderId,point:{x:yard.width*.625,y:yard.height*.625}})).structuredContent;
      expect(cutout.pointContext).toMatchObject({verticalContext:{levels:[{floorNumber:1,ceiling:'天井の根拠なし'},{floorNumber:2,ceiling:'天井の根拠なし'}]},inSite:false,building:null,room:null,floorMaterial:null});
      expect((await call('list_nearby',{diagram,id:west.id,kind:'room'})).structuredContent.places).toEqual([
        expect.objectContaining({id:east.id,distanceMeters:4,direction:'北',sharesWall:true})]);
      expect((await call('list_nearby',{diagram,area:{x:5,y:1,width:1,height:1}})).structuredContent.places).toEqual([expect.objectContaining({id:east.id})]);
      expect((await call('list_nearby',{viewport:selected.viewport})).structuredContent.area).toEqual(selected.viewport.area);
      expect((await call('get_place',{diagram:region.viewport.diagram,id:facility.id})).structuredContent.name).toBe(facility.name);
      expect((await call('find_places',{diagram:{...diagram,workId:'previous-session'}})).isError).toBe(true);
      expect((await call('list_nearby',{diagram,id:west.id,area:{x:0,y:0,width:1,height:1}})).isError).toBe(true);
      expect((await context()).structuredContent).toEqual(selected);
      expect((await call('get_place',{diagram,id:east.id,details:true})).structuredContent).toMatchObject({counts:{lights:0},lights:[]});
      await page.locator('#plan-tools').getByRole('button',{name:'光源',exact:true}).click();
      await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:4.875,y:2.625})});
      const temporary=(await context()).structuredContent.viewport;
      expect(temporary.layers.includeLights).toBe(true);
      const noLights=(await call('render_map',{viewport:temporary,includeLights:false})).structuredContent;
      expect(noLights.layers.includeLights).toBe(false);
      const resetLights=(await call('render_map',{renderId:noLights.renderId,resetOverrides:true})).structuredContent;
      expect(resetLights.layers.includeLights).toBe(true);
      expect(resetLights).not.toHaveProperty('selectionFilter');
      expect((await call('render_map',{viewport:temporary})).structuredContent.layers.includeLights).toBe(true);
      expect((await context()).structuredContent.selection).toMatchObject({kind:'light',id:lightId,surface:'壁・塀',equivalentLedWatts:5,heightCm:140,verticalContext:{levels:[{floorNumber:1,ceiling:expect.stringContaining('吹き抜けの可能性')},{floorNumber:2,enclosingBuilding:registeredBuilding}]}});
      await selectCanvasAt(page,{x:3,y:3});
      expect((await context()).structuredContent.selection).toMatchObject({kind:'room',id:west.id});
      // モードをまたいで8件を保持し、凡例を読み直しても破棄順や有効期限は変わらない。
      const time=Date.now();
      await page.clock.setFixedTime(time);
      const history=[];
      for (const source of [worldQuery.diagram,regionDiagram,diagram,upperDiagram,diagram,regionDiagram,upperDiagram,diagram]) {
        const rendered=await call('render_map',{diagram:source,area:{x:0,y:0,width:4,height:4}});
        expect(rendered.isError,JSON.stringify(rendered.content).slice(0,250)).toBeFalsy();
        history.push(rendered.structuredContent.renderId);
      }
      const oldest={renderId:history[0]},second={renderId:history[1]};
      expect((await call('get_map_legend',oldest)).structuredContent).toMatchObject(oldest);
      await page.clock.setFixedTime(time+60000);
      const ninth=(await call('render_map',{workId,commentId:floorMemo.commentId,zoom:10})).structuredContent;
      expect(ninth).toMatchObject({pixelsPerCell:64,width:520});
      expect(await call('get_map_legend',oldest)).toMatchObject({isError:true,content:[{text:expect.stringMatching(/^\[RENDER_ID_INVALID\].*直近8件.*5分.*render_map/)}]});
      await page.clock.setFixedTime(time+299999);
      expect((await call('get_map_legend',second)).structuredContent).toMatchObject(second);
      await page.clock.setFixedTime(time+300000);
      for (const name of ['get_map_legend','render_map']) {
        expect(await call(name,second)).toMatchObject({isError:true,content:[{text:expect.stringMatching(/^\[RENDER_ID_EXPIRED\].*5分.*有効期限.*render_map.*新しいrenderId/)}]});
      }
      expect((await call('get_map_legend',{renderId:ninth.renderId})).structuredContent).toMatchObject({renderId:ninth.renderId});
      // この間取りは、登録外の既存壁につながるため自動確定しない。
      await page.evaluate(/** 建物範囲の算出回数を記録する。@param なし @returns なし */ () => {
        const send = Worker.prototype.postMessage;
        document.body.dataset.buildingChecks = '0';
        Worker.prototype.postMessage = /** 実際のWorkerに要求を渡す。@param value 要求内容 @param args 転送設定 @returns なし */
          function(this: Worker, value: unknown, ...args: unknown[]) {
            if (value && typeof value === 'object' && 'origins' in value) {
              document.body.dataset.buildingChecks = String(Number(document.body.dataset.buildingChecks) + 1);
            }
            Reflect.apply(send, this, [value, ...args]);
          };
      });
      await page.getByRole('button',{name:'石敷き',exact:true}).click();
      await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:3,y:.5})});
      const edited = (await context()).structuredContent;
      await call('find_places',{diagram,query:'母屋'});
      await expect(page.locator('body')).toHaveAttribute('data-building-checks','0');
      const [ranges, room] = await Promise.all([
        call('get_floorplan_overview',{diagram}), call('get_place',{diagram,id:west.id}),
      ]);
      expect(ranges.structuredContent.buildings[0]).toMatchObject({id:mainId,needsReview:true});
      expect(room.structuredContent.registeredBuilding).toMatchObject({id:mainId,needsReview:true});
      await call('list_nearby',{viewport:edited.viewport});
      expect((await context()).structuredContent).toEqual(edited);
      await expect(page.locator('body')).toHaveAttribute('data-building-checks','1');
      await app.evaluate(invokeMenu,'building-names');
      await expect(page.locator('#selection-tool')).toContainText('建物を選択');
      await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:3,y:.5})});
      await expect(page.getByRole('button',{name:'範囲を確認',exact:true})).toBeVisible();
      await expect(page.locator('body')).toHaveAttribute('data-building-checks','1');
      await replayNativeHistory(app,page,'undo');
      expect((await call('get_floorplan_overview',{diagram})).structuredContent.buildings[0].needsReview).toBe(false);
      const imageFile=test.info().outputPath('private-draft.png');
      await writeFile(imageFile,await encodeTilePng(64,64,new Uint8Array(64*64).fill(1),['#000000','#ff0000']));
      await app.evaluate(/** 作図用の画像を選ぶ。@param electron API @param path 画像 @returns なし */ ({dialog},path)=>{
        dialog.showOpenDialog=/** 選択結果を返す。@param なし @returns PNGファイル */ async ()=>({canceled:false,filePaths:[path]});
      },imageFile);
      await page.locator('[data-panel=draft-images]').click();
      const draftPanel=page.locator('.draft-panel');
      await draftPanel.getByText('追加する',{exact:true}).click();
      await expect(draftPanel.locator('.fixture-preset-row')).toHaveCount(1);
      const privateId=(await draftPanel.locator('.fixture-preset-row').getAttribute('data-draft-id'))!;
      const draftViewport=(await context()).structuredContent.viewport;
      const baseline=await call('render_map',{viewport:draftViewport,useEditorVisibility:true});
      await draftPanel.getByText('現在の間取りに割り当て').click();
      await expect(draftPanel.getByRole('switch')).toBeChecked();
      const withDraft=await call('render_map',{viewport:draftViewport,useEditorVisibility:true});
      expect(imageData(withDraft)===imageData(baseline)).toBe(true);
      const published=JSON.stringify([await context(),withDraft.structuredContent,await call('get_map_legend',{renderId:withDraft.structuredContent.renderId})]);
      for (const privateValue of [privateId,'private-draft.png','下書き1','draftImages']) expect(published).not.toContain(privateValue);
      await draftPanel.getByText('下書き画像を調整',{exact:true}).click();
      await expect(page.locator('.draft-area')).toBeVisible();
      await draftPanel.locator('.draft-filter').getByText('建築',{exact:true}).click();
      const adjusting=(await context()).structuredContent;
      expect(adjusting.viewport.excludedObjects).toEqual(draftViewport.excludedObjects);
      const during=await call('render_map',{viewport:draftViewport,useEditorVisibility:true});
      expect(imageData(during)===imageData(baseline)).toBe(true);
      await page.keyboard.press('Escape');
      await expect(page.locator('.draft-area')).toHaveCount(0);
      await page.locator('[data-panel=draft-images]').click();
      await verifyCancellation(page,endpoint,token,diagram,init);
    } finally { await app.evaluate(quitApp); await app.close(); }
    await expect.poll(/** アプリ終了後の切断を確かめる。@param なし @returns 接続が終了したか */ async () => {
      try { await request('ping'); return false; } catch { return true; }
    }).toBe(true);
  }
}
test('ローカルMCPで起動中の編集状態を取得し、再起動後に再接続する',inspectEditor);

/** 用意した試験トークンだけをメモリにコピーし、OSのクリップボードには触れない。@param electron Electron API @returns なし */
function mockClipboard({clipboard}:typeof import('electron')):void {
  let copied = '';
  clipboard.writeText = /** 試験用のコピーを受ける。@param value 認証値 @returns 完了 */ async value => { copied = value; };
  clipboard.readText = /** コピー結果を読む。@param なし @returns 認証値 */ async () => copied;
}

/** 通常起動で設定の切替・認証・再起動・失効を確かめる。@param なし @returns 完了 */
async function menuSettings(): Promise<void> {
  test.setTimeout(60000);
  const port = await availablePort();
  let endpoint = 'http://127.0.0.1:' + port + '/mcp';
  const directory = test.info().outputPath('profile', '.storymap');
  const env: Record<string,string> = {STORYMAP_SETTINGS_DIR:directory, STORYMAP_MCP_PORT:String(port)};
  for (const [key,value] of Object.entries(process.env)) if (!(key in env) && value !== undefined) env[key] = value;
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.STORYMAP_MCP_TOKEN;
  /** 接続可否と認証結果を読む。@param token 検証する認証値 @param url 問い合わせ先 @returns HTTPステータスまたは停止時0 */
  async function ping(token = '', url = endpoint): Promise<number> {
    try { return (await fetch(url, {method:'POST', headers:{'Content-Type':'application/json', Authorization:'Bearer '+token}, body:JSON.stringify({jsonrpc:'2.0',id:1,method:'ping'}), signal:AbortSignal.timeout(2000)})).status; }
    catch { return 0; }
  }
  let original = '';
  const path = join(directory, 'settings.json');
  for (const launch of [1,2,3]) {
    const app = await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env});
    try {
      const page = await app.firstWindow();
      await page.waitForLoadState();
      await app.evaluate(mockClipboard);
      await app.evaluate(invokeMenu,'settings');
      const dialog = page.getByRole('dialog', {name:'設定',exact:true});
      const mcp = dialog.getByRole('region',{name:'MCP連携'});
      const switchLabel = mcp.getByText('MCP機能を有効化',{exact:true});
      const toggle = mcp.getByRole('switch', {name:'MCP機能を有効化'});
      const reissue = mcp.getByRole('button', {name:'接続トークンを再発行'});
      const portField = mcp.getByLabel('ポート番号', {exact:true});
      const applyPort = mcp.getByRole('button', {name:'適用',exact:true});
      const status = mcp.getByRole('status');
      /** クリップボードの試験値を読む。@param なし @returns コピーされた値 */
      async function copied():Promise<string> {
        return app.evaluate(/** テスト用メモリから読み出す。@param electron Electron API @returns コピー値 */ ({clipboard}) => clipboard.readText());
      }
      /** 発行と再発行の確認画面で確定する。@param renew 再発行するか @returns 完了 */
      async function issue(renew:boolean):Promise<void> {
        await (renew ? reissue : switchLabel).click();
        const prompt = page.getByRole('dialog',{name:renew?'接続トークンを再発行しますか？':'MCP機能を有効にしますか？'});
        await expect(prompt).toContainText('あとから同じトークンをコピーすることはできません');
        if (renew) await expect(prompt).toContainText('すべての接続先でトークンの更新が必要');
        await prompt.getByRole('button',{name:renew?'再発行してコピー':'発行してコピー',exact:true}).click();
        await expect(toggle).toBeEnabled();
      }
      await expect(toggle).toBeEnabled();
      await expect(mcp.getByRole('button',{name:'接続トークンをコピー'})).toHaveCount(0);
      if (launch === 2) {
        await expect(toggle).toBeChecked();
        await expect(mcp.getByLabel('ローカル接続先')).toHaveValue(endpoint);
        const switchBox = (await toggle.boundingBox())!;
        const portBox = (await mcp.locator('.mcp-port').boundingBox())!;
        expect(portBox.x).toBeGreaterThan(switchBox.x);
        for (const field of [mcp.locator('wa-input'),reissue]) {
          expect((await field.boundingBox())!.x).toBeCloseTo(portBox.x,0);
        }
        await dialog.screenshot({path:test.info().outputPath('settings-enabled.png'),scale:'css',animations:'disabled'});
        const mainWindow = await app.browserWindow(page);
        await mainWindow.evaluate(/** 最小寸法で操作欄の収まりを確認する。@param win 本体 @returns なし */ win=>win.setSize(960,640));
        await expect(dialog.getByRole('button',{name:'閉じる'})).toBeInViewport({ratio:1});
        expect(await ping(original)).toBe(200);
        await expect(page.evaluate(/** 廃止した再コピー操作が拒否されることを確認する。@param なし @returns 操作結果 */ () =>
          Reflect.apply(window.desktop!.mcpSettings!,undefined,['copy']))).rejects.toThrow('操作が不正');
        await reissue.click();
        const prompt = page.getByRole('dialog',{name:'接続トークンを再発行しますか？'});
        await expect(prompt).toContainText('失効');
        await prompt.screenshot({path:test.info().outputPath('reissue.png'),scale:'css',animations:'disabled'});
        await page.keyboard.press('Escape');
        await expect(prompt).toBeHidden();
        expect(await ping(original)).toBe(200);
        expect(await copied()).toBe('');
        // 設定ファイルを更新できない間は元の待受とトークンを維持する。
        const before = await readFile(path);
        const lock = new DatabaseSync(join(directory,'settings-write.sqlite'));
        try {
          lock.exec('BEGIN IMMEDIATE');
          await issue(true);
          await expect(status).toContainText('保存できません');
          expect((await readFile(path)).equals(before)).toBe(true);
          expect(await copied()).toBe('');
          expect(await ping(original)).toBe(200);
        } finally { lock.close(); }
        await issue(true);
        await expect(status).toContainText('コピーしました');
        const renewed = await copied();
        expect(await ping(renewed)).toBe(200);
        expect(await ping(original)).toBe(401);
        original = renewed;
        await switchLabel.click();
        await page.getByRole('dialog',{name:'MCP機能を無効にしますか？'}).getByRole('button',{name:'キャンセル'}).click();
        await expect(toggle).toBeChecked();
        expect(await ping(original)).toBe(200);
        await switchLabel.click();
        await page.getByRole('button',{name:'無効にする',exact:true}).click();
        await expect(reissue).toBeHidden();
        await expect(portField).toBeHidden();
        await expect(mcp.getByLabel('ローカル接続先')).toBeHidden();
        await expect(mcp.getByRole('heading',{name:'MCP連携'})).toBeVisible();
        expect(await ping(original)).toBe(0);
      } else {
        await expect(toggle).not.toBeChecked();
        await expect(reissue).toBeHidden();
        expect(await ping()).toBe(0);
        await expect(portField).toBeHidden();
        if (launch === 1) {
          await switchLabel.click();
          await page.getByRole('dialog',{name:'MCP機能を有効にしますか？'}).getByRole('button',{name:'キャンセル'}).click();
          await expect(toggle).not.toBeChecked();
          expect(await copied()).toBe('');
          await expect(stat(path)).rejects.toMatchObject({code:'ENOENT'});
          const busy = createServer();
          busy.listen(port, '127.0.0.1');
          await once(busy, 'listening');
          try {
            await issue(false);
            await expect(status).toContainText(`ポート${port}は使用中です`);
            await expect(status).toContainText('コピーしました');
            original = await copied();
            await expect(toggle).toBeChecked();
            await expect(portField).toHaveValue(String(port));
            const steppers = dialog.locator('wa-number-input');
            for (const number of [1023, 1024, 8080, 65535, 65536]) {
              await portField.fill(String(number));
              expect(await steppers.evaluate(/** 適用時と同じ数値フォームの妥当性を調べる。@param field 数値フォーム @returns 入力値が有効か */ field => (field as import('@awesome.me/webawesome/dist/components/number-input/number-input.js').default).checkValidity())).toBe(number >= 1024 && number <= 65535);
            }
            await portField.fill('40000');
            await steppers.locator('[part~=stepper-increment]').click();
            await expect(portField).toHaveValue('40001');
            await steppers.locator('[part~=stepper-decrement]').click();
            await expect(portField).toHaveValue('40000');
            const free = await availablePort();
            endpoint = 'http://127.0.0.1:' + free + '/mcp';
            await portField.fill(String(free));
            await applyPort.click();
            await expect(dialog.getByLabel('ローカル接続先')).toHaveValue(endpoint);
            for (const invalid of [1023, 65536]) {
              const state = await page.evaluate(/** 設定窓口に範囲外の番号を直接渡す。@param number 検証する値 @returns 設定結果 */ number => window.desktop!.mcpSettings!('port', number), invalid);
              expect(state.issue).toContain('1024〜65535');
              expect(state.endpoint).toBe(endpoint);
            }
            await portField.fill(String(port));
            await applyPort.click();
            await expect(dialog.getByRole('status')).toContainText(`ポート${port}は使用中です`);
            await expect(portField).toHaveValue(String(free));
            expect(await ping(original)).toBe(200);
            const previousEndpoint = endpoint;
            const next = await availablePort();
            endpoint = 'http://127.0.0.1:' + next + '/mcp';
            await portField.fill(String(next));
            await applyPort.click();
            await expect(dialog.getByLabel('ローカル接続先')).toHaveValue(endpoint);
            expect(await ping(original)).toBe(200);
            expect(await ping(original, previousEndpoint)).toBe(0);
          } finally {
            const closed = once(busy, 'close');
            busy.close();
            await closed;
          }
        } else {
          await app.evaluate(/** コピー不能時の状態を確認する。@param electron Electron API @returns なし */ ({clipboard})=>{
            clipboard.writeText = /** 書き込みエラーを再現する。@param なし @returns 失敗 */ async () => { throw new Error('clipboard unavailable'); };
          });
          await issue(false);
          await expect(status).toContainText('コピーできませんでした');
          expect(await copied()).toBe('');
          expect(await ping(original)).toBe(401);
          await app.evaluate(mockClipboard);
          await issue(true);
          await expect(status).toContainText('コピーしました');
          expect(await ping(original)).toBe(401);
          original = await copied();
        }
        await expect(reissue).toBeEnabled();
        await expect(mcp.getByLabel('ローカル接続先')).toHaveValue(endpoint);
        expect(await ping(original)).toBe(200);
      }
      expect((await stat(path)).mode & 0o777).toBe(0o600);
      const saved = JSON.parse(await readFile(path, 'utf8'));
      const enabled = launch !== 2;
      const digest = createHash('sha256').update('Bearer '+original).digest('hex');
      expect(Object.keys(saved).sort()).toEqual(enabled ? ['mcpEnabled','mcpPort','mcpTokenDigest'] : ['mcpEnabled','mcpPort']);
      expect(JSON.stringify(saved).includes(original)).toBe(false);
      expect(saved.mcpEnabled).toBe(enabled);
      if (enabled) {
        expect(saved.mcpTokenDigest === digest).toBe(true);
        expect(await ping(digest)).toBe(401);
      }
      const state = await page.evaluate(/** 設定画面の応答に秘密値がないことを調べる。@param なし @returns 応答の文字列表現 */ async () =>
        JSON.stringify(await window.desktop!.mcpSettings!('read')));
      expect(state.includes(original) || state.includes(digest)).toBe(false);
    } finally { await app.evaluate(quitApp); await app.close(); }
  }
}
test('設定メニューでMCPを許可してトークンをコピーし、再起動と失効を確認する', menuSettings);

/** 旧版の設定を移行し、別の設定とポートを保ったまま新しい認証へ切り替える。@param なし @returns 完了 */
async function migrateSettings():Promise<void> {
  test.setTimeout(60000);
  const directory = test.info().outputPath('upgrade'), path = join(directory,'settings.json');
  await mkdir(directory,{recursive:true});
  const port = await availablePort(), old = randomBytes(32).toString('hex');
  const env:Record<string,string> = {STORYMAP_SETTINGS_DIR:directory,STORYMAP_MCP_PORT:String(await availablePort()),STORYMAP_MCP_TOKEN:old};
  for (const [key,value] of Object.entries(process.env)) {
    if (!(key in env) && key!=='ELECTRON_RUN_AS_NODE' && value!==undefined) env[key]=value;
  }
  const other = {mcpPort:port,alwaysShowLights:true,other:'preserved'};
  const encrypted = {mcpTokenEncrypted:'旧版の暗号文'};
  const digest = createHash('sha256').update('Bearer '+old).digest('hex');
  const input = [
    {auth:encrypted,locked:true},
    {auth:encrypted,locked:false},
    {auth:{mcpToken:old},locked:false},
    {auth:{...encrypted,mcpTokenDigest:digest},locked:false},
    {auth:{mcpTokenDigest:'invalid'},locked:false}
  ];
  for (const {auth,locked} of input) {
    const initial = JSON.stringify({...other,mcpEnabled:true,...auth});
    await writeFile(path,initial);
    const lock = locked ? new DatabaseSync(join(directory,'settings-write.sqlite')) : undefined;
    lock?.exec('BEGIN IMMEDIATE');
    const app = await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
    try {
      const page = await app.firstWindow();
      await expect(page.locator('#empty-map')).toBeVisible();
      await app.evaluate(mockClipboard);
      await app.evaluate(invokeMenu,'settings');
      const dialog = page.getByRole('dialog',{name:'設定',exact:true});
      const toggle = dialog.getByRole('switch',{name:'MCP機能を有効化'});
      const state = await page.evaluate(/** 待受と移行結果を調べる。@param なし @returns 設定の表示値 */ () => window.desktop!.mcpSettings!('read'));
      expect(state).toMatchObject({enabled:false,listening:false,port,locked});
      await expect(toggle).not.toBeChecked();
      await expect(dialog.getByRole('switch',{name:'光源を常に表示'})).toBeChecked();
      const endpoint = 'http://127.0.0.1:'+port+'/mcp';
      /** 旧値・新値を使った疎通を確認する。@param token 認証値 @returns HTTPステータスか未起動の0 */
      async function status(token:string):Promise<number> {
        try {
          return (await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
            body:JSON.stringify({jsonrpc:'2.0',id:1,method:'ping'}),signal:AbortSignal.timeout(2000)})).status;
        } catch { return 0; }
      }
      expect(await status(old)).toBe(0);
      if (locked) {
        await expect(toggle).toBeDisabled();
        await expect(dialog.getByRole('status')).toContainText('設定を更新できません');
        expect((await readFile(path,'utf8'))===initial).toBe(true);
        continue;
      }
      expect(JSON.parse(await readFile(path,'utf8'))).toEqual({...other,mcpEnabled:false});
      await dialog.getByText('MCP機能を有効化',{exact:true}).click();
      await page.getByRole('button',{name:'発行してコピー',exact:true}).click();
      await expect(dialog.getByRole('status')).toContainText('コピーしました');
      await expect(dialog.getByLabel('ローカル接続先')).toBeVisible();
      await expect(dialog.getByLabel('ローカル接続先')).toHaveValue(endpoint);
      const value = await app.evaluate(/** 発行直後の試験値を取得する。@param electron Electron API @returns 試験値 */ ({clipboard})=>clipboard.readText());
      expect(await status(old)).toBe(401);
      expect(await status(value)).toBe(200);
      expect(JSON.parse(await readFile(path,'utf8'))).toEqual({...other,mcpEnabled:true,
        mcpTokenDigest:createHash('sha256').update('Bearer '+value).digest('hex')});
    } finally { lock?.close(); await app.evaluate(quitApp); await app.close(); }
  }
}
test('MCPの旧暗号文・平文と不正な照合値を引き継がず、移行失敗時も待受を開始しない',migrateSettings);

/** 同じ設定を使う複数起動で待受の担当とトークンが維持されることを確かめる。@param なし @returns 完了 */
async function multipleInstances():Promise<void> {
  const port=await availablePort(), directory=test.info().outputPath('shared-settings');
  const env:Record<string,string>={STORYMAP_SETTINGS_DIR:directory,STORYMAP_MCP_PORT:String(port)};
  for (const [key,value] of Object.entries(process.env)) {
    if (!(key in env) && key!=='ELECTRON_RUN_AS_NODE' && key!=='STORYMAP_MCP_TOKEN' && value!==undefined) env[key]=value;
  }
  const running=new Set<import('@playwright/test').ElectronApplication>();
  /** 同じ設定を使って製品版の独立したプロセスを起動する。@param profile 試験用Chromiumプロファイル @returns アプリと編集画面 */
  async function launch(profile:string) {
    const app=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',
      args:['--user-data-dir='+test.info().outputPath(profile)],env});
    running.add(app);
    const page=await app.firstWindow();
    await page.waitForLoadState();
    return {app,page};
  }
  /** 後発側のUIとメインプロセスが設定変更を拒否することを確かめる。@param instance 後発の製品版 @returns 確認完了 */
  async function checkSecondary(instance:Awaited<ReturnType<typeof launch>>) {
    const {app,page}=instance;
    await app.evaluate(invokeMenu,'settings');
    const dialog=page.getByRole('dialog',{name:'設定',exact:true});
    await expect(dialog.getByRole('status')).toContainText('先に起動したStoryMapEditor');
    await expect(dialog.getByRole('switch',{name:'MCP機能を有効化'})).toBeDisabled();
    await expect(dialog.getByRole('switch',{name:'MCP機能を有効化'})).not.toBeChecked();
    await expect(dialog.getByRole('button',{name:'接続トークンを再発行'})).toBeHidden();
    for (const action of ['enable','disable','reissue','port'] as const) {
      await expect(page.evaluate(/** 画面外からの設定操作を試す。@param action IPC操作 @returns 操作結果 */ action=>window.desktop!.mcpSettings!(action),action)).rejects.toThrow('先に起動したStoryMapEditor');
    }
    await page.keyboard.press('Escape');
  }
  /** テストの製品版を終了して再起動できる状態にする。@param app 終了対象 @returns 終了完了 */
  async function close(app:import('@playwright/test').ElectronApplication) {
    await app.evaluate(quitApp); await app.close(); running.delete(app);
  }
  /** 認証情報を渡さずポートが待受中か調べる。@param なし @returns 待受中は401、停止時は0 */
  async function probe() {
    try {return (await fetch(`http://127.0.0.1:${port}/mcp`,{method:'POST',signal:AbortSignal.timeout(1000)})).status;}
    catch {return 0;}
  }
  try {
    const first=await launch('first'), second=await launch('second');
    await checkSecondary(second);
    expect(await probe()).toBe(0);
    const doc=createDocument();doc.name='後発側の編集用作品';
    await second.page.locator('#file').setInputFiles({name:'secondary.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});
    await enterRegionFromWorld(second.page);
    await selectChoice(second.page.locator('#north'),'right');
    await expect(second.page.locator('#north')).toHaveValue('right');
    await first.app.evaluate(invokeMenu,'settings');
    const firstDialog=first.page.getByRole('dialog',{name:'設定',exact:true});
    await first.app.evaluate(mockClipboard);
    await firstDialog.getByText('MCP機能を有効化',{exact:true}).click();
    await first.page.getByRole('button',{name:'発行してコピー',exact:true}).click();
    await expect(firstDialog.getByRole('button',{name:'接続トークンを再発行'})).toBeEnabled();
    const path=join(directory,'settings.json'), saved=await readFile(path);
    const third=await launch('third'); // オンを保存済みでも後発側は復元しない。
    await checkSecondary(third);
    expect(await probe()).toBe(401);
    expect((await readFile(path)).equals(saved)).toBe(true);
    await close(third.app);
    await close(first.app);
    await expect.poll(probe).toBe(0);
    await checkSecondary(second);
    expect(await probe()).toBe(0);
    await close(second.app);
    const restarted=await launch('second');
    await restarted.app.evaluate(invokeMenu,'settings');
    const dialog=restarted.page.getByRole('dialog',{name:'設定',exact:true});
    await expect(dialog.getByRole('switch',{name:'MCP機能を有効化'})).toBeChecked();
    await expect(dialog.getByRole('button',{name:'接続トークンを再発行'})).toBeEnabled();
    expect(await probe()).toBe(401);
    expect((await readFile(path)).equals(saved)).toBe(true);
  } finally { for (const app of running) await close(app); }
}
test('複数起動では先発だけがMCPを管理し、後発は編集を続け再起動時に担当できる',multipleInstances);


test('MCPの建物範囲は別図面と区別し、再編集・取消後の結果を破棄して保存時も建具を検証する',
  /** 別階の照会と編集画面、保存処理で算出の共有と破棄を確認する。@param なし @returns 完了 */
  async () => {
    const port = await availablePort(), token = randomBytes(32).toString('hex');
    const env: Record<string,string> = {STORYMAP_SETTINGS_DIR:test.info().outputPath('settings'), STORYMAP_MCP_TOKEN:token, STORYMAP_MCP_PORT:String(port)};
    for (const [key,value] of Object.entries(process.env)) if (!(key in env) && key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
    const headers: Record<string,string> = {Authorization:'Bearer '+token,'Content-Type':'application/json'};
    let id = 0;
    /** 同じセッションから要求と通知を送る。@param message JSON-RPC本文 @returns HTTP応答 */
    function send(message:object) {
      return fetch('http://127.0.0.1:'+port+'/mcp',{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',...message}),signal:AbortSignal.timeout(6000)});
    }
    /** 読み取りツールを実行する。@param name ツール名 @param args 引数 @returns ツールの応答 */
    async function call(name:string,args:object = {}) {
      return (await (await send({id:++id,method:'tools/call',params:{name,arguments:args}})).json()).result;
    }
    const doc = structureDocument(), facility = doc.facilities[0], root = facility.floorplan!;
    const other = addFacility(doc,12,12);
    other.floorplan = createFloorplan(doc,other,false);
    const outside = fixtureReviewDocument().facilities[0].floorplan!;
    root.walls.push(outside.walls.at(-1)!);
    root.fixtures.push(outside.fixtures.at(-1)!);
    const anchor = {x:10,y:10}, mainId = crypto.randomUUID();
    root.buildings = [{id:mainId,name:'本館',subtitle:'',label:{x:20,y:20},anchor,fontSize:16,ceilingHeightCm:280,
      selection:selectStructure(root,1,anchor)!,needsReview:false}];
    const app = await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
    try {
      const page = await app.firstWindow(), body = page.locator('body');
      await expect.poll(/** 待受開始を待つ。@param なし @returns セッションを取得したか */ async () => {
        try {
          const response = await send({id:++id,method:'initialize',params:{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'range test',version:'1'}}});
          headers['Mcp-Session-Id'] = response.headers.get('Mcp-Session-Id')!;
          return !!headers['Mcp-Session-Id'];
        } catch { return false; }
      }).toBe(true);
      await page.locator('#file').setInputFiles({name:'range.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});
      await expect(page.locator('#status')).toContainText('読み込みました');
      await enterRegionFromWorld(page);
      await selectFacility(page,facility,doc.division);
      await enterFloorplan(page);
      await page.evaluate(/** 最初の2回だけ実Workerへの送信を保留する。@param なし @returns なし */ () => {
        const post = Worker.prototype.postMessage, terminate = Worker.prototype.terminate;
        const counts = document.body.dataset, held = new WeakSet<Worker>();
        counts.checks = counts.ended = '0';
        Worker.prototype.postMessage = /** 算出要求を数える。@param value 要求 @param options 転送指定 @returns なし */
          function(value,options) {
            if (value && typeof value === 'object' && 'origins' in value) {
              counts.checks = String(Number(counts.checks)+1);
              if (Number(counts.checks) <= 2) {
                held.add(this);
                const snapshot = structuredClone(value);
                document.addEventListener('release-range', /** 再編集前の要求を送る。@param なし @returns なし */ () => {
                  if (held.delete(this)) Reflect.apply(post,this,[snapshot,options]);
                },{once:true});
                return;
              }
            }
            Reflect.apply(post,this,[value,options]);
          };
        Worker.prototype.terminate = /** 保留中の取消を数える。@param なし @returns なし */ function() {
          if (held.delete(this)) counts.ended = String(Number(counts.ended)+1);
          terminate.call(this);
        };
      });
      await page.getByRole('button',{name:'板張り',exact:true}).click();
      await clickCell(page,32.5,10.5);
      const diagram = (await call('get_editor_context')).structuredContent.viewport.diagram;
      const upper = {...diagram,floorNumber:2};
      const separate = await call('get_floorplan_overview',{diagram:{...diagram,facilityId:other.id}});
      expect(separate.structuredContent).toMatchObject({buildings:[],floors:[{number:1}]});
      await expect(body).toHaveAttribute('data-checks','0');
      const stale = call('get_floorplan_overview',{diagram:upper});
      await expect(body).toHaveAttribute('data-checks','1');
      await clickCell(page,36.5,10.5);
      await page.evaluate(/** 遅延応答を再現する。@param なし @returns なし */ () => { document.dispatchEvent(new Event('release-range')); });
      expect(await stale).toMatchObject({isError:true,content:[{text:expect.stringContaining('間取りが変更されました')}]});

      const before = (await call('get_editor_context')).structuredContent;
      const cancelled = call('get_floorplan_overview',{diagram:upper}), requestId = id;
      await expect(body).toHaveAttribute('data-checks','2');
      expect((await send({method:'notifications/cancelled',params:{requestId}})).status).toBe(202);
      expect(await cancelled).toMatchObject({isError:true,content:[{text:expect.stringContaining('[MCP_CANCELLED]')}]});
      await expect(body).toHaveAttribute('data-ended','1');
      const overview = (await call('get_floorplan_overview',{diagram:upper})).structuredContent;
      expect(overview.buildings).toMatchObject([{id:mainId,needsReview:false}]);
      expect((await call('get_floorplan_overview',{diagram})).structuredContent.buildings).toEqual(overview.buildings);
      const room = await call('get_place',{diagram:upper,id:root.upperFloors![0].rooms[0].id});
      expect(room.structuredContent.registeredBuilding).toMatchObject({id:mainId,needsReview:false});
      expect((await call('get_editor_context')).structuredContent).toEqual(before);
      await expect(body).toHaveAttribute('data-checks','3');

      const path = test.info().outputPath('range.smepkg');
      await app.evaluate(approveSave,path);
      const saved = await savedNativeDocument(app,path,'save-as');
      expect(saved.facilities[0].floorplan!.buildings![0].selection.levels[1].floors).toContain('36,10');
      await expect(body).toHaveAttribute('data-checks','3');
      const bytes = await readFile(path);
      // 本館の範囲を広げ、離れた窓にも床を敷いて保存時の高さ検証を必要にする。
      await clickCell(page,32.5,20.5);
      await clickCell(page,44.5,16.5);
      const invalid = await call('get_floorplan_overview',{diagram});
      expect(invalid.structuredContent.buildings[0].id).toBe(mainId);
      await expect(body).toHaveAttribute('data-checks','4');
      await expect(page.getByRole('dialog')).toBeHidden();
      await waitForNativeMenu(app,'save');
      await app.evaluate(invokeMenu,'save');
      await expect(page.getByRole('dialog')).toContainText('1階に1件');
      await expect(body).toHaveAttribute('data-checks','4');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
      expect(await readFile(path)).toEqual(bytes);
    } finally { await app.evaluate(quitApp); await app.close(); }
  });
