import { drawNameRanges } from '../labels/appearance.ts';
import { drawNameText, type Writing } from '../labels/writing.ts';
import { mapBlocks, reuseMapBlocks, type MapBlock } from './map-blocks.ts';
import type { Landscape } from '../brush/environment.ts';
import { PAINTS, STATION_COLOR, TRACK_COLOR, type Bounds, type Division, type CellKey, type Facility, type GridPoint, type MapDocument } from '../../models/map.ts';
import { bounds, cell, columnName, key, position } from '../../utils/grid.ts';
import { facilityCells } from '../map/document.ts';

/** セル集合の外周を描く。@param ctx 描画先 @param cells 集合 @param step セル画素 @param x 横原点 @param y 縦原点 @param color 色 @returns なし */
export function outline(ctx: CanvasRenderingContext2D, cells: CellKey[], step: number, x: number, y: number, color: string): void {
  const set = new Set(cells); ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.beginPath();
  for (const value of cells) {
    const p = cell(value), left = x + p.x * step, top = y + p.y * step;
    if (!set.has(key(p.x - 1, p.y))) { ctx.moveTo(left, top); ctx.lineTo(left, top + step); }
    if (!set.has(key(p.x + 1, p.y))) { ctx.moveTo(left + step, top); ctx.lineTo(left + step, top + step); }
    if (!set.has(key(p.x, p.y - 1))) { ctx.moveTo(left, top); ctx.lineTo(left + step, top); }
    if (!set.has(key(p.x, p.y + 1))) { ctx.moveTo(left, top + step); ctx.lineTo(left + step, top + step); }
  }
  ctx.stroke();
}
/** 幅に収まる名称を返す。@param ctx 描画先 @param text 完全名 @param maxWidth 表示幅 @returns 表示名 */
function ellipsis(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const chars = Array.from(text); while (chars.length && ctx.measureText(chars.join('') + '…').width > maxWidth) chars.pop();
  return chars.join('') + '…';
}
/** 中央基準のラベルを描く。@param ctx 描画先 @param name 名称 @param p 表示点 @param fontSize サイズ @param b 表示範囲 @param doc マップ @param scale 基準セル画素 @param ox 横原点 @param oy 縦原点 @param writing 文字方向 @returns なし */
export function drawLabel(ctx: CanvasRenderingContext2D, name: string, p: GridPoint, fontSize: number, b: Bounds, doc: Pick<MapDocument, 'division'>, scale: number, ox: number, oy: number, writing?: Writing): void {
  if (!name || fontSize * scale / 32 < 7) return;
  const at = position(p, doc.division), step = scale / doc.division;
  ctx.font = `500 ${fontSize * scale / 32}px system-ui, sans-serif`;
  const size = fontSize * scale / 32, available = Math.max(0, (writing === 'vertical' ? b.height : b.width) * step - 4);
  let text = ellipsis(ctx, name, available);
  if (writing === 'vertical') { const chars = Array.from(name), count = Math.floor(available / size); text = chars.length <= count ? name : count > 0 ? chars.slice(0, count - 1).join('') + '…' : ''; }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 3; ctx.strokeStyle = '#ffffffcc'; ctx.fillStyle = '#242722';
  drawNameText(ctx, text, ox + at.x * step, oy + at.y * step, size, writing);
}
/** 施設境界の出入り口を外向きの塗り・抜き三角で描く。@param ctx 描画先 @param facility 施設 @param doc マップ @param scale 基準セル画素 @param ox 横原点 @param oy 縦原点 @returns なし */
function drawEntrances(ctx: CanvasRenderingContext2D, facility: Facility, doc: Pick<MapDocument, 'division'>, scale: number, ox: number, oy: number): void {
  const origin = position(facility.origin, doc.division);
  for (let index = 0; index < facility.entrances.length; index++) {
    const entrance = facility.entrances[index];
    drawEntranceMarker(ctx, ox + (origin.x / doc.division + entrance.x) * scale, oy + (origin.y / doc.division + entrance.y) * scale, entrance.side, index + 1, scale);
  }
}
/** 主・副を番号付きの塗り・抜き三角で描く。道路接続状態は表示に使わない。@param ctx 描画先 @param x 横位置 @param y 縦位置 @param side 向き @param number 番号 @param scale セル画素 @returns なし */
export function drawEntranceMarker(ctx: CanvasRenderingContext2D, x: number, y: number, side: import('../../models/map.ts').Edge, number: number, scale: number): void {
  const r = 8 * scale / 32, dx = side === 'right' ? 1 : side === 'left' ? -1 : 0, dy = side === 'bottom' ? 1 : side === 'top' ? -1 : 0;
  ctx.save(); ctx.beginPath(); ctx.moveTo(x + dx * r, y + dy * r);
  ctx.lineTo(x - dx * r + dy * r, y - dy * r - dx * r); ctx.lineTo(x - dx * r - dy * r, y - dy * r + dx * r); ctx.closePath();
  ctx.fillStyle = number === 1 ? '#343e31' : '#fffef9'; ctx.strokeStyle = '#343e31'; ctx.lineWidth = Math.max(.75, scale / 32); ctx.fill(); ctx.stroke();
  ctx.font = `700 ${8 * scale / 32}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = number === 1 ? '#fffef9' : '#343e31';
  ctx.fillText(String(number), x - dx * r / 3, y - dy * r / 3); ctx.restore();
}
/** 軌道を黄色の無地、複線を斜線、ポイントをX模様で描く。@param ctx 描画先 @param doc 地図 @param scale 基準セル画素 @param ox 横原点 @param oy 縦原点 @param overlay 背景を塗らずポイント模様のみ描くか @returns なし */
export function drawTracks(ctx: CanvasRenderingContext2D, doc: Pick<Landscape, 'division' | 'tracks' | 'paint'>, scale: number, ox: number, oy: number, overlay = false): void {
  const step = scale / doc.division, spacing = 8 * scale / 32;
  for (const [value, track] of Object.entries(doc.tracks)) {
    if (!track || overlay && !track.point) continue;
    const p = cell(value as CellKey), x = ox + p.x * step, y = oy + p.y * step, road = doc.paint[value as CellKey];
    const crossing = (road === 'road' || road === 'street');
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, step, step); ctx.clip();
    if (!overlay) { ctx.fillStyle = TRACK_COLOR; ctx.globalAlpha = crossing ? .5 : 1; ctx.fillRect(x, y, step + .25, step + .25); ctx.globalAlpha = 1; }
    if (track.kind === 'double' || track.point) {
      ctx.strokeStyle = '#9a854b'; ctx.lineWidth = Math.max(.5, scale / 32); ctx.beginPath();
      const phase = ((p.x + p.y) * step) % spacing;
      for (let offset = -phase; offset <= step * 2; offset += spacing) { ctx.moveTo(x + offset, y); ctx.lineTo(x + offset - step, y + step); }
      ctx.stroke();
      if (track.point) {
        ctx.beginPath();
        const reversePhase = ((p.x - p.y) * step) % spacing;
        for (let offset = -reversePhase - spacing; offset <= step; offset += spacing) { ctx.moveTo(x + offset, y); ctx.lineTo(x + offset + step, y + step); }
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}
/** 階段の進行方向に直交する段線を下地の色を保って描く。@param ctx 描画先 @param doc 地図 @param scale 基準セル画素 @param ox 横原点 @param oy 縦原点 @returns なし */
export function drawStairs(ctx: CanvasRenderingContext2D, doc: Pick<MapDocument, 'paint' | 'stairs' | 'division'>, scale: number, ox: number, oy: number): void {
  const step = scale / doc.division;
  for (const [value, direction] of Object.entries(doc.stairs)) {
    const p = cell(value as CellKey), x = ox + p.x * step, y = oy + p.y * step;
    ctx.strokeStyle = doc.paint[value as CellKey] === 'road' ? '#eeeeee' : '#505050';
    ctx.lineWidth = Math.max(.5, scale / 32); ctx.beginPath();
    if (direction === 'horizontal') { ctx.moveTo(x + step / 2, y); ctx.lineTo(x + step / 2, y + step); }
    else { ctx.moveTo(x, y + step / 2); ctx.lineTo(x + step, y + step / 2); }
    ctx.stroke();
  }
}
/** 地図だけを描画する。@param ctx 描画先 @param doc 地図 @param scale 基準セル画素 @param ox 横原点 @param oy 縦原点 @param grid 方眼の有無 @returns なし */
export function drawDocument(ctx: CanvasRenderingContext2D, doc: MapDocument, scale: number, ox: number, oy: number, grid: boolean): void {
  const step = scale / doc.division;
  ctx.fillStyle = '#fffef9'; ctx.fillRect(ox, oy, doc.cols * scale, doc.rows * scale);
  if (grid && scale < 2) { drawOverview(ctx, doc, scale, ox, oy); drawDirections(ctx, doc, scale, ox, oy); return; }
  const transform = ctx.getTransform(), width = ctx.canvas.width / Math.abs(transform.a || 1), height = ctx.canvas.height / Math.abs(transform.d || 1);
  const area = { x: -ox / scale - 1, y: -oy / scale - 1, width: width / scale + 2, height: height / scale + 2 };
  const index = mapBlocks(doc); index.sync(); const visible = index.view(area);
  for (const block of index.visible(area)) drawMapBlock(ctx, block, doc.division, index.size, scale, ox, oy);
  drawNameRanges(ctx, visible.labels, doc.division, scale, ox, oy);
  drawPlacedAssets(ctx, visible, scale, ox, oy);
  if (grid && scale >= 6) {
    const gridStep = step >= 6 ? step : scale, gridDivision = step >= 6 ? doc.division : 1;
    const firstX = Math.max(0, Math.floor(-ox / gridStep)), lastX = Math.min(doc.cols * gridDivision, Math.ceil((width - ox) / gridStep));
    const firstY = Math.max(0, Math.floor(-oy / gridStep)), lastY = Math.min(doc.rows * gridDivision, Math.ceil((height - oy) / gridStep));
    for (let x = firstX; x <= lastX; x++) { ctx.strokeStyle = x % gridDivision === 0 ? '#858b7b55' : '#aeb5a52a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(ox + x * gridStep, oy); ctx.lineTo(ox + x * gridStep, oy + doc.rows * scale); ctx.stroke(); }
    for (let y = firstY; y <= lastY; y++) { ctx.strokeStyle = y % gridDivision === 0 ? '#858b7b55' : '#aeb5a52a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(ox, oy + y * gridStep); ctx.lineTo(ox + doc.cols * scale, oy + y * gridStep); ctx.stroke(); }
  }
  for (const facility of visible.facilities) drawLabel(ctx, facility.name, facility.label, facility.fontSize, bounds(facility.cells), doc, scale, ox, oy, facility.writing);
  for (const label of visible.labels) drawLabel(ctx, label.name, label.label, label.fontSize, bounds(label.cells), doc, scale, ox, oy, label.writing);
  if (scale >= 12) for (const facility of visible.facilities) drawEntrances(ctx, facility, doc, scale, ox, oy);
  drawDirections(ctx, doc, scale, ox, oy);
}
/** 行き先の丸と警告を施設より手前に描き、縮小時も目印を残す。@param ctx 描画先 @param doc 地図 @param scale 基準セル画素 @param ox 横原点 @param oy 縦原点 @returns なし */
export function drawDirections(ctx: CanvasRenderingContext2D, doc: MapDocument, scale: number, ox: number, oy: number): void {
  const step = scale / doc.division, radius = Math.max(3, 6 * scale / 32);
  ctx.save();
  for (const marker of doc.directions) {
    const at = position(marker.position, doc.division), x = ox + at.x * step, y = oy + at.y * step;
    if (x < -radius * 3 || y < -radius * 3 || x > ctx.canvas.width + radius * 3 || y > ctx.canvas.height + radius * 3) continue;
    ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fillStyle = '#fffef9'; ctx.fill();
    ctx.strokeStyle = '#263e4c'; ctx.lineWidth = Math.max(1.5, scale / 24); ctx.stroke();
    if (marker.warning) {
      ctx.font = `${Math.max(10, 13 * scale / 32)}px system-ui, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
      ctx.fillStyle = '#8a4b00'; ctx.fillText('⚠️', x + radius / 2, y);
    }
  }
  ctx.restore();
}
/** 行列見出しを描く。@param ctx 描画先 @param doc 地図 @param scale 基準画素 @param scrollX 横スクロール @param scrollY 縦スクロール @param width 画面幅 @param height 画面高 @returns なし */
export function drawRulers(ctx: CanvasRenderingContext2D, doc: Pick<MapDocument, 'cols' | 'rows'>, scale: number, scrollX: number, scrollY: number, width: number, height: number): void {
  ctx.fillStyle = '#282c32'; ctx.fillRect(0, 0, width, 32); ctx.fillRect(0, 0, 32, height);
  ctx.fillStyle = '#b8c0c8'; ctx.font = '11px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const stride = Math.max(1, Math.ceil(48 / scale));
  for (let x = Math.max(0, Math.floor(scrollX / scale / stride) * stride); x < Math.min(doc.cols, Math.ceil((scrollX + width) / scale)); x += stride) ctx.fillText(columnName(x), 32 + (x + .5) * scale - scrollX, 16);
  for (let y = Math.max(0, Math.floor(scrollY / scale / stride) * stride); y < Math.min(doc.rows, Math.ceil((scrollY + height) / scale)); y += stride) ctx.fillText(String(y + 1), 16, 32 + (y + .5) * scale - scrollY);
  ctx.fillStyle = '#202328'; ctx.fillRect(0, 0, 32, 32);
}

/** 施設・駅の塗りと外周を共通描画する。@param ctx 描画先 @param doc 配置一覧 @param scale 基準セル画素 @param ox 横原点 @param oy 縦原点 @returns なし */
export function drawPlacedAssets(ctx: CanvasRenderingContext2D, doc: Pick<Landscape, 'division' | 'facilities'> & Partial<Pick<Landscape, 'tracks' | 'paint'>>, scale: number, ox: number, oy: number): void {
  const step = scale / doc.division;
  for (const facility of doc.facilities) {
    const cells = facilityCells(facility, doc.division); ctx.fillStyle = facility.kind === 'station' ? STATION_COLOR : facility.appeared ? '#efb283' : '#fff';
    for (const value of cells) { const p = cell(value); ctx.fillRect(ox + p.x * step, oy + p.y * step, step + .25, step + .25); }
    if (facility.kind === 'station' && doc.tracks) {
      const tracks: MapDocument['tracks'] = {}; for (const at of cells) if (doc.tracks[at]?.point) tracks[at] = doc.tracks[at];
      drawTracks(ctx, { division: doc.division, tracks, paint: doc.paint ?? {} }, scale, ox, oy, true);
    }
    outline(ctx, cells, step, ox, oy, '#60645b');
  }
}
/** 施設・駅の名称と出入り口を共通描画する。@param ctx 描画先 @param doc 配置一覧 @param scale 基準セル画素 @param ox 横原点 @param oy 縦原点 @returns なし */
export function drawPlacedLabels(ctx: CanvasRenderingContext2D, doc: Pick<Landscape, 'division' | 'facilities'>, scale: number, ox: number, oy: number): void {
  for (const facility of doc.facilities) drawLabel(ctx, facility.name, facility.label, facility.fontSize, bounds(facility.cells), doc, scale, ox, oy, facility.writing);
  for (const facility of doc.facilities) drawEntrances(ctx, facility, doc, scale, ox, oy);
}

interface BlockImage { canvas: HTMLCanvasElement; pixels: number; variants: Map<number, BlockImage> }
/** 最長使用順で管理する描画キャッシュ。高解像度画像の保持は32MiBまで。 */
const blockImages = new WeakMap<MapBlock, { revision: number; variants: Map<number, BlockImage> }>();
const blockImageLRU = new Map<BlockImage, true>();
const MAX_CACHE_BYTES = 32 * 1024 * 1024;
let cacheBytes = 0;

interface OverviewImage {
  canvas: HTMLCanvasElement; cols: number; rows: number; division: number;
  blocks: Map<MapBlock, number>; assets: string; shapes: Facility['cells'][];
  paint: MapDocument['paint']; tracks: MapDocument['tracks']; stairs: MapDocument['stairs'];
}
/** 文書ごとの縮小画像。最大2048²画素（16MiB）で、文書解放時に破棄する。 */
const overviews = new WeakMap<MapDocument, OverviewImage>();
/** 間取りだけの変更で地域のブロック・概観画像を引き継ぐ。@param before 変更前 @param after 変更後 @returns 引き継げるか */
export function reuseMapRendering(before: MapDocument, after: MapDocument): boolean { if (!reuseMapBlocks(before,after)) return false; const overview = overviews.get(before); if (overview) overviews.set(after,overview); return true; }
/** 低倍率では地形と施設の外接矩形を一枚の画像へまとめ、パンとズームで再利用する。@param ctx 描画先 @param doc 文書 @param scale 基準セル画素 @param ox 横原点 @param oy 縦原点 @returns なし */
function drawOverview(ctx: CanvasRenderingContext2D, doc: MapDocument, scale: number, ox: number, oy: number): void {
  const index = mapBlocks(doc); index.sync();
  let assets = '';
  for (const facility of doc.facilities) {
    const p = position(facility.origin, doc.division);
    assets += `${facility.id}:${p.x},${p.y}:${facility.cells.length}:${facility.kind}:${facility.appeared};`;
  }
  for (const label of doc.labels) assets += `${label.id}:${label.showRange}:${label.fillColor}:${label.translucent};`;
  const allShapes = [...doc.facilities, ...doc.labels];
  let image = overviews.get(doc);
  let full = !image || image.cols !== doc.cols || image.rows !== doc.rows || image.division !== doc.division || image.assets !== assets || image.shapes.length !== allShapes.length || image.paint !== doc.paint || image.tracks !== doc.tracks || image.stairs !== doc.stairs;
  const changed = new Set<MapBlock>();
  if (image) {
    for (const block of index.blocks.values()) if (image.blocks.get(block) !== block.revision) changed.add(block);
    for (const block of image.blocks.keys()) if (index.blocks.get(key(block.x,block.y)) !== block) changed.add(block);
    if (!full) for (let i = 0; i < allShapes.length; i++) if (image.shapes[i] !== allShapes[i].cells) { full = true; break; }
  }
  if (full || changed.size) {
    const canvas = image?.canvas ?? document.createElement('canvas'); if (full) { canvas.width = doc.cols; canvas.height = doc.rows; }
    const tile = canvas.getContext('2d')!; tile.save();
    if (!full) { tile.beginPath(); for (const block of changed) tile.rect(block.x * index.size,block.y * index.size,index.size,index.size); tile.clip(); }
    tile.fillStyle = '#fffef9'; tile.fillRect(0, 0, doc.cols, doc.rows);
    const blocks = new Map<MapBlock, number>();
    for (const block of index.blocks.values()) { if (full || changed.has(block)) drawMapBlock(tile, block, doc.division, index.size, 1, 0, 0); blocks.set(block, block.revision); }
    drawNameRanges(tile, doc.labels, doc.division, 1, 0, 0);
    const shapes: Facility['cells'][] = [];
    for (const facility of doc.facilities) {
      shapes.push(facility.cells);
      const b = bounds(facility.cells), p = position(facility.origin, doc.division), x = (p.x + b.x) / doc.division, y = (p.y + b.y) / doc.division;
      tile.fillStyle = facility.kind === 'station' ? STATION_COLOR : facility.appeared ? '#efb283' : '#fff';
      tile.fillRect(x, y, b.width / doc.division, b.height / doc.division);
      tile.strokeStyle = '#60645b'; tile.lineWidth = 1; tile.strokeRect(x, y, b.width / doc.division, b.height / doc.division);
    }
    for (const label of doc.labels) shapes.push(label.cells);
    tile.restore();
    image = { canvas, cols: doc.cols, rows: doc.rows, division: doc.division, blocks, assets, shapes, paint: doc.paint, tracks: doc.tracks, stairs: doc.stairs }; overviews.set(doc, image);
  }
  ctx.drawImage(image!.canvas, ox, oy, doc.cols * scale, doc.rows * scale);
}
/** 変更ブロックだけ画像を生成し、表示移動では再利用する。@param ctx 描画先 @param block ブロック @param division 分割数 @param size 基準セルの辺長 @param scale 基準セル画素 @param ox 横原点 @param oy 縦原点 @returns なし */
function drawMapBlock(ctx: CanvasRenderingContext2D, block: MapBlock, division: Division, size: number, scale: number, ox: number, oy: number): void {
  const pixels = Math.min(1024, Math.max(16, 2 ** Math.ceil(Math.log2(size * scale * Math.abs(ctx.getTransform().a || 1)))));
  let group = blockImages.get(block);
  if (!group) { group = {revision: block.revision, variants: new Map()}; blockImages.set(block,group); }
  if (group.revision !== block.revision) { for (const old of group.variants.values()) { cacheBytes -= old.pixels ** 2 * 4; blockImageLRU.delete(old); } group.variants.clear(); group.revision = block.revision; }
  let image = group.variants.get(pixels);
  if (!image) {
    const canvas = document.createElement('canvas'); canvas.width = pixels; canvas.height = pixels;
    const tile = canvas.getContext('2d')!, tileScale = pixels / size, step = tileScale / division, x = -block.x * pixels, y = -block.y * pixels;
    for (const value in block.paint) { const p = cell(value as CellKey); tile.fillStyle = PAINTS[block.paint[value as CellKey]!].color; tile.fillRect(x + p.x * step, y + p.y * step, step + .01, step + .01); }
    const terrain = { ...block, division }; drawStairs(tile, terrain, tileScale, x, y); drawTracks(tile, terrain, tileScale, x, y);
    image = { canvas, pixels, variants: group.variants }; group.variants.set(pixels,image); cacheBytes += pixels ** 2 * 4;
  }
  blockImageLRU.delete(image); blockImageLRU.set(image, true);
  while (cacheBytes > MAX_CACHE_BYTES) { const oldest = blockImageLRU.keys().next().value!; cacheBytes -= oldest.pixels ** 2 * 4; oldest.variants.delete(oldest.pixels); blockImageLRU.delete(oldest); }
  ctx.drawImage(image.canvas, ox + block.x * size * scale, oy + block.y * size * scale, size * scale, size * scale);
}
