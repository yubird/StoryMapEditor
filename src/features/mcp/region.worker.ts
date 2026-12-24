import { receivedDrawing, tiledMaterials, tileLayer } from '../../models/tile-layer.ts';
import type { MapDocument } from '../../models/map.ts';
import type { RegionMessage, RegionRequest } from './region.ts';
import { queryRegion } from './region-query.ts';

let request: RegionRequest;
const paint: MapDocument['paint'] = tiledMaterials({});
/**
 * 要求ごとのWorkerで塗りを集め、最後に地域を照会する。
 * @param event 問い合わせ条件または塗り
 * @returns なし
 */
self.onmessage = function (event: MessageEvent<RegionMessage>): void {
  try {
    const message = event.data;
    if ('request' in message) {
      request = message.request;
    } else if ('paint' in message) {
      const part = receivedDrawing(message.paint);
      const layer = tileLayer(part);
      if (layer) {
        layer.visit(tileLayer(paint)!.set.bind(tileLayer(paint)!));
      } else {
        Object.assign(paint, part);
      }
    } else {
      self.postMessage({ value: queryRegion(request, paint) });
    }
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : '地域を照会できませんでした。' });
  }
};
