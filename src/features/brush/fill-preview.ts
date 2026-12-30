/**
 * @file ブラシと初期配置の塗りつぶし予告を、画面上で一定間隔の斜線で描く。
 * @see [塗りつぶし](../../../docs/specs/L5/editor.brush-fill-and-palettes.md)
 */
import type { CellKey } from '../../models/map.ts';
import { cell } from '../../utils/grid.ts';
import { drawingContext, drawingSurface } from '../canvas/surface.ts';
import { FillArea } from './fill.ts';

export const FILL_PREVIEW_INK = '#19786e';
const pitch = 4;
const paths = new WeakMap<FillArea | CellKey[], Path2D>();
const tiles = new WeakMap<CanvasRenderingContext2D, { size: number; pattern: CanvasPattern }>();

/**
 * 予告の範囲を分割セル座標で保持し、移動や倍率変更で再利用する。
 * @param cells 確定に使う横区間またはセル一覧
 * @returns 内部の継ぎ目をまとめて塗るパス
 */
function fillPath(cells: FillArea | CellKey[]): Path2D {
  const cached = paths.get(cells);
  if (cached) {
    return cached;
  }
  const path = new Path2D();
  if (cells instanceof FillArea) {
    cells.eachRun(
      /**
       * 地図の横区間をセル一覧に展開せず追加する。
       * @param left 左端
       * @param right 右端
       * @param y 行
       * @returns なし
       */
      (left, right, y) => {
        path.rect(left, y, right - left + 1, 1);
      },
    );
  } else {
    for (const value of cells) {
      const at = cell(value);
      path.rect(at.x, at.y, 1, 1);
    }
  }
  paths.set(cells, path);
  return path;
}

/**
 * 端末の解像度で斜線の一周期を描く。両隅には隣の周期から続く線も含める。
 * @param ctx 描画先
 * @param size 一周期の実画素数
 * @returns 不透明な繰り返し模様
 */
function hatch(ctx: CanvasRenderingContext2D, size: number): CanvasPattern {
  const cached = tiles.get(ctx);
  if (cached?.size === size) {
    return cached.pattern;
  }
  const tile = drawingSurface();
  tile.width = tile.height = size;
  const pen = drawingContext(tile);
  pen.scale(size / pitch, size / pitch);
  pen.fillStyle = '#c6f4ea';
  pen.fillRect(0, 0, pitch, pitch);
  pen.strokeStyle = FILL_PREVIEW_INK;
  pen.lineWidth = 1;
  pen.beginPath();
  for (const offset of [-pitch, 0, pitch]) {
    pen.moveTo(offset - pitch, -pitch);
    pen.lineTo(offset + 2 * pitch, 2 * pitch);
  }
  pen.stroke();
  const pattern = ctx.createPattern(tile, 'repeat')!;
  tiles.set(ctx, { size, pattern });
  return pattern;
}

/**
 * 表示位置と拡大率を範囲だけに適用し、斜線は画面原点から横4 CSS px間隔に固定する。
 * @param ctx 端末倍率を適用済みの描画先
 * @param cells 予告範囲
 * @param step 分割セル幅
 * @param ox 範囲の横原点
 * @param oy 範囲の縦原点
 * @returns なし
 */
export function drawFillPreview(
  ctx: CanvasRenderingContext2D,
  cells: FillArea | CellKey[],
  step: number,
  ox: number,
  oy: number,
): void {
  const size = Math.max(pitch, Math.round(pitch * ctx.getTransform().a));
  const pattern = hatch(ctx, size);
  const scale = pitch / (size * step);
  pattern.setTransform({ a: scale, d: scale, e: -ox / step, f: -oy / step });
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(step, step);
  ctx.globalAlpha = 1;
  ctx.fillStyle = pattern;
  ctx.fill(fillPath(cells));
  ctx.restore();
}
