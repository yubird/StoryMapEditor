import type { JourneyOptions } from '../routing/rail-links.ts';
import type { LineRoute } from '../routing/network.ts';
import { findRegionWalk } from './route-path.ts';
import type { CellKey } from '../../models/map.ts';
import type { EndpointTunnel } from '../tunnel/endpoints.ts';
/**
 * 地域の道路、トンネル、通常ルートと軌道ルートを探索する。
 * @param event 図面の接続、経由点と探索条件
 * @returns なし
 */
function calculate(
  event: MessageEvent<{
    options?: JourneyOptions;
    roads: CellKey[];
    stops: CellKey[];
    tunnels: EndpointTunnel[];
    lines: LineRoute[];
    stopRouteIds: (string | undefined)[];
  }>,
): void {
  const { roads, stops, tunnels } = event.data;
  postMessage(
    findRegionWalk(new Set(roads), stops, tunnels, event.data.lines, event.data.stopRouteIds, event.data.options),
  );
}
self.onmessage = calculate;
