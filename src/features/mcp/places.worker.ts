/**
 * @file 受け取った図面の場所を検索して結果を返す。
 * @see [get_place](../../../docs/specs/L6/mcp/mcp.get-place.md)
 */
import { receivedDrawing } from '../../models/tile-layer.ts';
import { queryPlaces } from './place-query.ts';
import type { PlaceRequest } from './places.ts';

/**
 * 検索・部屋の集計を編集から独立して実行する。
 * @param event スナップショット
 * @returns なし
 */
self.onmessage = function (event: MessageEvent<PlaceRequest>): void {
  try {
    self.postMessage({ value: queryPlaces(receivedDrawing(event.data)) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : '場所の照会に失敗しました。' });
  }
};
