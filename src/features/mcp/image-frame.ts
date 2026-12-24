import type { Bounds, Cell } from '../../models/map.ts';
import { exportBase, exportFrame, type ExportFrame, type ExportMode } from '../export/frame.ts';
import { CANVAS_METRICS } from '../canvas/metrics.ts';
import type { RenderArgs } from './render.ts';

export const imageSizes = { 小: 512, 中: 768, 大: 1440, 特大: 4096 };
export type ImageSize = keyof typeof imageSizes;
export interface PixelRect {
  p1: Cell;
  p2: Cell;
}
export interface ImageView {
  frame: ExportFrame;
  imageSize: ImageSize;
  center?: Cell;
  cropSize?: Pick<Bounds, 'width' | 'height'>;
}

/**
 * 最終的な画素密度を図面の標準倍率に対する百分率に直す。
 * @param mode 図面種別
 * @param scale 基準セルの画素数
 * @returns 応答用に小数第2位まで丸めた実効倍率
 */
export function effectiveZoomPercent(mode: ExportMode, scale: number): number {
  return Math.round((scale / exportBase(mode)) * 10000) / 100;
}

/**
 * 一点または対角点が実画像に収まるか確かめる。
 * @param point PNG上の座標
 * @param frame 画像寸法
 * @returns なし
 */
export function checkImagePoint({ x, y }: Cell, { width, height }: Pick<ExportFrame, 'width' | 'height'>): void {
  if (!(x >= 0 && x < width && y >= 0 && y < height)) {
    throw new Error(`指定位置が画像の外にあります。0 ≤ x < ${width}、0 ≤ y < ${height} の範囲で指定してください。`);
  }
}

/**
 * 対角の2画素の中心間を直線で測る。
 * @param rect 検査済みの対角点
 * @param metersPerPixel 元画像の1画素当たりの距離
 * @returns 直線距離（m）
 */
export function pixelDistanceMeters({ p1, p2 }: PixelRect, metersPerPixel: number): number {
  return Math.hypot(p2.x - p1.x, p2.y - p1.y) * metersPerPixel;
}

/**
 * 画像内の対角2画素を両端込みの矩形にする。
 * @param rect 対角点
 * @param frame 元画像
 * @returns 左上と寸法
 */
export function pixelRect({ p1, p2 }: PixelRect, frame: ExportFrame): Bounds {
  for (const point of [p1, p2]) {
    checkImagePoint(point, frame);
    if (!Number.isInteger(point.x) || !Number.isInteger(point.y)) {
      throw new Error('画像内の整数画素を指定してください。');
    }
  }
  return {
    x: Math.min(p1.x, p2.x),
    y: Math.min(p1.y, p2.y),
    width: Math.abs(p1.x - p2.x) + 1,
    height: Math.abs(p1.y - p2.y) + 1,
  };
}

/**
 * 元画像から基準セル矩形を復元する。
 * @param frame 描画条件
 * @param pixels PNG上の矩形
 * @returns 図面の矩形
 */
export function diagramArea({ area, scale }: ExportFrame, pixels: Bounds): Bounds {
  return {
    x: area.x + pixels.x / scale,
    y: area.y + pixels.y / scale,
    width: pixels.width / scale,
    height: pixels.height / scale,
  };
}

/**
 * 初回と再描画の入力を解決する。
 * @param mode 図面種別
 * @param doc 寸法
 * @param args 要求
 * @param center 場所・コメントの中心
 * @param source 元画像
 * @returns 表示条件
 */
export function imageView(
  mode: ExportMode,
  doc: { cols: number; rows: number },
  args: RenderArgs,
  center?: Cell,
  source?: ImageView,
): ImageView {
  const { area, viewport, point, rect, zoom } = args;
  const limits = CANVAS_METRICS.zoom;
  if (Number(!!source) + Number(!!area) + Number(!!viewport) + Number(!!center) + Number(args.kind === 'whole') !== 1) {
    throw new Error('全体・矩形・表示範囲・中心・元画像のいずれか一つを指定してください。');
  }
  if ((point || rect) && !source) {
    throw new Error('画素指定にはrenderIdが必要です。');
  }
  if (rect && (point || zoom !== undefined)) {
    throw new Error('rectとpoint・zoomは併用できません。');
  }
  if (zoom !== undefined && !center && !source) {
    throw new Error('zoomは中心指定または再レンダーで指定してください。');
  }
  const imageSize = args.imageSize ?? source?.imageSize ?? '中';
  const limit = imageSizes[imageSize];
  const base = exportBase(mode);
  /**
   * 指定範囲の縦横比を保って目標寸法に収める。
   * @param box 範囲
   * @param density 希望画素密度
   * @returns 出力枠
   */
  function fit(box: Bounds, density: number): ExportFrame {
    const scale = Math.min(density, limit / Math.max(box.width, box.height));
    // 細長い範囲を縮小しても短辺に最低1画素を割り当てる。
    const area = { ...box, width: Math.max(box.width, 1 / scale), height: Math.max(box.height, 1 / scale) };
    return exportFrame(mode, doc, { kind: 'view', view: { area, scale } });
  }
  if (viewport) {
    if (!viewport.pixelsPerCell) {
      throw new Error('取得済みviewportのpixelsPerCellが必要です。');
    }
    const view = { area: viewport.area, scale: viewport.pixelsPerCell };
    return {
      imageSize,
      frame: args.imageSize ? fit(view.area, view.scale) : exportFrame(mode, doc, { kind: 'view', view }),
    };
  }
  if (area) {
    exportFrame(mode, doc, { kind: 'area', area });
    return { imageSize, frame: fit(area, base) };
  }
  if (args.kind === 'whole') {
    return { imageSize, frame: fit({ x: 0, y: 0, width: doc.cols, height: doc.rows }, base) };
  }
  if (source) {
    const prev = source.frame;
    if (rect) {
      const box = diagramArea(prev, pixelRect(rect, prev));
      return { imageSize, frame: fit(box, limits.max * base) };
    }
    if (!point && zoom === undefined && !args.imageSize) {
      return source;
    }
    if (point) {
      checkImagePoint(point, prev);
      center = { x: prev.area.x + point.x / prev.scale, y: prev.area.y + point.y / prev.scale };
    } else {
      center = source.center ?? { x: prev.area.x + prev.area.width / 2, y: prev.area.y + prev.area.height / 2 };
    }
  }
  if (!center) {
    throw new Error('描画中心がありません。');
  }
  const initial = source?.frame.scale ?? base;
  const scale =
    zoom === undefined
      ? initial
      : zoom === 0
        ? base
        : Math.max(base * limits.min, Math.min(base * limits.max, initial + (zoom * base) / 10));
  // 矩形や表示範囲から寄る場合、正方形に戻すと指定範囲の外まで広がる。
  const cropSize =
    source && !args.imageSize
      ? (source.cropSize ?? (!source.center ? { width: source.frame.width, height: source.frame.height } : undefined))
      : undefined;
  const shrink = cropSize ? Math.min(1, limit / Math.max(cropSize.width, cropSize.height)) : 1;
  const halfWidth = ((cropSize?.width ?? limit) * shrink) / (2 * scale);
  const halfHeight = ((cropSize?.height ?? limit) * shrink) / (2 * scale);
  const x = Math.max(0, center.x - halfWidth);
  const y = Math.max(0, center.y - halfHeight);
  const width = Math.min(doc.cols, center.x + halfWidth) - x;
  const height = Math.min(doc.rows, center.y + halfHeight) - y;
  if (width <= 0 || height <= 0) {
    throw new Error('描画範囲が図面外です。画像を取得し直してください。');
  }
  return { imageSize, center, cropSize, frame: fit({ x, y, width, height }, scale) };
}
