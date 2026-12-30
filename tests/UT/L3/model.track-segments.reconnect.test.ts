/**
 * @file 未接続の端点だけを距離と候補数に応じて補正し、分岐を残すことを確認する。
 * @see [地域・間取りの線路編集](../../../docs/specs/L5/editor.track-lines.md)
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument } from '../../../src/features/map/document.ts';
import { regionReconnection, repairTrackEnds, canReconnectTrackEnd } from '../../../src/features/track/reconnect.ts';
import { trackEndpoint } from '../../../src/features/track/geometry.ts';
import { line } from '../../helpers/route-network.ts';

/** 半分割セルちょうどの両側と斜線での投影を検証する。@param なし @returns なし */
function reconnectDistances():void{
  const base={start:{x:0,y:0},end:{x:10,y:0}};
  for(const y of [0,0.49999,0.5,0.50001]){
    assert.equal(canReconnectTrackEnd({x:5,y},{x:5,y:5},base,0.5),y<=0.5);
    assert.equal(canReconnectTrackEnd({x:5,y},{x:8,y},base,0.5),false);
  }
  const doc=createDocument(16,16);
  doc.trackLines=[line('main',4,4,20,12),line('near',11,8,11,20),line('far',16,11,16,24)];
  const draft=regionReconnection(doc);
  assert.equal(draft.connected,1);
  assert.deepEqual(draft.trackLines[0],doc.trackLines[0]);
  assert.deepEqual(draft.trackLines[1].startConnection,{trackId:'main'});
  assert.equal(draft.trackLines[2].startConnection,undefined);
  assert.deepEqual(trackEndpoint({...doc,trackLines:draft.trackLines},draft.trackLines[1],'start'),{x:11.7,y:8.1});
  assert.deepEqual(regionReconnection({...doc,trackLines:draft.trackLines}),{...draft,connected:0});
}
test('線路の再接続は分割セルの半幅までを含み、斜線を固定して枝の先だけを補正する',reconnectDistances);

/** 交差・複数候補・分岐点の統合を避ける。@param なし @returns なし */
function reconnectAmbiguity():void{
  const doc=createDocument(16,16);
  doc.trackLines=[line('h',4,12,20,12),line('v',12,4,12,20),line('twig',12,12,22,22)];
  assert.equal(repairTrackEnds(doc),0);
  assert.equal(repairTrackEnds(doc,new Set(['h'])),0);
  doc.trackLines.reverse();
  assert.equal(repairTrackEnds(doc),0);
  doc.trackLines=[line('a',4,12,12,12),line('b',12,12,20,12),line('c',12,12,12,24)];
  assert.deepEqual(regionReconnection(doc),{connected:0,merged:0,trackLines:doc.trackLines});
  doc.trackLines[2]=line('extension',20,12,24,12);
  const draft=regionReconnection(doc);
  assert.equal(draft.merged,2);
  assert.equal(draft.trackLines.length,1);
  assert.equal(doc.trackLines.length,3);
}
test('再接続で単なる交差と複数候補を除外し、T字を残して直線だけを統合する',reconnectAmbiguity);
