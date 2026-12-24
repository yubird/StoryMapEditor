import { emptyContent, type DrawingContent } from './content.ts';
import { drawSavedRoutes } from '../routing/render.ts';
import { renderPNG, type ExportFrame } from './frame.ts';
import type { MapDocument } from '../../models/map.ts';
import { drawDocument } from '../canvas/render.ts';

/**
 * 地域の描画条件からPNGを生成する。
 * @param doc 地域
 * @param frame 描画寸法
 * @param content 出力内容
 * @returns PNG
 */
export function renderMapPNG(
  doc: MapDocument,
  frame: ExportFrame,
  content: DrawingContent = emptyContent(),
): Promise<Blob> {
  return renderPNG(frame, draw, { north: doc.north, cell: { size: doc.cellMeters, unit: 'm' } });
  /**
   * 地域を描く。
   * @param ctx 描画先
   * @param scale 倍率
   * @param ox 原点X
   * @param oy 原点Y
   * @returns なし
   */
  function draw(ctx: CanvasRenderingContext2D, scale: number, ox: number, oy: number): void {
    drawDocument(ctx, doc, scale, ox, oy, content);
    if (content.includeRoutes) {
      drawSavedRoutes(ctx, doc, scale, ox, oy);
    }
  }
}
