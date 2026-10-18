import type { RasterJob } from './raster-protocol.ts';
import { PAINTS, type CellKey } from '../../models/map.ts';
import { cell } from '../../utils/grid.ts';
import { drawStairs, drawTracks } from './terrain-paint.ts';
const worker = globalThis as unknown as { onmessage: (event: MessageEvent<{ id: number; job: RasterJob }>) => void; postMessage(message: unknown, transfer?: Transferable[]): void };
/** ブロック画像を入力スレッドから独立して生成する。@param event ジョブ @returns なし */
worker.onmessage = function renderRaster(event): void {
  const { id, job } = event.data;
  try {
    const canvas = new OffscreenCanvas(job.pixels, job.pixels), ctx = canvas.getContext('2d')!;
    if (job.kind === 'map') {
      const scale = job.pixels / job.size, step = scale / job.division, x = -job.x * job.pixels, y = -job.y * job.pixels;
      for (const value in job.paint) { const p = cell(value as CellKey); ctx.fillStyle = PAINTS[job.paint[value as CellKey]!].color; ctx.fillRect(x + p.x * step, y + p.y * step, step + .01, step + .01); }
      drawStairs(ctx, job, scale, x, y); drawTracks(ctx, job, scale, x, y);
    } else {
      ctx.setTransform(job.ratio, 0, 0, job.ratio, 0, 0);
      for (const run of job.runs) { ctx.fillStyle = run.color; ctx.fillRect((run.x - job.x) * job.step, (run.y - job.y) * job.step, run.width * job.step + .25, job.step + .25); }
    }
    const image = canvas.transferToImageBitmap(); worker.postMessage({ id, image }, [image]);
  } catch (error) { worker.postMessage({ id, error: String(error) }); }
};
