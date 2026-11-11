import type { CellKey } from '../../models/map.ts';
import { RouteSession } from '../routing/session.ts';
import { worldRouteDistance } from './route-path.ts';

/** 角接触を含む8方向に接続するワールドの道路探索ツール。 */
export class WorldRoute extends RouteSession {
  /** ワールド専用の探索Workerを作る。@param なし @returns Worker */
  protected createWorker(): Worker { return new Worker(new URL('./world-route.worker.ts', import.meta.url), { type: 'module' }); }
  /** 斜めを√2としてセル中心間の距離を求める。@param path 経路 @returns 基準セル単位の行程 */
  protected distanceInCells(path: readonly CellKey[]): number { return worldRouteDistance(path); }
}
