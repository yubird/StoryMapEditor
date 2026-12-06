import { regionRouteLength } from './route-path.ts';
import type { CellKey } from '../../models/map.ts';
import { RouteSession } from '../routing/session.ts';

/** 上下左右に接続する地域の道路探索ツール。 */
export class RegionRoute extends RouteSession {
  /** 地域専用の探索Workerを作る。@param なし @returns Worker */
  protected createWorker(): Worker { return new Worker(new URL('./region-route.worker.ts', import.meta.url), { type: 'module' }); }
  /** 上下左右のセル中心間距離を求める。@param path 経路 @returns 分割セル単位の行程 */
  protected distanceInCells(path: readonly CellKey[]): number { return regionRouteLength(path); }
}
