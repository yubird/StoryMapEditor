import { receivedDrawing } from '../../models/tile-layer.ts';
import { filteredOpacity } from '../selection-filter/model.ts';
import { mapLegend } from './legend.ts';
import { drawSavedRoutes } from '../routing/render.ts';
import { bounds } from '../../utils/grid.ts';
import { drawBuildingLabel } from '../floorplan/building-render.ts';
import { drawLightMarker } from '../lights/marker.ts';
import { drawDocument, outline } from '../canvas/render.ts';
import { drawingContext } from '../canvas/surface.ts';
import { drawFloorplan } from '../floorplan/render.ts';
import { drawRegionPoints } from '../world/region-render.ts';
import { drawLandmarks } from '../world/landmark-render.ts';
import type { RenderResult } from './render-cache.ts';
import { drawCommentMarker } from '../comments/marker.ts';
import { adjacentLevel, type RenderJob } from './render.ts';

/**
 * 描画後はPNGと追加表示できる項目を渡し、描画キャッシュを残さない。
 * @param event 要求時点の図面と表示範囲
 * @returns 転送完了
 */
self.onmessage = async function (event: MessageEvent<{ job: RenderJob }>): Promise<void> {
  const snapshot = receivedDrawing(event.data.job);
  const { data, frame, layers, comments } = snapshot;
  const { scale, area } = frame;
  const canvas = new OffscreenCanvas(frame.width, frame.height);
  const filter = snapshot.selectionFilter?.dimmed.length ? new Set(snapshot.selectionFilter.dimmed) : undefined;
  /**
   * 独立して重ねる記号と線の濃さを決める。
   * @param id フィルター項目
   * @returns 不透明度
   */
  function opacity(id: string): number {
    return filter?.has(id) ? filteredOpacity : 1;
  }
  try {
    const ctx = drawingContext(canvas);
    const ox = -area.x * scale;
    const oy = -area.y * scale;
    if (data.mode === 'floorplan') {
      const adjacentWalls = layers.includeAdjacentWalls ? adjacentLevel(data) : undefined;
      drawFloorplan(
        ctx,
        data.plan,
        scale,
        ox,
        oy,
        layers,
        undefined,
        undefined,
        undefined,
        data.connections,
        { adjacentWalls },
        undefined,
        undefined,
        undefined,
        undefined,
        false,
        filter,
      );
    } else {
      drawDocument(ctx, data.drawing, scale, ox, oy, layers, undefined, undefined, undefined, filter);
      ctx.save();
      ctx.globalAlpha = opacity('set-route');
      if (layers.includeRoutes) {
        drawSavedRoutes(ctx, data.drawing, scale, ox, oy);
      }
      if (data.mode === 'world') {
        ctx.globalAlpha = opacity('landmark');
        drawLandmarks(ctx, data.landmarks, data.palette, scale, ox, oy, null, Number(layers.includeLandmarkNames));
        ctx.globalAlpha = opacity('region');
        drawRegionPoints(
          ctx,
          data.regions,
          data.names,
          scale,
          ox,
          oy,
          null,
          undefined,
          Number(layers.includeRegionNames),
        );
      }
      ctx.restore();
    }
    if (layers.includeBuildings && data.mode === 'floorplan') {
      const { site, buildings } = data.registration;
      const step = scale / data.plan.division;
      ctx.save();
      outline(ctx, site, step, ox, oy, '#26794a');
      for (const building of buildings) {
        const color = building.needsReview ? '#a24d13' : '#3d53a3';
        outline(ctx, building.cells, step, ox, oy, color);
        drawBuildingLabel(ctx, building, bounds(building.cells), step, scale, ox, oy, color);
      }
      ctx.restore();
    }
    const surface = data.mode === 'floorplan' ? data.plan : data.drawing;
    ctx.save();
    if (data.mode !== 'world') {
      ctx.beginPath();
      ctx.rect(ox, oy, surface.cols * scale, surface.rows * scale);
      ctx.clip();
    }
    if (layers.includeLights && data.mode !== 'world') {
      const drawing = data.mode === 'floorplan' ? data.plan : data.drawing;
      for (const light of drawing.lights ?? []) {
        drawLightMarker(ctx, { x: ox, y: oy }, scale / drawing.division, light, 'normal');
      }
    }
    ctx.globalAlpha = opacity('comment');
    if (layers.includeComments) {
      for (const comment of comments) {
        drawCommentMarker(ctx, comment.at, scale / surface.division, { x: ox, y: oy }, false);
      }
    }
    ctx.restore();
    const png = await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer();
    const value: RenderResult = { png, hiddenLayers: mapLegend(snapshot, {}, true).hiddenLayers };
    self.postMessage({ value }, { transfer: [png] });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'PNGを生成できませんでした。' });
  } finally {
    canvas.width = canvas.height = 0;
  }
};
