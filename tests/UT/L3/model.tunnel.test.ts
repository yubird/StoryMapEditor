import { roadTunnelDots } from '../../../src/features/tunnel/road-guide.ts';
import { tunnelPortal, hitTunnelPortal } from '../../../src/features/tunnel/portal.ts';
import { test } from 'node:test';
import { ok, equal, deepStrictEqual, throws } from 'node:assert/strict';
import { createDocument } from '../../../src/features/map/document.ts';
import { point } from '../../../src/utils/grid.ts';
import { roadTunnel, trackTunnel, pathLength, projectPath } from '../../../src/features/tunnel/geometry.ts';
import { tunnelGaps } from '../../../src/features/tunnel/render.ts';
import { TunnelEditor } from '../../../src/features/tunnel/editor.ts';
import { reconcileTunnels } from '../../../src/features/tunnel/editing.ts';
import { projectJSON } from '../../../src/features/persistence/serialization.ts';
import { History } from '../../../src/features/history/history.ts';

/** 幅3セルの道路を持つ地域を作る。@param なし @returns 地域 */
function roadFixture() { const doc = createDocument(16,16); for (let x=4;x<=40;x++) for(let y=8;y<=10;y++)doc.paint[`${x},${y}`]='road'; return doc; }

test('道路の両端幅と中央経路、保存と削除Undo', /** 道路の隧道を検証する。@param なし @returns なし */ () => {
  const doc=roadFixture(), tunnel=roadTunnel(doc,{x:8.5,y:9.5},{x:32.5,y:9.5});ok(tunnel);ok(tunnel.widths.every(/** 幅が元の道路と一致するか確認する。@param width 幅 @returns 一致するか */width=>width>2.7&&width<3.2));
  equal(tunnel.cells.includes('20,9'),true);equal(tunnel.cells.includes('4,9'),false);equal(tunnel.cells.includes('36,9'),false);
  const before=structuredClone(doc);doc.tunnels=[tunnel];const history=new History();history.record(before,doc);deepStrictEqual(JSON.parse(projectJSON(doc)).tunnels, [tunnel]);equal(history.undo(doc).tunnels,undefined);equal(history.redo(before).tunnels?.length,1);
});
test('道路を消すと隧道が外れ、内部への道の追加は拒否する', /** 自動削除と分岐保護を確認する。@param なし @returns なし */()=>{
  const before=roadFixture();before.tunnels=[roadTunnel(before,{x:8.5,y:9.5},{x:32.5,y:9.5})!];const erased=structuredClone(before);delete erased.paint['20,9'];equal(reconcileTunnels(before,erased),undefined);equal(erased.tunnels,undefined);
  const branch=structuredClone(before);branch.paint['20,7']='road';ok(reconcileTunnels(before,branch)?.includes('先に隧道を削除'));
});
test('軌道は接続した線分だけをたどり、交差だけの線へ移らない', /** 接続と交差を区別する。@param なし @returns なし */()=>{
  const doc=createDocument(16,16);doc.trackLines=[{id:'a',start:point(4,4,4),end:point(24,4,4)},{id:'b',start:point(24,4,4),end:point(32,12,4)},{id:'cross',start:point(12,0,4),end:point(12,20,4)}];
  const tunnel=trackTunnel(doc,{id:'a',point:{x:8.5,y:4.5}},{id:'b',point:{x:30.5,y:10.5}});ok(tunnel);equal(tunnel.tracks.length,2);equal(trackTunnel(doc,{id:'a',point:{x:8.5,y:4.5}},{id:'cross',point:{x:12.5,y:10.5}}),null);
  doc.tunnels=[tunnel];const branch=structuredClone(doc);branch.trackLines!.push({id:'branch',start:point(16,4,4),end:point(16,12,4),startConnection:{trackId:'a'}});ok(reconcileTunnels(doc,branch)?.includes('先に隧道を削除'));
});
test('破線は斜めでも実寸2m、間取りでは0.5mの長さで区切る', /** 経路上の距離を確認する。@param なし @returns なし */()=>{
  const doc=createDocument(16,16);doc.trackLines=[{id:'a',start:point(0,0,4),end:point(10,10,4)}];const tunnel=trackTunnel(doc,{id:'a',point:{x:.5,y:.5}},{id:'a',point:{x:10.5,y:10.5}})!;ok(tunnel);
  const gaps=tunnelGaps(tunnel,doc,.125);ok(gaps.length>5);const length=pathLength([gaps[0][0],gaps[0][1]]);ok(Math.abs(length-1)<1e-8);
  const floorGaps=tunnelGaps(tunnel,{cellMeters:1,division:4},.125);ok(Math.abs(pathLength([floorGaps[0][0],floorGaps[0][1]])-2)<1e-8);
});
test('道路の坑口はペア指定後にガイドの検証を経て確定する', /** 未確定とガイドの検証を確認する。@param なし @returns なし */()=>{
  const doc=roadFixture(), editor=new TunnelEditor();deepStrictEqual(editor.down(doc,{x:8.5,y:9.5},.4),{});equal(editor.pending(),true);equal(doc.tunnels,undefined);editor.move(doc,{x:32.5,y:9.5},.4);ok(editor.preview);equal(editor.down(doc,{x:32.5,y:9.5},.4).candidate,undefined);equal(editor.confirming(),true);equal(editor.valid(doc),true);
  const handle=roadTunnelDots(editor.preview!,doc)[1].point;ok(editor.beginGuideDrag(doc,handle,.4));editor.move(doc,{x:handle.x,y:handle.y+8},.4);editor.endGuideDrag();equal(editor.valid(doc),false);ok(editor.confirm(doc).issue?.includes('赤い点'));
  ok(editor.beginGuideDrag(doc,{x:handle.x,y:handle.y+8},.4));editor.move(doc,handle,.4);editor.endGuideDrag();equal(editor.valid(doc),true);ok(editor.confirm(doc).candidate);equal(editor.confirming(),false);
});
test('確定済みのガイドを調整中にキャンセルして元の経路を保つ', /** 調整の途中状態が文書を書き換えないことを確認する。@param なし @returns なし */()=>{
  const doc=roadFixture(),tunnel=roadTunnel(doc,{x:8.5,y:9.5},{x:32.5,y:9.5})!;doc.tunnels=[tunnel];const original=structuredClone(tunnel.path),editor=new TunnelEditor();editor.selected=tunnel.id;
  const handle=roadTunnelDots(tunnel,doc)[1].point;ok(editor.beginGuideDrag(doc,handle,.4));editor.move(doc,{x:handle.x,y:handle.y+4},.4);editor.endGuideDrag();equal(editor.confirming(),true);deepStrictEqual(doc.tunnels[0].path,original);editor.cancel();deepStrictEqual(doc.tunnels[0].path,original);equal(editor.confirming(),false);
});
test('表示中のどの点もドラッグでき、移動中も等間隔を保つ', /** 各表示点の操作と点間距離を確認する。@param なし @returns なし */()=>{
  const doc=roadFixture(),tunnel=roadTunnel(doc,{x:8.5,y:9.5},{x:32.5,y:9.5})!;doc.tunnels=[tunnel];
  const initial=roadTunnelDots(tunnel,doc);
  for(const dot of initial){const editor=new TunnelEditor();editor.selected=tunnel.id;ok(editor.beginGuideDrag(doc,dot.point,.1));const target={x:dot.point.x,y:dot.point.y+1};editor.move(doc,target,.1);editor.endGuideDrag();const moved=roadTunnelDots(editor.preview!,doc);ok(moved.some(/** ドラッグした点がポインタに追従するかを調べる。@param value 表示点 @returns 対象か */value=>Math.hypot(value.point.x-target.x,value.point.y-target.y)<1e-6));
    const path=editor.preview!.path;let last=-Infinity;for(const value of moved){const projection=projectPath(path,value.point);if(last!==-Infinity)ok(Math.abs(projection.along-last-4)<1e-6);last=projection.along;}editor.cancel();}
});
test('曲がり角の表示点もつかんで移動できる', /** 線分の接続点上にある表示点を操作する。@param なし @returns なし */()=>{
  const doc=roadFixture(),tunnel=roadTunnel(doc,{x:8.5,y:9.5},{x:32.5,y:9.5})!;tunnel.path=[{x:8.5,y:8.5},{x:12.5,y:8.5},{x:12.5,y:12.5},{x:16.5,y:12.5}];tunnel.dotPhase=0;doc.tunnels=[tunnel];
  const dots=roadTunnelDots(tunnel,doc);equal(dots.length,2);
  for(const dot of dots){const editor=new TunnelEditor();editor.selected=tunnel.id;ok(editor.beginGuideDrag(doc,dot.point,.1));const target={x:dot.point.x+.75,y:dot.point.y+.5};editor.move(doc,target,.1);editor.endGuideDrag();ok(roadTunnelDots(editor.preview!,doc).some(/** 操作した表示点の追従を調べる。@param value 表示点 @returns ポインタ上か */value=>Math.hypot(value.point.x-target.x,value.point.y-target.y)<1e-6));}
});
test('交差部の急な曲がりを表示点の間から局所的に直せる', /** ガイド上の任意位置をつかみ、周辺の曲がりだけを矯正する。@param なし @returns なし */()=>{
  const doc=roadFixture(),tunnel=roadTunnel(doc,{x:8.5,y:9.5},{x:32.5,y:9.5})!;tunnel.path=[];
  for(let y=0;y<=40;y++){const offset=Math.abs(y-20)<6 ? 1+Math.cos(Math.PI*(y-20)/6) : 0;tunnel.path.push({x:10+offset,y});}
  doc.tunnels=[tunnel];const corner={x:12,y:20};ok(roadTunnelDots(tunnel,doc).every(/** ●の間であることを確認する。@param dot 表示点 @returns 操作位置と離れているか */dot=>Math.hypot(dot.point.x-corner.x,dot.point.y-corner.y)>.02));
  const editor=new TunnelEditor();editor.selected=tunnel.id;ok(editor.beginGuideDrag(doc,corner,.02));editor.move(doc,{x:10,y:20},.02);editor.endGuideDrag();const path=editor.preview!.path;
  ok(Math.abs(path[20].x-10)<1e-7);ok(path.slice(14,27).every(/** 交差部がほぼ直線に近づくか調べる。@param p 座標 @returns 中央線に近いか */p=>Math.abs(p.x-10)<.4));deepStrictEqual(path[0],tunnel.path[0]);deepStrictEqual(path.at(-1),tunnel.path.at(-1));
});
test('道路の点は地域8m・間取り2mの間隔で道の上を判定する', /** スケールと道から外れた点を確認する。@param なし @returns なし */ async()=>{
  const {roadTunnelDots}=await import('../../../src/features/tunnel/road-guide.ts');const doc=roadFixture(),tunnel=roadTunnel(doc,{x:8.5,y:9.5},{x:32.5,y:9.5})!;
  tunnel.path=[{x:8.5,y:9.5},{x:32.5,y:9.5}];const region=roadTunnelDots(tunnel,doc),floor=roadTunnelDots(tunnel,{...doc,cellMeters:1});
  equal(region.length,6);equal(floor.length,3);equal(region[1].point.x-region[0].point.x,4);equal(floor[1].point.x-floor[0].point.x,8);ok(region.every(/** 道の上か調べる。@param dot 配置点 @returns 道の上か */ dot=>dot.onRoad));
  tunnel.path=[{x:8.5,y:20.5},{x:32.5,y:20.5}];ok(roadTunnelDots(tunnel,doc).every(/** 道の外か調べる。@param dot 配置点 @returns 道の外か */ dot=>!dot.onRoad));
});
test('軌道の坑口を見える大きさで描き、弧の端から入口・出口を選択できる', /** 倍率ごとの表示と選択の整合を確認する。@param なし @returns なし */()=>{
  const doc=createDocument(16,16);doc.trackLines=[{id:'line',start:point(4,4,4),end:point(36,4,4)}];const tunnel=trackTunnel(doc,{id:'line',point:{x:8.5,y:4.5}},{id:'line',point:{x:32.5,y:4.5}})!;doc.tunnels=[tunnel];const editor=new TunnelEditor();
  for(const step of [4,8,24])for(const end of [0,1] as const){const portal=tunnelPortal(tunnel,end,step);ok(Math.abs(portal.start.y-portal.end.y)*step>=16-1e-9);ok(portal.lineWidth*step>=4);equal(editor.select(doc,portal.start,2/step,step),true);equal(editor.selected,tunnel.id);equal(hitTunnelPortal(portal,{x:portal.center.x,y:portal.center.y+30/step},2/step),false);}
});
test('幅のある道路の坑口は中心から離れた弧も選択できる', /** 広い道路の描画形状を使う。@param なし @returns なし */()=>{
  const doc=roadFixture(),tunnel=roadTunnel(doc,{x:8.5,y:9.5},{x:32.5,y:9.5})!;tunnel.widths=[20,20];doc.tunnels=[tunnel];const portal=tunnelPortal(tunnel,0,8),at={x:(portal.start.x+2*portal.control.x+portal.end.x)/4,y:(portal.start.y+2*portal.control.y+portal.end.y)/4};equal(new TunnelEditor().select(doc,at,.2,8),true);
});


test('隧道をv5.1で保存・復元し、不正な経路や参照を拒否する', /** 隧道の保存往復と検証を確認する。@param なし @returns 検証完了 */ async () => {
  const { encodePackage, packageMapDocument } = await import('../../../src/features/persistence/package-file.ts');
  const { PackageStore } = await import('../../../src/features/persistence/package-store.ts');
  const { parseMapModel } = await import('../../../src/features/persistence/files.ts');
  const doc = roadFixture(), tunnel = roadTunnel(doc,{x:8.5,y:9.5},{x:32.5,y:9.5})!; tunnel.name='保存した隧道'; tunnel.label={x:15.25,y:5.75}; doc.tunnels=[tunnel];
  const store=await PackageStore.open(await encodePackage(doc,new Map()));deepStrictEqual((store.manifest as {fileInfo:{format:unknown}}).fileInfo.format,{formatVersion:5,subsetVersion:1});deepStrictEqual(packageMapDocument(store).tunnels,[tunnel]);
  const invalid=structuredClone(doc);invalid.tunnels![0].cells=['0,0'];throws(/** 道のないセルを拒否する。@param なし @returns 読み込み結果 */()=>parseMapModel(JSON.stringify(invalid)),/隧道/);
  invalid.tunnels![0]=structuredClone(tunnel);invalid.tunnels![0].path=[];throws(/** 空の経路を拒否する。@param なし @returns 読み込み結果 */()=>parseMapModel(JSON.stringify(invalid)),/隧道/);
});

test('軌道の隧道は保存しても参照を保持する', /** 軌道のプロパティ順序が変わっても復元できることを確認する。@param なし @returns 検証完了 */ async () => {
  const { encodePackage, packageMapDocument }=await import('../../../src/features/persistence/package-file.ts');const { PackageStore }=await import('../../../src/features/persistence/package-store.ts');
  const doc=createDocument(16,16), start=point(4,4,4), end=point(36,4,4);doc.trackLines=[{start,end,id:'line'}];const tunnel=trackTunnel(doc,{id:'line',point:{x:8.5,y:4.5}},{id:'line',point:{x:32.5,y:4.5}})!;doc.tunnels=[tunnel];
  const store=await PackageStore.open(await encodePackage(doc,new Map()));deepStrictEqual(packageMapDocument(store).tunnels,[tunnel]);
});

test('隧道のある間取りを複製すると軌道参照も複製先に対応する', /** 間取りの独立したIDと保存検証を確認する。@param なし @returns 検証完了 */ async () => {
  const { addFacility }=await import('../../../src/features/map/document.ts');const { createFloorplan }=await import('../../../src/features/floorplan/document.ts');const { duplicatePlaced }=await import('../../../src/features/placed-assets/duplicate.ts');const { parseFloorplan }=await import('../../../src/features/floorplan/persistence.ts');
  const doc=createDocument(16,16),facility=addFacility(doc,1,1),plan=createFloorplan(doc,facility,false);facility.floorplan=plan;plan.trackLines=[{id:'line',start:point(4,4,4),end:point(36,4,4)}];plan.tunnels=[trackTunnel(plan,{id:'line',point:{x:8.5,y:4.5}},{id:'line',point:{x:32.5,y:4.5}})!];
  const copied=duplicatePlaced(facility,4,4,{x:30,y:30}).floorplan!;ok(copied.tunnels![0].id!==plan.tunnels[0].id);equal(copied.tunnels![0].tracks[0].id,copied.trackLines![0].id);deepStrictEqual(parseFloorplan(copied).tunnels,copied.tunnels);
});

test('地域の行列編集は隧道の形・名前・軌道参照を平行移動する', /** 地域の四辺追加、空白削除、切り詰めと保存を検証する。@param なし @returns 検証完了 */ async () => {
  const {addEdge,deleteLine}=await import('../../../src/features/map/document.ts');const {deleteMapLines}=await import('../../../src/features/map/line-edit.ts');const {parseMapModel}=await import('../../../src/features/persistence/files.ts');
  const doc=roadFixture();doc.cols=24;doc.rows=24;const road=roadTunnel(doc,{x:8.5,y:9.5},{x:32.5,y:9.5})!;road.label={x:2,y:5};doc.trackLines=[{id:'line',start:point(4,20,4),end:point(40,20,4)}];const track=trackTunnel(doc,{id:'line',point:{x:8.5,y:20.5}},{id:'line',point:{x:32.5,y:20.5}})!;doc.tunnels=[road,track];const original=structuredClone(doc.tunnels);
  addEdge(doc,'left',2);addEdge(doc,'top',1);addEdge(doc,'right',1);addEdge(doc,'bottom',1);
  for(let i=0;i<2;i++){deepStrictEqual(doc.tunnels[i].path,original[i].path.map(/** 経路を平行移動する。@param p 元の点 @returns 移動後 */p=>({x:p.x+8,y:p.y+4})));}deepStrictEqual(doc.tunnels[0].label,{x:10,y:9});deepStrictEqual(parseMapModel(JSON.stringify(doc)).tunnels,doc.tunnels);
  deleteLine(doc,'x',0);deleteMapLines(doc,'y',0,0);for(let i=0;i<2;i++)deepStrictEqual(doc.tunnels![i].path,original[i].path.map(/** 経路の差分を確認する。@param p 元の点 @returns 移動後 */p=>({x:p.x+4,y:p.y})));deepStrictEqual(parseMapModel(JSON.stringify(doc)).tunnels,doc.tunnels);
  const before=structuredClone(doc);throws(/** 隧道を横切る中間列を拒否する。@param なし @returns なし */()=>deleteMapLines(doc,'x',4,4),/削除できません/);deepStrictEqual(doc,before);
  deleteMapLines(doc,'y',0,2,true);equal(doc.tunnels?.length,1);equal(doc.tunnels![0].kind,'track');deepStrictEqual(parseMapModel(JSON.stringify(doc)).tunnels,doc.tunnels);
});

test('間取りの行列編集は隧道の形と軌道参照を保持する', /** 間取りの追加・削除・保存と占有拒否を検証する。@param なし @returns 完了 */ async () => {
  const {addFacility}=await import('../../../src/features/map/document.ts');const {createFloorplan,addPlanEdge,deletePlanLines}=await import('../../../src/features/floorplan/document.ts');const {parseFloorplan}=await import('../../../src/features/floorplan/persistence.ts');
  const doc=createDocument(24,24),facility=addFacility(doc,1,1),plan=createFloorplan(doc,facility,false);plan.cols=24;plan.rows=24;for(let x=8;x<=40;x++)for(let y=8;y<=10;y++)plan.paint[`${x},${y}`]='road';const road=roadTunnel(plan,{x:8.5,y:9.5},{x:32.5,y:9.5})!;road.label={x:2,y:5};plan.trackLines=[{id:'line',start:point(4,20,4),end:point(40,20,4)}];const rail=trackTunnel(plan,{id:'line',point:{x:8.5,y:20.5}},{id:'line',point:{x:32.5,y:20.5}})!;plan.tunnels=[road,rail];const original=structuredClone(plan.tunnels);
  addPlanEdge(plan,'left',2);addPlanEdge(plan,'top',1);deepStrictEqual(plan.tunnels[0].label,{x:10,y:9});deepStrictEqual(parseFloorplan(plan).tunnels,plan.tunnels);deletePlanLines(plan,'x',0,1);deletePlanLines(plan,'y',0,0);deepStrictEqual(plan.tunnels,original);deepStrictEqual(parseFloorplan(plan).tunnels,original);
  const before=structuredClone(plan);throws(/** 隧道を横切る列を拒否する。@param なし @returns なし */()=>deletePlanLines(plan,'x',4,4),/削除できません/);deepStrictEqual(plan,before);
});
