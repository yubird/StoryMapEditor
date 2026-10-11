import type { Cell } from '../../models/map.ts';
import { key, position } from '../../utils/grid.ts';
import type { Floorplan } from './model.ts';

/** 隣接する通行指定セルを結ぶ境界が通れるか調べる。床材に依存せず、窓・壁・塀は遮断し、戸・門の開口だけ通す。@param plan 間取り @param a 出発セル @param b 隣接セル @returns 両方が敷地内の通行可能域で、境界を通れるか */
export function canWalkBetween(plan: Floorplan, a: Cell, b: Cell): boolean {
  if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) !== 1) return false;
  const first = key(a.x, a.y), second = key(b.x, b.y);
  if (!plan.site.includes(first) || !plan.site.includes(second) || !plan.walkable.includes(first) || !plan.walkable.includes(second)) return false;
  const crossing = { x: (a.x + b.x + 1) / 2, y: (a.y + b.y + 1) / 2 };
  for (const wall of plan.walls) {
    const start = position(wall.start, plan.division), end = position(wall.end, plan.division), horizontal = start.y === end.y;
    if (horizontal === (a.y === b.y)) continue;
    if (horizontal ? crossing.y !== start.y || crossing.x <= Math.min(start.x, end.x) || crossing.x >= Math.max(start.x, end.x)
      : crossing.x !== start.x || crossing.y <= Math.min(start.y, end.y) || crossing.y >= Math.max(start.y, end.y)) continue;
    let open = false;
    for (const fixture of plan.fixtures) {
      if (fixture.parentId !== wall.id || fixture.kind === 'window') continue;
      const s = position(fixture.start, plan.division), e = position(fixture.end, plan.division);
      const value = horizontal ? crossing.x - start.x : crossing.y - start.y, from = horizontal ? s.x : s.y, to = horizontal ? e.x : e.y;
      if (value > Math.min(from, to) && value < Math.max(from, to)) open = true;
    }
    if (!open) return false;
  }
  return true;
}
