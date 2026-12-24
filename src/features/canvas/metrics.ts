import type { Cell } from '../../models/map.ts';

/** 描画・選択・吸着の共通寸法。PxはCSS画素、BasePxは100%表示時の画素、Metersは間取りの実寸。 */
export const CANVAS_METRICS = {
  baseCellPx: 32,
  rulerPx: 32,
  viewMarginPx: 480,
  zoom: { min: 0.002, max: 3 },
  stroke: { gridPx: 1, outlinePx: 1.5, textPx: 3, terrainMinPx: 0.5, cellBleedPx: 0.25 },
  text: {
    minVisiblePx: 7,
    paddingPx: 4,
    subtitleRatio: 0.6,
    subtitleStrokeMinPx: 1,
    subtitleStrokeMaxPx: 3,
    subtitleStrokeDivisor: 6,
    objectStrokeMinPx: 1,
    objectStrokeDivisor: 8,
  },
  wall: {
    fillColor: '#6f9fc9',
    borderColor: '#171b20',
    thicknessMeters: 6 / 32,
    borderBasePx: 1,
    minHitRadiusPx: 7,
    hitPaddingPx: 4,
    snapPx: 8,
    maxSnapMeters: 0.25,
  },
  objectSnap: { snapPx: 8, maxSnapMeters: 0.25, gridRoundingCells: 0.5 },
  handles: {
    resize: { sizePx: 10, paddingPx: 5 },
    fixture: { sizePx: 8, paddingPx: 3 },
    wallStart: { sizePx: 6, paddingPx: 0 },
  },
  entrance: { radiusBasePx: 8, numberBasePx: 8, minStrokePx: 0.75, minHitRadiusPx: 6, hitPaddingPx: 2 },
  direction: {
    radiusBasePx: 6,
    minRadiusPx: 3,
    placementRadiusBasePx: 6.75,
    minHitRadiusPx: 6,
    hitPaddingBasePx: 1,
    minStrokePx: 1.5,
    strokeBasePx: 32 / 24,
    selectionRadiusBasePx: 8,
    selectionMinRadiusPx: 6,
    selectionPaddingPx: 3,
    gapBasePx: 4,
    minGapPx: 4,
    warningBasePx: 13,
    warningMinPx: 10,
  },
  pen: { anchorSizePx: 8, handleRadiusPx: 2.5, closeRadiusPx: 8, closeHitRadiusPx: 10 },
  patterns: {
    trackSpacingBasePx: 8,
    lineBasePx: 1,
    connectionLineBasePx: 2,
    connectionMinLinePx: 1,
    connectionArrowBasePx: 32 / 14,
    connectionArrowMinPx: 2,
    connectionNumberMinPx: 7,
  },
  route: { radiusPx: 9, strokePx: 2, fontPx: 11 },
  export: { maxImagePx: 4096, footerPx: 48, footerBaseWidthPx: 1024 },
} as const;

/**
 * ズーム倍率を基準セルのCSS画素数へ換算する。
 * @param zoom 倍率
 * @returns 基準セル画素数
 */
export function cellPixels(zoom: number): number {
  return CANVAS_METRICS.baseCellPx * zoom;
}
/**
 * 100%表示の寸法を現在のCSS画素へ換算する。
 * @param basePx 100%時の画素
 * @param scale 基準セル画素数
 * @returns 現在の画素数
 */
export function scaledPixels(basePx: number, scale: number): number {
  return (basePx * scale) / CANVAS_METRICS.baseCellPx;
}
/**
 * 分割セル1個をCSS画素へ換算する。
 * @param scale 基準セル画素数
 * @param division 分割数
 * @returns 分割セル画素数
 */
export function gridPixels(scale: number, division: number): number {
  return scale / division;
}
/**
 * 方眼の間隔が6画素以上になる分割数を返す。
 * @param scale 基準セルの画素幅
 * @param division 元の分割数
 * @returns 非表示は0、基準線のみは1、分割線も描く場合は元の分割数
 */
export function visibleGridDivision(scale: number, division: number): number {
  if (scale < 6) {
    return 0;
  }
  return gridPixels(scale, division) >= 6 ? division : 1;
}
/**
 * CSS画素の距離を分割セルへ換算する。
 * @param pixels CSS画素距離
 * @param scale 基準セル画素数
 * @param division 分割数
 * @returns 分割セル距離
 */
export function pixelsToGrid(pixels: number, scale: number, division: number): number {
  return pixels / gridPixels(scale, division);
}
/**
 * 保存された文字サイズを分割座標上の文字高へ換算する。
 * @param fontSize 保存サイズ
 * @param division 分割数
 * @returns 分割座標の文字高
 */
export function fontGridSize(fontSize: number, division: number): number {
  return (fontSize * division) / CANVAS_METRICS.baseCellPx;
}
/**
 * 文字の補足の縁取り幅を求める。
 * @param size 補足文字のCSS画素数
 * @returns CSS画素の線幅
 */
export function subtitleStroke(size: number): number {
  const m = CANVAS_METRICS.text;
  return Math.min(m.subtitleStrokeMaxPx, Math.max(m.subtitleStrokeMinPx, size / m.subtitleStrokeDivisor));
}
/**
 * 家具名の縁取り幅を求める。
 * @param size 文字のCSS画素数
 * @returns CSS画素の線幅
 */
export function objectTextStroke(size: number): number {
  const m = CANVAS_METRICS.text;
  return Math.max(m.objectStrokeMinPx, size / m.objectStrokeDivisor);
}
/**
 * 壁の描画幅と操作範囲を同時に求める。吸着範囲は中心線から表面までの距離を必ず含む。
 * @param scale 1mのCSS画素数
 * @param division 分割数
 * @returns 描画・選択・吸着の寸法
 */
export function wallMetrics(scale: number, division = 1) {
  const m = CANVAS_METRICS.wall;
  const widthPx = m.thicknessMeters * scale;
  const borderPx = scaledPixels(m.borderBasePx, scale);
  const halfCells = (m.thicknessMeters * division) / 2;
  return {
    widthPx,
    borderPx,
    insidePx: widthPx - borderPx * 2,
    halfCells,
    hitRadiusPx: Math.max(m.minHitRadiusPx, widthPx / 2 + m.hitPaddingPx),
    snapCells: Math.max(halfCells, Math.min(m.maxSnapMeters, m.snapPx / scale) * division),
  };
}
/**
 * ハンドルの描画半径とクリック範囲を同じ定義から求める。
 * @param kind ハンドルの種類
 * @returns 固定CSS画素の描画・判定寸法
 */
export function handleMetrics(kind: keyof typeof CANVAS_METRICS.handles = 'resize') {
  const m = CANVAS_METRICS.handles[kind];
  return { sizePx: m.sizePx, halfPx: m.sizePx / 2, hitHalfPx: m.sizePx / 2 + m.paddingPx };
}
/**
 * ハンドルの画面上の矩形と操作余白にポインターが入るか調べる。
 * @param dxPx 横距離CSS画素
 * @param dyPx 縦距離CSS画素
 * @param kind ハンドル種類
 * @returns 操作範囲内か
 */
export function handleHit(dxPx: number, dyPx: number, kind: keyof typeof CANVAS_METRICS.handles = 'resize'): boolean {
  const m = handleMetrics(kind);
  return Math.abs(dxPx) <= m.hitHalfPx && Math.abs(dyPx) <= m.hitHalfPx;
}
/**
 * 出入り口の三角形・文字・選択範囲を同時に求める。選択範囲は三角形の角も含む。
 * @param scale 基準セル画素数
 * @returns CSS画素の寸法
 */
export function entranceMetrics(scale: number) {
  const m = CANVAS_METRICS.entrance;
  const radiusPx = scaledPixels(m.radiusBasePx, scale);
  return {
    radiusPx,
    fontPx: scaledPixels(m.numberBasePx, scale),
    strokePx: Math.max(m.minStrokePx, scaledPixels(1, scale)),
    hitRadiusPx: Math.max(m.minHitRadiusPx, Math.SQRT2 * radiusPx + m.hitPaddingPx),
  };
}
/**
 * 行き先の描画・選択・ラベル間隔を同時に求める。
 * @param scale 基準セル画素数
 * @returns CSS画素の寸法
 */
export function directionMetrics(scale: number) {
  const m = CANVAS_METRICS.direction;
  const radiusPx = Math.max(m.minRadiusPx, scaledPixels(m.radiusBasePx, scale));
  return {
    radiusPx,
    hitRadiusPx: Math.max(m.minHitRadiusPx, radiusPx + scaledPixels(m.hitPaddingBasePx, scale)),
    strokePx: Math.max(m.minStrokePx, scaledPixels(m.strokeBasePx, scale)),
    selectionRadiusPx:
      Math.max(m.selectionMinRadiusPx, scaledPixels(m.selectionRadiusBasePx, scale)) + m.selectionPaddingPx,
    gapPx: radiusPx + Math.max(m.minGapPx, scaledPixels(m.gapBasePx, scale)),
    warningFontPx: Math.max(m.warningMinPx, scaledPixels(m.warningBasePx, scale)),
  };
}
/**
 * 表示原点をスクロール位置から求める。
 * @param scroll CSS画素のスクロール位置
 * @returns 定規・余白を含む描画原点
 */
export function canvasOrigin(scroll: Cell): Cell {
  const inset = CANVAS_METRICS.rulerPx + CANVAS_METRICS.viewMarginPx;
  return { x: inset - scroll.x, y: inset - scroll.y };
}
/**
 * キャンバス内CSS位置を小数の分割座標へ換算する。DPRは操作座標には掛けない。
 * @param at キャンバス内CSS位置
 * @param scroll スクロール位置
 * @param scale 基準セル画素数
 * @param division 分割数
 * @returns 小数の分割座標
 */
export function canvasToGrid(at: Cell, scroll: Cell, scale: number, division: number): Cell {
  const origin = canvasOrigin(scroll);
  const step = gridPixels(scale, division);
  return { x: (at.x - origin.x) / step, y: (at.y - origin.y) / step };
}
/**
 * CSS画素のキャンバス表示寸法をDPR付き描画バッファへ換算する。
 * @param width CSS幅
 * @param height CSS高さ
 * @param dpr デバイス画素比
 * @returns 描画バッファ寸法と倍率
 */
export function canvasBufferSize(width: number, height: number, dpr: number) {
  const ratio = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  return { width: Math.round(width * ratio), height: Math.round(height * ratio), ratio };
}
/**
 * 出力幅に比例するフッターの高さを求める。
 * @param width 出力幅（整数画素）
 * @returns 最低48pxの高さ
 */
export function exportFooterHeight(width: number): number {
  const { footerPx, footerBaseWidthPx } = CANVAS_METRICS.export;
  return Math.round(footerPx * Math.max(1, width / footerBaseWidthPx));
}

/**
 * 選択範囲の縦横比を保ち、フッターを含む画像を上限内へ収める。
 * @param cols 基準列数
 * @param rows 基準行数
 * @param requested 指定した基準セル幅
 * @param includeFooter フッターの有無
 * @returns 基準セル当たりのPNG画素数
 */
export function exportScale(cols: number, rows: number, requested: number, includeFooter: boolean): number {
  const { maxImagePx: max, footerPx, footerBaseWidthPx } = CANVAS_METRICS.export;
  const scale = Math.min(requested, max / cols, (max - (includeFooter ? footerPx : 0)) / rows);
  if (!includeFooter || Math.round(rows * scale) + exportFooterHeight(Math.round(cols * scale)) <= max) {
    return scale;
  }
  // 図面高と幅に比例するフッター高を合わせて収め、両者の丸めで上限を超える場合だけ補正する。
  const fit = Math.min(scale, max / (rows + (cols * footerPx) / footerBaseWidthPx));
  const available = max - exportFooterHeight(Math.round(cols * fit));
  return Math.round(rows * fit) > available ? available / rows : fit;
}

/**
 * 設置物同士の吸着距離を分割座標で求める。小数位置をグリッドへ丸める誤差を拡大時も補正できる。
 * @param scale 1mのCSS画素数
 * @param division 分割数
 * @returns 分割セル単位の吸着距離
 */
export function objectSnapDistance(scale: number, division: number): number {
  const m = CANVAS_METRICS.objectSnap;
  return Math.max(m.gridRoundingCells, Math.min(m.maxSnapMeters, m.snapPx / scale) * division);
}
