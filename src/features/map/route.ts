import { RouteSession } from '../routing/session.ts';

/** 上下左右に接続する地域の道路探索ツール。 */
export class RegionRoute extends RouteSession {
  /**
   * 地域専用の探索Workerを作る。
   * @param なし
   * @returns Worker
   */
  protected createWorker(): Worker {
    return new Worker(new URL('./region-route.worker.ts', import.meta.url), { type: 'module' });
  }
}
