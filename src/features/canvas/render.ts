/**
 * @file 図面と配置物の輪郭・選択表示を描く。
 * @see [描画キャッシュ・共通寸法](../../../docs/specs/L4/ui.render-cache.md)
 */
import { drawDraft, type DraftLayer } from '../draft-images/render.ts';
import { filteredOpacity } from '../selection-filter/model.ts';
import { drawingSurface, drawingContext, type CanvasSurface } from './surface.ts';
import { fitLabelLine, labelLength } from '../labels/fit.ts';
import type { DrawingContent } from '../export/content.ts';
import { drawTunnels } from '../tunnel/render.ts';
import { drawTrackLines } from '../track/render.ts';
import {
  CANVAS_METRICS,
  scaledPixels,
  entranceMetrics,
  directionMetrics,
  gridPixels,
  visibleGridDivision,
  handleMetrics,
  subtitleStroke,
} from './metrics.ts';
import { drawDirectionName } from '../directions/appearance.ts';
import { SUBTITLE_SCALE } from '../labels/defaults.ts';
import { retainImage, touchImage, forgetImage, clearImageBudget, releaseCanvasSurface } from './image-budget.ts';
import { cancelRasterWork, requestRaster } from './raster.ts';
import { drawStairs, drawTerrainCells, drawTracks } from './terrain-paint.ts';
export { drawStairs, drawTracks } from './terrain-paint.ts';
import { shapePaths, facilityFillPath, trimmedPath } from './shape-paths.ts';
import { shapeBounds } from '../placed-assets/shape-bounds.ts';
import { drawNameRanges } from '../labels/appearance.ts';
import { drawNameText, subtitlePosition, type Writing } from '../labels/writing.ts';
import { mapBlocks, reuseMapBlocks, type MapBlock } from './map-blocks.ts';
import type { Landscape } from '../brush/environment.ts';
import {
  PAINTS,
  STATION_COLOR,
  type Bounds,
  type Division,
  type CellKey,
  type Facility,
  type GridPoint,
  type MapDrawing,
  type NameRange,
  type Cell,
} from '../../models/map.ts';
import { cell, columnName, key, position } from '../../utils/grid.ts';
import { facilityCells } from '../map/document.ts';

const HIGHLIGHTED_STATION_COLOR = '#41e2ff';

/**
 * セル集合の外周を描く。
 * @param ctx 描画先
 * @param cells 集合
 * @param step セル画素
 * @param x 横原点
 * @param y 縦原点
 * @param color 色
 * @param edge 実寸に補正した外周
 * @returns なし
 */
export function outline(
  ctx: CanvasRenderingContext2D,
  cells: CellKey[],
  step: number,
  x: number,
  y: number,
  color: string,
  edge?: Path2D,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(step, step);
  ctx.strokeStyle = color;
  ctx.lineWidth = CANVAS_METRICS.stroke.outlinePx / step;
  ctx.stroke(edge ?? shapePaths(cells).edge);
  ctx.restore();
}
/**
 * 原点を持つ施設・設置物も相対形状のまま選択輪郭を描く。
 * @param ctx 描画先
 * @param item 対象
 * @param division 分割数
 * @param step セル画素
 * @param ox 横原点
 * @param oy 縦原点
 * @param color 輪郭色
 * @returns なし
 */
export function outlineShape(
  ctx: CanvasRenderingContext2D,
  item: { cells: CellKey[]; origin?: GridPoint; rectTrim?: { right: number; bottom: number } },
  division: number,
  step: number,
  ox: number,
  oy: number,
  color: string,
): void {
  const p = item.origin ? position(item.origin, division) : { x: 0, y: 0 };
  outline(ctx, item.cells, step, ox + p.x * step, oy + p.y * step, color, trimmedPath(item));
}
/**
 * 矩形の角へ選択表示を描く。
 * @param ctx 描画先
 * @param area 矩形の外形
 * @param step セル画素
 * @param ox 横原点
 * @param oy 縦原点
 * @param color 選択色
 * @returns なし
 */
export function drawSelectionCorner(
  ctx: CanvasRenderingContext2D,
  area: Bounds,
  step: number,
  ox: number,
  oy: number,
  color = '#2d7252',
): void {
  const right = ox + (area.x + area.width) * step;
  const top = oy + area.y * step;
  const handle = handleMetrics();
  ctx.fillStyle = color;
  ctx.fillRect(right - handle.halfPx, top + area.height * step - handle.halfPx, handle.sizePx, handle.sizePx);
}
/**
 * 名称本文の表示文字と画面上の範囲を求める。
 * @param ctx 文字計測先
 * @param name 名称
 * @param p 表示点
 * @param fontSize 文字サイズ
 * @param b 表示範囲
 * @param doc 分割数
 * @param scale 基準セル画素
 * @param ox 横原点
 * @param oy 縦原点
 * @param writing 文字方向
 * @param kind 施設の種類
 * @returns 表示範囲と描画設定、非表示ならnull
 */
export function labelLayout(
  ctx: CanvasRenderingContext2D,
  name: string,
  p: GridPoint,
  fontSize: number,
  b: Bounds,
  doc: Pick<MapDrawing, 'division'>,
  scale: number,
  ox: number,
  oy: number,
  writing?: Writing,
  kind?: Facility['kind'],
): { text: string; size: number; available: number; x: number; y: number; width: number; height: number } | null {
  if (!name || scaledPixels(fontSize, scale) < CANVAS_METRICS.text.minVisiblePx) {
    return null;
  }
  const at = position(p, doc.division);
  const step = scale / doc.division;
  const size = scaledPixels(fontSize, scale);
  const available = kind === 'station' ? Infinity : labelLength(b, step, writing);
  ctx.save();
  ctx.font = `500 ${size}px system-ui, sans-serif`;
  const { text, width, height } = fitLabelLine(ctx, name, available, size, writing);
  ctx.restore();
  return { text, size, available, x: ox + at.x * step, y: oy + at.y * step, width, height };
}
/**
 * 名称と補足の描画文字・中心・寸法を求める。
 * @param ctx 計測先
 * @param item 表示属性
 * @param area 図面上の外接範囲
 * @param doc 図面
 * @param scale 基準セル画素
 * @param ox 横原点
 * @param oy 縦原点
 * @param kind 施設の種別
 * @returns 表示する行
 */
export function labelLines(
  ctx: CanvasRenderingContext2D,
  item: Pick<NameRange, 'name' | 'label' | 'fontSize' | 'writing' | 'subtitle'>,
  area: Bounds,
  doc: Pick<MapDrawing, 'division'>,
  scale: number,
  ox: number,
  oy: number,
  kind?: Facility['kind'],
) {
  const title = labelLayout(ctx, item.name, item.label, item.fontSize, area, doc, scale, ox, oy, item.writing, kind);
  if (!title) {
    return [];
  }
  const lines = [{ ...title, stroke: CANVAS_METRICS.stroke.textPx as number }];
  if (!item.subtitle) {
    return lines;
  }
  const size = title.size * SUBTITLE_SCALE;
  const stroke = subtitleStroke(size);
  const at = subtitlePosition(title, title.size, item.writing);
  ctx.save();
  ctx.font = `500 ${size}px system-ui, sans-serif`;
  const note = fitLabelLine(ctx, item.subtitle, title.available, size, item.writing);
  ctx.restore();
  if (!note.text) {
    return lines;
  }
  if (kind === 'facility') {
    const step = scale / doc.division;
    const x = at.x - ox;
    const y = at.y - oy;
    if (
      x - (note.width + stroke) / 2 < area.x * step ||
      x + (note.width + stroke) / 2 > (area.x + area.width) * step ||
      y - (note.height + stroke) / 2 < area.y * step ||
      y + (note.height + stroke) / 2 > (area.y + area.height) * step
    ) {
      return lines;
    }
  }
  lines.push({ ...note, ...at, size, stroke, available: title.available });
  return lines;
}
/**
 * 名称または補足の表示矩形で選択する。
 * @param ctx 計測先
 * @param item 名称範囲・施設・駅
 * @param division 分割数
 * @param scale 基準セル画素
 * @param at 分割セル座標
 * @returns 表示中の文字に当たるか
 */
export function drawnLabelHit(
  ctx: CanvasRenderingContext2D,
  item: NameRange | Facility,
  division: Division,
  scale: number,
  at: Cell,
): boolean {
  const bounds = shapeBounds(item.cells);
  const origin = 'origin' in item ? position(item.origin, division) : { x: 0, y: 0 };
  const area = { ...bounds, x: bounds.x + origin.x, y: bounds.y + origin.y };
  const step = scale / division;
  for (const line of labelLines(ctx, item, area, { division }, scale, 0, 0, 'kind' in item ? item.kind : undefined)) {
    if (
      line.text &&
      Math.abs(at.x * step - line.x) <= line.width / 2 &&
      Math.abs(at.y * step - line.y) <= line.height / 2
    ) {
      return true;
    }
  }
  return false;
}
/**
 * 中央基準のラベルを描く。
 * @param ctx 描画先
 * @param name 名称
 * @param p 表示点
 * @param fontSize サイズ
 * @param b 表示範囲
 * @param doc マップ
 * @param scale 基準セル画素
 * @param ox 横原点
 * @param oy 縦原点
 * @param writing 文字方向
 * @param subtitle 次行の補足
 * @param kind 施設の種類
 * @returns なし
 */
export function drawLabel(
  ctx: CanvasRenderingContext2D,
  name: string,
  p: GridPoint,
  fontSize: number,
  b: Bounds,
  doc: Pick<MapDrawing, 'division'>,
  scale: number,
  ox: number,
  oy: number,
  writing?: Writing,
  subtitle?: string,
  kind?: Facility['kind'],
): void {
  const lines = labelLines(ctx, { name, label: p, fontSize, writing, subtitle }, b, doc, scale, ox, oy, kind);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = '#ffffffcc';
  ctx.fillStyle = '#242722';
  for (const line of lines) {
    ctx.font = `500 ${line.size}px system-ui, sans-serif`;
    ctx.lineWidth = line.stroke;
    drawNameText(ctx, line.text, line.x, line.y, line.size, writing);
  }
}
/**
 * 施設境界の出入り口を外向きの塗り・抜き三角で描く。
 * @param ctx 描画先
 * @param facility 施設
 * @param doc マップ
 * @param scale 基準セル画素
 * @param ox 横原点
 * @param oy 縦原点
 * @returns なし
 */
function drawEntrances(
  ctx: CanvasRenderingContext2D,
  facility: Facility,
  doc: Pick<MapDrawing, 'division'>,
  scale: number,
  ox: number,
  oy: number,
): void {
  const origin = position(facility.origin, doc.division);
  for (let index = 0; index < facility.entrances.length; index++) {
    const entrance = facility.entrances[index];
    drawEntranceMarker(
      ctx,
      ox + (origin.x / doc.division + entrance.x) * scale,
      oy + (origin.y / doc.division + entrance.y) * scale,
      entrance.side,
      index + 1,
      scale,
    );
  }
}
/**
 * 主・副を番号付きの塗り・抜き三角で描く。道路接続状態は表示に使わない。
 * @param ctx 描画先
 * @param x 横位置
 * @param y 縦位置
 * @param side 向き
 * @param number 番号
 * @param scale セル画素
 * @returns なし
 */
export function drawEntranceMarker(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  side: import('../../models/map.ts').Edge,
  number: number,
  scale: number,
): void {
  const metrics = entranceMetrics(scale);
  const r = metrics.radiusPx;
  const dx = side === 'right' ? 1 : side === 'left' ? -1 : 0;
  const dy = side === 'bottom' ? 1 : side === 'top' ? -1 : 0;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + dx * r, y + dy * r);
  ctx.lineTo(x - dx * r + dy * r, y - dy * r - dx * r);
  ctx.lineTo(x - dx * r - dy * r, y - dy * r + dx * r);
  ctx.closePath();
  ctx.fillStyle = number === 1 ? '#343e31' : '#fffef9';
  ctx.strokeStyle = '#343e31';
  ctx.lineWidth = metrics.strokePx;
  ctx.fill();
  ctx.stroke();
  ctx.font = `700 ${metrics.fontPx}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = number === 1 ? '#fffef9' : '#343e31';
  ctx.fillText(String(number), x - (dx * r) / 3, y - (dy * r) / 3);
  ctx.restore();
}
/**
 * 表示範囲内の方眼を基準セルと分割セルで描き分ける。
 * @param ctx 描画先
 * @param doc 図面寸法
 * @param scale 基準セルの画素幅
 * @param ox 横原点
 * @param oy 縦原点
 * @returns なし
 */
export function drawGrid(
  ctx: CanvasRenderingContext2D,
  doc: Pick<MapDrawing, 'cols' | 'rows' | 'division'>,
  scale: number,
  ox: number,
  oy: number,
): void {
  const division = visibleGridDivision(scale, doc.division);
  if (!division) {
    return;
  }
  const step = scale / division;
  const transform = ctx.getTransform();
  const width = ctx.canvas.width / Math.abs(transform.a || 1);
  const height = ctx.canvas.height / Math.abs(transform.d || 1);
  const firstX = Math.max(0, Math.floor(-ox / step));
  const lastX = Math.min(doc.cols * division, Math.ceil((width - ox) / step));
  const firstY = Math.max(0, Math.floor(-oy / step));
  const lastY = Math.min(doc.rows * division, Math.ceil((height - oy) / step));
  ctx.lineWidth = CANVAS_METRICS.stroke.gridPx;
  for (let x = firstX; x <= lastX; x++) {
    ctx.strokeStyle = x % division === 0 ? '#858b7b55' : '#aeb5a52a';
    ctx.beginPath();
    ctx.moveTo(ox + x * step, oy);
    ctx.lineTo(ox + x * step, oy + doc.rows * scale);
    ctx.stroke();
  }
  for (let y = firstY; y <= lastY; y++) {
    ctx.strokeStyle = y % division === 0 ? '#858b7b55' : '#aeb5a52a';
    ctx.beginPath();
    ctx.moveTo(ox, oy + y * step);
    ctx.lineTo(ox + doc.cols * scale, oy + y * step);
    ctx.stroke();
  }
}

/**
 * 地図だけを描画する。
 * @param ctx 描画先
 * @param doc 地図
 * @param scale 基準セル画素
 * @param ox 横原点
 * @param oy 縦原点
 * @param display 編集時の方眼指定または画像出力条件
 * @param hiddenTunnelId 編集中に非表示のトンネルID
 * @param hiddenShapeId 下書き表示に置き換える対象ID
 * @param selectedTunnelId 選択中の地域トンネルID
 * @param filter 薄く表示する種類
 * @param draft 編集用の下書き
 * @param highlightedStations 軌道ルート上の駅と入力候補
 * @returns なし
 */
export function drawDocument(
  ctx: CanvasRenderingContext2D,
  doc: MapDrawing,
  scale: number,
  ox: number,
  oy: number,
  display: boolean | DrawingContent,
  hiddenTunnelId?: string,
  hiddenShapeId?: string,
  selectedTunnelId?: string,
  filter?: ReadonlySet<string>,
  draft?: DraftLayer,
  highlightedStations?: ReadonlySet<string>,
): void {
  const content = typeof display === 'boolean' ? undefined : display;
  const grid = content?.includeGrid ?? display === true;
  if (content && !content.includeTracks && (doc.trackLines?.length || Object.keys(doc.tracks).length)) {
    doc = { ...doc, tracks: {}, trackLines: [] };
  }
  ctx.fillStyle = '#fffef9';
  ctx.fillRect(ox, oy, doc.cols * scale, doc.rows * scale);
  if (display === true && draft) {
    drawDraft(ctx, doc, scale, ox, oy, draft);
  }
  if (display === true && scale < 2 && !hiddenShapeId) {
    drawOverview(ctx, doc, scale, ox, oy, filter);
    if (highlightedStations?.size) {
      // 駅の候補が変わるたびに概観のキャッシュを作り直さない。
      const facilities = doc.facilities.filter(
        /**
         * 強調する駅だけを概観に重ねる。
         * @param item 施設または駅
         * @returns 強調対象か
         */
        item => highlightedStations.has(item.id),
      );
      drawPlacedAssets(ctx, { division: doc.division, facilities }, scale, ox, oy, true, filter, highlightedStations);
    }
    drawMarkers();
    return;
  }
  const transform = ctx.getTransform();
  const width = ctx.canvas.width / Math.abs(transform.a || 1);
  const height = ctx.canvas.height / Math.abs(transform.d || 1);
  const area = { x: -ox / scale - 1, y: -oy / scale - 1, width: width / scale + 2, height: height / scale + 2 };
  const index = mapBlocks(doc);
  index.sync();
  const visible = index.view(area);
  for (const block of index.visible(area)) {
    drawMapBlock(ctx, block, doc.division, index.size, scale, ox, oy, filter);
  }
  const labels = hiddenShapeId
    ? visible.labels.filter(
        /**
         * 下書きの元の名称範囲を除く。
         * @param item 名称範囲
         * @returns 描画するか
         */
        item => item.id !== hiddenShapeId,
      )
    : visible.labels;
  const facilities = hiddenShapeId
    ? visible.facilities.filter(
        /**
         * 下書きの元の施設を除く。
         * @param item 施設
         * @returns 描画するか
         */
        item => item.id !== hiddenShapeId,
      )
    : visible.facilities;
  const alpha = ctx.globalAlpha;
  if (filter?.has('name-place')) {
    ctx.globalAlpha *= filteredOpacity;
  }
  drawNameRanges(ctx, labels, doc.division, scale, ox, oy);
  ctx.globalAlpha = alpha * (filter?.has('track') ? filteredOpacity : 1);
  drawTrackLines(ctx, doc, scale, ox, oy);
  ctx.globalAlpha = alpha;
  drawPlacedAssets(
    ctx,
    hiddenShapeId ? { ...visible, facilities } : visible,
    scale,
    ox,
    oy,
    false,
    filter,
    highlightedStations,
  );
  if (grid) {
    drawGrid(ctx, doc, scale, ox, oy);
  }
  if (content?.includeFacilityNames !== false) {
    for (const facility of facilities) {
      ctx.globalAlpha = alpha * facilityOpacity(facility, filter);
      drawFacilityLabel(ctx, facility, doc, scale, ox, oy);
    }
  }
  ctx.globalAlpha = alpha * (filter?.has('name-place') ? filteredOpacity : 1);
  if (content?.includeLabelNames !== false) {
    for (const label of labels) {
      drawLabel(
        ctx,
        label.name,
        label.label,
        label.fontSize,
        shapeBounds(label.cells),
        doc,
        scale,
        ox,
        oy,
        label.writing,
        label.subtitle,
      );
    }
  }
  if (scale >= 12) {
    for (const facility of facilities) {
      ctx.globalAlpha = alpha * facilityOpacity(facility, filter);
      drawEntrances(ctx, facility, doc, scale, ox, oy);
    }
  }
  ctx.globalAlpha = alpha;
  drawMarkers();
  /**
   * 概観と通常倍率で坑口と行き先を同じ条件で描く。
   * @param なし
   * @returns なし
   */
  function drawMarkers(): void {
    const base = ctx.globalAlpha;
    ctx.globalAlpha = base * (filter?.has('tunnel') ? filteredOpacity : 1);
    drawTunnels(ctx, doc, scale, ox, oy, hiddenTunnelId, selectedTunnelId, content?.includeTunnelNames);
    ctx.globalAlpha = base * (filter?.has('direction') ? filteredOpacity : 1);
    drawDirections(ctx, doc, scale, ox, oy, content?.includeDirectionNames);
    ctx.globalAlpha = base;
  }
}
/**
 * 行き先の丸と警告を施設より手前に描き、縮小時も目印を残す。
 * @param ctx 描画先
 * @param doc 地図
 * @param scale 基準セル画素
 * @param ox 横原点
 * @param oy 縦原点
 * @param names 名称表示
 * @returns なし
 */
export function drawDirections(
  ctx: CanvasRenderingContext2D,
  doc: MapDrawing,
  scale: number,
  ox: number,
  oy: number,
  names = true,
): void {
  const step = gridPixels(scale, doc.division);
  const metrics = directionMetrics(scale);
  const radius = metrics.radiusPx;
  ctx.save();
  for (const marker of doc.directions) {
    const at = position(marker.position, doc.division);
    const x = ox + at.x * step;
    const y = oy + at.y * step;
    if (
      !marker.showLabel &&
      (x < -radius * 3 || y < -radius * 3 || x > ctx.canvas.width + radius * 3 || y > ctx.canvas.height + radius * 3)
    ) {
      continue;
    }
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = '#fffef9';
    ctx.fill();
    ctx.strokeStyle = '#263e4c';
    ctx.lineWidth = metrics.strokePx;
    ctx.stroke();
    if (names) {
      drawDirectionName(ctx, marker, scale, x, y);
    }
    if (marker.warning) {
      ctx.font = `${metrics.warningFontPx}px system-ui, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = '#8a4b00';
      ctx.fillText('⚠️', x + radius / 2, y);
    }
  }
  ctx.restore();
}
/**
 * 行列見出しを描く。
 * @param ctx 描画先
 * @param doc 地図
 * @param scale 基準画素
 * @param scrollX 横スクロール
 * @param scrollY 縦スクロール
 * @param width 画面幅
 * @param height 画面高
 * @returns なし
 */
export function drawRulers(
  ctx: CanvasRenderingContext2D,
  doc: Pick<MapDrawing, 'cols' | 'rows'>,
  scale: number,
  scrollX: number,
  scrollY: number,
  width: number,
  height: number,
): void {
  ctx.fillStyle = '#282c32';
  ctx.fillRect(0, 0, width, CANVAS_METRICS.rulerPx);
  ctx.fillRect(0, 0, CANVAS_METRICS.rulerPx, height);
  ctx.fillStyle = '#b8c0c8';
  ctx.font = '11px system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const stride = Math.max(1, Math.ceil(48 / scale));
  for (
    let x = Math.max(0, Math.floor(scrollX / scale / stride) * stride);
    x < Math.min(doc.cols, Math.ceil((scrollX + width) / scale));
    x += stride
  ) {
    ctx.fillText(columnName(x), CANVAS_METRICS.rulerPx + (x + 0.5) * scale - scrollX, 16);
  }
  for (
    let y = Math.max(0, Math.floor(scrollY / scale / stride) * stride);
    y < Math.min(doc.rows, Math.ceil((scrollY + height) / scale));
    y += stride
  ) {
    ctx.fillText(String(y + 1), 16, CANVAS_METRICS.rulerPx + (y + 0.5) * scale - scrollY);
  }
  ctx.fillStyle = '#202328';
  ctx.fillRect(0, 0, CANVAS_METRICS.rulerPx, CANVAS_METRICS.rulerPx);
}

/**
 * 施設と駅の描画濃度を求める。
 * @param item 施設または駅
 * @param filter 対象外の種類
 * @returns 不透明度
 */
function facilityOpacity(item: Facility, filter?: ReadonlySet<string>): number {
  return filter?.has(item.kind === 'station' ? 'station' : 'facility') ? filteredOpacity : 1;
}

/**
 * 施設・駅の塗りと外周を共通描画する。
 * @param ctx 描画先
 * @param doc 配置一覧
 * @param scale 基準セル画素
 * @param ox 横原点
 * @param oy 縦原点
 * @param overview 概観用の細線で描くか
 * @param filter 対象外の種類
 * @param highlightedStations 軌道ルート上の駅と入力候補
 * @returns なし
 */
export function drawPlacedAssets(
  ctx: CanvasRenderingContext2D,
  doc: Pick<Landscape, 'division' | 'facilities'> & Partial<Pick<Landscape, 'tracks' | 'paint'>>,
  scale: number,
  ox: number,
  oy: number,
  overview = false,
  filter?: ReadonlySet<string>,
  highlightedStations?: ReadonlySet<string>,
): void {
  const step = gridPixels(scale, doc.division);
  const alpha = ctx.globalAlpha;
  for (const facility of doc.facilities) {
    ctx.globalAlpha = alpha * facilityOpacity(facility, filter);
    const origin = position(facility.origin, doc.division);
    ctx.save();
    ctx.translate(ox + origin.x * step, oy + origin.y * step);
    ctx.scale(step, step);
    const highlighted = facility.kind === 'station' && highlightedStations?.has(facility.id);
    ctx.fillStyle = highlighted
      ? HIGHLIGHTED_STATION_COLOR
      : facility.kind === 'station'
        ? STATION_COLOR
        : (facility.fillColor ?? '#fff');
    ctx.fill(overview ? shapePaths(facility.cells).fill : facilityFillPath(facility.cells, step));
    ctx.restore();
    if (facility.kind === 'station' && doc.tracks) {
      const tracks: MapDrawing['tracks'] = {};
      for (const at of facilityCells(facility, doc.division)) {
        if (doc.tracks[at]?.point) {
          tracks[at] = doc.tracks[at];
        }
      }
      drawTracks(ctx, { division: doc.division, tracks, paint: doc.paint ?? {} }, scale, ox, oy, true);
    }
    if (highlighted) {
      outlineShape(ctx, facility, doc.division, step, ox, oy, overview ? HIGHLIGHTED_STATION_COLOR : '#00546c');
    } else {
      drawFacilityOutline(ctx, facility, step, ox + origin.x * step, oy + origin.y * step, overview);
    }
  }
  ctx.globalAlpha = alpha;
}
/**
 * 施設・駅の名称と出入り口を共通描画する。
 * @param ctx 描画先
 * @param doc 配置一覧
 * @param scale 基準セル画素
 * @param ox 横原点
 * @param oy 縦原点
 * @param names 名称表示
 * @returns なし
 */
export function drawPlacedLabels(
  ctx: CanvasRenderingContext2D,
  doc: Pick<Landscape, 'division' | 'facilities'>,
  scale: number,
  ox: number,
  oy: number,
  names = true,
): void {
  if (names) {
    for (const facility of doc.facilities) {
      drawFacilityLabel(ctx, facility, doc, scale, ox, oy);
    }
  }
  for (const facility of doc.facilities) {
    drawEntrances(ctx, facility, doc, scale, ox, oy);
  }
}

interface BlockImage {
  canvas: CanvasSurface | ImageBitmap;
  pixels: number;
  variants: Map<number, BlockImage>;
}
/** 共通の画像予算で保持する倍率別画像。 */
const blockImages = new WeakMap<
  MapBlock,
  { revision: number; variants: Map<number, BlockImage>; pending: Map<number, object> }
>();

interface OverviewImage {
  canvas: CanvasSurface;
  division: number;
  blocks: Map<MapBlock, number>;
  assets: string;
  shapes: Facility['cells'][];
  paint: MapDrawing['paint'];
  tracks: MapDrawing['tracks'];
  stairs: MapDrawing['stairs'];
}
/** 文書ごとの縮小画像。最大2048²画素（16MiB）で、文書解放時に破棄する。 */
const overviews = new WeakMap<MapDrawing, OverviewImage>();
/**
 * 間取りだけの変更で地域のブロック・概観画像を引き継ぐ。
 * @param before 変更前
 * @param after 変更後
 * @returns 引き継げるか
 */
export function reuseMapRendering(before: MapDrawing, after: MapDrawing): boolean {
  if (!reuseMapBlocks(before, after)) {
    return false;
  }
  const overview = overviews.get(before);
  if (overview) {
    overviews.set(after, overview);
  }
  return true;
}
/**
 * 地域・作品から抜ける際に保持中の描画画像と概観キャッシュを解放する。
 * @param doc 対象文書
 * @returns なし
 */
export function invalidateMapRendering(doc: MapDrawing): void {
  cancelRasterWork();
  const overview = overviews.get(doc);
  if (overview) {
    releaseCanvasSurface(overview.canvas);
    overviews.delete(doc);
  }
  clearImageBudget();
}
/**
 * 低倍率では地形・名称範囲・線路・施設を描画順に一枚の画像へまとめ、パンとズームで再利用する。
 * @param ctx 描画先
 * @param doc 文書
 * @param scale 基準セル画素
 * @param ox 横原点
 * @param oy 縦原点
 * @param filter 選択対象外の種類
 * @returns なし
 */
function drawOverview(
  ctx: CanvasRenderingContext2D,
  doc: MapDrawing,
  scale: number,
  ox: number,
  oy: number,
  filter?: ReadonlySet<string>,
): void {
  const index = mapBlocks(doc);
  index.sync();
  // 端点の移動や接続先だけの変更でも概観を作り直す。
  let assets = JSON.stringify(doc.trackLines ?? []) + (filter ? [...filter].join(',') : '');
  for (const facility of doc.facilities) {
    const p = position(facility.origin, doc.division);
    assets += `${facility.id}:${p.x},${p.y}:${facility.cells.length}:${facility.kind}:${facility.appeared}:${facility.fillColor};`;
  }
  for (const label of doc.labels) {
    assets += `${label.id}:${label.showRange}:${label.fillColor}:${label.translucent};`;
  }
  const allShapes = [...doc.facilities, ...doc.labels];
  let image = overviews.get(doc);
  let full =
    !image ||
    image.canvas.width !== doc.cols ||
    image.canvas.height !== doc.rows ||
    image.division !== doc.division ||
    image.assets !== assets ||
    image.shapes.length !== allShapes.length ||
    image.paint !== doc.paint ||
    image.tracks !== doc.tracks ||
    image.stairs !== doc.stairs;
  const changed = new Set<MapBlock>();
  if (image) {
    for (const block of index.blocks.values()) {
      if (image.blocks.get(block) !== block.revision) {
        changed.add(block);
      }
    }
    for (const block of image.blocks.keys()) {
      if (index.blocks.get(key(block.x, block.y)) !== block) {
        changed.add(block);
      }
    }
    if (!full) {
      for (let i = 0; i < allShapes.length; i++) {
        if (image.shapes[i] !== allShapes[i].cells) {
          full = true;
          break;
        }
      }
    }
  }
  if (full || changed.size) {
    const canvas = image?.canvas ?? drawingSurface();
    if (full) {
      canvas.width = doc.cols;
      canvas.height = doc.rows;
    }
    const tile = drawingContext(canvas);
    tile.save();
    if (!full) {
      tile.beginPath();
      for (const block of changed) {
        tile.rect(block.x * index.size, block.y * index.size, index.size, index.size);
      }
      tile.clip();
    }
    tile.clearRect(0, 0, doc.cols, doc.rows);
    const blocks = new Map<MapBlock, number>();
    for (const block of index.blocks.values()) {
      if (full || changed.has(block)) {
        drawMapBlock(tile, block, doc.division, index.size, 1, 0, 0, filter);
      }
      blocks.set(block, block.revision);
    }
    if (filter?.has('name-place')) {
      tile.globalAlpha = filteredOpacity;
    }
    drawNameRanges(tile, doc.labels, doc.division, 1, 0, 0);
    tile.globalAlpha = filter?.has('track') ? filteredOpacity : 1;
    drawTrackLines(tile, doc, 1, 0, 0);
    tile.globalAlpha = 1;
    drawPlacedAssets(tile, doc, 1, 0, 0, true, filter);
    const shapes = allShapes.map(
      /**
       * 次回の形状比較用に配列を保持する。
       * @param item 施設または名称範囲
       * @returns セル配列
       */
      item => item.cells,
    );
    tile.restore();
    image = {
      canvas,
      division: doc.division,
      blocks,
      assets,
      shapes,
      paint: doc.paint,
      tracks: doc.tracks,
      stairs: doc.stairs,
    };
    overviews.set(doc, image);
  }
  ctx.drawImage(image!.canvas, ox, oy, doc.cols * scale, doc.rows * scale);
}
/**
 * 変更ブロックだけ画像を生成し、表示移動では再利用する。
 * @param ctx 描画先
 * @param block ブロック
 * @param division 分割数
 * @param size 基準セルの辺長
 * @param scale 基準セル画素
 * @param ox 横原点
 * @param oy 縦原点
 * @param filter 選択対象外の種類
 * @returns なし
 */
function drawMapBlock(
  ctx: CanvasRenderingContext2D,
  block: MapBlock,
  division: Division,
  size: number,
  scale: number,
  ox: number,
  oy: number,
  filter?: ReadonlySet<string>,
): void {
  // 縮小時も分割セルを最低1画素で塗り、同一セル内の端数合成で下書きが透けるのを防ぐ。
  const pixels = Math.min(
    1024,
    Math.max(16, size * division, 2 ** Math.ceil(Math.log2(size * scale * Math.abs(ctx.getTransform().a || 1)))),
  );
  if (filter && filteredBlock(ctx, block, division, size, pixels, scale, ox, oy, filter)) {
    return;
  }
  let group = blockImages.get(block);
  if (!group) {
    group = { revision: block.revision, variants: new Map(), pending: new Map() };
    blockImages.set(block, group);
  }
  if (group.revision !== block.revision) {
    const previous = group.variants.get(pixels);
    const changed: CellKey[] = [];
    if (previous) {
      for (const [value, revision] of block.changes) {
        if (revision > group.revision) {
          changed.push(value);
        }
      }
    }
    // 現在倍率の画像は品質を落とさず変更ブロックを補修し、他倍率は次回生成する。
    const patched = previous && changed.length ? patchBlockImage(block, division, size, previous, changed) : undefined;
    for (const old of group.variants.values()) {
      if (old !== patched) {
        forgetImage(old);
      }
    }
    group.pending.clear();
    group.revision = block.revision;
    if (patched && patched !== previous) {
      group.variants.set(pixels, patched);
      rememberBlock(patched);
    }
  }
  let image = group.variants.get(pixels);
  if (!image) {
    if (!group.pending.has(pixels)) {
      const token = {};
      const revision = block.revision;
      const target = group;
      target.pending.set(pixels, token);
      /**
       * 現在の世代だけを受け入れ、編集・Undoで古くなった結果を破棄する。
       * @param bitmap 完成画像
       * @returns なし
       */
      function complete(bitmap?: ImageBitmap): void {
        if (target.pending.get(pixels) !== token) {
          bitmap?.close();
          return;
        }
        target.pending.delete(pixels);
        if (!bitmap) {
          return;
        }
        if (block.revision !== revision || blockImages.get(block) !== target) {
          bitmap.close();
          return;
        }
        const previous = target.variants.get(pixels);
        if (previous) {
          forgetImage(previous);
        }
        const generated: BlockImage = { canvas: bitmap, pixels, variants: target.variants };
        target.variants.set(pixels, generated);
        rememberBlock(generated);
      }
      if (
        !requestRaster(
          ctx,
          token,
          {
            kind: 'map',
            pixels,
            size,
            x: block.x,
            y: block.y,
            division,
            paint: block.paint,
            tracks: block.tracks,
            stairs: block.stairs,
          },
          complete,
        )
      ) {
        target.pending.delete(pixels);
      }
    }
    if (group.pending.has(pixels)) {
      // 同じ世代の画像だけを流用する。初回は分割セル1画素の仮画像を一度生成する。
      let preview: BlockImage | undefined;
      for (const variant of group.variants.values()) {
        if (!preview || Math.abs(variant.pixels - pixels) < Math.abs(preview.pixels - pixels)) {
          preview = variant;
        }
      }
      image = preview ?? createBlockImage(block, division, size, size * division, group.variants);
    } else {
      image = createBlockImage(block, division, size, pixels, group.variants);
    }
  }
  touchImage(image);
  ctx.drawImage(image.canvas, ox + block.x * size * scale, oy + block.y * size * scale, size * scale, size * scale);
}

/**
 * ブロック画像を共通予算へ登録する。
 * @param image 画像
 * @returns なし
 */
function rememberBlock(image: BlockImage): void {
  retainImage(image, image.pixels ** 2 * 4, dispose);
  /**
   * 所属と転送画像を解放する。
   * @param なし
   * @returns なし
   */
  function dispose(): void {
    image.variants.delete(image.pixels);
    releaseCanvasSurface(image.canvas);
  }
}
/**
 * 指定解像度の画像を生成する。初回の仮画像と同期PNGに共用する。
 * @param block ブロック
 * @param division 分割数
 * @param size ブロック辺長
 * @param pixels 解像度
 * @param variants 所属先
 * @returns 画像
 */
function createBlockImage(
  block: MapBlock,
  division: Division,
  size: number,
  pixels: number,
  variants: Map<number, BlockImage>,
): BlockImage {
  const canvas = drawingSurface();
  canvas.width = pixels;
  canvas.height = pixels;
  const tile = drawingContext(canvas);
  paintBlock(tile, block, division, size, pixels);
  const image: BlockImage = { canvas, pixels, variants };
  variants.set(pixels, image);
  rememberBlock(image);
  return image;
}

/**
 * ブロックの全レイヤーを同じ画素座標で描く。部分更新時は呼び出し元のクリップを使う。
 * @param ctx 描画先
 * @param block ブロック
 * @param division 分割数
 * @param size ブロック辺長
 * @param pixels 解像度
 * @returns なし
 */
function paintBlock(
  ctx: CanvasRenderingContext2D,
  block: MapBlock,
  division: Division,
  size: number,
  pixels: number,
): void {
  const scale = pixels / size;
  const x = -block.x * pixels;
  const y = -block.y * pixels;
  drawTerrainCells(ctx, block.paint, division, scale, x, y, 0.01);
  const terrain = { ...block, division };
  drawStairs(ctx, terrain, scale, x, y);
  drawTracks(ctx, terrain, scale, x, y);
}
/**
 * 精細画像の変更箇所だけを補修し、隣接範囲を仮解像度へ戻さない。
 * @param block 編集済みブロック
 * @param division 分割数
 * @param size ブロック辺長
 * @param previous 現在倍率の旧画像
 * @param changed 旧画像以降の変更セル
 * @returns 補修済み画像
 */
function patchBlockImage(
  block: MapBlock,
  division: Division,
  size: number,
  previous: BlockImage,
  changed: CellKey[],
): BlockImage {
  const pixels = previous.pixels;
  const canvas = !(previous.canvas instanceof ImageBitmap) ? previous.canvas : drawingSurface();
  const step = pixels / size / division;
  if (canvas !== previous.canvas) {
    canvas.width = pixels;
    canvas.height = pixels;
  }
  const ctx = drawingContext(canvas);
  // 1画素未満の分割セルはクリップで初期描画との色差が生じるため、変更ブロック全体を描き直す。
  if (step >= 1) {
    if (canvas !== previous.canvas) {
      ctx.drawImage(previous.canvas, 0, 0);
    }
    ctx.save();
    ctx.beginPath();
    for (const value of changed) {
      const p = cell(value);
      const x = (p.x - block.x * size * division) * step;
      const y = (p.y - block.y * size * division) * step;
      // 隣接セルの微小な重なりとアンチエイリアスも整数画素のクリップ内で復元する。
      const left = Math.floor(x) - 1;
      const top = Math.floor(y) - 1;
      ctx.rect(left, top, Math.ceil(x + step) + 1 - left, Math.ceil(y + step) + 1 - top);
    }
    ctx.clip();
  }
  ctx.clearRect(0, 0, pixels, pixels);
  paintBlock(ctx, block, division, size, pixels);
  if (step >= 1) {
    ctx.restore();
  }
  return canvas === previous.canvas ? previous : { canvas, pixels, variants: previous.variants };
}

/**
 * 施設の絶対範囲内に収まる補足だけを描く。駅の名称と補足は全文を描く。
 * @param ctx 描画先
 * @param facility 施設
 * @param doc 分割設定
 * @param scale セル画素
 * @param ox 横原点
 * @param oy 縦原点
 * @returns なし
 */
function drawFacilityLabel(
  ctx: CanvasRenderingContext2D,
  facility: Facility,
  doc: Pick<MapDrawing, 'division'>,
  scale: number,
  ox: number,
  oy: number,
): void {
  const area = shapeBounds(facility.cells);
  const origin = position(facility.origin, doc.division);
  drawLabel(
    ctx,
    facility.name,
    facility.label,
    facility.fontSize,
    { ...area, x: area.x + origin.x, y: area.y + origin.y },
    doc,
    scale,
    ox,
    oy,
    facility.writing,
    facility.subtitle,
    facility.kind,
  );
}

/**
 * 登場済み施設に、外側へ広げず白い間隔を持つ二重縁取りを描く。
 * @param ctx 描画先
 * @param facility 施設
 * @param step 分割セル画素
 * @param x 横原点
 * @param y 縦原点
 * @param overview 概観用の細線にするか
 * @returns なし
 */
function drawFacilityOutline(
  ctx: CanvasRenderingContext2D,
  facility: Facility,
  step: number,
  x: number,
  y: number,
  overview = false,
): void {
  drawShapeOutline(ctx, facility.cells, step, x, y, facility.kind !== 'station' && facility.appeared, overview);
}

/**
 * セル集合の内側に施設と共通の単線・白間隔の二重枠線を描く。
 * @param ctx 描画先
 * @param values セル集合
 * @param step セル画素
 * @param x 原点X
 * @param y 原点Y
 * @param double 二重枠か
 * @param overview 概観用の細線か
 * @returns なし
 */
export function drawShapeOutline(
  ctx: CanvasRenderingContext2D,
  values: CellKey[],
  step: number,
  x: number,
  y: number,
  double = false,
  overview = false,
): void {
  const paths = shapePaths(values);
  const unit = Math.min(1, step / 8);
  if (double) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(step, step);
    ctx.clip(paths.fill);
    ctx.lineJoin = 'miter';
    ctx.strokeStyle = '#60645b';
    ctx.lineWidth = (12.5 * unit) / step;
    ctx.stroke(paths.joinedEdge);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = (6.5 * unit) / step;
    ctx.stroke(paths.joinedEdge);
    ctx.restore();
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(step, step);
  ctx.strokeStyle = '#60645b';
  ctx.lineWidth = (overview ? 1.5 * unit : 1.5) / step;
  ctx.stroke(paths.edge);
  ctx.restore();
}

interface FilterTile {
  signature: string;
  revision: number;
  pixels: number;
  canvas: CanvasSurface;
}
const filteredTiles = new WeakMap<MapBlock, FilterTile>();
/**
 * 地形種別のマスクで下地を描き分け、同じブロックの直近一条件だけを通常画像と同じ予算内に保持する。
 * @param ctx 出力先
 * @param block 地形ブロック
 * @param division 分割数
 * @param size 基準セル数
 * @param pixels 画像辺長
 * @param scale 倍率
 * @param ox 左端
 * @param oy 上端
 * @param filter 選択対象外
 * @returns フィルター画像を使用したか
 */
function filteredBlock(
  ctx: CanvasRenderingContext2D,
  block: MapBlock,
  division: Division,
  size: number,
  pixels: number,
  scale: number,
  ox: number,
  oy: number,
  filter: ReadonlySet<string>,
): boolean {
  const mask = [...filter].filter(
    /**
     * 下地に関係する種類か判定する。
     * @param id 種類
     * @returns 下地か
     */
    id => id in PAINTS || id === 'stairs' || id === 'track',
  );
  if (!mask.length) {
    return false;
  }
  const signature = mask.join(',');
  let tile = filteredTiles.get(block);
  if (!tile || tile.signature !== signature || tile.revision !== block.revision || tile.pixels !== pixels) {
    if (tile) {
      forgetImage(tile);
    }
    const canvas = drawingSurface();
    canvas.width = canvas.height = pixels;
    const target = drawingContext(canvas);
    const unit = pixels / size;
    const x = -block.x * pixels;
    const y = -block.y * pixels;
    drawTerrainCells(target, block.paint, division, unit, x, y, 0.01, filter);
    const terrain = { ...block, division };
    target.globalAlpha = filter.has('stairs') ? filteredOpacity : 1;
    drawStairs(target, terrain, unit, x, y);
    target.globalAlpha = filter.has('track') ? filteredOpacity : 1;
    drawTracks(target, terrain, unit, x, y);
    tile = { signature, revision: block.revision, pixels, canvas };
    filteredTiles.set(block, tile);
    retainImage(
      tile,
      pixels * pixels * 4,
      /**
       * 予算超過時に作業画像を破棄する。
       * @param なし
       * @returns なし
       */
      () => {
        filteredTiles.delete(block);
        releaseCanvasSurface(canvas);
      },
    );
  }
  touchImage(tile);
  ctx.drawImage(tile.canvas, ox + block.x * size * scale, oy + block.y * size * scale, size * scale, size * scale);
  return true;
}
