/**
 * @file 地域の経路とレイヤーの照会をWorkerへ渡す。
 * @see [get_region_route](../../../docs/specs/L6/mcp/mcp.get-region-route.md)
 */
import { workerDrawing } from '../../models/tile-layer.ts';
import type { JourneyPreference, RoutePreference } from '../routing/preferences.ts';
import type { RouteBook } from '../routing/network.ts';
import type { Bounds, Cell, CellKey, Facility, MapDocument, MapDrawing } from '../../models/map.ts';
import { waitForQuery } from './worker-query.ts';
import { key } from '../../utils/grid.ts';
import { mapBlocks } from '../canvas/map-blocks.ts';
import type { RegionWalk } from '../map/region-route-search.ts';
import type { RegionRoute } from '../routing/search-session.ts';
import type { TrackSurface } from '../track/model.ts';

export type Stop =
  | Cell
  | { routeId: string; vertexIndex: number }
  | { stationId: string }
  | { facilityId: string; entrance?: number }
  | { regionId: string }
  | { landmarkId: string };
export interface RegionArgs {
  stops?: Stop[];
  preferredRoutes?: RoutePreference[];
  priority?: 'distance' | 'time';
  point?: Cell;
  area?: Bounds;
  limit?: number;
  offset?: number;
}
export interface RegionRequest {
  name: string;
  args: RegionArgs;
  surface: TrackSurface &
    RouteBook & { cellMeters: number; facilities: Facility[]; railRoutes?: MapDocument['railRoutes'] };
  current: {
    priority?: RegionArgs['priority'];
    preferredRoutes?: JourneyPreference[];
    stopStationIds?: (string | undefined)[];
    stops: CellKey[];
    walk: RegionWalk | null;
    busy: boolean;
    warning: string;
    active: boolean;
  };
}
export type RegionMessage = { request: RegionRequest } | { paint: MapDocument['paint'] } | { finish: true };

/**
 * 編集モデルからワールド・地域の経路や地形の照会に必要なデータを送る。
 * @param name ツール名
 * @param args 検証済み引数
 * @param doc 表示中の図面
 * @param route 画面の探索
 * @param active 探索ツールを表示中か
 * @param signal 要求の寿命
 * @returns Workerの結果
 */
export async function readRouteOrLayers(
  name: string,
  args: RegionArgs,
  doc: MapDrawing,
  route: RegionRoute,
  active: boolean,
  signal: AbortSignal,
): Promise<Record<string, unknown>> {
  if ([args.point, args.area, args.stops].filter(Boolean).length > 1) {
    throw new Error('地点・矩形・経路は個別に指定してください。');
  }
  const needed = new Set<string>();
  for (const stop of args.stops ?? []) {
    if ('stationId' in stop) {
      needed.add(stop.stationId);
    }
    if ('facilityId' in stop) {
      needed.add(stop.facilityId);
    }
  }
  for (const track of doc.trackLines ?? []) {
    for (const end of [track.startConnection, track.endConnection]) {
      if (end && 'stationId' in end) {
        needed.add(end.stationId);
      }
      if (end && 'facilityId' in end) {
        needed.add(end.facilityId);
      }
    }
  }
  const facilities: Facility[] = [];
  for (const item of doc.facilities) {
    if (needed.has(item.id)) {
      const { floorplan, floorplanFurnitureNames, ...facility } = item;
      facilities.push(facility);
    }
  }
  const surface = {
    railRoutes: (doc as MapDocument).railRoutes,
    routes: doc.routes ?? [],
    modes: route.book?.modes ?? [],
    cols: doc.cols,
    rows: doc.rows,
    division: doc.division,
    cellMeters: doc.cellMeters,
    trackLines: doc.trackLines,
    tunnels: doc.tunnels,
    facilities,
  };
  const current =
    args.stops || args.point || args.area
      ? { stops: [], walk: null, busy: false, warning: '', active: false }
      : {
          priority: route.priority,
          stopStationIds: route.stopStationIds,
          preferredRoutes: route.preferredRoutes,
          stops: route.stops,
          walk: route.walk,
          busy: route.busy,
          warning: route.warning,
          active,
        };
  const worker = new Worker(new URL('./region.worker.ts', import.meta.url), { type: 'module' });
  let next: ReturnType<typeof setTimeout> | undefined;
  try {
    return await waitForQuery<Record<string, unknown>>(
      signal,
      /**
       * 編集の合間にブロックを転送して返信を待つ。
       * @param resolve 結果
       * @param reject エラー
       * @returns なし
       */
      (resolve, reject) => {
        worker.onmessage =
          /**
           * 結果を要求元へ返す。
           * @param event Workerの返信
           * @returns なし
           */
          event => {
            if (event.data.error) {
              reject(new Error(event.data.error));
            } else {
              resolve(event.data.value);
            }
          };
        worker.onerror =
          /**
           * Worker障害を通知する。
           * @param なし
           * @returns なし
           */
          () => reject(new Error('図面を照会できませんでした。'));
        worker.postMessage({ request: { name, args, surface, current } } satisfies RegionMessage);
        if (name === 'get_world_route') {
          worker.postMessage({ finish: true });
          return;
        }
        if (args.point) {
          const at = key(Math.floor(args.point.x * doc.division), Math.floor(args.point.y * doc.division));
          worker.postMessage({ paint: { [at]: doc.paint[at] } });
        } else if (!args.stops && !args.area) {
          const paint: MapDocument['paint'] = {};
          for (const at of current.walk?.roads ?? []) {
            paint[at] = doc.paint[at];
          }
          worker.postMessage({ paint });
        } else {
          const index = mapBlocks(doc);
          const blocks = [...index.visible(args.area ?? { x: 0, y: 0, width: doc.cols, height: doc.rows })].map(
            /**
             * 要求開始時の世代を控える。
             * @param block 描画ブロック
             * @returns 転送元と世代
             */
            block => ({ block, revision: block.revision }),
          );
          let cursor = 0;
          /**
           * 変更前のブロックだけを短い時間単位で送る。
           * @param なし
           * @returns なし
           */
          function transfer(): void {
            try {
              const until = performance.now() + 4;
              while (cursor < blocks.length) {
                const { block, revision } = blocks[cursor++];
                if (block.revision !== revision) {
                  throw new Error('照会中に道路・地形が編集されました。もう一度取得してください。');
                }
                worker.postMessage(workerDrawing({ paint: block.paint }));
                if (cursor < blocks.length && performance.now() >= until) {
                  next = setTimeout(transfer, 0);
                  return;
                }
              }
              worker.postMessage({ finish: true });
            } catch (error) {
              reject(error);
            }
          }
          transfer();
          return;
        }
        worker.postMessage({ finish: true });
      },
    );
  } finally {
    clearTimeout(next);
    worker.terminate();
  }
}
