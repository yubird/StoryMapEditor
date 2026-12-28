/**
 * @file 駅の出入り口に接する道路と、駅の敷地内だけを通る最短の徒歩経路を求める。
 * @see [ルート探索](../../../docs/specs/L5/editor.route-search.md)
 */
import type { Cell, CellKey, Facility, FacilityEntrance } from '../../models/map.ts';
import { cell, key, position } from '../../utils/grid.ts';
import { facilityCells } from '../placed-assets/facility-cells.ts';
import { lengthOf } from './network.ts';
import { pop, push } from './frontier.ts';

/**
 * 記号の外向きの辺に接する道路を返す。格子点なら辺の両側を調べる。
 * @param station 駅または一般施設
 * @param entrance 対象の出入り口
 * @param n 分割数
 * @param roads 道路セル
 * @returns 出入り口の分割座標と道路候補
 */
export function outsideRoads(
  station: Facility,
  entrance: FacilityEntrance,
  n: number,
  roads: Pick<ReadonlySet<CellKey>, 'has'>,
) {
  const origin = position(station.origin, n);
  const at = { x: origin.x + entrance.x * n, y: origin.y + entrance.y * n };
  const dx = Number(entrance.side === 'right') - Number(entrance.side === 'left');
  const dy = Number(entrance.side === 'bottom') - Number(entrance.side === 'top');
  const adjacent = new Set<CellKey>();
  for (const t of [-0.0001, 0.0001]) {
    const road = key(Math.floor(at.x + dx * 0.0001 + dy * t), Math.floor(at.y + dy * 0.0001 + dx * t));
    if (roads.has(road)) {
      adjacent.add(road);
    }
  }
  return { at, adjacent };
}

/** 駅ごとに凹角と徒歩経路を共有する。座標は駅の外周を含む分割セル単位。 */
export class StationWalk {
  private cells: Set<CellKey>;
  private corners?: Cell[];
  private cache = new Map<string, Cell[] | null>();

  /**
   * 敷地を絶対座標にそろえる。
   * @param station 駅
   * @param n 分割数
   * @returns 駅内の徒歩探索
   */
  constructor(station: Facility, n: number) {
    this.cells = new Set(facilityCells(station, n));
  }

  /**
   * 各格子線で分割した区間の内部が敷地に含まれるか確認する。境界上は片側が敷地なら通れる。
   * @param a 出発位置
   * @param b 到着位置
   * @returns 直進可能か
   */
  private visible(a: Cell, b: Cell): boolean {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const cuts = [0, 1];
    for (const axis of ['x', 'y'] as const) {
      for (let i = Math.floor(Math.min(a[axis], b[axis])) + 1; i < Math.max(a[axis], b[axis]); i++) {
        cuts.push((i - a[axis]) / (b[axis] - a[axis]));
      }
    }
    cuts.sort(
      /**
       * 線分に沿って並べる。
       * @param x 始点からの割合
       * @param y 比較対象
       * @returns 前後関係
       */
      (x, y) => x - y,
    );
    for (let i = 1; i < cuts.length; i++) {
      if (cuts[i] === cuts[i - 1]) {
        continue;
      }
      const t = (cuts[i] + cuts[i - 1]) / 2;
      const x = a.x + t * dx;
      const y = a.y + t * dy;
      if (
        !this.cells.has(key(Math.floor(x), Math.floor(y))) &&
        !this.cells.has(key(Math.ceil(x) - 1, Math.ceil(y) - 1))
      ) {
        return false;
      }
    }
    return true;
  }

  /**
   * 最短経路が曲がり得る、周囲4セルのうち3セルが敷地の角だけを残す。
   * @param なし
   * @returns 折れ点候補
   */
  private bends(): Cell[] {
    if (this.corners) {
      return this.corners;
    }
    const counts = new Map<CellKey, number>();
    for (const value of this.cells) {
      const p = cell(value);
      for (const x of [p.x, p.x + 1]) {
        for (const y of [p.y, p.y + 1]) {
          const at = key(x, y);
          counts.set(at, (counts.get(at) ?? 0) + 1);
        }
      }
    }
    this.corners = [];
    for (const [at, count] of counts) {
      if (count === 3) {
        this.corners.push(cell(at));
      }
    }
    return this.corners;
  }

  /**
   * 直進できない場合は凹角を経由する折れ線の実長で比較する。
   * @param from 接続点または出入り口
   * @param to 接続点または出入り口
   * @returns 両端を含む列、分離していればnull
   */
  path(from: Cell, to: Cell): Cell[] | null {
    const id = key(from.x, from.y) + '/' + key(to.x, to.y);
    if (this.cache.has(id)) {
      return this.cache.get(id)!;
    }
    if (this.visible(from, to)) {
      return [from, to];
    }
    const pending = [{ at: from, estimate: 0 }];
    const costs = new Map([[from, 0]]);
    const before = new Map<Cell, Cell>();
    const targets = [...this.bends(), to];
    while (pending.length) {
      const { at, estimate } = pop(pending);
      if (at === to) {
        const result = [to];
        for (let p = to; p !== from; ) {
          p = before.get(p)!;
          result.push(p);
        }
        result.reverse();
        this.cache.set(id, result);
        return result;
      }
      if (estimate !== costs.get(at)) {
        continue;
      }
      for (const target of targets) {
        const next = estimate + lengthOf(at, target);
        if (next < (costs.get(target) ?? Infinity) && this.visible(at, target)) {
          costs.set(target, next);
          before.set(target, at);
          push(pending, { at: target, estimate: next });
        }
      }
    }
    this.cache.set(id, null);
    return null;
  }
}
