import type { Bounds, Cell, CellKey, GridPoint } from '../../models/map.ts';
import { bounds, position } from '../../utils/grid.ts';
import { CANVAS_METRICS, canvasOrigin, exportFooterHeight, exportScale } from '../canvas/metrics.ts';

import { drawExportCompass } from './compass.ts';
import { drawExportFooter, type ExportSummary } from './footer.ts';

export type ExportMode = 'world' | 'region' | 'floorplan';
const REGION_DETAIL_MAX_CELLS = 120;
export const CENTER_SIZES = {
  world: { 近傍: 16, 周辺: 24, 広域: 48 },
  region: { 近傍: 12, 周辺: 24, 広域: 48 },
  floorplan: { 近傍: 12, 周辺: 24, 広域: 36 },
} as const;
export interface ExportFrame {
  area: Bounds;
  scale: number;
  width: number;
  height: number;
  footer: number;
  coordinates: boolean;
  brand: boolean;
  compass: boolean;
  /** フッター込みの保存寸法と、描画時の1pxに対する出力画素数。 */
  pixels: { width: number; height: number; ratio: number };
}
export interface ExportView {
  area: Bounds;
  scale: number;
  center?: Cell;
}
export type FrameRequest =
  | { kind: 'whole' }
  | { kind: 'area'; area: Bounds }
  | { kind: 'view'; view: ExportView }
  | { kind: 'center'; center: Cell; size: keyof typeof CENTER_SIZES.world; zoom: number };

/**
 * キャンバスから定規を除いた可視範囲を基準セルで取得する。
 * @param stage スクロール領域
 * @param scale セル画素数
 * @param center 選択中心
 * @returns 現在の表示範囲
 */
export function exportView(stage: HTMLElement, scale: number, center?: Cell): ExportView {
  const origin = canvasOrigin({ x: stage.scrollLeft, y: stage.scrollTop });
  const ruler = CANVAS_METRICS.rulerPx;
  return {
    scale,
    center,
    area: {
      x: (ruler - origin.x) / scale,
      y: (ruler - origin.y) / scale,
      width: (stage.clientWidth - ruler) / scale,
      height: (stage.clientHeight - ruler) / scale,
    },
  };
}

/**
 * 形状の外接矩形の中心を基準セルへ換算する。
 * @param item セル形状
 * @param division 分割数
 * @returns 選択中心
 */
export function shapeCenter(item: { cells: CellKey[]; origin?: GridPoint }, division: number): Cell {
  const b = bounds(item.cells);
  const p = item.origin ? position(item.origin, division) : { x: 0, y: 0 };
  return { x: (p.x + b.x + b.width / 2) / division, y: (p.y + b.y + b.height / 2) / division };
}

/**
 * 原寸での基準セル幅を返す。
 * @param mode 図面
 * @returns 画素数
 */
export function exportBase(mode: ExportMode): number {
  return mode === 'world' ? 16 : CANVAS_METRICS.baseCellPx;
}

/**
 * 出力要求を描画矩形・倍率・画像寸法へ解決する。
 * @param mode 編集モード
 * @param doc 地図寸法
 * @param request 範囲の指定
 * @param options 本体の出力倍率と付加表示
 * @returns 描画条件
 */
export function exportFrame(
  mode: ExportMode,
  doc: { cols: number; rows: number },
  request: FrameRequest,
  options: {
    includeHighResolution?: boolean;
    includeCoordinates?: boolean;
    includeBrand?: boolean;
    includeCompass?: boolean;
    zoom?: number;
  } = {},
): ExportFrame {
  const base = exportBase(mode);
  const max = CANVAS_METRICS.export.maxImagePx;
  let area = { x: 0, y: 0, width: doc.cols, height: doc.rows };
  let scale: number = base;
  switch (request.kind) {
    case 'whole':
      break;
    case 'area':
      area = request.area;
      if (mode === 'region' && (area.width > REGION_DETAIL_MAX_CELLS || area.height > REGION_DETAIL_MAX_CELLS)) {
        throw new Error(`詳細PNGは${REGION_DETAIL_MAX_CELLS}列・行以内で指定してください。`);
      }
      if (
        !Object.values(area).every(Number.isInteger) ||
        area.x < 0 ||
        area.y < 0 ||
        area.x + area.width > doc.cols ||
        area.y + area.height > doc.rows
      ) {
        throw new Error('指定範囲が図面の外にあります。');
      }
      break;
    case 'view':
      area = request.view.area;
      scale = request.view.scale;
      break;
    case 'center': {
      const side = CENTER_SIZES[mode][request.size];
      area = { x: request.center.x - side / 2, y: request.center.y - side / 2, width: side, height: side };
      scale = base * request.zoom;
      break;
    }
  }
  if (options.zoom !== undefined) {
    if (!Number.isFinite(options.zoom) || options.zoom <= 0) {
      throw new Error('倍率が範囲外です。');
    }
    scale = base * options.zoom;
  }
  const coordinates = mode !== 'floorplan' && !!options.includeCoordinates;
  const brand = !!options.includeBrand;
  const includeFooter = coordinates || brand;
  if (options.zoom !== undefined || request.kind === 'whole') {
    scale = exportScale(area.width, area.height, scale, includeFooter);
  }
  let width = Math.round(area.width * scale);
  let height = Math.round(area.height * scale);
  const footer = includeFooter ? exportFooterHeight(width) : 0;
  if (
    ![...Object.values(area), scale, width, height].every(Number.isFinite) ||
    scale <= 0 ||
    width < 1 ||
    height < 1 ||
    width > max ||
    height + footer > max
  ) {
    throw new Error('出力寸法が範囲外です。範囲または倍率を確認してください。');
  }
  // 文字・方眼の表示判定は通常の倍率を使う。小数の範囲は丸め誤差も拡大しないよう保存時にだけ丸める。
  let ratio = 1;
  if (options.includeHighResolution && Math.max(width, height + footer) < max) {
    width = area.width * scale;
    height = area.height * scale;
    ratio = max / Math.max(width, height + footer);
  }
  const pixels = { width: Math.round(width * ratio), height: Math.round((height + footer) * ratio), ratio };
  return { area, scale, width, height, footer, coordinates, brand, compass: options.includeCompass ?? false, pixels };
}

/**
 * 指定矩形をクリップしてPNGへ変換する。
 * @param frame 描画条件
 * @param draw 図面描画
 * @param summary フッターの概要
 * @returns PNG
 */
export async function renderPNG(
  frame: ExportFrame,
  draw: (ctx: CanvasRenderingContext2D, scale: number, ox: number, oy: number) => void,
  summary: ExportSummary,
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  const { width, height, ratio } = frame.pixels;
  canvas.width = width;
  canvas.height = height;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('PNGを描画できません。');
    }
    ctx.scale(ratio, ratio);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width / ratio, Math.round(frame.height * ratio) / ratio);
    ctx.clip();
    draw(ctx, frame.scale, -frame.area.x * frame.scale, -frame.area.y * frame.scale);
    ctx.restore();
    if (frame.compass) {
      await drawExportCompass(ctx, frame.width, frame.height, summary.north);
    }
    if (frame.footer) {
      await drawExportFooter(ctx, frame, summary);
    }
    const blob = await new Promise<Blob | null>(
      /**
       * PNGを受け取る。
       * @param resolve 完了通知
       * @returns なし
       */
      resolve => canvas.toBlob(resolve, 'image/png'),
    );
    if (!blob) {
      throw new Error('PNGを生成できません。');
    }
    return blob;
  } finally {
    canvas.width = canvas.height = 0;
  }
}
