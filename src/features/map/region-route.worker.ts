import type { LineRoute } from '../routing/network.ts';
import { findRegionWalk } from './route-path.ts';
import type { CellKey } from '../../models/map.ts';
import type { EndpointTunnel } from '../tunnel/endpoints.ts';
/**
 * 地域の道路とトンネルを探索する。
 * @param event 道路・経由点・確定済みトンネル
 * @returns なし
 */
function calculate(
  event: MessageEvent<{
    roads: CellKey[];
    stops: CellKey[];
    tunnels: EndpointTunnel[];
    lines: LineRoute[];
    stopRouteIds: (string | undefined)[];
  }>,
): void {
  const { roads, stops, tunnels } = event.data;
  postMessage(findRegionWalk(new Set(roads), stops, tunnels, event.data.lines, event.data.stopRouteIds));
}
self.onmessage = calculate;
