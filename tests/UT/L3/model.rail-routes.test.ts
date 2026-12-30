/**
 * @file 地域の線路をたどる経路と、軌道ルートの編集・確定条件を検証する。
 * @see [地域・間取りの線路編集](../../../docs/specs/L5/editor.track-lines.md)
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { encodePackage, packageMapDocument } from '../../../src/features/persistence/package-file.ts';
import { PackageStore } from '../../../src/features/persistence/package-store.ts';
import { RailNetwork, railMeters } from '../../../src/features/routing/rail-path.ts';
import { RailDraft, railConflicts, type RailRoute } from '../../../src/features/routing/rail-draft.ts';
import { buildTrackGraph } from '../../../src/features/track/graph.ts';
import { reviseRailRoutes } from '../../../src/features/routing/rail-revision.ts';
import { regionReconnection, repairTrackEnds } from '../../../src/features/track/reconnect.ts';
import { TrackEditor } from '../../../src/features/track/editor.ts';
import { validateTrackLines } from '../../../src/features/track/persistence.ts';
import type { TrackSegment } from '../../../src/features/track/model.ts';
import type { MapDocument } from '../../../src/models/map.ts';
import { point } from '../../../src/utils/grid.ts';

/** 線路を作る。@param id 線路ID @param x 始点列 @param y 始点行 @param u 終点列 @param v 終点行 @param a 出発駅 @param b 到着駅 @param n 分割数 @returns 線路 */
function line(id: string, x: number, y: number, u: number, v: number, a?: string, b?: string, n = 1): TrackSegment {
  const track: TrackSegment = { id, start: point(x, y, n), end: point(u, v, n) };
  if (a) track.startConnection = { stationId: a };
  if (b) track.endConnection = { stationId: b };
  return track;
}
/** 直列の駅と孤立した駅を作る。@param なし @returns 地域 */
function straight(): MapDocument {
  const doc = createDocument(48, 16, 4);
  for (const [i, id] of [...'ABCDEFG'].entries()) addFacility(doc, 2 + 6 * i, 4, 'station').id = id;
  addFacility(doc, 4, 10, 'station').id = 'Z';
  for (const [i, id] of [...'ABCDEF'].entries()) {
    const next = 'BCDEFG'[i];
    doc.trackLines!.push(line(id + next, 12 + i * 24, 17, 31 + i * 24, 17, id, next, 4));
  }
  validateTrackLines(doc);
  return doc;
}
/** 駅の面と構内、一般施設の接続を調べる。@param なし @returns なし */
function stations(): void {
  const doc = straight(),
    network = new RailNetwork(doc);
  assert.equal(railMeters(doc, network.path('A', 'B')!.legs), 40);
  const route = network.path('A', 'C')!;
  assert.deepEqual(route.stationIds, ['A', 'B', 'C']);
  assert.equal(railMeters(doc, route.legs), 88);
  assert.equal(railMeters(doc, network.path('C', 'A')!.legs), 88);
  assert.equal(network.path('A', 'Z'), undefined);
  assert.equal(network.path('A', 'A'), undefined);
  doc.facilities[1].kind = 'facility';
  doc.trackLines![0].endConnection = { facilityId: 'B' };
  doc.trackLines![1].startConnection = { facilityId: 'B' };
  const closed = new RailNetwork(doc);
  assert.equal(closed.hasStation('B'), false);
  assert.equal(closed.path('A', 'C'), undefined);
  doc.trackLines![0].endConnection = { stationId: 'C' };
  assert.equal(new RailNetwork(doc).path('A', 'C'), undefined);
}
test('駅の外周間と構内を計測し、孤立駅・一般施設・無効な参照を経由しない', stations);

/** 共有端点と明示された分岐だけをつなぐ。@param なし @returns なし */
function branches(): void {
  const doc = createDocument(24, 20, 1);
  addFacility(doc, 2, 8, 'station').id = 'A';
  addFacility(doc, 18, 8, 'station').id = 'B';
  addFacility(doc, 10, 16, 'station').id = 'C';
  addFacility(doc, 10, 2, 'station').id = 'D';
  const branch = line('branch', 10, 8, 10, 15, undefined, 'C');
  const cross = line('cross', 10, 3, 10, 8, 'D');
  doc.trackLines = [line('a', 3, 8, 6, 8, 'A'), line('b', 6, 8, 17, 8, undefined, 'B'), branch, cross];
  validateTrackLines(doc);
  const separate = new RailNetwork(doc);
  assert.ok(separate.path('A', 'B'));
  assert.ok(separate.path('D', 'C'));
  assert.equal(separate.path('A', 'C'), undefined);
  branch.startConnection = { trackId: 'b' };
  validateTrackLines(doc);
  const connected = new RailNetwork(doc);
  const path = connected.path('A', 'C')!;
  assert.deepEqual(path.legs[0][1].to, { trackId: 'branch', end: 'start' });
  assert.deepEqual(connected.path('C', 'A')!.legs[0][1].from, { trackId: 'branch', end: 'start' });
  assert.deepEqual(connected.restoreLeg('A','C',path.legs[0]),path.legs[0]);
  const broken=structuredClone(path.legs[0]);
  broken[1].to.trackId='cross';
  assert.throws(/** 分岐先を未接続の交差に変更する。@param なし @returns 復元結果 */ ()=>connected.restoreLeg('A','C',broken),/分岐/);
  assert.equal(railMeters(doc, path.legs), 120);
  assert.equal(connected.path('A', 'D'), undefined);
  assert.equal(connected.path('C', 'D'), undefined);
  assert.equal(connected.path('A', 'B')!.legs[0].length, 2);
  assert.deepEqual(connected.path('A', 'B')!.legs[0][1].to, { trackId: 'b', end: 'end' });
  cross.endConnection = { trackId: 'b' };
  assert.equal(railMeters(doc, new RailNetwork(doc).path('C', 'D')!.legs), 104);
}
test('共有端点と分岐をたどり、同じ位置にある別の未接続線に移らない', branches);

/** 分割セル上の補正と斜め分岐を検証する。@param なし @returns なし */
function diagonal(): void {
  const doc = createDocument(16, 16, 4);
  addFacility(doc, 1, 1, 'station').id = 'A';
  addFacility(doc, 3, 7, 'station').id = 'B';
  const trunk = line('trunk', 8, 6, 24, 22, 'A', undefined, 4);
  const child = line('child', 14, 13, 14, 27, undefined, 'B', 4);
  child.startConnection = { trackId: trunk.id };
  doc.trackLines = [trunk, child];
  validateTrackLines(doc);
  const path = new RailNetwork(doc).path('A', 'B')!;
  assert.deepEqual(path.legs[0][0].points, [
    { x: 8, y: 6.5 },
    { x: 8.5, y: 6.5 },
    { x: 15, y: 13 },
  ]);
  assert.equal(railMeters(doc, path.legs), 2 * (0.5 + Math.hypot(6.5, 6.5) + Math.hypot(0.5, 14.5) + 0.5));
}
test('4分割の斜め分岐で描画上の投影点と駅面までの補正を使う', diagonal);

/** 同距離の経路選択とより短い経路への切り替えを検証する。@param なし @returns 保存読込の完了 */
async function ties(): Promise<void> {
  const doc = createDocument(24, 20, 4);
  addFacility(doc, 2, 8, 'station').id = 'A';
  addFacility(doc, 18, 8, 'station').id = 'B';
  doc.trackLines = [
    line('in', 12, 33, 20, 33, 'A', undefined, 4),
    line('z', 20, 33, 40, 49, undefined, undefined, 4),
    line('y', 40, 49, 60, 33, undefined, undefined, 4),
    line('a', 20, 33, 40, 17, undefined, undefined, 4),
    line('b', 40, 17, 60, 33, undefined, undefined, 4),
    line('out', 60, 33, 71, 33, undefined, 'B', 4),
  ];
  validateTrackLines(doc);
  const expected = new RailNetwork(doc).path('A', 'B')!;
  assert.equal(expected.legs[0][1].trackId, 'a');
  doc.trackLines.reverse();
  doc.facilities.reverse();
  doc.facilities[0].name = '改名';
  const restored = packageMapDocument(await PackageStore.open(await encodePackage(doc, new Map())));
  for (const region of [doc, restored]) {
    const network = new RailNetwork(region);
    assert.deepEqual(network.path('A', 'B'), expected);
    const back = network.path('B', 'A')!.legs[0];
    for (const [i, section] of expected.legs[0].entries()) {
      assert.deepEqual(back.at(-1 - i), {
        trackId: section.trackId,
        from: section.to,
        to: section.from,
        points: [...section.points].reverse(),
      });
    }
    assert.deepEqual(network.path('A', 'B'), expected);
  }
  doc.trackLines.push(line('shortcut', 20, 33, 60, 33, undefined, undefined, 4));
  assert.deepEqual(new RailNetwork(doc).restoreLeg('A','B',expected.legs[0]),expected.legs[0]);
  const short = new RailNetwork(doc).path('A', 'B')!;
  assert.equal(short.legs[0][1].trackId, 'shortcut');
  assert.equal(railMeters(doc, short.legs), 120);
}
test('同距離なら逆順・配列順・改名・保存往復に左右されず、短い経路があれば優先する', ties);

/** 駅を順番に指定する。@param network 接続網 @param ids クリック順 @returns 下書き */
function draftOf(network: RailNetwork, ids: string): RailDraft {
  const draft = new RailDraft(network);
  for (const id of ids) assert.equal(draft.add(id), undefined);
  draft.route.name = ids;
  draft.route.travelModeId = 'train';
  return draft;
}
/** 駅順と停車、通過の区別を表す。@param route 編集対象 @returns 通過駅だけ小文字の駅列 */
function order(route: RailRoute): string {
  let result = '';
  for (const stop of route.stops) result += stop.pass ? stop.stationId.toLowerCase() : stop.stationId;
  return result;
}
/** 到達不可と新規取消を検証する。@param なし @returns なし */
function refusal(): void {
  const doc = straight(),
    initial = structuredClone(doc),
    draft = draftOf(new RailNetwork(doc), 'AC');
  assert.equal(order(draft.route), 'AbC');
  const before = structuredClone(draft.route);
  draft.move('Z');
  assert.equal(draft.hover, 'Z');
  assert.match(draft.add('Z')!, /つながっていません/);
  draft.move('Z');
  assert.equal(draft.hover, undefined);
  assert.deepEqual(draft.route, before);
  draft.move();
  draft.move('Z');
  assert.equal(draft.hover, 'Z');
  assert.equal(draft.add('E'), undefined);
  assert.equal(order(draft.route), 'AbCdE');
  assert.equal(railMeters(doc, draft.route.legs), 184);
  assert.equal(draft.cancel(), undefined);
  assert.equal(draft.hover, undefined);
  assert.equal(order(draft.route), '');
  assert.deepEqual(draft.route.legs, []);
  assert.equal(draft.add('D'), undefined);
  assert.equal(order(draft.route), 'D');
  assert.deepEqual(doc, initial);
}
test('飛び飛びの駅指定、拒否駅の再点灯防止、直前駅からの再開と新規取消', refusal);

/** 既存経路の端での延伸と取消を検証する。@param なし @returns なし */
function extension(): void {
  const doc = straight(),
    network = new RailNetwork(doc),
    original = draftOf(network, 'CDE').route;
  original.stops[1].minutes = 0;
  original.defaultMinutes = 3;
  const previous = structuredClone(original);
  const draft = new RailDraft(network, original);
  assert.ok(draft.add('A'));
  draft.extendFrom('start');
  assert.equal(draft.add('A'), undefined);
  draft.extendFrom('end');
  assert.equal(draft.add('G'), undefined);
  assert.equal(order(draft.route), 'AbCDEfG');
  assert.deepEqual(draft.route.legs, network.path('A', 'G')!.legs);
  assert.equal(draft.rightClick(3), undefined);
  assert.equal(order(draft.route), 'AbCdEfG');
  assert.equal(draft.rightClick(3), undefined);
  assert.equal(draft.route.stops[3].minutes, 0);
  assert.equal(draft.route.defaultMinutes, 3);
  assert.equal(draft.rightClick(0), undefined);
  assert.equal(order(draft.route), 'CDEfG');
  assert.equal(draft.rightClick(4), undefined);
  assert.deepEqual(draft.route, previous);
  draft.route.name = '変更';
  draft.route.stops[1].minutes = 7;
  assert.equal(draft.cancel(), original);
  assert.deepEqual(original, previous);
  assert.deepEqual(draft.route, previous);
}
test('両端から延伸・短縮しても既存区間と個別0分を維持し、再編集取消で元に戻す', extension);

/** 短縮時に通過駅を飛ばし最後の2停車駅を保護する。@param なし @returns なし */
function truncate(): void {
  const network = new RailNetwork(straight());
  for (const side of ['start', 'end']) {
    const draft = draftOf(network, 'ACE');
    draft.route.stops[2].minutes = 0;
    assert.equal(draft.rightClick(side === 'start' ? 0 : 4), undefined);
    assert.equal(order(draft.route), side === 'start' ? 'CdE' : 'AbC');
    assert.equal(draft.route.legs.length, 2);
    const before = structuredClone(draft.route);
    draft.move('C');
    assert.match(draft.rightClick(0)!, /2駅未満/);
    assert.match(draft.rightClick(2)!, /2駅未満/);
    assert.equal(draft.hover, 'C');
    assert.deepEqual(draft.route, before);
  }
}
test('端の短縮では次の0分停車駅を端にし、1停車駅になる操作を拒否する', truncate);

/** 路線間の全列一致と同一路線での区間反復を区別する。@param なし @returns なし */
function conflicts(): void {
  const network = new RailNetwork(straight()),
    local = draftOf(network, 'ABC'),
    express = draftOf(network, 'CA');
  const eligible = new Set(['train']);
  local.route.name = '普通';
  local.route.stops[1].minutes = 0;
  assert.deepEqual(railConflicts(local.route, [local.route]), []);
  assert.deepEqual(railConflicts(structuredClone(local.route), [local.route]), []);
  const result = express.confirm([local.route], eligible);
  assert.ok('route' in result);
  assert.deepEqual(railConflicts(draftOf(network, 'AC').route, [result.route]), [
    { from: 'A', to: 'C', routeName: 'CA' },
  ]);
  express.rightClick(1);
  express.route.stops[1].minutes = 0;
  const rejected = express.confirm([local.route], eligible);
  assert.ok('issue' in rejected);
  assert.deepEqual(rejected.conflicts, [
    { from: 'C', to: 'A', routeName: '普通' },
  ]);
  assert.equal(order(express.route), 'CBA');
  assert.equal(order(result.route), 'CbA');
  for (const order of ['AB', 'CB', 'BCD', 'ABCD', 'ABD', 'ACD', 'DCBA']) {
    assert.ok('route' in draftOf(network, order).confirm([local.route], eligible));
  }
  assert.ok('route' in local.confirm([draftOf(network, 'AB').route, draftOf(network, 'BC').route], eligible));
  const parallel = draftOf(network, 'ABC');
  parallel.route.legs[0][0].trackId = 'parallel';
  parallel.route.travelModeId = 'other';
  parallel.route.defaultMinutes = 10;
  assert.ok('issue' in parallel.confirm([local.route], new Set(['other'])));
  assert.ok('route' in new RailDraft(network, local.route).confirm([local.route], eligible));
  const short = new RailDraft(network, draftOf(network, 'ABCD').route);
  assert.equal(short.rightClick(3), undefined);
  assert.ok('issue' in short.confirm([local.route], eligible));
  assert.equal(order(short.route), 'ABC');
  assert.deepEqual(railConflicts(draftOf(network, 'ABA').route, []), [{ from: 'B', to: 'A', routeName: 'ABA' }]);
}
test('共通区間と区間運転を許可し、通過を除く停車駅列全体の一致を逆順でも拒否する', conflicts);

/** 登録に必要な条件と設定値を検証する。@param なし @returns なし */
function settings(): void {
  const network = new RailNetwork(straight()),
    draft = draftOf(network, 'A'),
    eligible = new Set(['train']);
  assert.ok('issue' in draft.confirm([], eligible));
  draft.add('B');
  draft.add('C');
  assert.ok('issue' in draft.confirm([], new Set()));
  draft.route.name = ' ';
  assert.ok('issue' in draft.confirm([], eligible));
  draft.route.name = '各駅停車';
  draft.route.defaultMinutes = -1;
  assert.ok('issue' in draft.confirm([], eligible));
  draft.route.defaultMinutes = 4;
  draft.route.stops[1].minutes = 1.5;
  assert.ok('issue' in draft.confirm([], eligible));
  draft.route.stops[1].minutes = 0;
  const result = draft.confirm([], eligible);
  assert.ok('route' in result);
  assert.equal(result.route.defaultMinutes, 4);
  assert.equal(result.route.stops[1].minutes, 0);
}
test('確定に両端の駅・名称・軌道用の移動手段・分単位の停車時間を必要とする', settings);

/** 構内を足すと直通線が短くなり、駅を指定した場合だけ迂回することを確認する。@param なし @returns なし */
function detour(): void {
  const doc = createDocument(24, 20, 1);
  addFacility(doc, 2, 8, 'station').id = 'A';
  addFacility(doc, 10, 6, 'station').id = 'B';
  addFacility(doc, 18, 8, 'station').id = 'C';
  doc.trackLines = [
    line('in', 3, 8, 5, 8, 'A'),
    line('out', 15, 8, 17, 8, undefined, 'C'),
    line('ab', 5, 8, 9, 6, undefined, 'B'),
    line('bc', 11, 6, 15, 8, 'B'),
    line('bypass', 5, 8, 15, 8),
  ];
  validateTrackLines(doc);
  const network = new RailNetwork(doc);
  const direct = draftOf(network, 'AC'),
    via = draftOf(network, 'ABC');
  assert.equal(order(direct.route), 'AC');
  assert.equal(direct.route.legs[0][1].trackId, 'bypass');
  assert.equal(order(via.route), 'ABC');
  const total = railMeters(doc, via.route.legs);
  const outside = railMeters(doc, [via.route.legs[0]]) + railMeters(doc, [via.route.legs[1]]);
  assert.equal(total - outside, 8);
  assert.ok(outside < 120 && total > 120);
  assert.equal(railMeters(doc, direct.route.legs), 120);
}
test('構内走行を含めて短い直通線を選び、途中駅を指定すれば迂回する', detour);

/** 線路ツールで確定した連続描画と単なる交差を区別する。@param なし @returns なし */
function drawnTracks(): void {
  const doc = createDocument(16, 16);
  addFacility(doc, 2, 8, 'station').id = 'A';
  addFacility(doc, 14, 8, 'station').id = 'B';
  addFacility(doc, 8, 2, 'station').id = 'C';
  addFacility(doc, 8, 14, 'station').id = 'D';
  const editor = new TrackEditor();
  for (const path of [
    [
      [12, 33.5],
      [24.5, 33.5],
      [56, 33.5],
    ],
    [
      [33.5, 12],
      [33.5, 56],
    ],
  ]) {
    for (const [x, y] of path) assert.equal(editor.down(doc, { x, y }, 0.3, true, false).issue, undefined);
    const result = editor.confirm(doc);
    assert.equal(result.issue, undefined);
    for (const track of result.candidates!) editor.apply(doc, track);
    editor.cancel();
  }
  validateTrackLines(doc);
  const network = new RailNetwork(doc);
  assert.equal(railMeters(doc, network.path('A', 'B')!.legs), 88);
  assert.equal(railMeters(doc, network.path('C', 'D')!.legs), 88);
  assert.equal(network.path('A', 'C'), undefined);
  assert.equal(network.path('D', 'B'), undefined);
}
test('線路ツールで連続描画した線路をたどり、途中で交差するだけの別線へ移らない', drawnTracks);

test('地域を拡張して空白の行列を詰めても軌道ルートの描画位置と接続を保つ',
  /** 保存前の履歴と駅間の距離を含めて検証する。@param なし @returns 完了 */
  async()=>{
    const {addEdge,deleteLine}=await import('../../../src/features/map/document.ts');
    const {deleteMapLines}=await import('../../../src/features/map/row-column-edit.ts');
    const doc=straight();
    const original=draftOf(new RailNetwork(doc),'AC').route;
    doc.railRoutes=[original];
    const snapshot=structuredClone(original);
    /** 変更後の線路から復元した点と編集文書の点を照合する。@param なし @returns なし */
    function check(){
      assert.deepEqual(doc.railRoutes![0].legs,new RailNetwork(doc).path('A','C')!.legs);
      assert.deepEqual(original,snapshot);
      assert.equal(railMeters(doc,doc.railRoutes![0].legs),railMeters(doc,snapshot.legs));
    }
    addEdge(doc,'top',2);check();
    addEdge(doc,'left',1);check();
    deleteLine(doc,'x',0);check();
    deleteMapLines(doc,'y',0,1);check();
    assert.deepEqual(doc.railRoutes,[snapshot]);
    assert.throws(/** 全駅を含む行の切り詰めを拒否する。@param なし @returns なし */ ()=>deleteMapLines(doc,'x',0,8,true),/駅/);
    check();
  });
/** 未接続で読み込んだT字を、再接続またはどちらの作図順でも同じ共有点へ変換する。@param なし @returns 検証完了 */
async function sharedJunction():Promise<void>{
  const doc=createDocument(24,20,4);
  addFacility(doc,2,8,'station').id='A';
  addFacility(doc,18,8,'station').id='B';
  addFacility(doc,10,16,'station').id='C';
  doc.trackLines=[line('main',12,33,71,33,'A','B',4),line('branch',41,33,41,63,undefined,'C',4)];
  const before=structuredClone(doc.trackLines);
  const network=new RailNetwork(doc);
  const saved=network.path('B','A')!;
  assert.equal(network.path('A','C'),undefined);
  const repair=regionReconnection(doc);
  assert.deepEqual(doc.trackLines,before);
  assert.equal(repair.connected,1);
  assert.equal(repair.merged,0);
  for(const id of ['main','branch']){
    const copy=structuredClone(doc);
    if(id==='main') copy.trackLines!.reverse();
    assert.equal(repairTrackEnds(copy,new Set([id])),1);
    const graph=buildTrackGraph(copy);
    assert.equal(graph.nodes.size,4);
    assert.equal(graph.spans.length,3);
    const p=graph.lines.get('main')![1].node;
    assert.equal(p.degree,3);
    assert.equal(p,graph.lines.get('branch')![0].node);
    assert.equal(regionReconnection(copy).connected,0);
    const next=new RailNetwork(copy);
    // 駅面 (12, 33.5) → 分岐 (41.5, 33.5) → 駅面 (41.5, 64)。
    const meters=(29.5+30.5)*copy.cellMeters/copy.division;
    assert.equal(railMeters(copy,next.path('A','C')!.legs),meters);
    assert.equal(railMeters(copy,next.path('C','A')!.legs),meters);
    const through=next.restoreLeg('B','A',saved.legs[0]);
    assert.equal(railMeters(copy,[through]),railMeters(copy,saved.legs));
    assert.deepEqual(through[0].to,saved.legs[0][0].to);
  }
  doc.trackLines=repair.trackLines;
  const restored=packageMapDocument(await PackageStore.open(await encodePackage(doc,new Map())));
  assert.deepEqual(new RailNetwork(restored).path('A','C'),new RailNetwork(doc).path('A','C'));
}
test('T字の両作図順と再接続で同じ分岐を共有し、逆方向の既存経路と保存後の到達性を維持する',sharedJunction);
/** 近道が開通した後の経路を新規作成と照合する。@param なし @returns なし */
function recalculateConfiguredPath():void{
  const doc=createDocument(24,20,4);
  addFacility(doc,2,8,'station').id='A';
  addFacility(doc,18,8,'station').id='B';
  doc.trackLines=[
    line('west',12,33,20,33,'A',undefined,4),
    line('north',20,33,20,21,undefined,undefined,4),
    line('first',20,21,38,21,undefined,undefined,4),
    line('second',38,21,60,21,undefined,undefined,4),
    line('east',60,21,60,45,undefined,undefined,4),
    line('goal',60,45,71,34,undefined,'B',4),
    line('shortcut',20,33,60,33,undefined,undefined,4),
  ];
  validateTrackLines(doc);
  const route=draftOf(new RailNetwork(doc),'AB').route;
  doc.railRoutes=[route];
  const original=structuredClone(route);
  const draft=regionReconnection(doc);
  assert.equal(draft.connected,1);
  assert.equal(draft.merged,1);
  const updated={...doc,trackLines:draft.trackLines};
  const after=new RailNetwork(updated);
  assert.deepEqual(route,original);
  const {kept,removed}=reviseRailRoutes(doc,updated);
  assert.deepEqual(removed,[]);
  assert.deepEqual(kept[0],{...original,legs:draftOf(after,'AB').route.legs});
  assert.ok(railMeters(doc,kept[0].legs)<railMeters(doc,original.legs));
  assert.deepEqual(route,original);
}
test('再接続で近道が開通すると、登録済み軌道ルートも新規作成と同じ線路を通る',recalculateConfiguredPath);
test('駅の移設と一意な引き直しでは通過・個別停車時間・走行方向と無関係なルートを保つ',
  /** 駅間の区間を入れ替え、位置と参照を再構成する。@param なし @returns 完了 */
  ()=>{
    const before=straight();
    const route=draftOf(new RailNetwork(before),'CBA').route;
    Object.assign(route.stops[1],{pass:true,minutes:5});
    const untouched=draftOf(new RailNetwork(before),'FG').route;
    before.railRoutes=[route,untouched];
    const draft=structuredClone(before);
    draft.facilities[1].origin.Y++;
    draft.trackLines!.splice(0,2,line('new1',12,17,24,21,'A',undefined,4),
      line('new2',31,21,24,21,'B',undefined,4),line('new3',36,21,55,17,'B','C',4));
    validateTrackLines(draft);
    const {kept,removed}=reviseRailRoutes(before,draft);
    assert.deepEqual(removed,[]);
    assert.deepEqual(kept[1],untouched);
    assert.deepEqual(kept[0],{...route,legs:new RailNetwork(draft).path('C','A')!.legs});
    assert.notEqual(railMeters(draft,kept[0].legs),railMeters(before,route.legs));
    assert.equal(route.legs[0][0].trackId,'BC');
  });

/** 元線がなくても、複数候補を新規作成と同じ順序で比較する。@param なし @returns なし */
function parallelRevision():void{
  const before=straight();
  assert.deepEqual(reviseRailRoutes(before,before),{kept:[],removed:[]});
  const rapid=draftOf(new RailNetwork(before),'AC').route;
  const local=draftOf(new RailNetwork(before),'ABC').route;
  before.railRoutes=[rapid,local];
  before.trackLines!.push(line('existing',12,18,31,18,'A','B',4));
  const draft=structuredClone(before);
  draft.trackLines!.shift();
  draft.trackLines!.push(line('new',12,19,31,19,'A','B',4));
  validateTrackLines(draft);
  for(const iteration of [0,1]){
    if(iteration)draft.trackLines!.reverse();
    const {kept,removed}=reviseRailRoutes(before,draft);
    assert.deepEqual(removed,[]);
    const network=new RailNetwork(draft);
    assert.deepEqual(kept[0].legs,draftOf(network,'AC').route.legs);
    assert.deepEqual(kept[1].legs,draftOf(network,'ABC').route.legs);
    assert.equal(kept[1].legs[0][0].trackId,'existing');
  }
  draft.trackLines=before.trackLines!.slice(1,-1);
  assert.deepEqual(reviseRailRoutes(before,draft),{kept:[],removed:[rapid,local]});
}
test('既存の並行線や複数候補から最短経路を選び、到達不能の場合だけ削除候補にする',parallelRevision);

/** 通過駅の変更と削除、0分停車を含む停車駅の維持を区別する。@param なし @returns なし */
function changePassingStation():void{
  const before=createDocument(24,20,1);
  addFacility(before,2,8,'station').id='A';
  addFacility(before,10,4,'station').id='B';
  addFacility(before,18,8,'station').id='C';
  addFacility(before,10,10,'station').id='D';
  before.trackLines=[line('ab',3,8,9,4,'A','B'),line('bc',11,4,17,8,'B','C')];
  const network=new RailNetwork(before);
  const rapid=draftOf(network,'AC').route;
  const local=draftOf(network,'CBA').route;
  rapid.stops[1].minutes=5;
  local.stops[1].minutes=0;
  before.railRoutes=[rapid,local];
  const draft=structuredClone(before);
  draft.trackLines!.push(line('ad',2,9,9,10,'A','D'),line('dc',11,10,18,9,'D','C'));
  validateTrackLines(draft);
  const next=new RailNetwork(draft);
  const {kept,removed}=reviseRailRoutes(before,draft);
  assert.deepEqual(removed,[]);
  assert.equal(order(kept[0]),'AdC');
  assert.deepEqual(kept[0].stops[1],{stationId:'D',pass:true});
  assert.deepEqual(kept[0].legs,draftOf(next,'AC').route.legs);
  assert.deepEqual(kept[1],local);
  assert.equal(order(rapid),'AbC');
  const reedit=new RailDraft(next,local);
  assert.equal(reedit.rightClick(1),undefined);
  const result=reedit.confirm([],new Set(['train']));
  assert.ok('route' in result);
  assert.equal(order(result.route),'CdA');
  assert.deepEqual(result.route.legs,draftOf(next,'CA').route.legs);
  draft.facilities.splice(1,1);
  draft.trackLines!.splice(0,2);
  validateTrackLines(draft);
  assert.deepEqual(reviseRailRoutes(before,draft),{kept:[kept[0]],removed:[local]});
}
test('近道の通過駅を再取得し、削除した駅に0分停車していたルートだけを警告する',changePassingStation);
