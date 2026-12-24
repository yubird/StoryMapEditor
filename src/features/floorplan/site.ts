import type { CellKey } from '../../models/map.ts';
import { key, position } from '../../utils/grid.ts';
import type { Floorplan, PlanWall } from './model.ts';

/**
 * 線の全区間が敷地内または境界上にあるか調べる。
 * @param wall 壁・塀
 * @param division 分割数
 * @param site 敷地セル
 * @returns 配置可能か
 */
export function lineInsideSite(wall: PlanWall, division: number, site: ReadonlySet<CellKey>): boolean {
  const a = position(wall.start, division);
  const b = position(wall.end, division);
  if (a.x !== b.x && a.y !== b.y) {
    return false;
  }
  if (a.y === b.y) {
    for (let x = Math.min(a.x, b.x); x < Math.max(a.x, b.x); x++) {
      if (!site.has(key(x, a.y)) && !site.has(key(x, a.y - 1))) {
        return false;
      }
    }
  } else {
    for (let y = Math.min(a.y, b.y); y < Math.max(a.y, b.y); y++) {
      if (!site.has(key(a.x, y)) && !site.has(key(a.x - 1, y))) {
        return false;
      }
    }
  }
  return true;
}
/**
 * 敷地消去で既存の床・建築が敷地から外れるか調べる。既存データの敷地外要素は保持する。
 * @param before 消去前
 * @param after 消去後
 * @returns 新たにはみ出すか
 */
export function strandsConstruction(before: Floorplan, after: Floorplan): boolean {
  const oldSite = new Set(before.site);
  const site = new Set(after.site);
  for (const value of Object.keys(after.floors) as CellKey[]) {
    if (oldSite.has(value) && !site.has(value)) {
      return true;
    }
  }
  for (const wall of after.walls) {
    if (lineInsideSite(wall, before.division, oldSite) && !lineInsideSite(wall, after.division, site)) {
      return true;
    }
  }
  return false;
}
