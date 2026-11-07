import { roadTunnelDots } from '../src/features/tunnel/road-guide.ts';
import { tunnelPortal, hitTunnelPortal } from '../src/features/tunnel/portal.ts';
import { test } from 'node:test';
import { ok, equal, deepStrictEqual, throws } from 'node:assert/strict';
import { createDocument } from '../src/features/map/document.ts';
import { point } from '../src/utils/grid.ts';
import { roadTunnel, trackTunnel, pathLength, projectPath } from '../src/features/tunnel/geometry.ts';
import { tunnelGaps } from '../src/features/tunnel/render.ts';
import { TunnelEditor } from '../src/features/tunnel/editor.ts';
import { reconcileTunnels } from '../src/features/tunnel/editing.ts';
import { projectJSON } from '../src/features/persistence/serialization.ts';
import { History } from '../src/features/history/history.ts';

/** 幅3セルの道路を持つ地域を作る。@param なし @returns 地域 */
function roadFixture() { const doc = createDocument(16,16); for (let x=4;x<=40;x++) for(let y=8;y<=10;y++)doc.paint[`${x},${y}`]='road'; return doc; }

test('道路の両端幅と中央経路、試用中の保存禁止と削除Undo', /** 道路の隧道を検証する。@param なし @returns なし */ () => {
  const doc=roadFixture(), tunnel=roadTunnel(doc,{x:8.5,y:9.5},{x:32.5,y:9.5});ok(tunnel);ok(tunnel.widths.every(/** 幅が元の道路と一致するか確認する。@param width 幅 @returns 一致するか */width=>width>2.7&&width<3.2));
  equal(tunnel.cells.includes('20,9'),true);equal(tunnel.cells.includes('4,9'),false);equal(tunnel.cells.includes('36,9'),false);
  const before=structuredClone(doc);doc.tunnels=[tunnel];const history=new History();history.record(before,doc);throws(/** 保存を試みる。@param なし @returns JSON */()=>projectJSON(doc),/隧道を保存できません/);equal(history.undo(doc).tunnels,undefined);equal(history.redo(before).tunnels?.length,1);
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
  const {roadTunnelDots}=await import('../src/features/tunnel/road-guide.ts');const doc=roadFixture(),tunnel=roadTunnel(doc,{x:8.5,y:9.5},{x:32.5,y:9.5})!;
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

