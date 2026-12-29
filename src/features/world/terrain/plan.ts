/**
 * @file 地形候補上の空白地域と、地域を端点として参照する計測専用の折れ線を管理する。
 * @see [ワールド地形生成](../../../../docs/specs/L5/editor.world-terrain.md)
 */
import type { Cell } from '../../../models/map.ts';
import { lengthOf } from '../../routing/network.ts';
import { routeMeters, walkingEstimates } from '../../routing/walking.ts';
import type { RegionSettings } from '../region-input.ts';

export type PlannedRegion = RegionSettings & Cell;
export interface TrialRoute {
  start: PlannedRegion;
  end: PlannedRegion;
  via: Cell[];
}

/**
 * 区間ごとの丸めを避け、総距離から標準の徒歩時間を求める。
 * @param route 端点と経由点
 * @param km 1セルの距離
 * @returns 実距離と徒歩の分数
 */
export function measureTrial(route: TrialRoute, km: number) {
  let cells = 0;
  let previous: Cell = route.start;
  for (const next of [...route.via, route.end]) {
    cells += lengthOf(previous, next);
    previous = next;
  }
  const meters = routeMeters(cells, { cellMeters: km * 1000, division: 1 });
  return { meters, minutes: walkingEstimates(meters)[1].minutes };
}

/** 新規作成の入力に戻っても残す情報。座標は左上原点のセル中央。 */
export class TerrainPlan {
  readonly regions: PlannedRegion[] = [];
  routes: TrialRoute[] = [];
  private notified = false;

  /**
   * 配置・移動先の地域間隔を調べる。
   * @param at 候補位置
   * @param moving 移動中の地域
   * @returns 他のすべての地域から1セルを超えて離れているか
   */
  available(at: Cell, moving?: PlannedRegion): boolean {
    for (const region of this.regions) {
      if (region !== moving && lengthOf(at, region) <= 1) {
        return false;
      }
    }
    return true;
  }

  /**
   * 入力を確定した地域を追加する。
   * @param region 配置可能な地域
   * @returns 初めて10地域に達したか
   */
  add(region: PlannedRegion): boolean {
    this.regions.push(region);
    if (!this.notified && this.regions.length === 10) {
      this.notified = true;
      return true;
    }
    return false;
  }

  /**
   * 地域とその地域を端点に持つ仮ルートを取り除く。
   * @param region 削除対象
   * @returns なし
   */
  remove(region: PlannedRegion): void {
    const index = this.regions.indexOf(region);
    if (index >= 0) {
      this.regions.splice(index, 1);
      this.routes = this.routes.filter(
        /**
         * 他地域間の仮ルートを残す。
         * @param route 仮ルート
         * @returns 残すか
         */
        route => route.start !== region && route.end !== region,
      );
    }
  }

  /**
   * 再生成成功時に配置と計測を消し、通知済みの状態は引き継ぐ。
   * @param なし
   * @returns なし
   */
  clear(): void {
    this.regions.length = 0;
    this.routes.length = 0;
  }
}
