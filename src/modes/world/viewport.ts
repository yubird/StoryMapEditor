/**
 * @file ワールドの表示範囲と拡大率を管理する。
 * @see [描画域仕様](../../../docs/specs/L4/ui.drawing-area.md)
 */
import { displayExcluded, filteredOpacity } from '../../features/selection-filter/model.ts';
import { worldPoint } from '../../features/world/position.ts';
import { drawLandmarks } from '../../features/world/landmark-render.ts';
import { drawRegionPoints } from '../../features/world/region-render.ts';
import { type Cell, type CellKey } from '../../models/map.ts';
import { drawDocument, drawRulers, outline } from '../../features/canvas/render.ts';
import { BrushLineTool } from '../../features/brush/drawing-tool.ts';
import { drawNameAnchor } from '../../features/labels/resize.ts';
import { CANVAS_METRICS } from '../../features/canvas/metrics.ts';
import { VIEW_MARGIN } from '../../features/canvas/viewport.ts';
import { type WorldState } from '../../features/world/editing.ts';
import { drawCommentMarker } from '../../features/comments/marker.ts';
import { worldCommentMarker } from '../../features/world/comment-marker.ts';

import type { WorldRegionStatus } from './region-validation.ts';

interface WorldViewport {
  draft?: import('../../features/draft-images/render.ts').DraftLayer;
  root: HTMLElement;
  stage: HTMLElement;
  extent: HTMLElement;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  state: WorldState;
  scale: number;
  tool: string;
  selectedLabel: string | null;
  selectedLandmark: string | null;
  selectedComment: string | null;
  selectedRegion: string | null;
  nameCells: ReadonlySet<CellKey>;
  gesture: { start: Cell; last: Cell } | null;
  regionSummaries: ReadonlyMap<string, { name: string; cols: number; rows: number } | null>;
  regionValidation: ReadonlyMap<string, WorldRegionStatus>;
  brush: BrushLineTool;
  drawPlacement(x: number, y: number): void;
  drawLines(x: number, y: number): void;
  drawMeasurement(x: number, y: number): void;
}

/**
 * 表示範囲と共有ブロックキャッシュを使いワールドを描画する。
 * @param view ワールドの表示状態
 * @returns なし
 */
export function renderWorldViewport(view: WorldViewport): void {
  const width = view.stage.clientWidth;
  const height = view.stage.clientHeight;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  if (!width || !height) {
    return;
  }
  const doc = view.state.drawing;
  view.extent.style.width = `${Math.max(width, doc.cols * view.scale) + CANVAS_METRICS.rulerPx * 2 + VIEW_MARGIN * 2}px`;
  view.extent.style.height = `${Math.max(height, doc.rows * view.scale) + CANVAS_METRICS.rulerPx * 2 + VIEW_MARGIN * 2}px`;
  view.canvas.style.width = `${width}px`;
  view.canvas.style.height = `${height}px`;
  view.canvas.width = Math.ceil(width * ratio);
  view.canvas.height = Math.ceil(height * ratio);
  const ctx = view.ctx;
  const x = CANVAS_METRICS.rulerPx + VIEW_MARGIN - view.stage.scrollLeft;
  const y = CANVAS_METRICS.rulerPx + VIEW_MARGIN - view.stage.scrollTop;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = '#202328';
  ctx.fillRect(0, 0, width, height);
  const ruler = CANVAS_METRICS.rulerPx;
  ctx.save();
  ctx.beginPath();
  ctx.rect(ruler, ruler, width - ruler, height - ruler);
  ctx.clip();
  drawDocument(
    ctx,
    doc,
    view.scale,
    x,
    y,
    true,
    undefined,
    view.brush.shapeId,
    undefined,
    displayExcluded.size ? displayExcluded : undefined,
    view.draft,
  );
  const label = doc.labels.find(
    /**
     * 選択した範囲を描く。
     * @param item 名称範囲
     * @returns 対象か
     */
    item => item.id === view.selectedLabel,
  );
  if (label) {
    outline(ctx, label.cells, view.scale, x, y, '#26734c');
    drawNameAnchor(ctx, label.cells, view.scale, x, y);
  }
  if (view.nameCells.size) {
    outline(ctx, [...view.nameCells], view.scale, x, y, '#26734c');
  }
  if (view.gesture && view.tool === 'name') {
    const a = view.gesture.start;
    const b = view.gesture.last;
    ctx.strokeStyle = '#26734c';
    ctx.lineWidth = 2;
    ctx.strokeRect(
      x + Math.min(a.x, b.x) * view.scale,
      y + Math.min(a.y, b.y) * view.scale,
      (Math.abs(a.x - b.x) + 1) * view.scale,
      (Math.abs(a.y - b.y) + 1) * view.scale,
    );
  }
  const settingRoute = view.tool === 'set-route';
  const nameOpacity = settingRoute ? 0.35 : 1;
  if (!settingRoute) {
    view.drawLines(x, y);
  }
  ctx.save();
  if (displayExcluded.has('landmark')) {
    ctx.globalAlpha *= filteredOpacity;
  }
  drawLandmarks(ctx, view.state.landmarks, view.state.palette, view.scale, x, y, view.selectedLandmark, nameOpacity);
  ctx.restore();
  view.drawMeasurement(x, y);
  view.drawPlacement(x, y);
  ctx.save();
  if (displayExcluded.has('region')) {
    ctx.globalAlpha *= filteredOpacity;
  }
  drawRegionPoints(
    ctx,
    view.state.regions,
    view.regionSummaries,
    view.scale,
    x,
    y,
    view.selectedRegion,
    view.regionValidation,
    nameOpacity,
  );
  ctx.restore();
  ctx.save();
  if (displayExcluded.has('comment')) {
    ctx.globalAlpha *= filteredOpacity;
  }
  for (const comment of view.state.commentData.comments) {
    if (comment.commentTarget === 'world') {
      drawCommentMarker(
        ctx,
        worldCommentMarker(view.state, view.scale, comment),
        view.scale,
        { x, y },
        comment.commentId === view.selectedComment,
      );
    }
  }
  ctx.restore();
  if (settingRoute) {
    view.drawLines(x, y);
  }
  renderRegionValidation(view, x, y, width, height);
  ctx.restore();
  view.brush.draw(ctx);
  drawRulers(
    ctx,
    doc,
    view.scale,
    view.stage.scrollLeft - VIEW_MARGIN,
    view.stage.scrollTop - VIEW_MARGIN,
    width,
    height,
  );
}
/**
 * 検証中・失敗の地域ポイントに状態を表示する。
 * @param view ワールドの表示状態
 * @param ox 横原点
 * @param oy 縦原点
 * @param width 表示幅
 * @param height 表示高さ
 * @returns なし
 */
function renderRegionValidation(view: WorldViewport, ox: number, oy: number, width: number, height: number): void {
  const layer = view.root.querySelector<HTMLElement>('.world-region-validation-layer')!;
  const remaining = new Map<string, HTMLElement>();
  const ruler = CANVAS_METRICS.rulerPx;
  layer.style.left = layer.style.top = `${ruler}px`;
  layer.style.width = `${Math.max(0, width - ruler)}px`;
  layer.style.height = `${Math.max(0, height - ruler)}px`;
  for (const marker of layer.querySelectorAll<HTMLElement>('.world-region-validation')) {
    remaining.set(marker.dataset.regionId!, marker);
  }
  for (const region of view.state.regions) {
    const state = view.regionValidation.get(region.id);
    if (!state || state.status === 'ready') {
      continue;
    }
    let marker = remaining.get(region.id);
    remaining.delete(region.id);
    if (!marker) {
      marker = document.createElement('span');
      marker.className = 'world-region-validation';
      marker.dataset.regionId = region.id;
      marker.setAttribute('role', 'img');
      layer.append(marker);
    }
    if (marker.dataset.state !== state.status) {
      marker.className = `world-region-validation ${state.status}`;
      marker.dataset.state = state.status;
      marker.textContent = state.status === 'error' ? '⚠️' : '';
    }
    const p = worldPoint(region.position);
    const x = ox + p.x * view.scale;
    const y = oy + p.y * view.scale;
    marker.style.left = `${x - ruler}px`;
    marker.style.top = `${y - ruler}px`;
    marker.setAttribute(
      'aria-label',
      `${region.name ?? view.regionSummaries.get(region.id)?.name ?? '地域'}: ${state.status === 'checking' ? '検証中' : `検証失敗：${state.error ?? '不明なエラー'}`}`,
    );
  }
  for (const marker of remaining.values()) {
    marker.remove();
  }
}
