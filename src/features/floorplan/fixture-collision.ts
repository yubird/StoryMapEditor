import type { CellKey } from '../../models/map.ts';
import type { Floorplan } from './model.ts';
import { key, position } from '../../utils/grid.ts';
/**
 * 建具が接続の使用範囲を塞ぐか調べる。階段では壁と同じ外周境界の窓を許す。
 * @param plan 間取り
 * @param occupied 使用セル
 * @param allowBoundaryWindows 外周の窓を許すか（梯子ではfalse）
 * @returns 塞ぐか
 */
export function fixturesBlockCells(
  plan: Floorplan,
  occupied: ReadonlySet<CellKey>,
  allowBoundaryWindows = false,
): boolean {
  for (const fixture of plan.fixtures) {
    const parent = plan.walls.find(
      /**
       * 親壁を探す。
       * @param wall 壁
       * @returns 親か
       */
      wall => wall.id === fixture.parentId,
    );
    if (!parent) {
      continue;
    }
    const origin = position(parent.start, plan.division);
    const a = position(fixture.start, plan.division);
    const b = position(fixture.end, plan.division);
    const boundaryWindow = allowBoundaryWindows && fixture.kind === 'window';
    /**
     * 境界両側の占有から閉塞を判定する。
     * @param first 片側
     * @param second 反対側
     * @returns 塞ぐか
     */
    function blocked(first: CellKey, second: CellKey): boolean {
      const left = occupied.has(first);
      const right = occupied.has(second);
      return boundaryWindow ? left && right : left || right;
    }
    if (a.y === b.y) {
      for (let x = origin.x + Math.min(a.x, b.x); x < origin.x + Math.max(a.x, b.x); x++) {
        if (blocked(key(x, origin.y + a.y), key(x, origin.y + a.y - 1))) {
          return true;
        }
      }
    } else {
      for (let y = origin.y + Math.min(a.y, b.y); y < origin.y + Math.max(a.y, b.y); y++) {
        if (blocked(key(origin.x + a.x, y), key(origin.x + a.x - 1, y))) {
          return true;
        }
      }
    }
  }
  return false;
}
