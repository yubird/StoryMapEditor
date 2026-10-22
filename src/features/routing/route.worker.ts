import { findRoute } from './path.ts';
import type { CellKey } from '../../models/map.ts';
/** 道路探索を操作スレッドから分離する。@param event 道路と通過点 @returns なし */
function calculate(event: MessageEvent<{roads: CellKey[]; stops: CellKey[]}>): void { postMessage(findRoute(new Set(event.data.roads), event.data.stops)); }
self.onmessage = calculate;
