import type { PlanWall, PlanFixture } from './model.ts';
import { point, position } from '../../utils/grid.ts';
/**
 * 壁の伸縮後も建具の絶対位置を保ち、範囲外の建具を分離する。
 * @param original 元の壁
 * @param resized 編集壁
 * @param fixtures 全建具
 * @param division 分割数
 * @returns 残る建具と削除対象
 */
export function resizeWallFixtures(
  original: PlanWall,
  resized: PlanWall,
  fixtures: PlanFixture[],
  division: number,
): { kept: PlanFixture[]; removed: PlanFixture[] } {
  const a = position(original.start, division);
  const b = position(original.end, division);
  const c = position(resized.start, division);
  const d = position(resized.end, division);
  const dx = Math.sign(d.x - c.x);
  const dy = Math.sign(d.y - c.y);
  const length = Math.abs(d.x - c.x) + Math.abs(d.y - c.y);
  const reversed = dx !== Math.sign(b.x - a.x) || dy !== Math.sign(b.y - a.y);
  const kept: PlanFixture[] = [];
  const removed: PlanFixture[] = [];
  for (const fixture of fixtures) {
    if (fixture.parentId !== original.id) {
      kept.push(fixture);
      continue;
    }
    const s = position(fixture.start, division);
    const e = position(fixture.end, division);
    const start = (a.x + s.x - c.x) * dx + (a.y + s.y - c.y) * dy;
    const end = (a.x + e.x - c.x) * dx + (a.y + e.y - c.y) * dy;
    if (reversed || !length || start < 0 || end > length) {
      removed.push(fixture);
      continue;
    }
    kept.push({
      ...fixture,
      start: point(a.x + s.x - c.x, a.y + s.y - c.y, division),
      end: point(a.x + e.x - c.x, a.y + e.y - c.y, division),
    });
  }
  return { kept, removed };
}
