/**
 * @file 地域の表示範囲に合わせて地図、検証表示、編集用の重ね描きを更新する。
 * @see [描画領域](../../../docs/specs/L4/ui.drawing-area.md)
 */
import { displayExcluded, filteredOpacity } from '../../features/selection-filter/model.ts';
import { CANVAS_METRICS, directionMetrics } from '../../features/canvas/metrics.ts';
import { lineRange } from '../../features/canvas/row-column-selection.ts';
import { drawDocument, drawRulers, drawSelectionCorner, outline, outlineShape } from '../../features/canvas/render.ts';
import { showResizeSize } from '../../features/canvas/resize-indicator.ts';
import { VIEW_MARGIN } from '../../features/canvas/viewport.ts';
import { drawNameAnchor, rectangularName } from '../../features/labels/resize.ts';
import { facilityCells } from '../../features/map/document.ts';
import { renderPlanValidation } from '../../features/map/floorplan-status-overlay.ts';
import type { RegionRoute } from '../../features/routing/search-session.ts';
import { renderSiteWarnings } from '../../features/map/site-warnings.ts';
import type { ValidationState } from '../../features/persistence/package-validation.ts';
import { drawRoute } from '../../features/routing/render.ts';
import {
  type Cell,
  type CellKey,
  type DirectionMarker,
  type Facility,
  type MapDocument,
  type NameRange,
  type Tool,
} from '../../models/map.ts';
import { bounds, cell, position, rectangle } from '../../utils/grid.ts';

import type { RegionSelection } from './editor.ts';

export interface RegionRenderState {
  draft?: import('../../features/draft-images/render.ts').DraftLayer;
  doc: MapDocument;
  scale: number;
  scrollLeft: number;
  scrollTop: number;
  width: number;
  height: number;
  dpr: number;
  tool: Tool;
  selection: RegionSelection;
  nameCells: ReadonlySet<CellKey>;
  gestureRange?: { start: Cell; last: Cell };
  resizingFacilityBounds?: ReturnType<typeof bounds>;
  hiddenShapeId?: string;
  selected: Facility | NameRange | undefined;
  selectedDirection: DirectionMarker | undefined;
  selectedItems: (Facility | NameRange)[];
  highlightedStations?: ReadonlySet<string>;
  lines: import('../../features/routing/line-editor.ts').LineEditor;
  route: RegionRoute;
  tunnelHiddenId: string | undefined;
  selectedTunnelId?: string;
  planValidation: (facility: Facility) => ValidationState | null;
  drawExtra: (ctx: CanvasRenderingContext2D, ox: number, oy: number) => void;
  drawAllSelection: (cols: number, rows: number, width: number, height: number) => void;
}

/**
 * 地域マップのキャンバス全体を描画する。
 * @param ctx 描画先
 * @param canvas 対象キャンバス
 * @param warnings 敷地警告要素
 * @param sizeLabel リサイズ寸法要素
 * @param s 描画状態
 * @returns なし
 */
export function renderRegion(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  warnings: HTMLElement,
  sizeLabel: HTMLElement,
  s: RegionRenderState,
): void {
  canvas.style.width = `${s.width}px`;
  canvas.style.height = `${s.height}px`;
  canvas.width = Math.round(s.width * s.dpr);
  canvas.height = Math.round(s.height * s.dpr);
  ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
  ctx.fillStyle = '#202328';
  ctx.fillRect(0, 0, s.width, s.height);
  const ox = CANVAS_METRICS.rulerPx + VIEW_MARGIN - s.scrollLeft;
  const oy = CANVAS_METRICS.rulerPx + VIEW_MARGIN - s.scrollTop;
  const step = s.scale / s.doc.division;
  renderSiteWarnings(warnings, s.doc, s.scale, ox, oy, s.width, s.height);
  drawDocument(
    ctx,
    s.doc,
    s.scale,
    ox,
    oy,
    true,
    s.tunnelHiddenId,
    s.hiddenShapeId,
    s.selectedTunnelId,
    displayExcluded.size ? displayExcluded : undefined,
    s.draft,
    s.highlightedStations,
  );
  renderPlanValidation(warnings, s.doc, s.planValidation, s.scale, ox, oy, s.width, s.height);
  ctx.save();
  if (displayExcluded.has('set-route')) {
    ctx.globalAlpha *= filteredOpacity;
  }
  s.lines.draw(ctx, step, ox, oy, s.tool === 'route' || s.tool === 'set-route');
  ctx.restore();
  if (s.tool === 'route') {
    s.route.feedback?.layout(ox, oy, step, s.doc.cols * s.scale, s.doc.rows * s.scale);
  }
  if (s.tool === 'route') {
    drawRoute(
      ctx,
      s.route.walk?.roads ?? [],
      s.route.stops,
      step,
      ox,
      oy,
      s.route.walk?.edges ?? [],
      s.doc.tunnels ?? [],
      s.route.book?.routes,
      s.route.hovered,
    );
  }
  if (s.selection?.kind === 'terrain') {
    ctx.fillStyle = '#538f6638';
    for (const value of s.selection.cells) {
      const p = cell(value);
      ctx.fillRect(ox + p.x * step, oy + p.y * step, step, step);
    }
    outline(ctx, s.selection.cells, step, ox, oy, '#2c7653');
  }
  if (s.nameCells.size) {
    ctx.fillStyle = '#538f6638';
    for (const value of s.nameCells) {
      const p = cell(value);
      ctx.fillRect(ox + p.x * step, oy + p.y * step, step, step);
    }
    outline(ctx, [...s.nameCells], step, ox, oy, '#4c8d61');
  }
  if (s.gestureRange) {
    outline(ctx, rectangle(s.gestureRange.start, s.gestureRange.last), step, ox, oy, '#447953');
  }
  if (s.selectedDirection) {
    const at = position(s.selectedDirection.position, s.doc.division);
    ctx.save();
    ctx.strokeStyle = '#2c7653';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ox + at.x * step, oy + at.y * step, directionMetrics(s.scale).selectionRadiusPx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  if (s.selection?.kind === 'multiple') {
    for (const item of s.selectedItems) {
      outlineShape(ctx, item, s.doc.division, step, ox, oy, '#2c7653');
    }
  }
  if (s.selected) {
    const cells = 'origin' in s.selected ? facilityCells(s.selected, s.doc.division) : s.selected.cells;
    outlineShape(ctx, s.selected, s.doc.division, step, ox, oy, '#2c7653');
    if (!('origin' in s.selected) && s.tool === 'select') {
      drawNameAnchor(ctx, cells, step, ox, oy);
    }
    if ('origin' in s.selected && rectangularName(s.selected.cells)) {
      drawSelectionCorner(ctx, bounds(cells), step, ox, oy);
    }
  }
  drawRulers(ctx, s.doc, s.scale, s.scrollLeft - VIEW_MARGIN, s.scrollTop - VIEW_MARGIN, s.width, s.height);
  if (s.selection?.kind === 'line') {
    ctx.fillStyle = '#39724c33';
    if (s.selection.axis === 'x') {
      ctx.fillRect(
        CANVAS_METRICS.rulerPx + VIEW_MARGIN + lineRange(s.selection).start * s.scale - s.scrollLeft,
        0,
        lineRange(s.selection).count * s.scale,
        s.height,
      );
    } else {
      ctx.fillRect(
        0,
        CANVAS_METRICS.rulerPx + VIEW_MARGIN + lineRange(s.selection).start * s.scale - s.scrollTop,
        s.width,
        lineRange(s.selection).count * s.scale,
      );
    }
  }
  if (s.selection?.kind === 'all') {
    s.drawAllSelection(s.doc.cols, s.doc.rows, s.width, s.height);
  }
  s.drawExtra(ctx, ox, oy);
  showResizeSize(sizeLabel, s.resizingFacilityBounds, s.doc.division, s.scale, ox, oy, s.width, s.height);
}
