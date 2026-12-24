import type { Cell } from '../../models/map.ts';
import type { LevelConnection, PlanWall } from './model.ts';
import { position } from '../../utils/grid.ts';

/**
 * ドラッグ開始位置を初期配置幅の中央として、分割セル刻みの始点を求める。壁付属梯子は壁の端で収まる位置に制限する。
 * @param anchor 開始位置m
 * @param width ドラッグ開始時の配置幅m
 * @param direction 進行方向
 * @param division 分割数
 * @param wall 梯子の親壁
 * @returns 配置原点m
 */
export function centeredConnectionOrigin(
  anchor: Cell,
  width: number,
  direction: LevelConnection['direction'],
  division: number,
  wall?: PlanWall,
): Cell {
  const horizontal = direction === 'left' || direction === 'right';
  const result = {
    x: Math.round((anchor.x - (horizontal ? 0 : width / 2)) * division) / division,
    y: Math.round((anchor.y - (horizontal ? width / 2 : 0)) * division) / division,
  };
  if (wall) {
    const a = position(wall.start, division);
    const b = position(wall.end, division);
    if (a.x === b.x) {
      result.x = a.x / division;
      result.y = Math.max(Math.min(a.y, b.y) / division, Math.min(Math.max(a.y, b.y) / division - width, result.y));
    } else {
      result.y = a.y / division;
      result.x = Math.max(Math.min(a.x, b.x) / division, Math.min(Math.max(a.x, b.x) / division - width, result.x));
    }
  }
  return result;
}
