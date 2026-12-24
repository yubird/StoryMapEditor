import { tileLayer } from '../../models/tile-layer.ts';
import { filteredOpacity } from '../selection-filter/model.ts';
import { CANVAS_METRICS, scaledPixels, gridPixels } from './metrics.ts';
import type { Landscape } from '../brush/environment.ts';
import { PAINTS, TRACK_COLOR, type MapDocument, type CellKey } from '../../models/map.ts';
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
 * 線路を黄色の無地、複線を斜線、ポイントをX模様で描く。
 * @param ctx 描画先
 * @param doc 地図
 * @param scale 基準セル画素
 * @param ox 横原点
 * @param oy 縦原点
 * @param overlay 背景を塗らずポイント模様のみ描くか
 * @returns なし
 */
export function drawTracks(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  doc: Pick<Landscape, 'division' | 'tracks' | 'paint'>,
  scale: number,
  ox: number,
  oy: number,
  overlay = false,
): void {
  const step = gridPixels(scale, doc.division);
  const spacing = scaledPixels(CANVAS_METRICS.patterns.trackSpacingBasePx, scale);
  for (const [value, track] of Object.entries(doc.tracks)) {
    if (!track || (overlay && !track.point)) {
      continue;
    }
    const p = cell(value as CellKey);
    const x = ox + p.x * step;
    const y = oy + p.y * step;
    const road = doc.paint[value as CellKey];
    const crossing = road === 'road' || road === 'street';
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, step, step);
    ctx.clip();
    if (!overlay) {
      ctx.fillStyle = TRACK_COLOR;
      ctx.globalAlpha = crossing ? 0.5 : 1;
      ctx.fillRect(x, y, step + CANVAS_METRICS.stroke.cellBleedPx, step + CANVAS_METRICS.stroke.cellBleedPx);
      ctx.globalAlpha = 1;
    }
    if (track.kind === 'double' || track.point) {
      ctx.strokeStyle = '#9a854b';
      ctx.lineWidth = Math.max(
        CANVAS_METRICS.stroke.terrainMinPx,
        scaledPixels(CANVAS_METRICS.patterns.lineBasePx, scale),
      );
      ctx.beginPath();
      const phase = ((p.x + p.y) * step) % spacing;
      for (let offset = -phase; offset <= step * 2; offset += spacing) {
        ctx.moveTo(x + offset, y);
        ctx.lineTo(x + offset - step, y + step);
      }
      ctx.stroke();
      if (track.point) {
        ctx.beginPath();
        const reversePhase = ((p.x - p.y) * step) % spacing;
        for (let offset = -reversePhase - spacing; offset <= step; offset += spacing) {
          ctx.moveTo(x + offset, y);
          ctx.lineTo(x + offset + step, y + step);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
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
