/**
 * @file 間取りの表示範囲と拡大率を管理する。
 * @see [描画域仕様](../../../docs/specs/L4/ui.drawing-area.md)
 */
import { displayExcluded } from '../../features/selection-filter/model.ts';
import { CANVAS_METRICS } from '../../features/canvas/metrics.ts';
import { drawRulers, outline, outlineShape } from '../../features/canvas/render.ts';
import { showResizeSize } from '../../features/canvas/resize-indicator.ts';
import { lineRange } from '../../features/canvas/row-column-selection.ts';
import { VIEW_MARGIN } from '../../features/canvas/viewport.ts';
import { drawBuildings } from '../../features/floorplan/building-render.ts';
import { floorAt, floorConnections, floorNumber } from '../../features/floorplan/floors.ts';
import { canPlaceConnection } from '../../features/floorplan/levels.ts';
import type { Floorplan } from '../../features/floorplan/model.ts';
import {
  drawFloorplan,
  drawLevelConnections,
  drawRoomMirrorAxis,
  drawRoomPreview,
  drawRoomRegion,
  drawStructureSelection,
} from '../../features/floorplan/render.ts';
import { drawNameAnchor } from '../../features/labels/resize.ts';
import { rectangle } from '../../utils/grid.ts';
import type { FloorplanEditor } from './editor.ts';

interface Viewport {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * 間取りの画面と選択ガイドを描く。
 * @param ctx 描画先
 * @param plan 表示する階
 * @param editor 間取りの操作状態
 * @param scale 基準セルの表示幅
 * @param viewport 表示範囲
 * @param sizeLabel 拡縮寸法の表示先
 * @param hiddenTunnel 仮表示で隠すトンネルID
 * @param hiddenShapeId 下書き表示に置き換える対象ID
 * @param drawAllSelection 全体選択の表示処理
 * @param dimObjects 光源配置中に家具・景観を薄く表示するか
 * @param draft 編集用の下書き
 * @returns なし
 */
export function drawFloorplanViewport(
  ctx: CanvasRenderingContext2D,
  plan: Floorplan,
  editor: FloorplanEditor,
  scale: number,
  { left, top, width, height }: Viewport,
  sizeLabel: HTMLElement,
  hiddenTunnel: string | undefined,
  hiddenShapeId: string | undefined,
  drawAllSelection: (cols: number, rows: number, width: number, height: number) => void,
  dimObjects = false,
  draft?: import('../../features/draft-images/render.ts').DraftLayer,
): void {
  const ox = CANVAS_METRICS.rulerPx + VIEW_MARGIN - left;
  const oy = CANVAS_METRICS.rulerPx + VIEW_MARGIN - top;
  drawFloorplan(
    ctx,
    plan,
    scale,
    ox,
    oy,
    true,
    !hiddenShapeId && editor.selection && 'id' in editor.selection ? editor.selection.id : undefined,
    editor.gesture?.wall,
    editor.gesture?.fixture,
    editor.connections(),
    editor.reference(),
    editor.gesture?.pillar,
    hiddenTunnel,
    editor.selection?.kind === 'multiple' ? new Set(editor.selection.ids) : undefined,
    hiddenShapeId,
    dimObjects,
    displayExcluded.size ? displayExcluded : undefined,
    draft,
  );
  if (editor.gesture?.mode === 'connection-move') {
    drawLevelConnections(
      ctx,
      [editor.gesture.connection!],
      scale,
      ox,
      oy,
      editor.isLowerSide(editor.gesture.connection!),
      true,
      !editor.gesture.notice,
      plan.walls,
      plan.division,
    );
  }
  if (editor.connectionPreview) {
    drawLevelConnections(
      ctx,
      [editor.connectionPreview],
      scale,
      ox,
      oy,
      editor.isLowerSide(editor.connectionPreview),
      true,
      !editor.lightConnectionIssue(editor.connectionPreview) &&
        canPlaceConnection(editor.facility()!.floorplan!, editor.connectionPreview),
      plan.walls,
      plan.division,
    );
  }
  if (editor.nameCells.size) {
    outline(ctx, [...editor.nameCells], scale / plan.division, ox, oy, '#4c8d61');
  }
  if (editor.gesture?.mode === 'name-range' || editor.gesture?.mode === 'stairs-range') {
    outline(ctx, rectangle(editor.gesture.start, editor.gesture.last), scale / plan.division, ox, oy, '#447953');
  }
  if (editor.selection?.kind === 'terrain' || editor.selection?.kind === 'floor') {
    outline(ctx, editor.selection.cells, scale / plan.division, ox, oy, '#2c7653');
  }
  if (editor.selection?.kind === 'floor') {
    drawNameAnchor(ctx, editor.selection.cells, scale / plan.division, ox, oy);
  }
  if (editor.buildingsVisible && !editor.checkingBuildings) {
    drawBuildings(
      ctx,
      editor.facility()!.floorplan!,
      plan,
      scale,
      ox,
      oy,
      editor.selection?.kind === 'building' ? editor.selection.id : undefined,
    );
  }
  const structure = (editor.structureConfirmation ?? editor.structureSelection)?.levels[floorNumber(plan)];
  if (structure) {
    drawStructureSelection(
      ctx,
      plan,
      [...new Set([...structure.floors, ...structure.site])],
      structure.walls,
      scale,
      ox,
      oy,
    );
  }
  if (editor.structurePreview) {
    const preview = floorAt(editor.structurePreview, floorNumber(plan));
    if (preview) {
      drawRoomPreview(ctx, preview, scale, ox, oy);
    }
    drawLevelConnections(
      ctx,
      floorConnections(editor.structurePreview, floorNumber(plan)),
      scale,
      ox,
      oy,
      false,
      true,
      true,
      preview?.walls ?? [],
      plan.division,
    );
  }
  const roomIds = editor.selectedRoomIds();
  for (const room of plan.rooms) {
    if (roomIds.includes(room.id)) {
      drawRoomRegion(ctx, room.cells, scale, plan.division, ox, oy);
    }
  }
  const axis = editor.roomAxisDraft ?? editor.roomAxis;
  if (axis) {
    drawRoomMirrorAxis(ctx, axis.axis, axis.value, plan, scale, ox, oy);
  }
  if (editor.roomRegionPreview) {
    drawRoomRegion(ctx, editor.roomRegionPreview, scale, plan.division, ox, oy);
  }
  if (editor.roomPreview) {
    const delta = editor.gesture?.mode === 'room' ? editor.gesture.delta : undefined;
    const step = scale / plan.division;
    drawRoomPreview(ctx, editor.roomPreview, scale, ox + (delta?.x ?? 0) * step, oy + (delta?.y ?? 0) * step);
  }
  if (editor.selection?.kind === 'multiple') {
    for (const item of editor.selectedObjects()) {
      outlineShape(ctx, item, plan.division, scale / plan.division, ox, oy, '#2c7653');
    }
  }
  drawRulers(ctx, plan, scale, left - VIEW_MARGIN, top - VIEW_MARGIN, width, height);
  const selection = editor.selection;
  if (selection?.kind === 'line') {
    ctx.fillStyle = '#39724c33';
    if (selection.axis === 'x') {
      ctx.fillRect(
        CANVAS_METRICS.rulerPx + VIEW_MARGIN + lineRange(selection).start * scale - left,
        0,
        lineRange(selection).count * scale,
        height,
      );
    } else {
      ctx.fillRect(
        0,
        CANVAS_METRICS.rulerPx + VIEW_MARGIN + lineRange(selection).start * scale - top,
        width,
        lineRange(selection).count * scale,
      );
    }
  }
  if (selection?.kind === 'all') {
    drawAllSelection(plan.cols, plan.rows, width, height);
  }
  showResizeSize(sizeLabel, editor.resizeBounds(), plan.division, scale, ox, oy, width, height);
}
