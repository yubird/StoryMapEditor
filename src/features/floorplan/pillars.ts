import { shapeMembership } from '../canvas/shape-index.ts';
import type { Bounds, Cell, CellKey, GridPoint } from '../../models/map.ts';
import type { Floorplan } from './model.ts';
import { cell, key, point, position } from '../../utils/grid.ts';
import { CANVAS_METRICS, wallMetrics } from '../canvas/metrics.ts';

/** 半分割セル刻みの原点・幅・高さを持つ、名前のない独立した柱。 */
export interface PlanPillar {
  id: string;
  origin: GridPoint;
  width: number;
  height: number;
}
/**
 * 柱の外形を分割座標へ換算する。
 * @param pillar 柱
 * @param division 分割数
 * @returns 実際の外接矩形
 */
export function pillarBounds(pillar: PlanPillar, division: number): Bounds {
  return { ...position(pillar.origin, division), width: pillar.width, height: pillar.height };
}
/**
 * 柱が占有する分割セルを返す。
 * @param pillar 柱
 * @param division 分割数
 * @returns 占有セル
 */
export function pillarCells(pillar: PlanPillar, division: number): CellKey[] {
  const b = pillarBounds(pillar, division);
  const result: CellKey[] = [];
  for (let y = Math.floor(b.y); y < Math.ceil(b.y + b.height); y++) {
    for (let x = Math.floor(b.x); x < Math.ceil(b.x + b.width); x++) {
      result.push(key(x, y));
    }
  }
  return result;
}
/**
 * 柱全体の占有セルを返す。
 * @param plan 間取り
 * @returns 占有集合
 */
export function pillarOccupancy(plan: Floorplan): Set<CellKey> {
  const result = new Set<CellKey>();
  for (const pillar of plan.pillars ?? []) {
    for (const at of pillarCells(pillar, plan.division)) {
      result.add(at);
    }
  }
  return result;
}
/**
 * 指定位置の柱を描画順の手前から探す。
 * @param plan 間取り
 * @param at 分割座標
 * @returns 柱、なければundefined
 */
export function pillarAt(plan: Floorplan, at: Cell): PlanPillar | undefined {
  for (let i = (plan.pillars?.length ?? 0) - 1; i >= 0; i--) {
    const pillar = plan.pillars![i];
    const b = pillarBounds(pillar, plan.division);
    if (at.x >= b.x && at.x < b.x + b.width && at.y >= b.y && at.y < b.y + b.height) {
      return pillar;
    }
  }
  return undefined;
}
/**
 * 柱とセル形状の実面積が重なるか調べる。接触は許可する。
 * @param pillar 柱
 * @param shape 原点付き形状
 * @param division 分割数
 * @returns 重なるか
 */
export function pillarOverlapsShape(
  pillar: PlanPillar,
  shape: { origin: GridPoint; cells: CellKey[] },
  division: number,
): boolean {
  const b = pillarBounds(pillar, division);
  const origin = position(shape.origin, division);
  const eps = 1e-8;
  for (const value of shape.cells) {
    const at = cell(value);
    const x = origin.x + at.x;
    const y = origin.y + at.y;
    if (x < b.x + b.width - eps && x + 1 > b.x + eps && y < b.y + b.height - eps && y + 1 > b.y + eps) {
      return true;
    }
  }
  return false;
}
/**
 * 建具の表示幅を含む開口と柱が重なるか確認する。
 * @param plan 間取り
 * @param pillar 柱
 * @returns 重なるか
 */
export function pillarOverlapsFixtures(plan: Floorplan, pillar: PlanPillar): boolean {
  const b = pillarBounds(pillar, plan.division);
  const half = wallMetrics(CANVAS_METRICS.baseCellPx, plan.division).halfCells;
  for (const fixture of plan.fixtures) {
    const wall = plan.walls.find(
      /**
       * 親壁を探す。
       * @param value 壁
       * @returns 親か
       */
      value => value.id === fixture.parentId,
    );
    if (!wall) {
      continue;
    }
    const origin = position(wall.start, plan.division);
    const s = position(fixture.start, plan.division);
    const e = position(fixture.end, plan.division);
    const horizontal = s.y === e.y;
    const left = origin.x + Math.min(s.x, e.x) - (horizontal ? 0 : half);
    const right = origin.x + Math.max(s.x, e.x) + (horizontal ? 0 : half);
    const top = origin.y + Math.min(s.y, e.y) - (horizontal ? half : 0);
    const bottom = origin.y + Math.max(s.y, e.y) + (horizontal ? half : 0);
    if (left < b.x + b.width && right > b.x && top < b.y + b.height && bottom > b.y) {
      return true;
    }
  }
  return false;
}
/**
 * 柱の形状・床・敷地・他要素との重なりを検証する。
 * @param plan 間取り
 * @param pillar 候補
 * @returns 問題、配置可能ならnull
 */
export function pillarPlacementError(plan: Floorplan, pillar: PlanPillar): string | null {
  const b = pillarBounds(pillar, plan.division);
  if (
    !pillar.id ||
    ![b.x, b.y, b.width, b.height].every(
      /**
       * 半セル刻みか確認する。
       * @param value 値
       * @returns 半セル刻みか
       */
      value => Number.isInteger(value * 2),
    ) ||
    b.width < 0.5 ||
    b.height < 0.5 ||
    b.x < 0 ||
    b.y < 0 ||
    b.x + b.width > plan.cols * plan.division ||
    b.y + b.height > plan.rows * plan.division
  ) {
    return '柱の範囲が不正です。';
  }
  const site = shapeMembership(plan.site);
  for (const at of pillarCells(pillar, plan.division)) {
    if (!site.has(at) || !plan.floors[at] || plan.floors[at] === 'hole') {
      return '柱は床材のある敷地内に配置してください。';
    }
  }
  for (const other of plan.pillars ?? []) {
    if (other.id === pillar.id) {
      continue;
    }
    const a = pillarBounds(other, plan.division);
    if (b.x < a.x + a.width && b.x + b.width > a.x && b.y < a.y + a.height && b.y + b.height > a.y) {
      return '他の柱と重なるため配置できません。';
    }
  }
  for (const shape of [...plan.objects, ...plan.stations]) {
    if (pillarOverlapsShape(pillar, shape, plan.division)) {
      return '家具・景観・駅と重なるため柱を配置できません。';
    }
  }
  if (pillarOverlapsFixtures(plan, pillar)) {
    return '戸・窓の開口と重なるため柱を配置できません。';
  }
  return null;
}
/**
 * 全柱を検証し、床削除などによる破損を拒否する。
 * @param plan 間取り
 * @returns なし
 * @throws 柱の配置不成立
 */
export function validatePillars(plan: Floorplan): void {
  for (const pillar of plan.pillars ?? []) {
    const error = pillarPlacementError(plan, pillar);
    if (error) {
      throw new Error(error);
    }
  }
}
/**
 * 指定した二点の間へ矩形柱を作る。端はグリッド境界。最小サイズは分割セルの半分。
 * @param start 始点
 * @param end 終点
 * @param division 分割数
 * @param id 柱ID
 * @returns 柱候補
 */
export function rectangularPillar(
  start: Cell,
  end: Cell,
  division: number,
  id: string = crypto.randomUUID(),
): PlanPillar {
  return {
    id,
    origin: point(Math.min(start.x, end.x), Math.min(start.y, end.y), division),
    width: Math.max(0.5, Math.abs(end.x - start.x)),
    height: Math.max(0.5, Math.abs(end.y - start.y)),
  };
}
