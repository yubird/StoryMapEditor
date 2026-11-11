import { findWorldRoute } from './route-path.ts';
import type { CellKey } from '../../models/map.ts';

/** ワールドの距離最短経路を専用Workerで探索する。@param event 道路と通過点 @returns なし */
function calculate(event: MessageEvent<{ roads: CellKey[]; stops: CellKey[] }>): void { postMessage(findWorldRoute(new Set(event.data.roads), event.data.stops)); }
self.onmessage = calculate;
