import { drawNameRanges } from '../labels/appearance.ts';
import { drawNameAnchor } from '../labels/resize.ts';
import { drawNameText } from '../labels/writing.ts';
import { drawObjects } from '../placed-assets/object-render.ts';
import { floorNumber, connectionLevels } from './floors.ts';
import { drawLabel } from '../canvas/render.ts';
import type { FloorplanReference } from './level-reference.ts';
import { connectionVector } from './levels.ts';
import type { LevelConnection } from './model.ts';
import { facilityCells } from '../map/document.ts';
import { PAINTS } from '../../models/map.ts';
import { landscape } from './environment.ts';
import { drawEntranceMarker, drawTracks, drawPlacedAssets, drawPlacedLabels } from '../canvas/render.ts';
import type { CellKey } from '../../models/map.ts';
import { bounds, cell, position } from '../../utils/grid.ts';
import { outline } from '../canvas/render.ts';
import { FLOOR_MATERIALS, type Floorplan, type PlanFixture, type PlanWall, type PlanRoom } from './model.ts';
import { fixtureOffsets, wallLength } from './document.ts';

/** 敷地・床・壁・建具・接続位置を描く。@param ctx 描画先 @param plan 間取り @param scale 1m画素 @param ox 横原点 @param oy 縦原点 @param grid 方眼 @param selected 選択ID @param preview 仮壁 @param fixturePreview 仮建具 @param showWalkable 通行ツール選択中か @param connections 施設の接続 @param reference 編集用の敷地境界・隣接階の壁 @returns なし */
export function drawFloorplan(ctx: CanvasRenderingContext2D, plan: Floorplan, scale: number, ox: number, oy: number, grid: boolean, selected?: string, preview?: PlanWall, fixturePreview?: PlanFixture, showWalkable = false, connections: LevelConnection[] = plan.connections ?? [], reference: FloorplanReference = {}): void {
  const n = plan.division, step = scale / n;
  ctx.fillStyle = plan.level === '地下1階' ? '#686158' : '#fffef9'; ctx.fillRect(ox, oy, plan.cols * scale, plan.rows * scale);
  ctx.fillStyle = '#e2efd9'; for (const value of plan.site) { const p = cell(value); ctx.fillRect(ox + p.x * step, oy + p.y * step, step + .25, step + .25); }
  for (const [value, state] of Object.entries(plan.paint)) { const at = cell(value as CellKey); ctx.fillStyle = PAINTS[state!].color; ctx.fillRect(ox + at.x * step, oy + at.y * step, step + .25, step + .25); }
  for (const [value, state] of Object.entries(plan.floors)) { const p = cell(value as CellKey); ctx.fillStyle = state === 'hole' ? '#22252b' : FLOOR_MATERIALS[state!].color; ctx.fillRect(ox + p.x * step, oy + p.y * step, step + .25, step + .25); }
  drawNameRanges(ctx, plan.labels ?? [], n, scale, ox, oy);
  outline(ctx, plan.site, step, ox, oy, '#839877');
  const environment = landscape(plan); drawTracks(ctx, environment, scale, ox, oy); drawPlacedAssets(ctx, environment, scale, ox, oy);
  if (showWalkable) { ctx.fillStyle = '#20b5d875'; for (const value of plan.walkable) { const p = cell(value); ctx.fillRect(ox + p.x * step, oy + p.y * step, step, step); } }
  if (grid) {
    const width = ctx.canvas.width / (globalThis.devicePixelRatio || 1), height = ctx.canvas.height / (globalThis.devicePixelRatio || 1);
    for (let x = Math.max(0, Math.floor(-ox / step)); x <= Math.min(plan.cols * n, Math.ceil((width - ox) / step)); x++) { ctx.strokeStyle = x % n ? '#aeb5a52a' : '#858b7b55'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(ox + x * step, oy); ctx.lineTo(ox + x * step, oy + plan.rows * scale); ctx.stroke(); }
    for (let y = Math.max(0, Math.floor(-oy / step)); y <= Math.min(plan.rows * n, Math.ceil((height - oy) / step)); y++) { ctx.strokeStyle = y % n ? '#aeb5a52a' : '#858b7b55'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(ox, oy + y * step); ctx.lineTo(ox + plan.cols * scale, oy + y * step); ctx.stroke(); }
  }
  drawObjects(ctx, plan, scale, ox, oy, grid, selected);
  const walls = preview ? [...plan.walls.filter(notPreview), preview] : plan.walls;
  /** 仮編集中の壁を除く。@param wall 壁 @returns 他の壁か */
  function notPreview(wall: PlanWall): boolean { return wall.id !== preview?.id; }
  const fixtures = fixturePreview ? [...plan.fixtures.filter(notFixturePreview), fixturePreview] : plan.fixtures;
  /** 仮編集中の建具を除く。@param fixture 建具 @returns 他の建具か */
  function notFixturePreview(fixture: PlanFixture): boolean { return fixture.id !== fixturePreview?.id; }
  if (grid) drawFloorplanReference(ctx, reference, scale, ox, oy);
  drawWalls(ctx, walls, fixtures, n, scale, ox, oy, grid, selected, fixturePreview?.id);
  for (const connection of connections) { const levels = connectionLevels(connection); if (levels.includes(floorNumber(plan))) drawLevelConnections(ctx, [connection], scale, ox, oy, floorNumber(plan) === Math.min(...levels)); }
  for (const label of plan.labels ?? []) { if (grid && selected === label.id) { outline(ctx, label.cells, scale / plan.division, ox, oy, '#347daa'); drawNameAnchor(ctx, label.cells, scale / plan.division, ox, oy); } drawLabel(ctx, label.name, label.label, label.fontSize, bounds(label.cells), plan, scale, ox, oy, label.writing); }
  drawPlacedLabels(ctx, environment, scale, ox, oy);
  for (const station of plan.stations) if (grid && station.id === selected) {
    const cells = facilityCells(station, n); outline(ctx, cells, step, ox, oy, '#2c7653'); if (!station.brushed) { const b = bounds(cells); ctx.fillStyle = '#2c7653'; ctx.fillRect(ox + (b.x + b.width) * step - 5, oy + (b.y + b.height) * step - 5, 10, 10); }
  }
  for (const room of plan.rooms) {
    if (grid && room.id === selected) drawRoomRegion(ctx, room.cells, scale, n, ox, oy);
    drawRoomName(ctx, room, scale / n, ox, oy);
  }
  for (const entrance of plan.entrances) if (entrance.x !== null && entrance.y !== null) drawEntranceMarker(ctx, ox + entrance.x * scale, oy + entrance.y * scale, entrance.side, entrance.number, scale);
}
/** 実寸属性ではない壁・塀の共通描画幅を求める。@param scale 基準セル画素 @returns 描画幅画素 */
function wallVisualWidth(scale: number): number { return Math.max(3, 6 * scale / 32); }
/** 接続端か調べ、直線の分割箇所には端の輪郭を付けない。@param wall 対象 @param at 端点 @param walls 線一覧 @param n 分割 @returns 他の線に接続するか */
function connectedEnd(wall: PlanWall, at: { x: number; y: number }, walls: PlanWall[], n: number): boolean {
  for (const other of walls) {
    if (other.id === wall.id) continue;
    const a = position(other.start, n), b = position(other.end, n);
    if (a.y === b.y ? at.y === a.y && at.x >= Math.min(a.x, b.x) && at.x <= Math.max(a.x, b.x) : at.x === a.x && at.y >= Math.min(a.y, b.y) && at.y <= Math.max(a.y, b.y)) return true;
  }
  return false;
}
/** 黒輪郭を先に一括描画し、接続部の継ぎ目を出さず壁と塀を異なる色で塗る。@param ctx 描画先 @param walls 線一覧 @param fixtures 建具 @param n 分割 @param scale 基準セル画素 @param ox 原点X @param oy 原点Y @param grid 編集中 @param selected 選択ID @param fixturePreview 仮建具ID @returns なし */
function drawWalls(ctx: CanvasRenderingContext2D, walls: PlanWall[], fixtures: PlanFixture[], n: number, scale: number, ox: number, oy: number, grid: boolean, selected?: string, fixturePreview?: string): void {
  const step = scale / n, width = wallVisualWidth(scale), border = Math.max(1, scale / 32), inside = Math.max(1, width - border * 2);
  ctx.save();
  for (const inner of [false, true]) for (const wall of walls) {
    const a = position(wall.start, n), b = position(wall.end, n), dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y);
    if (!dx && !dy) continue;
    const outerFirst = junctionExtension(wall, a, walls, n, scale), outerLast = junctionExtension(wall, b, walls, n, scale), first = inner ? Math.max(0, outerFirst - border) : outerFirst, last = inner ? Math.max(0, outerLast - border) : outerLast;
    const startCap = inner && !connectedEnd(wall, a, walls, n) ? border : 0, endCap = inner && !connectedEnd(wall, b, walls, n) ? border : 0;
    ctx.fillStyle = inner ? wall.kind === 'wall' ? '#6f9fc9' : '#dcaa65' : wall.id === selected ? '#226e48' : '#171b20';
    drawWallRect(ctx, ox + a.x * step - dx * first + dx * startCap, oy + a.y * step - dy * first + dy * startCap, ox + b.x * step + dx * last - dx * endCap, oy + b.y * step + dy * last - dy * endCap, inner ? inside : width);
  }
  for (const wall of walls) {
    const a = position(wall.start, n), b = position(wall.end, n);
    for (const fixture of fixtures) {
      if (fixture.parentId !== wall.id || fixtureOffsets(fixture, n).end > wallLength(wall, n)) continue;
      const s = position(fixture.start, n), e = position(fixture.end, n);
      ctx.strokeStyle = fixture.id === selected ? '#2c7653' : fixture.kind === 'window' ? '#b5e2f2' : '#fff1d6'; ctx.lineWidth = inside; ctx.lineCap = 'butt';
      ctx.beginPath(); ctx.moveTo(ox + (a.x + s.x) * step, oy + (a.y + s.y) * step); ctx.lineTo(ox + (a.x + e.x) * step, oy + (a.y + e.y) * step); ctx.stroke();
      ctx.lineWidth = 1; ctx.strokeStyle = '#52564c'; ctx.beginPath(); ctx.moveTo(ox + (a.x + s.x) * step, oy + (a.y + s.y) * step); ctx.lineTo(ox + (a.x + e.x) * step, oy + (a.y + e.y) * step); ctx.stroke();
      if (grid && (fixture.id === selected || fixture.id === fixturePreview)) { ctx.fillStyle = '#2c7653'; for (const p of [s, e]) ctx.fillRect(ox + (a.x + p.x) * step - 4, oy + (a.y + p.y) * step - 4, 8, 8); }
    }
    if (grid && wall.id === selected) { ctx.fillStyle = '#2c7653'; ctx.fillRect(ox + a.x * step - 3, oy + a.y * step - 3, 6, 6); ctx.fillRect(ox + b.x * step - 5, oy + b.y * step - 5, 10, 10); }
  }
  ctx.restore();
}
/** 直線を角形の矩形として描き、分割状態による継ぎ目の描画差をなくす。@param ctx 描画先 @param x1 始点X @param y1 始点Y @param x2 終点X @param y2 終点Y @param width 描画幅画素 @returns なし */
function drawWallRect(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, width: number): void {
  const horizontal = y1 === y2;
  const left = Math.round(horizontal ? Math.min(x1, x2) : x1 - width / 2), right = Math.round(horizontal ? Math.max(x1, x2) : x1 + width / 2);
  const top = Math.round(horizontal ? y1 - width / 2 : Math.min(y1, y2)), bottom = Math.round(horizontal ? y1 + width / 2 : Math.max(y1, y2));
  ctx.fillRect(left, top, horizontal ? right - left : Math.max(1, right - left), horizontal ? Math.max(1, bottom - top) : bottom - top);
}
/** 直交する壁・塀との接続端だけ描画を延ばす量を求める。@param wall 描画対象 @param at 端点 @param walls 壁・塀一覧 @param division 分割数 @param scale 1m画素 @returns 接続先の半描画幅（画素）、未接続なら0 */
function junctionExtension(wall: PlanWall, at: { x: number; y: number }, walls: PlanWall[], division: number, scale: number): number {
  const a = position(wall.start, division), b = position(wall.end, division), horizontal = a.y === b.y;
  if (a.x === b.x && a.y === b.y) return 0;
  let extension = 0;
  for (const other of walls) {
    if (other.id === wall.id) continue;
    const c = position(other.start, division), d = position(other.end, division);
    if (c.x === d.x && c.y === d.y || horizontal === (c.y === d.y)) continue;
    const connected = horizontal
      ? at.x === c.x && at.y >= Math.min(c.y, d.y) && at.y <= Math.max(c.y, d.y)
      : at.y === c.y && at.x >= Math.min(c.x, d.x) && at.x <= Math.max(c.x, d.x);
    if (connected) extension = Math.max(extension, Math.max(1, wallVisualWidth(scale)) / 2);
  }
  return extension;
}
/** 移動中の部屋の床・壁・建具を半透明で重ねる。@param ctx 描画先 @param plan 移動内容 @param scale 1m画素 @param ox 横原点 @param oy 縦原点 @returns なし */
export function drawRoomPreview(ctx: CanvasRenderingContext2D, plan: Floorplan, scale: number, ox: number, oy: number): void {
  const n = plan.division, step = scale / n; ctx.save(); ctx.globalAlpha = .45;
  for (const [value, state] of Object.entries(plan.floors)) { const p = cell(value as CellKey); ctx.fillStyle = state === 'hole' ? '#22252b' : FLOOR_MATERIALS[state!].color; ctx.fillRect(ox + p.x * step, oy + p.y * step, step, step); }
  drawObjects(ctx, plan, scale, ox, oy, false);
  drawWalls(ctx, plan.walls, plan.fixtures, n, scale, ox, oy, false);
  ctx.restore();
}

/** 部屋の設定対象を半透明で強調表示する。@param ctx 描画先 @param cells 範囲 @param scale 1m画素 @param division 分割数 @param ox 横原点 @param oy 縦原点 @returns なし */
export function drawRoomRegion(ctx: CanvasRenderingContext2D, cells: CellKey[], scale: number, division: number, ox: number, oy: number): void {
  const step = scale / division; ctx.save(); ctx.fillStyle = '#28856330';
  for (const value of cells) { const at = cell(value); ctx.fillRect(ox + at.x * step, oy + at.y * step, step, step); }
  outline(ctx, cells, step, ox, oy, '#288563'); ctx.restore();
}
/** 部屋名を範囲内で中心に近いセルへ表示する。@param ctx 描画先 @param room 部屋 @param step 分割セル画素 @param ox 横原点 @param oy 縦原点 @returns なし */
function drawRoomName(ctx: CanvasRenderingContext2D, room: PlanRoom, step: number, ox: number, oy: number): void {
  if (!room.cells.length) return;
  let x = 0, y = 0; for (const value of room.cells) { const at = cell(value); x += at.x + .5; y += at.y + .5; } x /= room.cells.length; y /= room.cells.length;
  let nearest = cell(room.cells[0]), distance = Infinity;
  for (const value of room.cells) { const at = cell(value), d = (at.x + .5 - x) ** 2 + (at.y + .5 - y) ** 2; if (d < distance) { nearest = at; distance = d; } }
  ctx.save(); ctx.font = '12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 3; ctx.strokeStyle = '#fffef9'; ctx.fillStyle = '#343e31';
  drawNameText(ctx, room.name, ox + (nearest.x + .5) * step, oy + (nearest.y + .5) * step, 12, room.writing); ctx.restore();
}

/** 階段・梯子を取り付け方向に合わせて描く。接続の下側では上りとして描く。@param ctx 描画先 @param connections 接続 @param scale 1m画素 @param ox 横原点 @param oy 縦原点 @param lowerSide 接続の下側の階を表示するか @param preview プレビューか @param valid 配置可能か @returns なし */
export function drawLevelConnections(ctx: CanvasRenderingContext2D, connections: LevelConnection[], scale: number, ox: number, oy: number, lowerSide = false, preview = false, valid = true): void {
  for (const connection of connections) {
    const d = connectionVector(connection.direction), count = connection.kind === 'ladder' ? 1 : connection.stairKind === 'standard' ? 3 : 2;
    const width = connection.width, cx = d.x ? .5 : width / 2, cy = d.y ? .5 : width / 2;
    const reverse = lowerSide && connection.kind === 'stairs', offset = reverse ? count - 1 : 0;
    ctx.save(); ctx.translate(ox + (connection.origin.x + d.x * offset + cx) * scale, oy + (connection.origin.y + d.y * offset + cy) * scale); ctx.rotate(Math.atan2(reverse ? -d.y : d.y, reverse ? -d.x : d.x));
    if (preview) { ctx.globalAlpha = .65; ctx.fillStyle = valid ? '#22252b' : '#b63939'; ctx.fillRect(-scale / 2, -scale * width / 2, count * scale, scale * width); }
    ctx.strokeStyle = preview && !valid ? '#ffaaaa' : lowerSide ? '#3d4549' : '#ece6d4'; ctx.lineWidth = Math.max(1, scale / 16);
    const first = -scale * .32, last = (count - .68) * scale, half = scale * width * (connection.kind === 'ladder' ? .22 : .34);
    ctx.beginPath(); ctx.moveTo(first, -half); ctx.lineTo(last, -half); ctx.moveTo(first, half); ctx.lineTo(last, half);
    const steps = connection.kind === 'ladder' ? 4 : count * 4;
    for (let i = 0; i <= steps; i++) { const x = first + (last - first) * i / steps; ctx.moveTo(x, -half); ctx.lineTo(x, half); } ctx.stroke();
    ctx.restore();
    // 薄い三角形の底辺を開始面へ合わせ、頂点を設置方向へ向ける。
    ctx.save(); ctx.translate(ox + (connection.origin.x + cx) * scale, oy + (connection.origin.y + cy) * scale); ctx.rotate(Math.atan2(d.y, d.x));
    if (preview) ctx.globalAlpha = .85;
    ctx.fillStyle = preview && !valid ? '#ffaaaa' : '#61c3f0';
    ctx.beginPath(); ctx.moveTo(-scale * .5, -scale * width / 2); ctx.lineTo(-scale * .5, scale * width / 2); ctx.lineTo(-scale * .32, 0); ctx.closePath(); ctx.fill(); ctx.restore();
    // 行き先は表示中の階を基準に示す。文字は平面方向に回転させない。
    const end = count - .75, x = ox + (connection.origin.x + cx + d.x * end) * scale, y = oy + (connection.origin.y + cy + d.y * end) * scale;
    ctx.save(); if (preview) ctx.globalAlpha = .85;
    const fontSize = Math.max(7, scale * Math.min(.34, width * .65));
    ctx.fillStyle = '#22252b'; ctx.fillRect(x - fontSize * .6, y - fontSize * .65, fontSize * 1.2, fontSize * 1.3);
    ctx.font = `bold ${fontSize}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(2, scale / 14); ctx.strokeStyle = '#22252b'; ctx.fillStyle = preview && !valid ? '#ffaaaa' : '#f8c868';
    const destination = lowerSide ? '上' : '下'; ctx.strokeText(destination, x, y); ctx.fillText(destination, x, y); ctx.restore();
  }
}

/** 建設可能な敷地境界と隣接階の壁を編集用に重ねる。現在階の壁より背面へ描く。@param ctx 描画先 @param reference 参考表示 @param scale 1m画素 @param ox 横原点 @param oy 縦原点 @returns なし */
export function drawFloorplanReference(ctx: CanvasRenderingContext2D, reference: FloorplanReference, scale: number, ox: number, oy: number): void {
  if (reference.adjacentWalls) {
    const { walls, division } = reference.adjacentWalls; ctx.save(); ctx.globalAlpha = .35;
    const structural: PlanWall[] = [];
    for (const wall of walls) if (wall.kind === 'wall') structural.push(wall);
    drawWalls(ctx, structural, [], division, scale, ox, oy, false); ctx.restore();
  }
  if (reference.site) {
    ctx.save(); ctx.setLineDash([6, 4]); outline(ctx, reference.site.cells, scale / reference.site.division, ox, oy, '#6ed6f0'); ctx.restore();
  }
}
