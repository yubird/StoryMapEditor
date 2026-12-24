import type { PlanWall, LevelConnection } from './model.ts';
import { position } from '../../utils/grid.ts';
import { CANVAS_METRICS } from '../canvas/metrics.ts';
import { layoutBounds } from './connection-layout.ts';

/**
 * 配置範囲を変えず、境界に接する壁が張り出す部分だけ本体の表示範囲から除く。
 * @param connection 階段・梯子
 * @param walls 表示階の壁・塀
 * @param division 分割数
 * @returns メートル単位の本体表示矩形
 */
export function connectionDisplayBounds(connection: LevelConnection, walls: PlanWall[], division: number) {
  const bounds = layoutBounds(connection);
  const half = CANVAS_METRICS.wall.thicknessMeters / 2;
  const epsilon = 1e-8;
  let left = bounds.x;
  let top = bounds.y;
  let right = bounds.x + bounds.width;
  let bottom = bounds.y + bounds.height;
  for (const wall of walls) {
    const a = position(wall.start, division);
    const b = position(wall.end, division);
    if (a.y === b.y) {
      const y = a.y / division;
      const start = Math.min(a.x, b.x) / division;
      const end = Math.max(a.x, b.x) / division;
      if (end <= bounds.x + epsilon || start >= bounds.x + bounds.width - epsilon) {
        continue;
      }
      if (Math.abs(y - bounds.y) < epsilon) {
        top = Math.max(top, y + half);
      }
      if (Math.abs(y - bounds.y - bounds.height) < epsilon) {
        bottom = Math.min(bottom, y - half);
      }
    } else if (a.x === b.x) {
      const x = a.x / division;
      const start = Math.min(a.y, b.y) / division;
      const end = Math.max(a.y, b.y) / division;
      if (end <= bounds.y + epsilon || start >= bounds.y + bounds.height - epsilon) {
        continue;
      }
      if (Math.abs(x - bounds.x) < epsilon) {
        left = Math.max(left, x + half);
      }
      if (Math.abs(x - bounds.x - bounds.width) < epsilon) {
        right = Math.min(right, x - half);
      }
    }
  }
  return { x: left, y: top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}
