import type { CellKey } from '../../models/map.ts';
import type { PlanWall } from './model.ts';

export interface FloorplanReference {
  site?: { cells: CellKey[]; division: number };
  adjacentWalls?: { walls: PlanWall[]; division: number };
}
/**
 * 地下では一つ上、上階では一つ下の階を参照する。1階は参照しない。
 * @param levels 1階を0、2階を1、地下1階を-1とする階一覧
 * @param current 編集中の階番号
 * @returns 隣接階、なければ未定義
 */
export function adjacentFloor<T>(levels: ReadonlyMap<number, T>, current: number): T | undefined {
  return current === 0 ? undefined : levels.get(current < 0 ? current + 1 : current - 1);
}
