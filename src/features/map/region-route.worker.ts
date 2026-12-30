/**
 * @file 地域の道路索引を保持し、地点と移動手段の指定ごとに行程を返す。
 * @see [ルート探索](../../../docs/specs/L5/editor.route-search.md)
 */
import type { JourneyOptions } from '../routing/rail-links.ts';
import type { LineRoute } from '../routing/network.ts';
import { RoadGrid } from './road-visibility.ts';
import { findRegionWalk } from './region-route-search.ts';
import type { CellKey } from '../../models/map.ts';
import type { EndpointTunnel } from '../tunnel/endpoints.ts';
// 連続して探索するときだけ道路索引を保持する。地点、路線、乗降関係は毎回組み直す。
let grid: RoadGrid | undefined;
/**
 * 地域の道路、トンネル、通常ルートと軌道ルートを探索する。
 * @param event 図面の接続、経由点と探索条件
 * @returns なし
 */
function calculate(
  event: MessageEvent<{
    options?: JourneyOptions;
    roads: Uint16Array;
    stops: CellKey[];
    tunnels: EndpointTunnel[];
    lines: LineRoute[];
    stopRouteIds: (string | undefined)[];
  }>,
): void {
  const { roads, stops, tunnels } = event.data;
  if (!grid || !grid.reuse(roads)) {
    const keys = new Set<CellKey>();
    for (let i = 0; i < roads.length; i += 2) {
      keys.add(`${roads[i]},${roads[i + 1]}`);
    }
    grid = new RoadGrid(keys);
  }
  postMessage(findRegionWalk(grid, stops, tunnels, event.data.lines, event.data.stopRouteIds, event.data.options));
}
self.onmessage = calculate;
