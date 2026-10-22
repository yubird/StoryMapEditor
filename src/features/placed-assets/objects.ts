import { DEFAULT_FONT_SIZE } from '../labels/defaults.ts';
import type { CellKey, GridPoint } from '../../models/map.ts';
import type { Floorplan } from '../floorplan/model.ts';
import { cell, key, point, position, rectangle, center } from '../../utils/grid.ts';
import { facilityCells } from '../map/document.ts';

export type ObjectKind = 'furniture' | 'landscape';
export interface PlanObject {
  paletteId?: string;
  id: string;
  kind: ObjectKind;
  name: string;
  color: string;
  writing: 'horizontal' | 'vertical';
  origin: GridPoint;
  cells: CellKey[];
  brushed: boolean;
  label: GridPoint;
  fontSize: number;
}
export const OBJECT_NAMES: Record<ObjectKind, string> = { furniture: '家具', landscape: '景観' };
/** 設置物の相対形状を絶対セルへ換算する。@param item 設置物 @param division 分割数 @returns 占有セル */
export function objectCells(item: PlanObject, division: number): CellKey[] {
  const origin = position(item.origin, division), result: CellKey[] = [];
  for (const value of item.cells) { const at = cell(value); result.push(key(at.x + origin.x, at.y + origin.y)); }
  return result;
}
/** 設置物の名称を形状中央へ戻す。@param item 設置物 @param division 分割数 @returns なし */
export function recenterObject(item: PlanObject, division: number): void { item.label = center(objectCells(item, division), division); }
/** 基準セル1個の汎用設置物を作る。@param kind 種類 @param x 基準列 @param y 基準行 @param division 分割数 @returns 設置候補 */
export function makeObject(kind: ObjectKind, x: number, y: number, division: number): PlanObject {
  const item: PlanObject = { id: crypto.randomUUID(), kind, name: OBJECT_NAMES[kind], color: kind === 'furniture' ? '#b88c65' : '#86ab70', writing: 'horizontal', origin: point(x * division, y * division, division), cells: rectangle({ x: 0, y: 0 }, { x: division - 1, y: division - 1 }), brushed: false, label: point(0, 0, division), fontSize: DEFAULT_FONT_SIZE.floorplan };
  recenterObject(item, division); return item;
}
/** 下地・描画領域・他の設置物との重なりを検証する。@param plan 間取り @param item 候補（自分のIDを除外） @returns 問題、配置可能ならnull */
export function objectPlacementError(plan: Floorplan, item: PlanObject): string | null {
  if (!item.cells.length) return '設置物の形状を空にはできません。';
  const cells = objectCells(item, plan.division), occupied = new Set<CellKey>();
  for (const other of plan.objects) if (other.id !== item.id) for (const at of objectCells(other, plan.division)) occupied.add(at);
  for (const station of plan.stations) for (const at of facilityCells(station, plan.division)) occupied.add(at);
  for (const at of cells) {
    const p = cell(at);
    if (!Number.isInteger(p.x) || !Number.isInteger(p.y) || p.x < 0 || p.y < 0 || p.x >= plan.cols * plan.division || p.y >= plan.rows * plan.division) return '設置物が描画領域外です。';
    if (!plan.site.includes(at)) return '設置物は敷地内に配置してください。';
    if (item.kind === 'furniture') { if (!plan.floors[at] || plan.floors[at] === 'hole') return '家具は床材のある領域に配置してください。'; }
    else if (plan.level !== '1階' || plan.floors[at] || plan.paint[at] === 'water') return '景観は1階の敷地内の屋外（水域・床材以外）に配置してください。';
    if (occupied.has(at)) return '他の設置物・駅と重なるため配置できません。';
  }
  return null;
}
/** 全設置物の下地条件を検証し不正な編集を拒否する。@param plan 間取り @returns なし @throws 配置条件の不成立 */
export function validateObjects(plan: Floorplan): void { for (const item of plan.objects) { const issue = objectPlacementError(plan, item); if (issue) throw new Error(issue); } }
/** 色を保存形式の6桁HEXとして検証する。@param color 色 @returns 有効か */
export function validObjectColor(color: unknown): color is string { return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color); }
