/**
 * @file 地域の矩形照会で線路・ルート・地下経路の交差と頂点の所属を区別する。
 * @see [地域のレイヤー照会](../../../../docs/specs/L6/mcp/mcp.inspect-region-layers.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument } from '../../../../src/features/map/document.ts';
import { queryRegion } from '../../../../src/features/mcp/region-query.ts';
import { createEndpointTunnel } from '../../../../src/features/tunnel/endpoints.ts';
import { point } from '../../../../src/utils/grid.ts';

test('地域の矩形照会は線路・ルート・地下経路の接触と頂点の所属を区別する',
  /** 横長の矩形を通過する線と右下の角に接する線を照会する。@param なし @returns なし */
  () => {
    const doc = createDocument(16, 16, 4);
    const area = { x: 2, y: 1, width: 3, height: 2 };
    const corner = { x: 20, y: 12 };
    const tunnel = createEndpointTunnel({ x: 6, y: 5 }, corner, 18);
    tunnel.controls = [{ x: 7, y: 7 }, { x: 12, y: 7 }];
    const surface = {
      ...doc, modes: [], tunnels: [tunnel],
      trackLines: [
        { id: 'cross', start: point(6, 5, 4), end: point(22, 5, 4) },
        { id: 'outside', start: point(6, 12, 4), end: point(22, 12, 4) },
      ],
      routes: [
        { id: 'touch', points: [corner, { x: 22, y: 14 }], travelModeId: 'walk', speedPercent: 100 },
        { id: 'outside', points: [{ x: 21, y: 12 }, { x: 22, y: 14 }], travelModeId: 'walk', speedPercent: 100 },
      ],
    };
    const current = { stops: [], walk: null, busy: false, warning: '', active: false };
    const result = queryRegion({ name: 'inspect_region_layers', args: { area }, surface, current }, doc.paint);
    assert.deepEqual(result.trackIds, ['cross']);
    assert.deepEqual(result.routes, [{ id: 'touch', vertexIndices: [] }]);
    assert.deepEqual(result.tunnels, [{ id: tunnel.id, name: tunnel.name, parts: ['end', 'path'] }]);
  });
