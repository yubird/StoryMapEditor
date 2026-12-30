/**
 * @file 間取りの表示範囲にある床・設置物・壁と選択を描く。
 * @see [地域・間取りの基本編集](../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import { objectBounds } from '../placed-assets/objects.ts';
import { filteredOpacity } from '../selection-filter/model.ts';
import type { DrawingContent } from '../export/content.ts';
import { drawTunnels } from '../tunnel/render.ts';
import { drawTrackLines } from '../track/render.ts';
import { connectionDisplayBounds } from './connection-display.ts';
import { layoutBounds, layoutVector } from './connection-layout.ts';
import { resizeWallFixtures } from './wall-resize.ts';
import { drawPillars } from './pillar-render.ts';
import type { PlanPillar } from './pillars.ts';
import { CANVAS_METRICS, gridPixels, wallMetrics, handleMetrics, subtitleStroke } from '../canvas/metrics.ts';
import { roomLabelLines } from './room-label.ts';
import { rectangularName } from '../labels/resize.ts';
import { drawPlanTerrain, drawPlanOutline, planShape, planWallGeometry, canvasView } from './render-cache.ts';
import { drawNameRanges } from '../labels/appearance.ts';
import { drawNameAnchor } from '../labels/resize.ts';
import { drawNameText } from '../labels/writing.ts';
import { drawObjects } from '../placed-assets/object-render.ts';
import { floorNumber, connectionLevels } from './floors.ts';
import { drawLabel } from '../canvas/render.ts';
import type { FloorplanReference } from './level-reference.ts';
import type { LevelConnection } from './model.ts';
import { facilityCells } from '../map/document.ts';
import { drawTerrainCells } from '../canvas/terrain-paint.ts';
import { landscape } from './environment.ts';
import {
  drawGrid,
  drawEntranceMarker,
  drawStairs,
  drawTracks,
  drawPlacedAssets,
  drawPlacedLabels,
} from '../canvas/render.ts';
import type { CellKey } from '../../models/map.ts';
import { bounds, cell, position, boundsIntersect } from '../../utils/grid.ts';
import { drawSelectionCorner, outline, outlineShape, drawShapeOutline } from '../canvas/render.ts';
import { FLOOR_MATERIALS, type Floorplan, type PlanFixture, type PlanWall, type PlanRoom } from './model.ts';
import { drawDraft, type DraftLayer } from '../draft-images/render.ts';
import { fixtureOffsets, wallLength } from './document.ts';

/**
 * 敷地・床・壁・建具・接続位置を描く。
 * @param ctx 描画先
 * @param plan 間取り
 * @param scale 1m画素
 * @param ox 横原点
 * @param oy 縦原点
 * @param display 編集表示の有無または画像出力条件
 * @param selected 選択ID
 * @param preview 仮壁
 * @param fixturePreview 仮建具
 * @param connections 施設の接続
 * @param reference 編集用の敷地境界・隣接階の壁
 * @param pillarPreview 操作中の柱
 * @param hiddenTunnelId 編集中に非表示のトンネルID
 * @param selectedFixtures 複数選択中の建具ID
 * @param hiddenShapeId 下書き表示に置き換える対象ID
 * @param dimObjects 光源配置中に家具・景観を薄く表示するか
 * @param filter 選択対象外の種類
 * @param draft 編集用の下書き
 * @returns なし
 */
export function drawFloorplan(
  ctx: CanvasRenderingContext2D,
  plan: Floorplan,
  scale: number,
  ox: number,
  oy: number,
  display: boolean | DrawingContent,
  selected?: string,
  preview?: PlanWall,
  fixturePreview?: PlanFixture,
  connections: LevelConnection[] = plan.connections ?? [],
  reference: FloorplanReference = {},
  pillarPreview?: PlanPillar,
  hiddenTunnelId?: string,
  selectedFixtures?: ReadonlySet<string>,
  hiddenShapeId?: string,
  dimObjects = false,
  filter?: ReadonlySet<string>,
  draft?: DraftLayer,
): void {
  const alpha = ctx.globalAlpha;
  /**
   * 各種類を合成前に薄く描く。
   * @param kind 項目ID
   * @returns なし
   */
  function opacity(kind: string): void {
    ctx.globalAlpha = alpha * (filter?.has(kind) ? filteredOpacity : 1);
  }
  const grid = display === true;
  const content = typeof display === 'boolean' ? undefined : display;
  const n = plan.division;
  const step = gridPixels(scale, n);
  ctx.fillStyle = plan.level === '地下1階' ? '#686158' : '#fffef9';
  ctx.fillRect(ox, oy, plan.cols * scale, plan.rows * scale);
  if (grid && draft) {
    drawDraft(ctx, plan, scale, ox, oy, draft);
  }
  if (grid) {
    drawPlanTerrain(ctx, plan, scale, ox, oy, filter);
  } else {
    drawTerrainCells(ctx, plan.paint, n, scale, ox, oy, CANVAS_METRICS.stroke.cellBleedPx, filter);
    for (const [value, state] of Object.entries(plan.floors)) {
      const p = cell(value as CellKey);
      if (filter) {
        opacity('floor-' + state);
      }
      ctx.fillStyle = state === 'hole' ? '#22252b' : FLOOR_MATERIALS[state!].color;
      ctx.fillRect(
        ox + p.x * step,
        oy + p.y * step,
        step + CANVAS_METRICS.stroke.cellBleedPx,
        step + CANVAS_METRICS.stroke.cellBleedPx,
      );
    }
  }
  opacity('stairs');
  drawStairs(ctx, { paint: plan.paint, stairs: plan.stairs ?? {}, division: n }, scale, ox, oy);
  const labels = plan.labels ?? [];
  const visibleLabels = hiddenShapeId
    ? labels.filter(
        /**
         * 下書きの元の名称範囲を除く。
         * @param item 名称範囲
         * @returns 描画するか
         */
        item => item.id !== hiddenShapeId,
      )
    : labels;
  opacity('name-place');
  drawNameRanges(ctx, visibleLabels, n, scale, ox, oy);
  const environment = landscape(plan);
  if (hiddenShapeId) {
    environment.facilities = plan.stations.filter(
      /**
       * 下書きの元の駅を除く。
       * @param item 駅
       * @returns 描画するか
       */
      item => item.id !== hiddenShapeId,
    );
  }
  opacity('track');
  if (content?.includeTracks === false) {
    environment.tracks = {};
  } else {
    drawTracks(ctx, environment, scale, ox, oy);
    drawTrackLines(ctx, plan, scale, ox, oy);
  }
  opacity('station');
  drawPlacedAssets(ctx, environment, scale, ox, oy);
  ctx.globalAlpha = alpha;
  if (content?.includeGrid ?? grid) {
    drawGrid(ctx, plan, scale, ox, oy);
  }
  const view = canvasView(ctx, step, ox, oy);
  const visibleObjects = [];
  for (const item of plan.objects) {
    if (item.id === hiddenShapeId) {
      continue;
    }
    if (!grid || boundsIntersect(objectBounds(item, n), view)) {
      visibleObjects.push(item);
    }
  }
  ctx.save();
  if (dimObjects) {
    ctx.globalAlpha *= 0.35;
  }
  drawObjects(
    ctx,
    { ...plan, objects: visibleObjects },
    scale,
    ox,
    oy,
    grid,
    selected,
    content?.includeObjectNames,
    filter,
  );
  ctx.restore();
  const walls = preview ? [...plan.walls.filter(notPreview), preview] : plan.walls;
  /**
   * 仮編集中の壁を除く。
   * @param wall 壁
   * @returns 他の壁か
   */
  function notPreview(wall: PlanWall): boolean {
    return wall.id !== preview?.id;
  }
  const originalWall = preview
    ? plan.walls.find(
        /**
         * 仮編集中の元壁を探す。
         * @param wall 壁
         * @returns 同じ壁か
         */
        wall => wall.id === preview.id,
      )
    : undefined;
  const sourceFixtures =
    preview && originalWall ? resizeWallFixtures(originalWall, preview, plan.fixtures, n).kept : plan.fixtures;
  const fixtures = fixturePreview ? [...sourceFixtures.filter(notFixturePreview), fixturePreview] : sourceFixtures;
  /**
   * 仮編集中の建具を除く。
   * @param fixture 建具
   * @returns 他の建具か
   */
  function notFixturePreview(fixture: PlanFixture): boolean {
    return fixture.id !== fixturePreview?.id;
  }
  if (grid || reference.adjacentWalls) {
    drawFloorplanReference(ctx, reference, scale, ox, oy);
  }
  drawWalls(ctx, walls, fixtures, n, scale, ox, oy, grid, selected, fixturePreview?.id, selectedFixtures, filter);
  opacity('pillar');
  drawPillars(ctx, plan, scale, ox, oy, grid ? selected : undefined, pillarPreview);
  opacity('site');
  drawShapeOutline(ctx, plan.site, step, ox, oy, true);
  for (const connection of connections) {
    opacity(connection.kind === 'stairs' ? 'level-stairs' : 'ladder');
    const levels = connectionLevels(connection);
    if (levels.includes(floorNumber(plan))) {
      drawLevelConnections(
        ctx,
        [connection],
        scale,
        ox,
        oy,
        floorNumber(plan) === Math.min(...levels),
        false,
        true,
        walls,
        n,
      );
    }
  }
  opacity('name-place');
  for (const label of visibleLabels) {
    if (grid && selected === label.id) {
      outline(ctx, label.cells, scale / plan.division, ox, oy, '#347daa');
      drawNameAnchor(ctx, label.cells, step, ox, oy);
    }
    if (content?.includeLabelNames !== false) {
      drawLabel(
        ctx,
        label.name,
        label.label,
        label.fontSize,
        planShape(label.cells).area,
        plan,
        scale,
        ox,
        oy,
        label.writing,
        label.subtitle,
      );
    }
  }
  opacity('station');
  drawPlacedLabels(ctx, environment, scale, ox, oy, content?.includeFacilityNames);
  ctx.globalAlpha = alpha;
  drawTunnels(ctx, plan, scale, ox, oy, hiddenTunnelId, undefined, content?.includeTunnelNames);
  for (const station of plan.stations) {
    if (grid && station.id === selected) {
      outlineShape(ctx, station, n, step, ox, oy, '#2c7653');
      if (rectangularName(station.cells)) {
        drawSelectionCorner(ctx, bounds(facilityCells(station, n)), step, ox, oy, '#2c7653');
      }
    }
  }
  opacity('room');
  for (const room of plan.rooms) {
    if (grid && room.id === selected) {
      drawRoomRegion(ctx, room.cells, scale, n, ox, oy);
    }
    if (content?.includeRoomNames !== false) {
      drawRoomName(ctx, room, n, ox, oy, scale);
    }
  }
  ctx.globalAlpha = alpha;
  for (const entrance of plan.entrances) {
    if (entrance.x !== null && entrance.y !== null) {
      drawEntranceMarker(ctx, ox + entrance.x * scale, oy + entrance.y * scale, entrance.side, entrance.number, scale);
    }
  }
}
/**
 * 黒輪郭を先に一括描画し、接続部の継ぎ目を出さず壁と塀を異なる色で塗る。
 * @param ctx 描画先
 * @param walls 線一覧
 * @param fixtures 建具
 * @param n 分割
 * @param scale 基準セル画素
 * @param ox 原点X
 * @param oy 原点Y
 * @param grid 編集中
 * @param selected 選択ID
 * @param fixturePreview 仮建具ID
 * @param selectedFixtures 複数選択中の建具ID
 * @param filter 選択対象外の種類
 * @returns なし
 */
function drawWalls(
  ctx: CanvasRenderingContext2D,
  walls: PlanWall[],
  fixtures: PlanFixture[],
  n: number,
  scale: number,
  ox: number,
  oy: number,
  grid: boolean,
  selected?: string,
  fixturePreview?: string,
  selectedFixtures?: ReadonlySet<string>,
  filter?: ReadonlySet<string>,
): void {
  const alpha = ctx.globalAlpha;
  const step = gridPixels(scale, n);
  const metrics = wallMetrics(scale, n);
  const width = metrics.widthPx;
  const border = metrics.borderPx;
  const inside = metrics.insidePx;
  const geometry = planWallGeometry(walls, n);
  const view = canvasView(ctx, step, ox, oy, Math.max(32, width + 8));
  const visible: PlanWall[] = [];
  const byParent = new Map<string, PlanFixture[]>();
  for (const wall of walls) {
    const g = geometry.get(wall)!;
    if (
      boundsIntersect(
        {
          x: Math.min(g.start.x, g.end.x),
          y: Math.min(g.start.y, g.end.y),
          width: Math.abs(g.end.x - g.start.x),
          height: Math.abs(g.end.y - g.start.y),
        },
        view,
      )
    ) {
      visible.push(wall);
    }
  }
  for (const fixture of fixtures) {
    const group = byParent.get(fixture.parentId) ?? [];
    group.push(fixture);
    byParent.set(fixture.parentId, group);
  }
  ctx.save();
  // 壁の辺は図面上で丸め、パン量は小数のまま反映する。
  ctx.translate(ox, oy);
  for (const inner of [false, true]) {
    for (const wall of visible) {
      ctx.globalAlpha = alpha * (filter?.has(wall.kind) ? filteredOpacity : 1);
      const g = geometry.get(wall)!;
      const a = g.start;
      const b = g.end;
      const dx = Math.sign(b.x - a.x);
      const dy = Math.sign(b.y - a.y);
      if (!dx && !dy) {
        continue;
      }
      const outerFirst = g.junctionStart ? width / 2 : 0;
      const outerLast = g.junctionEnd ? width / 2 : 0;
      const first = inner ? Math.max(0, outerFirst - border) : outerFirst;
      const last = inner ? Math.max(0, outerLast - border) : outerLast;
      const startCap = inner && !g.connectedStart ? border : 0;
      const endCap = inner && !g.connectedEnd ? border : 0;
      ctx.fillStyle = inner
        ? wall.kind === 'wall'
          ? CANVAS_METRICS.wall.fillColor
          : '#dcaa65'
        : wall.id === selected
          ? '#226e48'
          : CANVAS_METRICS.wall.borderColor;
      drawWallRect(
        ctx,
        a.x * step - dx * first + dx * startCap,
        a.y * step - dy * first + dy * startCap,
        b.x * step + dx * last - dx * endCap,
        b.y * step + dy * last - dy * endCap,
        inner ? inside : width,
      );
    }
  }
  ctx.restore();
  ctx.save();
  for (const wall of visible) {
    const a = position(wall.start, n);
    const b = position(wall.end, n);
    for (const fixture of byParent.get(wall.id) ?? []) {
      if (fixture.parentId !== wall.id || fixtureOffsets(fixture, n).end > wallLength(wall, n)) {
        continue;
      }
      ctx.globalAlpha = alpha * (filter?.has(fixture.kind) ? filteredOpacity : 1);
      const s = position(fixture.start, n);
      const e = position(fixture.end, n);
      ctx.strokeStyle =
        grid && (fixture.id === selected || selectedFixtures?.has(fixture.id))
          ? '#2c7653'
          : fixture.kind === 'window'
            ? '#b5e2f2'
            : '#fff1d6';
      ctx.lineWidth = inside;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(ox + (a.x + s.x) * step, oy + (a.y + s.y) * step);
      ctx.lineTo(ox + (a.x + e.x) * step, oy + (a.y + e.y) * step);
      ctx.stroke();
      ctx.lineWidth = CANVAS_METRICS.stroke.gridPx;
      ctx.strokeStyle = '#52564c';
      ctx.beginPath();
      ctx.moveTo(ox + (a.x + s.x) * step, oy + (a.y + s.y) * step);
      ctx.lineTo(ox + (a.x + e.x) * step, oy + (a.y + e.y) * step);
      ctx.stroke();
      if (grid && (fixture.id === selected || fixture.id === fixturePreview)) {
        ctx.fillStyle = '#2c7653';
        for (const p of [s, e]) {
          ctx.fillRect(
            ox + (a.x + p.x) * step - handleMetrics('fixture').halfPx,
            oy + (a.y + p.y) * step - handleMetrics('fixture').halfPx,
            handleMetrics('fixture').sizePx,
            handleMetrics('fixture').sizePx,
          );
        }
      }
    }
    if (grid && wall.id === selected) {
      ctx.fillStyle = '#2c7653';
      const h = handleMetrics();
      for (const p of [a, b]) {
        ctx.fillRect(ox + p.x * step - h.halfPx, oy + p.y * step - h.halfPx, h.sizePx, h.sizePx);
      }
    }
  }
  ctx.restore();
}
/**
 * 直線を角形の矩形として描き、分割状態による継ぎ目の描画差をなくす。
 * @param ctx 描画先
 * @param x1 始点X
 * @param y1 始点Y
 * @param x2 終点X
 * @param y2 終点Y
 * @param width 描画幅画素
 * @returns なし
 */
function drawWallRect(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
): void {
  const horizontal = y1 === y2;
  const left = Math.round(horizontal ? Math.min(x1, x2) : x1 - width / 2);
  const right = Math.round(horizontal ? Math.max(x1, x2) : x1 + width / 2);
  const top = Math.round(horizontal ? y1 - width / 2 : Math.min(y1, y2));
  const bottom = Math.round(horizontal ? y1 + width / 2 : Math.max(y1, y2));
  ctx.fillRect(
    left,
    top,
    horizontal ? right - left : Math.max(1, right - left),
    horizontal ? Math.max(1, bottom - top) : bottom - top,
  );
}
/**
 * 移動中の部屋の床・壁・建具を半透明で重ねる。
 * @param ctx 描画先
 * @param plan 移動内容
 * @param scale 1m画素
 * @param ox 横原点
 * @param oy 縦原点
 * @returns なし
 */
export function drawRoomPreview(
  ctx: CanvasRenderingContext2D,
  plan: Floorplan,
  scale: number,
  ox: number,
  oy: number,
): void {
  const n = plan.division;
  const step = gridPixels(scale, n);
  ctx.save();
  ctx.globalAlpha = 0.45;
  for (const [value, state] of Object.entries(plan.floors)) {
    const p = cell(value as CellKey);
    ctx.fillStyle = state === 'hole' ? '#22252b' : FLOOR_MATERIALS[state!].color;
    ctx.fillRect(ox + p.x * step, oy + p.y * step, step, step);
  }
  drawObjects(ctx, plan, scale, ox, oy, false);
  drawWalls(ctx, plan.walls, plan.fixtures, n, scale, ox, oy, false);
  drawPillars(ctx, plan, scale, ox, oy);
  for (const room of plan.rooms) {
    drawRoomRegion(ctx, room.cells, scale, n, ox, oy);
    drawRoomName(ctx, room, n, ox, oy, scale);
  }
  ctx.restore();
}

/**
 * 部屋の設定対象を半透明で強調表示する。
 * @param ctx 描画先
 * @param cells 範囲
 * @param scale 1m画素
 * @param division 分割数
 * @param ox 横原点
 * @param oy 縦原点
 * @returns なし
 */
export function drawRoomRegion(
  ctx: CanvasRenderingContext2D,
  cells: CellKey[],
  scale: number,
  division: number,
  ox: number,
  oy: number,
): void {
  const step = scale / division;
  ctx.save();
  ctx.fillStyle = '#28856330';
  for (const value of cells) {
    const at = cell(value);
    ctx.fillRect(ox + at.x * step, oy + at.y * step, step, step);
  }
  outline(ctx, cells, step, ox, oy, '#288563');
  ctx.restore();
}
/**
 * 表示可能な部屋名と補足を共通の文字矩形に描く。
 * @param ctx 描画先
 * @param room 部屋
 * @param division 分割数
 * @param ox 横原点
 * @param oy 縦原点
 * @param scale 基準セル画素数
 * @returns なし
 */
function drawRoomName(
  ctx: CanvasRenderingContext2D,
  room: PlanRoom,
  division: number,
  ox: number,
  oy: number,
  scale: number,
): void {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = '#fffef9';
  ctx.fillStyle = '#343e31';
  for (const line of roomLabelLines(ctx, room, division, scale)) {
    ctx.font = line.font;
    ctx.lineWidth = line.subtitle ? subtitleStroke(line.size) : CANVAS_METRICS.stroke.textPx;
    drawNameText(ctx, line.text, ox + line.x, oy + line.y, line.size, room.writing);
  }
  ctx.restore();
}

/**
 * 階段・梯子を取り付け方向に合わせて描く。接続の下側では上りとして描く。
 * @param ctx 描画先
 * @param connections 接続
 * @param scale 1m画素
 * @param ox 横原点
 * @param oy 縦原点
 * @param lowerSide 接続の下側の階を表示するか
 * @param preview プレビューか
 * @param valid 配置可能か
 * @param walls 表示階の壁
 * @param division 分割数
 * @returns なし
 */
export function drawLevelConnections(
  ctx: CanvasRenderingContext2D,
  connections: LevelConnection[],
  scale: number,
  ox: number,
  oy: number,
  lowerSide = false,
  preview = false,
  valid = true,
  walls: PlanWall[] = [],
  division = 1,
): void {
  for (const connection of connections) {
    drawConnectionLayout(ctx, connection, scale, ox, oy, lowerSide, preview, valid, walls, division);
  }
}

/**
 * 建設可能な敷地境界と隣接階の壁を編集用に重ねる。現在階の壁より背面へ描く。
 * @param ctx 描画先
 * @param reference 参考表示
 * @param scale 1m画素
 * @param ox 横原点
 * @param oy 縦原点
 * @returns なし
 */
export function drawFloorplanReference(
  ctx: CanvasRenderingContext2D,
  reference: FloorplanReference,
  scale: number,
  ox: number,
  oy: number,
): void {
  if (reference.adjacentWalls) {
    const { walls, division } = reference.adjacentWalls;
    ctx.save();
    ctx.globalAlpha = 0.35;
    const structural: PlanWall[] = [];
    for (const wall of walls) {
      if (wall.kind === 'wall') {
        structural.push(wall);
      }
    }
    drawWalls(ctx, structural, [], division, scale, ox, oy, false);
    ctx.restore();
  }
  if (reference.site) {
    ctx.save();
    ctx.setLineDash([6, 4]);
    drawPlanOutline(ctx, reference.site.cells, scale / reference.site.division, ox, oy, '#6ed6f0');
    ctx.restore();
  }
}

/**
 * ドラッグ配置の階段・壁付属梯子と出口を実寸で描く。
 * @param ctx 描画先
 * @param c 接続
 * @param scale 画素毎m
 * @param ox 原点X
 * @param oy 原点Y
 * @param lowerSide 下側の階か
 * @param preview 仮配置か
 * @param valid 設置可能か
 * @param walls 表示階の壁
 * @param division 分割数
 * @returns なし
 */
function drawConnectionLayout(
  ctx: CanvasRenderingContext2D,
  c: LevelConnection,
  scale: number,
  ox: number,
  oy: number,
  lowerSide: boolean,
  preview: boolean,
  valid: boolean,
  walls: PlanWall[],
  division: number,
): void {
  const b = connectionDisplayBounds(c, walls, division);
  const d = layoutVector(c);
  const length = d.x ? b.width : b.height;
  const width = d.x ? b.height : b.width;
  const x = ox + b.x * scale;
  const y = oy + b.y * scale;
  ctx.save();
  if (preview) {
    ctx.globalAlpha = 0.65;
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, b.width * scale, b.height * scale);
  ctx.clip();
  ctx.fillStyle = preview && !valid ? '#b63939' : '#686158';
  ctx.fillRect(x, y, b.width * scale, b.height * scale);
  ctx.strokeStyle = preview && !valid ? '#ffaaaa' : '#eee4cf';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, Math.max(0, b.width * scale - 1), Math.max(0, b.height * scale - 1));
  const start = {
    x: d.x ? (d.x > 0 ? b.x : b.x + b.width) : b.x + b.width / 2,
    y: d.y ? (d.y > 0 ? b.y : b.y + b.height) : b.y + b.height / 2,
  };
  const end = { x: start.x + d.x * length, y: start.y + d.y * length };
  const steps = Math.max(3, Math.round(length * 4));
  ctx.beginPath();
  for (let i = 1; i < steps; i++) {
    const p = { x: start.x + (d.x * length * i) / steps, y: start.y + (d.y * length * i) / steps };
    ctx.moveTo(ox + (p.x - (d.y ? width * 0.4 : 0)) * scale, oy + (p.y - (d.x ? width * 0.4 : 0)) * scale);
    ctx.lineTo(ox + (p.x + (d.y ? width * 0.4 : 0)) * scale, oy + (p.y + (d.x ? width * 0.4 : 0)) * scale);
  }
  ctx.stroke();
  ctx.fillStyle = '#61c3f0';
  const side = { x: d.y * width * 0.4, y: d.x * width * 0.4 };
  ctx.beginPath();
  ctx.moveTo(ox + (start.x - side.x) * scale, oy + (start.y - side.y) * scale);
  ctx.lineTo(ox + (start.x + side.x) * scale, oy + (start.y + side.y) * scale);
  ctx.lineTo(
    ox + (start.x + d.x * Math.min(0.2, length * 0.3)) * scale,
    oy + (start.y + d.y * Math.min(0.2, length * 0.3)) * scale,
  );
  ctx.closePath();
  ctx.fill();
  ctx.font = `bold ${Math.max(7, Math.min(12, width * scale * 0.6))}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8c868';
  ctx.fillText(
    lowerSide ? '上' : '下',
    ox + (end.x - d.x * length * 0.2) * scale,
    oy + (end.y - d.y * length * 0.2) * scale,
  );
  ctx.restore();
  if (preview && c.kind === 'stairs') {
    const exit = layoutBounds(c, true);
    ctx.fillStyle = c.target === 0 ? '#686158' : '#b8733b';
    ctx.fillRect(ox + exit.x * scale, oy + exit.y * scale, exit.width * scale, exit.height * scale);
    ctx.setLineDash([3, 3]);
    ctx.strokeRect(ox + exit.x * scale, oy + exit.y * scale, exit.width * scale, exit.height * scale);
  }
  ctx.restore();
}

/**
 * 反転の基準線を描画する。
 * @param ctx 描画先
 * @param axis 縦横軸
 * @param value 分割座標
 * @param plan 間取り
 * @param scale 倍率
 * @param ox 横原点
 * @param oy 縦原点
 * @returns なし
 */
export function drawRoomMirrorAxis(
  ctx: CanvasRenderingContext2D,
  axis: 'x' | 'y',
  value: number,
  plan: Floorplan,
  scale: number,
  ox: number,
  oy: number,
): void {
  const step = scale / plan.division;
  ctx.save();
  ctx.strokeStyle = '#e9b949';
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 4]);
  ctx.beginPath();
  ctx.moveTo(axis === 'x' ? ox + value * step : ox, axis === 'y' ? oy + value * step : oy);
  ctx.lineTo(
    axis === 'x' ? ox + value * step : ox + plan.cols * scale,
    axis === 'y' ? oy + value * step : oy + plan.rows * scale,
  );
  ctx.stroke();
  ctx.restore();
}

/**
 * 選択した構造の床と壁を強調する。
 * @param ctx 描画先
 * @param plan 表示階
 * @param cells 選択セル
 * @param wallIds 選択壁
 * @param scale 倍率
 * @param ox 横原点
 * @param oy 縦原点
 * @returns なし
 */
export function drawStructureSelection(
  ctx: CanvasRenderingContext2D,
  plan: Floorplan,
  cells: CellKey[],
  wallIds: string[],
  scale: number,
  ox: number,
  oy: number,
): void {
  if (cells.length) {
    drawRoomRegion(ctx, cells, scale, plan.division, ox, oy);
  }
  const ids = new Set(wallIds);
  const step = scale / plan.division;
  ctx.save();
  ctx.strokeStyle = '#35c58a';
  ctx.lineWidth = 3;
  ctx.setLineDash([6, 3]);
  ctx.beginPath();
  for (const wall of plan.walls) {
    if (ids.has(wall.id)) {
      const a = position(wall.start, plan.division);
      const b = position(wall.end, plan.division);
      ctx.moveTo(ox + a.x * step, oy + a.y * step);
      ctx.lineTo(ox + b.x * step, oy + b.y * step);
    }
  }
  ctx.stroke();
  ctx.restore();
}
