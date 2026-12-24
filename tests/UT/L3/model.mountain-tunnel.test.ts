/**
 * @file 山の境界や線路の端からトンネルの経路を組み立てられる条件を確認する。
 * @see [地域のトンネル編集](../../../docs/specs/L5/editor.tunnel.md)
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createDocument } from '../../../src/features/map/document.ts';
import { mountainPortalCandidate, MountainTunnelDraft } from '../../../src/features/tunnel/mountain-draft.ts';
import { paintEnvironment } from '../../../src/features/brush/environment.ts';
import { tunnelPathTouchesItself } from '../../../src/features/tunnel/path-geometry.ts';
import { createEndpointTunnel } from '../../../src/features/tunnel/endpoints.ts';
import { point } from '../../../src/utils/grid.ts';

test('山際は水域を除き辺の中央、線路は終端の正面の山セルを選ぶ', /** 山の外縁と進入角の候補を照合する。@param なし @returns なし */ () => {
  const doc = createDocument(32,32);
  for (let x=12; x<=40; x++) for (let y=12; y<=36; y++) doc.paint[`${x},${y}`]='mountain';
  doc.paint['41,20']='road'; doc.paint['41,21']='road';
  assert.deepEqual(mountainPortalCandidate(doc,{x:41,y:21}),{x:41,y:21});
  doc.paint['20,11']='water';
  assert.deepEqual(mountainPortalCandidate(doc,{x:12.1,y:24.5}),{x:12,y:24.5});
  assert.equal(mountainPortalCandidate(doc,{x:20.5,y:12}),undefined);
  for (const [sx,sy,ex,ey,tx,ty] of [[1,22,11,19,12,19],[1,23,12,19,13,19],[33,44,24,35,23,34]]) {
    doc.trackLines=[{id:'rail',start:point(sx,sy,4),end:point(ex,ey,4)}];
    const at={x:tx+.5,y:ty+.5};
    assert.deepEqual(mountainPortalCandidate(doc,at),at);
  }
  doc.trackLines=[{id:'rail',start:point(2,20,4),end:point(22,20,4)}];
  assert.equal(mountainPortalCandidate(doc,{x:12,y:20.5}),undefined);
  const track=structuredClone(doc.trackLines);
  paintEnvironment(doc,'17,20','road'); assert.equal(doc.paint['17,20'],'road');
  paintEnvironment(doc,'17,20','mountain'); assert.deepEqual(doc.trackLines,track);
});

test('坑口指定から制御点の挿入・移動・右クリック削除・取消まで下書きに保持する', /** 経路下書きと作品の分離を確認する。@param なし @returns なし */ () => {
  const doc=createDocument(), draft=new MountainTunnelDraft();
  for (let x=10; x<30; x++) for (let y=10; y<20; y++) doc.paint[`${x},${y}`]='mountain';
  draft.down(doc,{x:2,y:2},10); assert.equal(draft.points.length,0);
  draft.down(doc,{x:10,y:15.5},10); draft.down(doc,{x:30,y:15.5},10);
  draft.down(doc,{x:20,y:15.5},10); draft.move(doc,{x:17.5,y:12.5});
  assert.deepEqual(draft.points,[{x:10,y:15.5},{x:17.5,y:12.5},{x:30,y:15.5}]);
  assert.equal(draft.finishDrag(),undefined);
  assert.equal(draft.remove({x:17.5,y:12.5},.6),undefined);
  assert.equal(draft.points.length,2);
  assert.equal(draft.clear(),true); assert.equal(draft.clear(),false); assert.equal(doc.tunnels,undefined);
});

test('同じトンネル内の交差・接触・折り返しを拒否し、通常の折れ線と近接は許可する', /** 線分の接触境界を確かめる。@param なし @returns なし */ () => {
  /** 座標列を判定する。@param coords 頂点の座標列 @returns 自己接触があるか */
  function touches(...coords: [number,number][]): boolean {
    return tunnelPathTouchesItself(coords.map(/** セル座標にする。@param pair 座標の組 @returns 頂点 */ ([x,y]) => ({x,y})));
  }
  assert.equal(touches([0,0],[4,4],[0,4],[4,0]),true);
  assert.equal(touches([0,0],[4,0],[4,2],[2,0]),true);
  assert.equal(touches([0,0],[4,0],[4,2],[0,0]),true);
  assert.equal(touches([0,0],[4,0],[3,0]),true);
  assert.equal(touches([0,0],[4,0],[4,0]),true);
  assert.equal(touches([0,0],[2,0],[4,0],[4,2],[1,.001]),false);
});

test('交差を生む制御点の追加・移動・削除は下書きを操作前の形に保つ', /** 無効な編集を取り消して編集を継続できることを確かめる。@param なし @returns なし */ () => {
  const doc = createDocument(), draft = new MountainTunnelDraft();
  const start = {x:23.5,y:26.5}, bend = {x:34,y:22.5}, end = {x:44,y:26.5};
  const original = [start,bend,end], mid = {x:39,y:24.5}, cross = {x:24,y:20};
  draft.points = [...original];
  draft.down(doc,mid,12); draft.move(doc,cross);
  assert.match(draft.finishDrag() ?? '',/交差/);
  assert.deepEqual(draft.points,original);
  draft.down(doc,mid,12); assert.equal(draft.finishDrag(),undefined);
  draft.down(doc,mid,12); draft.move(doc,cross);
  assert.match(draft.finishDrag() ?? '',/交差/);
  assert.deepEqual(draft.points,[start,bend,mid,end]);
  draft.down(doc,mid,12); draft.move(doc,cross); draft.move(doc,{x:38,y:23});
  assert.equal(draft.finishDrag(),undefined);
  assert.deepEqual(draft.points,[start,bend,{x:38,y:23},end]);

  const detour = [{x:10,y:15},{x:16,y:15},{x:16,y:10},{x:8,y:10},{x:8,y:20}];
  draft.points = [...detour];
  assert.equal(tunnelPathTouchesItself(detour),false);
  assert.match(draft.remove(detour[3],.5) ?? '',/削除できません/);
  assert.deepEqual(draft.points,detour);
});

test('入口と出口は弧をつかんで候補へ移せる。水際・自己接触では形を復元する', /** 坑口のヒット範囲、吸着、操作単位の取消を確認する。@param なし @returns なし */ () => {
  const doc = createDocument(), draft = new MountainTunnelDraft();
  for (let x=10; x<30; x++) for (let y=10; y<25; y++) doc.paint[`${x},${y}`]='mountain';
  const start = {x:10,y:15.5}, bend = {x:20,y:15.5}, end = {x:30,y:15.5};
  draft.points = [start,bend,end];
  // 高倍率で弧の先端を押す。坑口中心の選択余白からは外れている。
  draft.down(doc,{x:10,y:16.5},32);
  assert.equal(draft.dragIndex,0);
  draft.move(doc,{x:10.1,y:21.6});
  const newStart = {x:10,y:20.5};
  assert.deepEqual(draft.hover,newStart);
  assert.equal(draft.finishDrag(),undefined);
  assert.deepEqual(draft.points,[newStart,bend,end]);

  doc.trackLines = [{id:'into-mountain',start:point(2,17,4),end:point(16,17,4)}];
  const railPortal = {x:17.5,y:17.5};
  draft.down(doc,end,32); draft.move(doc,railPortal);
  assert.equal(draft.finishDrag(),undefined);
  assert.deepEqual(draft.points,[newStart,bend,railPortal]);

  doc.paint['30,20']='water';
  draft.down(doc,railPortal,32); draft.move(doc,{x:30,y:20.5});
  assert.match(draft.finishDrag() ?? '',/坑口を置けない/);
  draft.down(doc,railPortal,32); draft.move(doc,newStart);
  assert.match(draft.finishDrag() ?? '',/交差または接触/);
  assert.deepEqual(draft.points,[newStart,bend,railPortal]);
});

test('確定時は山の全区間と他トンネルとの端点接触・交差・重なりを検証する', /** 地形と他経路の拒否、および編集元の除外を確認する。@param なし @returns なし */ () => {
  const doc=createDocument(), draft=new MountainTunnelDraft();
  for (let x=10;x<30;x++) for (let y=10;y<25;y++) doc.paint[`${x},${y}`]='mountain';
  draft.points=[{x:10,y:15.5},{x:20,y:20},{x:30,y:15.5}];
  assert.equal(draft.issue(doc),undefined);
  doc.paint['19,19']='street'; assert.match(draft.issue(doc) ?? '',/山の外/);
  doc.paint['19,19']='mountain';
  const existing=createEndpointTunnel({x:19.5,y:10},{x:19.5,y:25},12);
  existing.controls=[]; existing.portalSize='中'; doc.tunnels=[existing];
  assert.match(draft.issue(doc) ?? '',/別のトンネル/);
  draft.points=[{x:19.5,y:10},{x:30,y:11.5}];
  assert.match(draft.issue(doc) ?? '',/別のトンネル/);
  draft.points=[existing.start,existing.end];
  assert.match(draft.issue(doc) ?? '',/別のトンネル/);
  draft.editingId=existing.id; assert.equal(draft.issue(doc),undefined);
});

test('山の外縁を削ると坑口が追従し、分断・水域化・施設による閉塞では既設経路を保つ', /** 編集後の一括判定と制御点の保持を検証する。@param なし @returns なし */ async ()=>{
  const {reconcileMountainTunnels}=await import('../../../src/features/tunnel/terrain-edit.ts');
  const {initialFacility}=await import('../../../src/features/map/document.ts');
  const {setTunnelPath}=await import('../../../src/features/tunnel/endpoints.ts');
  const before=createDocument();
  for(let x=10;x<30;x++) for(let y=10;y<25;y++) before.paint[`${x},${y}`]='mountain';
  const path=[{x:10,y:15.5},{x:20.5,y:15.5},{x:30,y:15.5}];
  const tunnel=createEndpointTunnel(path[0],path[2],12);
  setTunnelPath(tunnel,path); tunnel.portalSize='大';before.tunnels=[tunnel];
  const trimmed=structuredClone(before);
  for(let y=10;y<25;y++) {delete trimmed.paint[`10,${y}`];delete trimmed.paint[`29,${y}`];}
  assert.equal(reconcileMountainTunnels(before,trimmed),undefined);
  assert.deepEqual([trimmed.tunnels![0].start.x,trimmed.tunnels![0].end.x],[11,29]);
  assert.deepEqual(trimmed.tunnels![0].controls,tunnel.controls);
  assert.equal(trimmed.tunnels![0].portalSize,'大');
  for(const at of ['9,15','10,15','20,15','22,15'] as const) {
    const invalid=structuredClone(before);invalid.paint[at]=at==='22,15'?'road':'water';
    assert.ok(reconcileMountainTunnels(before,invalid));
    assert.deepEqual(invalid.tunnels,before.tunnels);
  }
  for(const at of ['9,15','10,15','20,15'] as const) {
    const blocked=structuredClone(before);
    blocked.facilities.push(initialFacility(4,0,0,'facility','map',[at]));
    assert.match(reconcileMountainTunnels(before,blocked)??'',/施設/);
    assert.deepEqual(blocked.tunnels,before.tunnels);
  }
});

test('坑口の最寄りの追従先が別のトンネルに触れるときは次の境界候補を使う', /** 山を削る一操作で他の折れ線に交差しないことを検証する。@param なし @returns なし */ async ()=>{
  const {reconcileMountainTunnels}=await import('../../../src/features/tunnel/terrain-edit.ts');
  const {setTunnelPath}=await import('../../../src/features/tunnel/endpoints.ts');
  const before=createDocument();
  for(let x=10;x<30;x++) for(let y=10;y<25;y++) before.paint[`${x},${y}`]='mountain';
  const paths=[[{x:10,y:14.5},{x:30,y:16.5}],[{x:14.5,y:10},{x:14.2,y:14.8},{x:19.5,y:10}]];
  before.tunnels=paths.map(/** 検証用の経路を確定する。@param path 頂点列 @returns トンネル */ path=>{
    const tunnel=createEndpointTunnel(path[0],path.at(-1)!,12);setTunnelPath(tunnel,path);return tunnel;
  });
  const edited=structuredClone(before);
  for(let x=10;x<14;x++) for(let y=10;y<25;y++) delete edited.paint[`${x},${y}`];
  assert.equal(reconcileMountainTunnels(before,edited),undefined);
  assert.deepEqual([edited.tunnels![0].start.x,edited.tunnels![0].start.y],[14,15.5]);
});
