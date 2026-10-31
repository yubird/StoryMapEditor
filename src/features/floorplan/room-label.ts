import type { Cell } from '../../models/map.ts';
import type { Floorplan, PlanRoom } from './model.ts';
import { center, point, position } from '../../utils/grid.ts';
/** 名称範囲と同じ中央算出を使い、手動位置の小数も維持する。@param room 部屋 @param division 分割数 @returns 小数を含む分割座標 */
export function roomLabelPosition(room: PlanRoom, division: number): Cell {
  const at = position(room.label ?? center(room.cells, division), division);
  return at;
}
/** 保存用の全階の部屋文字位置を小数のまま確定する。編集中のデータは変更しない。@param plan 元の間取り @returns 文字位置を正規化した間取り */
export function normalizeRoomLabels(plan: Floorplan): Floorplan {
  const rooms: PlanRoom[] = [];
  for (const room of plan.rooms) { const at = roomLabelPosition(room, plan.division); rooms.push({ ...room, label: point(at.x, at.y, plan.division) }); }
  const result: Floorplan = { ...plan, rooms };
  if (plan.basement) result.basement = normalizeRoomLabels(plan.basement);
  if (plan.upperFloors) { result.upperFloors = []; for (const floor of plan.upperFloors) result.upperFloors.push(normalizeRoomLabels(floor)); }
  return result;
}
