import { receivedDrawing } from '../../models/tile-layer.ts';
import { mapLegend } from './legend.ts';
import type { LegendArgs } from './render-cache.ts';
import type { RenderJob } from './render.ts';

/**
 * 現在の図面を元画像の範囲で照会する。
 * @param event 図面と照会範囲
 * @returns 返信完了
 */
self.onmessage = async function (event: MessageEvent<{ job: RenderJob; args: LegendArgs }>): Promise<void> {
  try {
    self.postMessage({ value: mapLegend(receivedDrawing(event.data.job), event.data.args) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : '凡例を照会できません。' });
  }
};
