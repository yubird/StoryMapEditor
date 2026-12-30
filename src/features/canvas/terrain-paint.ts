import { tileLayer } from '../../models/tile-layer.ts';
import { filteredOpacity } from '../selection-filter/model.ts';
import { CANVAS_METRICS, scaledPixels, gridPixels } from './metrics.ts';
import { PAINTS, type MapDocument, type CellKey } from '../../models/map.ts';
import { cell } from '../../utils/grid.ts';

/**
 * 地形を、図面の分割数で指定色のセルとして描く。
 * @param ctx 描画先
 * @param paint セルごとの地形
 * @param division 基準セル1辺の分割数
 * @param scale 基準セル画素
 * @param ox 横原点
 * @param oy 縦原点
 * @param bleed 継ぎ目を防ぐ画素の重なり
 * @param filter 不透明度マスクの対象
 * @returns なし
 */
export function drawTerrainCells(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  paint: MapDocument['paint'],
  division: number,
  scale: number,
  ox: number,
  oy: number,
  bleed: number,
  filter?: ReadonlySet<string>,
): void {
  const alpha = ctx.globalAlpha;
  const step = gridPixels(scale, division);
  const extent = step + bleed;
  const layer = tileLayer(paint);
  if (layer) {
    layer.visit(
      /**
       * 数値タイルを直接描画する。
       * @param x 列
       * @param y 行
       * @param kind 地形
       * @returns なし
       */
      (x, y, kind) => {
        if (filter) {
          ctx.globalAlpha = alpha * (filter.has(kind) ? filteredOpacity : 1);
        }
        ctx.fillStyle = PAINTS[kind as keyof typeof PAINTS].color;
        ctx.fillRect(ox + x * step, oy + y * step, extent, extent);
      },
    );
  } else {
    for (const value in paint) {
      const at = cell(value as CellKey);
      const kind = paint[value as CellKey]!;
      if (filter) {
        ctx.globalAlpha = alpha * (filter.has(kind) ? filteredOpacity : 1);
      }
      ctx.fillStyle = PAINTS[kind].color;
      ctx.fillRect(ox + at.x * step, oy + at.y * step, extent, extent);
    }
  }
  if (filter) {
    ctx.globalAlpha = alpha;
  }
}

/**
 * 階段の進行方向に直交する段線を下地の色を保って描く。
 * @param ctx 描画先
 * @param doc 地図
 * @param scale 基準セル画素
 * @param ox 横原点
 * @param oy 縦原点
 * @returns なし
 */
export function drawStairs(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  doc: Pick<MapDocument, 'paint' | 'stairs' | 'division'>,
  scale: number,
  ox: number,
  oy: number,
): void {
  const step = gridPixels(scale, doc.division);
  for (const [value, direction] of Object.entries(doc.stairs)) {
    const p = cell(value as CellKey);
    const x = ox + p.x * step;
    const y = oy + p.y * step;
    ctx.strokeStyle = doc.paint[value as CellKey] === 'road' ? '#eeeeee' : '#505050';
    ctx.lineWidth = Math.max(
      CANVAS_METRICS.stroke.terrainMinPx,
      scaledPixels(CANVAS_METRICS.patterns.lineBasePx, scale),
    );
    ctx.beginPath();
    if (direction === 'horizontal') {
      ctx.moveTo(x + step / 2, y);
      ctx.lineTo(x + step / 2, y + step);
    } else {
      ctx.moveTo(x, y + step / 2);
      ctx.lineTo(x + step, y + step / 2);
    }
    ctx.stroke();
  }
}
