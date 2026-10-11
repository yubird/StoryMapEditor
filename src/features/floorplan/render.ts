import { facilityCells } from '../map/document.ts';
import { PAINTS } from '../../models/map.ts';
import { landscape } from './environment.ts';
import { drawTracks, drawPlacedAssets, drawPlacedLabels } from '../canvas/render.ts';
import type { Edge, CellKey } from '../../models/map.ts';
import { bounds, cell, position } from '../../utils/grid.ts';
import { outline } from '../canvas/render.ts';
import { FLOOR_MATERIALS, type Floorplan, type PlanFixture, type PlanWall, type PlanRoom } from './model.ts';
import { fixtureOffsets, wallLength } from './document.ts';

/** 敷地・床・壁・建具・接続位置を描く。@param ctx 描画先 @param plan 間取り @param scale 1m画素 @param ox 横原点 @param oy 縦原点 @param grid 方眼 @param selected 選択ID @param preview 仮壁 @param fixturePreview 仮建具 @returns なし */
export function drawFloorplan(ctx: CanvasRenderingContext2D, plan: Floorplan, scale: number, ox: number, oy: number, grid: boolean, selected?: string, preview?: PlanWall, fixturePreview?: PlanFixture): void {
  const n = plan.division, step = scale / n;
  ctx.fillStyle = '#fffef9'; ctx.fillRect(ox, oy, plan.cols * scale, plan.rows * scale);
  ctx.fillStyle = '#e2efd9'; for (const value of plan.site) { const p = cell(value); ctx.fillRect(ox + p.x * step, oy + p.y * step, step + .25, step + .25); }
  for (const [value, state] of Object.entries(plan.paint)) { const at = cell(value as CellKey); ctx.fillStyle = PAINTS[state!].color; ctx.fillRect(ox + at.x * step, oy + at.y * step, step + .25, step + .25); }
  for (const [value, state] of Object.entries(plan.floors)) { const p = cell(value as CellKey); ctx.fillStyle = FLOOR_MATERIALS[state!].color; ctx.fillRect(ox + p.x * step, oy + p.y * step, step + .25, step + .25); }
  outline(ctx, plan.site, step, ox, oy, '#839877');
  const environment = landscape(plan); drawTracks(ctx, environment, scale, ox, oy); drawPlacedAssets(ctx, environment, scale, ox, oy);
  if (grid) {
    const width = ctx.canvas.width / (globalThis.devicePixelRatio || 1), height = ctx.canvas.height / (globalThis.devicePixelRatio || 1);
    for (let x = Math.max(0, Math.floor(-ox / step)); x <= Math.min(plan.cols * n, Math.ceil((width - ox) / step)); x++) { ctx.strokeStyle = x % n ? '#aeb5a52a' : '#858b7b55'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(ox + x * step, oy); ctx.lineTo(ox + x * step, oy + plan.rows * scale); ctx.stroke(); }
    for (let y = Math.max(0, Math.floor(-oy / step)); y <= Math.min(plan.rows * n, Math.ceil((height - oy) / step)); y++) { ctx.strokeStyle = y % n ? '#aeb5a52a' : '#858b7b55'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(ox, oy + y * step); ctx.lineTo(ox + plan.cols * scale, oy + y * step); ctx.stroke(); }
  }
  const walls = preview ? [...plan.walls.filter(notPreview), preview] : plan.walls;
  /** 仮編集中の壁を除く。@param wall 壁 @returns 他の壁か */
  function notPreview(wall: PlanWall): boolean { return wall.id !== preview?.id; }
  const fixtures = fixturePreview ? [...plan.fixtures.filter(notFixturePreview), fixturePreview] : plan.fixtures;
  /** 仮編集中の建具を除く。@param fixture 建具 @returns 他の建具か */
  function notFixturePreview(fixture: PlanFixture): boolean { return fixture.id !== fixturePreview?.id; }
  for (const wall of walls) {
    const a = position(wall.start, n), b = position(wall.end, n); ctx.lineWidth = Math.max(1, wall.thickness * scale); ctx.strokeStyle = wall.id === selected ? '#2c7653' : wall.kind === 'fence' ? '#746651' : '#44494a';
    const dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y), startExtension = junctionExtension(wall, a, walls, n, scale), endExtension = junctionExtension(wall, b, walls, n, scale);
    const x1 = ox + a.x * step - dx * startExtension, y1 = oy + a.y * step - dy * startExtension, x2 = ox + b.x * step + dx * endExtension, y2 = oy + b.y * step + dy * endExtension;
    ctx.save(); ctx.fillStyle = ctx.strokeStyle;
    drawWallRect(ctx, x1, y1, x2, y2, ctx.lineWidth);
    ctx.restore();
    for (const fixture of fixtures) {
      if (fixture.parentId !== wall.id || fixtureOffsets(fixture, n).end > wallLength(wall, n)) continue;
      const s = position(fixture.start, n), e = position(fixture.end, n);
      ctx.strokeStyle = fixture.id === selected ? '#2c7653' : fixture.kind === 'window' ? '#8bc0d3' : '#efd6ab'; ctx.lineWidth = Math.max(3, wall.thickness * scale + 1);
      ctx.beginPath(); ctx.moveTo(ox + (a.x + s.x) * step, oy + (a.y + s.y) * step); ctx.lineTo(ox + (a.x + e.x) * step, oy + (a.y + e.y) * step); ctx.stroke();
      ctx.lineWidth = 1; ctx.strokeStyle = '#52564c'; ctx.beginPath(); ctx.moveTo(ox + (a.x + s.x) * step, oy + (a.y + s.y) * step); ctx.lineTo(ox + (a.x + e.x) * step, oy + (a.y + e.y) * step); ctx.stroke();
      if (grid && (fixture.id === selected || fixture.id === fixturePreview?.id)) {
        ctx.fillStyle = '#2c7653';
        for (const p of [s, e]) ctx.fillRect(ox + (a.x + p.x) * step - 4, oy + (a.y + p.y) * step - 4, 8, 8);
      }
    }
    if (grid && wall.id === selected) { ctx.fillStyle = '#2c7653'; ctx.fillRect(ox + a.x * step - 3, oy + a.y * step - 3, 6, 6); ctx.fillRect(ox + b.x * step - 5, oy + b.y * step - 5, 10, 10); }
  }
  drawPlacedLabels(ctx, environment, scale, ox, oy);
  for (const station of plan.stations) if (grid && station.id === selected) {
    const cells = facilityCells(station, n); outline(ctx, cells, step, ox, oy, '#2c7653'); if (!station.brushed) { const b = bounds(cells); ctx.fillStyle = '#2c7653'; ctx.fillRect(ox + (b.x + b.width) * step - 5, oy + (b.y + b.height) * step - 5, 10, 10); }
  }
  for (const room of plan.rooms) {
    if (grid && room.id === selected) drawRoomRegion(ctx, room.cells, scale, n, ox, oy);
    drawRoomName(ctx, room, scale / n, ox, oy);
  }
  if (plan.connection) drawConnection(ctx, plan.connection, scale, ox, oy);
}
/** 直線を角形の矩形として描き、分割状態による継ぎ目の描画差をなくす。@param ctx 描画先 @param x1 始点X @param y1 始点Y @param x2 終点X @param y2 終点Y @param width 厚み画素 @returns なし */
function drawWallRect(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, width: number): void {
  const horizontal = y1 === y2;
  const left = Math.round(horizontal ? Math.min(x1, x2) : x1 - width / 2), right = Math.round(horizontal ? Math.max(x1, x2) : x1 + width / 2);
  const top = Math.round(horizontal ? y1 - width / 2 : Math.min(y1, y2)), bottom = Math.round(horizontal ? y1 + width / 2 : Math.max(y1, y2));
  ctx.fillRect(left, top, horizontal ? right - left : Math.max(1, right - left), horizontal ? Math.max(1, bottom - top) : bottom - top);
}
/** 直交する壁・塀との接続端だけ描画を延ばす量を求める。@param wall 描画対象 @param at 端点 @param walls 壁・塀一覧 @param division 分割数 @param scale 1m画素 @returns 接続先の半厚み（画素）、未接続なら0 */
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
    if (connected) extension = Math.max(extension, Math.max(1, other.thickness * scale) / 2);
  }
  return extension;
}
/** 引き継いだ主出入り口を三角で描く。@param ctx 描画先 @param c 接続位置 @param scale 1m画素 @param ox 横原点 @param oy 縦原点 @returns なし */
function drawConnection(ctx: CanvasRenderingContext2D, c: { x: number; y: number; side: Edge; road: 'road' | 'street' | null }, scale: number, ox: number, oy: number): void {
  const x = ox + c.x * scale, y = oy + c.y * scale, r = 5 * scale / 32, dx = c.side === 'left' ? -1 : c.side === 'right' ? 1 : 0, dy = c.side === 'top' ? -1 : c.side === 'bottom' ? 1 : 0;
  ctx.beginPath(); ctx.moveTo(x + dx * r, y + dy * r); ctx.lineTo(x - dx * r + dy * r, y - dy * r - dx * r); ctx.lineTo(x - dx * r - dy * r, y - dy * r + dx * r); ctx.closePath(); ctx.fillStyle = c.road ? '#343e31' : '#fffef9'; ctx.strokeStyle = '#343e31'; ctx.lineWidth = 1; ctx.fill(); ctx.stroke();
}

/** 移動中の部屋の床・壁・建具を半透明で重ねる。@param ctx 描画先 @param plan 移動内容 @param scale 1m画素 @param ox 横原点 @param oy 縦原点 @returns なし */
export function drawRoomPreview(ctx: CanvasRenderingContext2D, plan: Floorplan, scale: number, ox: number, oy: number): void {
  const n = plan.division, step = scale / n; ctx.save(); ctx.globalAlpha = .45;
  for (const [value, state] of Object.entries(plan.floors)) { const p = cell(value as CellKey); ctx.fillStyle = FLOOR_MATERIALS[state!].color; ctx.fillRect(ox + p.x * step, oy + p.y * step, step, step); }
  for (const wall of plan.walls) {
    const a = position(wall.start, n), b = position(wall.end, n), dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y);
    const first = junctionExtension(wall, a, plan.walls, n, scale), last = junctionExtension(wall, b, plan.walls, n, scale);
    ctx.fillStyle = '#207858'; drawWallRect(ctx, ox + a.x * step - dx * first, oy + a.y * step - dy * first, ox + b.x * step + dx * last, oy + b.y * step + dy * last, Math.max(1, wall.thickness * scale));
    for (const fixture of plan.fixtures) if (fixture.parentId === wall.id) {
      const s = position(fixture.start, n), e = position(fixture.end, n); ctx.strokeStyle = fixture.kind === 'window' ? '#8bc0d3' : '#efd6ab'; ctx.lineWidth = Math.max(3, wall.thickness * scale + 1);
      ctx.beginPath(); ctx.moveTo(ox + (a.x + s.x) * step, oy + (a.y + s.y) * step); ctx.lineTo(ox + (a.x + e.x) * step, oy + (a.y + e.y) * step); ctx.stroke();
    }
  }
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
  ctx.strokeText(room.name, ox + (nearest.x + .5) * step, oy + (nearest.y + .5) * step); ctx.fillText(room.name, ox + (nearest.x + .5) * step, oy + (nearest.y + .5) * step); ctx.restore();
}
