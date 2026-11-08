import { objectCells } from '../placed-assets/objects.ts';
import { floorNumber } from './floors.ts';
import type { Cell, CellKey } from '../../models/map.ts';
import { key, position } from '../../utils/grid.ts';
import type { Floorplan } from './model.ts';

/** 階に応じて通行指定の下地が成立するか調べる。1階・地下は床不要、上層は通常床が必要。@param plan 間取り @param at セル @returns 下地が成立するか */
export function supportsWalkable(plan: Floorplan, at: CellKey): boolean { return floorNumber(plan) <= 1 || plan.floors[at] !== undefined && plan.floors[at] !== 'hole'; }

/** 敷地と下地の条件を満たすセルを既存の通行指定へ追加する。@param plan 間取り @param cells 自動設定するセル @returns なし */
export function addWalkable(plan: Floorplan, cells: Iterable<CellKey>): void {
  const site = new Set(plan.site), walkable = new Set(plan.walkable);
  for (const at of cells) if (site.has(at) && supportsWalkable(plan, at)) walkable.add(at);
  plan.walkable = [...walkable];
}

/** 隣接する通行指定セルを結ぶ境界が通れるか調べる。階ごとの下地条件を確認し、窓・壁・塀は遮断し、戸・門の開口だけ通す。@param plan 間取り @param a 出発セル @param b 隣接セル @returns 両方が敷地内の通行可能域で、境界を通れるか */
export function canWalkBetween(plan: Floorplan, a: Cell, b: Cell): boolean {
  if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) !== 1) return false;
  const first = key(a.x, a.y), second = key(b.x, b.y);
  if (!plan.site.includes(first) || !plan.site.includes(second) || !plan.walkable.includes(first) || !plan.walkable.includes(second) || !supportsWalkable(plan, first) || !supportsWalkable(plan, second)) return false;
  for (const item of plan.objects) { const occupied = objectCells(item, plan.division); if (occupied.includes(first) || occupied.includes(second)) return false; }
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
