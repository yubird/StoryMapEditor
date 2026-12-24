/**
 * @file 坑口を個別に移動しても始点を基準とした名称の位置と角度を保つことを確認する。
 * @see [地域のトンネル編集](../../../docs/specs/L5/editor.tunnel.md)
 */
import { test } from 'node:test';
import { deepStrictEqual, equal, throws } from 'node:assert/strict';
import { createDocument } from '../../../src/features/map/document.ts';
import { createEndpointTunnel, endpointLabelPosition, moveEndpointLabel } from '../../../src/features/tunnel/endpoints.ts';
import { parseTunnels } from '../../../src/features/tunnel/persistence.ts';
import { shiftTunnels, tunnelIntersectsRange } from '../../../src/features/tunnel/grid.ts';

test('二つの坑口を独立して移動し、始点からの名称位置と角度を保持する', /** 新規・移動・列挿入と検証を確認する。@param なし @returns なし */ () => {
  const doc = createDocument(), t = createEndpointTunnel({x:5,y:10}, {x:5,y:2}, 12);
  equal(t.start.angleDeg,270); equal(t.end.angleDeg,90); deepStrictEqual(endpointLabelPosition(t),{x:5,y:6});
  moveEndpointLabel(t,{x:1.25,y:8.5}); t.start.x += 2;
  deepStrictEqual(endpointLabelPosition(t),{x:3.25,y:8.5});
  doc.tunnels = [t]; equal(tunnelIntersectsRange(t,'y',4,5),false);
  shiftTunnels(doc,'y',5,4);
  equal(t.start.y,14); equal(t.end.y,2); equal(t.end.angleDeg,90);
  deepStrictEqual(parseTunnels(JSON.parse(JSON.stringify(doc.tunnels)),doc),[t]);
  throws(() => parseTunnels([{...t,end:{...t.end,angleDeg:360}}],doc));
  throws(() => parseTunnels([{...t,label:undefined}],doc));
});
