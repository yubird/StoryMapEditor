/**
 * @file 間取りの家具と景観の形状、実寸、名称位置と配置条件を管理する。
 * @see [家具・景観・駅と光源](../../../docs/specs/L5/editor.placed-objects.md)
 */
import { shapeBounds, shapeOverlapsBounds, trimmedBounds } from './shape-bounds.ts';
import { pillarOverlapsShape } from '../floorplan/pillars.ts';
import { shapeMembership } from '../canvas/shape-index.ts';
import { DEFAULT_FONT_SIZE } from '../labels/defaults.ts';
import type { Cell, CellKey, GridPoint } from '../../models/map.ts';
import type { Floorplan } from '../floorplan/model.ts';
import { cell, key, point, position, rectangle, center, bounds } from '../../utils/grid.ts';

export type ObjectKind = 'furniture' | 'landscape';
export interface PlanObject {
  paletteId?: string;
  id: string;
  kind: ObjectKind;
  name: string;
  color: string;
  writing: 'horizontal' | 'vertical';
  /** 外接矩形左上の図面上の位置。分割セル未満の小数を許す。 */
  origin: GridPoint;
  cells: CellKey[];
  /** 切り上げた矩形から内側に引く右端・下端の分割セル数。 */
  rectTrim?: { right: number; bottom: number };
  /** 形状左上からの相対座標。 */
  label: GridPoint;
  fontSize: number;
}
export const OBJECT_NAMES: Record<ObjectKind, string> = { furniture: '家具', landscape: '景観' };
/**
 * 設置物の実際の外接範囲を分割座標で返す。
 * @param item 設置物
 * @param division 分割数
 * @returns 小数位置を保持した外接矩形
 */
export function objectBounds(item: PlanObject, division: number): import('../../models/map.ts').Bounds {
  const origin = position(item.origin, division);
  if (item.rectTrim) {
    return trimmedBounds(item.cells, origin, item.rectTrim);
  }
  const b = shapeBounds(item.cells);
  return { ...b, x: b.x + origin.x, y: b.y + origin.y };
}
/**
 * 矩形を覆う整数セルと、切り上げた端の余白を更新する。
 * @param item 更新対象
 * @param width 実際の幅（分割セル）
 * @param height 実際の高さ（分割セル）
 * @returns なし
 */
export function setObjectSize(item: PlanObject, width: number, height: number): void {
  const cols = Math.ceil(width);
  const rows = Math.ceil(height);
  item.cells = rectangle({ x: 0, y: 0 }, { x: cols - 1, y: rows - 1 });
  if (cols === width && rows === height) {
    delete item.rectTrim;
  } else {
    item.rectTrim = { right: cols - width, bottom: rows - height };
  }
}

/**
 * 名前の相対位置を図面上へ換算する。
 * @param item 設置物
 * @param division 分割数
 * @returns 名前の絶対分割座標
 */
export function objectLabelPosition(item: PlanObject, division: number): Cell {
  const origin = position(item.origin, division);
  const label = position(item.label, division);
  return { x: origin.x + label.x, y: origin.y + label.y };
}
/**
 * 形状の左上を原点へ正規化し、本体と名前の見た目を維持する。
 * @param item 設置物
 * @param division 分割数
 * @returns なし
 */
export function normalizeObject(item: PlanObject, division: number): void {
  const b = bounds(item.cells);
  if (!b.x && !b.y) {
    return;
  }
  const origin = position(item.origin, division);
  const label = position(item.label, division);
  const cells: CellKey[] = [];
  for (const value of item.cells) {
    const at = cell(value);
    cells.push(key(at.x - b.x, at.y - b.y));
  }
  item.cells = cells;
  item.origin = point(origin.x + b.x, origin.y + b.y, division);
  item.label = point(label.x - b.x, label.y - b.y, division);
}
/**
 * 実形状と面積を持って重なる分割セルを返す。下地・通行判定用。
 * @param item 設置物
 * @param division 分割数
 * @returns 占有セル
 */
export function objectCells(item: PlanObject, division: number): CellKey[] {
  const origin = position(item.origin, division);
  if (item.rectTrim) {
    const b = trimmedBounds(item.cells, origin, item.rectTrim);
    return rectangle(
      { x: Math.floor(b.x + 1e-8), y: Math.floor(b.y + 1e-8) },
      { x: Math.ceil(b.x + b.width - 1e-8) - 1, y: Math.ceil(b.y + b.height - 1e-8) - 1 },
    );
  }
  const result = new Set<CellKey>();
  for (const value of item.cells) {
    const at = cell(value);
    const x = at.x + origin.x;
    const y = at.y + origin.y;
    for (let py = Math.floor(y + 1e-8); py < Math.ceil(y + 1 - 1e-8); py++) {
      for (let px = Math.floor(x + 1e-8); px < Math.ceil(x + 1 - 1e-8); px++) {
        result.add(key(px, py));
      }
    }
  }
  return [...result];
}
/**
 * 形状内の指定位置に家具があるか調べる。
 * @param item 設置物
 * @param at 図面上の分割座標
 * @param division 分割数
 * @returns 命中するか
 */
export function objectContains(item: PlanObject, at: Cell, division: number): boolean {
  const origin = position(item.origin, division);
  if (item.rectTrim) {
    const b = trimmedBounds(item.cells, origin, item.rectTrim);
    return at.x >= b.x && at.x < b.x + b.width && at.y >= b.y && at.y < b.y + b.height;
  }
  return shapeMembership(item.cells).has(key(Math.floor(at.x - origin.x), Math.floor(at.y - origin.y)));
}
/**
 * 相対セル形状同士の実面積の重なりを調べる。境界の接触は許す。
 * @param item 設置物
 * @param other 設置物または駅
 * @param division 分割数
 * @returns 重なるか
 */
export function objectsOverlap(
  item: PlanObject,
  other: Pick<PlanObject, 'origin' | 'cells' | 'rectTrim'>,
  division: number,
): boolean {
  const a = position(item.origin, division);
  const b = position(other.origin, division);
  if (item.rectTrim) {
    return shapeOverlapsBounds(other, b, trimmedBounds(item.cells, a, item.rectTrim));
  }
  if (other.rectTrim) {
    return shapeOverlapsBounds(item, a, trimmedBounds(other.cells, b, other.rectTrim));
  }
  const occupied = shapeMembership(other.cells);
  for (const value of item.cells) {
    const p = cell(value);
    const x = a.x + p.x - b.x;
    const y = a.y + p.y - b.y;
    for (let py = Math.floor(y + 1e-8); py < Math.ceil(y + 1 - 1e-8); py++) {
      for (let px = Math.floor(x + 1e-8); px < Math.ceil(x + 1 - 1e-8); px++) {
        if (occupied.has(key(px, py))) {
          return true;
        }
      }
    }
  }
  return false;
}
/**
 * 設置物の名称を形状中央へ戻す。
 * @param item 設置物
 * @param division 分割数
 * @returns なし
 */
export function recenterObject(item: PlanObject, division: number): void {
  normalizeObject(item, division);
  if (item.rectTrim) {
    const area = objectBounds(item, division);
    item.label = point(area.width / 2, area.height / 2, division);
  } else {
    item.label = center(item.cells, division);
  }
}
/**
 * 基準セル1個の汎用設置物を作る。
 * @param kind 種類
 * @param x 基準列
 * @param y 基準行
 * @param division 分割数
 * @returns 設置候補
 */
export function makeObject(kind: ObjectKind, x: number, y: number, division: number): PlanObject {
  const item: PlanObject = {
    id: crypto.randomUUID(),
    kind,
    name: OBJECT_NAMES[kind],
    color: kind === 'furniture' ? '#b88c65' : '#86ab70',
    writing: 'horizontal',
    origin: point(x * division, y * division, division),
    cells: rectangle({ x: 0, y: 0 }, { x: division - 1, y: division - 1 }),
    label: point(0, 0, division),
    fontSize: DEFAULT_FONT_SIZE.floorplan,
  };
  recenterObject(item, division);
  return item;
}
/**
 * 下地・描画領域・他の設置物との重なりを検証する。
 * @param plan 間取り
 * @param item 候補（自分のIDを除外）
 * @returns 問題、配置可能ならnull
 */
export function objectPlacementError(plan: Floorplan, item: PlanObject): string | null {
  return objectPlacementIssue(plan, item)?.message ?? null;
}

export interface ObjectPlacementIssue {
  code: 'shape' | 'pillar' | 'bounds' | 'site' | 'floor' | 'landscape' | 'overlap';
  message: string;
}

/**
 * 家具・景観の配置違反を、表示文と独立した識別子付きで返す。
 * @param plan 間取り
 * @param item 候補（自分のIDを除外）
 * @returns 問題、配置可能ならnull
 */
export function objectPlacementIssue(plan: Floorplan, item: PlanObject): ObjectPlacementIssue | null {
  if (!item.cells.length) {
    return { code: 'shape', message: '設置物の形状を空にはできません。' };
  }
  for (const pillar of plan.pillars ?? []) {
    if (pillarOverlapsShape(pillar, item, plan.division)) {
      return { code: 'pillar', message: '柱と重なるため配置できません。' };
    }
  }
  const cells = objectCells(item, plan.division);
  for (const at of cells) {
    const p = cell(at);
    if (
      !Number.isInteger(p.x) ||
      !Number.isInteger(p.y) ||
      p.x < 0 ||
      p.y < 0 ||
      p.x >= plan.cols * plan.division ||
      p.y >= plan.rows * plan.division
    ) {
      return { code: 'bounds', message: '設置物が描画領域外です。' };
    }
    if (!shapeMembership(plan.site).has(at)) {
      return { code: 'site', message: '設置物は敷地内に配置してください。' };
    }
    if (item.kind === 'furniture') {
      if (!plan.floors[at] || plan.floors[at] === 'hole') {
        return { code: 'floor', message: '家具は床材のある領域に配置してください。' };
      }
    } else if (plan.level !== '1階' || plan.floors[at] || plan.paint[at] === 'water') {
      return { code: 'landscape', message: '景観は1階の敷地内の屋外（水域・床材以外）に配置してください。' };
    }
  }
  for (const other of [...plan.objects, ...plan.stations]) {
    if (other.id !== item.id && objectsOverlap(item, other, plan.division)) {
      return { code: 'overlap', message: '他の設置物・駅と重なるため配置できません。' };
    }
  }
  return null;
}
/**
 * 全設置物の下地条件を検証し不正な編集を拒否する。
 * @param plan 間取り
 * @returns なし
 * @throws 配置条件の不成立
 */
export function validateObjects(plan: Floorplan): void {
  for (const item of plan.objects) {
    const issue = objectPlacementError(plan, item);
    if (issue) {
      throw new Error(issue);
    }
  }
}
/**
 * 色を保存形式の6桁HEXとして検証する。
 * @param color 色
 * @returns 有効か
 */
export function validObjectColor(color: unknown): color is string {
  return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color);
}
