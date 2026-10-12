import type { Floorplan } from '../floorplan/model.ts';
import type { PlanObject } from './objects.ts';
import { objectCells } from './objects.ts';
import { cell, key, bounds, position } from '../../utils/grid.ts';
import { outline } from '../canvas/render.ts';

/** 横書き・縦書きの名称を表示幅へ合わせ、収まらない末尾を省略する。@param name 名称 @param available 使用可能な長さ @param ctx 描画先 @param vertical 縦書きか @param size 文字高 @returns 表示する名称 */
export function fitObjectName(name: string, available: number, ctx: CanvasRenderingContext2D, vertical: boolean, size: number): string {
  const chars = Array.from(name);
  /** 現在の文字列の長さを求める。@param value 文字列 @returns 描画長 */
  function length(value: string): number { return vertical ? Array.from(value).length * size : ctx.measureText(value).width; }
  if (length(name) <= available) return name;
  while (chars.length && length(chars.join('') + '…') > available) chars.pop();
  return length('…') <= available ? chars.join('') + '…' : '';
}
/** 名称の矩形が設置物の形状内に収まるか調べる。@param cells 占有集合 @param x 中心横座標 @param y 中心縦座標 @param width 横幅セル @param height 高さセル @returns 形状内か */
function fits(cells: Set<string>, x: number, y: number, width: number, height: number): boolean {
  for (let py = Math.floor(y - height / 2); py < Math.ceil(y + height / 2); py++) for (let px = Math.floor(x - width / 2); px < Math.ceil(x + width / 2); px++) if (!cells.has(key(px, py))) return false;
  return true;
}
/** 汎用設置物と形状内に収めた名称を描く。編集・PNGで共用する。@param ctx 描画先 @param plan 間取り @param scale 基準セル画素 @param ox 原点横 @param oy 原点縦 @param grid 編集表示 @param selected 選択ID @returns なし */
export function drawObjects(ctx: CanvasRenderingContext2D, plan: Floorplan, scale: number, ox: number, oy: number, grid: boolean, selected?: string): void {
  const step = scale / plan.division;
  for (const item of plan.objects) {
    const cells = objectCells(item, plan.division); ctx.save(); ctx.fillStyle = item.color;
    for (const value of cells) { const at = cell(value); ctx.fillRect(ox + at.x * step, oy + at.y * step, step + .25, step + .25); }
    outline(ctx, cells, step, ox, oy, item.id === selected ? '#226e48' : '#4b4945');
    if (grid && selected === item.id && !item.brushed) { const b = bounds(cells); ctx.fillStyle = '#226e48'; ctx.fillRect(ox + (b.x + b.width) * step - 5, oy + (b.y + b.height) * step - 5, 10, 10); }
    drawName(ctx, item, cells, plan.division, scale, ox, oy); ctx.restore();
  }
}
/** 名称の位置から形状内に収まる文字数を求めて描く。@param ctx 描画先 @param item 設置物 @param values 絶対占有セル @param division 分割数 @param scale 基準セル画素 @param ox 原点横 @param oy 原点縦 @returns なし */
function drawName(ctx: CanvasRenderingContext2D, item: PlanObject, values: import('../../models/map.ts').CellKey[], division: number, scale: number, ox: number, oy: number): void {
  const step = scale / division, size = item.fontSize * scale / 32, vertical = item.writing === 'vertical', cells = new Set(values), at = position(item.label, division), b = bounds(values);
  ctx.font = `${size}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let available = (vertical ? b.height : b.width) * step;
  let name = fitObjectName(item.name, available, ctx, vertical, size);
  while (name) {
    const width = (vertical ? size : ctx.measureText(name).width) / step, height = (vertical ? Array.from(name).length * size : size) / step;
    if (fits(cells, at.x, at.y, width + .12, height + .12)) break;
    available -= step / 4; name = fitObjectName(item.name, available, ctx, vertical, size);
  }
  ctx.fillStyle = '#202020'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(1, size / 8);
  if (vertical) { const chars = Array.from(name); for (let i = 0; i < chars.length; i++) { const x = ox + at.x * step, y = oy + at.y * step + (i - (chars.length - 1) / 2) * size; ctx.strokeText(chars[i], x, y); ctx.fillText(chars[i], x, y); } }
  else { ctx.strokeText(name, ox + at.x * step, oy + at.y * step); ctx.fillText(name, ox + at.x * step, oy + at.y * step); }
}
