/**
 * @file 床材を移動・伸縮した後の配置と選択範囲を求める。
 * @see [間取りの編集](../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import type { Cell, CellKey } from '../../models/map.ts';
import { bounds, cell, key, rectangle } from '../../utils/grid.ts';
import type { FloorMaterial, Floorplan } from './model.ts';

/**
 * 床材の移動・拡縮候補を作る。元範囲との重なりは許可し、壁・塀は参照しない。
 * @param plan 編集前の間取り
 * @param original 元の選択セル
 * @param material 床材
 * @param delta 移動量または右下境界座標
 * @param resize 四角形の拡縮か
 * @returns 床材辞書と新しい選択セル、配置不可なら例外
 */
export function editFloor(
  plan: Floorplan,
  original: CellKey[],
  material: FloorMaterial,
  delta: Cell,
  resize = false,
): { floors: Floorplan['floors']; cells: CellKey[] } {
  const b = bounds(original);
  const cells: CellKey[] = [];
  if (resize) {
    cells.push(
      ...rectangle(
        { x: b.x, y: b.y },
        { x: Math.max(b.x, Math.round(delta.x) - 1), y: Math.max(b.y, Math.round(delta.y) - 1) },
      ),
    );
  } else {
    for (const value of original) {
      const p = cell(value);
      cells.push(key(p.x + delta.x, p.y + delta.y));
    }
  }
  const floors = { ...plan.floors };
  const site = new Set(plan.site);
  for (const value of original) {
    delete floors[value];
  }
  for (const value of cells) {
    const p = cell(value);
    if (
      p.x < 0 ||
      p.y < 0 ||
      p.x >= plan.cols * plan.division ||
      p.y >= plan.rows * plan.division ||
      !site.has(value)
    ) {
      throw new Error('床材を敷地外には配置できません。');
    }
    if (floors[value] !== undefined) {
      throw new Error('既存の床材とは重ねられません。');
    }
    floors[value] = material;
  }
  return { floors, cells };
}
