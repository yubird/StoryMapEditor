import { receivedDrawing } from '../../models/tile-layer.ts';
import type { RasterJob } from './raster-protocol.ts';
import { drawStairs, drawTerrainCells, drawTracks } from './terrain-paint.ts';
const worker = globalThis as unknown as {
  onmessage: (event: MessageEvent<{ id: number; job: RasterJob }>) => void;
  postMessage(message: unknown, transfer?: Transferable[]): void;
};
/**
 * ブロック画像を入力スレッドから独立して生成する。
 * @param event ジョブ
 * @returns なし
 */
worker.onmessage = function renderRaster(event): void {
  const { id } = event.data;
  const job = event.data.job.kind === 'map' ? receivedDrawing(event.data.job) : event.data.job;
  try {
    const canvas = new OffscreenCanvas(job.pixels, job.pixels);
    const ctx = canvas.getContext('2d')!;
    if (job.kind === 'map') {
      const scale = job.pixels / job.size;
      const x = -job.x * job.pixels;
      const y = -job.y * job.pixels;
      drawTerrainCells(ctx, job.paint, job.division, scale, x, y, 0.01);
      drawStairs(ctx, job, scale, x, y);
      drawTracks(ctx, job, scale, x, y);
    } else {
      ctx.setTransform(job.ratio, 0, 0, job.ratio, 0, 0);
      for (const run of job.runs) {
        ctx.fillStyle = run.color;
        ctx.fillRect(
          (run.x - job.x) * job.step,
          (run.y - job.y) * job.step,
          run.width * job.step + 0.25,
          job.step + 0.25,
        );
      }
    }
    const image = canvas.transferToImageBitmap();
    worker.postMessage({ id, image }, [image]);
  } catch (error) {
    worker.postMessage({ id, error: String(error) });
  }
};
