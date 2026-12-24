import type { Cell, CellKey } from '../../models/map.ts';
import { key, position } from '../../utils/grid.ts';
import type { Floorplan } from '../floorplan/model.ts';

/**
 * 壁・塀とクリック位置の塗りの切り替わりで止まる塗りつぶし範囲を求める。建具も親壁の境界を維持する。柱は下地の塗りを分断しない。
 * @param plan 間取り
 * @param start 起点セル
 * @param tool 塗るブラシ
 * @param allowOpen 描画端で止めて範囲を返すか
 * @returns 塗るセル、描画範囲外へ漏れる場合はnull
 */
export function floorplanFill(plan: Floorplan, start: Cell, tool: string, allowOpen = false): CellKey[] | null {
  const width = plan.cols * plan.division;
  const height = plan.rows * plan.division;
  const barriers = new Set<string>();
  const site = new Set(plan.site);
  if (start.x < 0 || start.y < 0 || start.x >= width || start.y >= height) {
    return null;
  }
  for (const wall of plan.walls) {
    const a = position(wall.start, plan.division);
    const b = position(wall.end, plan.division);
    if (a.y === b.y) {
      for (let x = Math.min(a.x, b.x); x < Math.max(a.x, b.x); x++) {
        barriers.add(`h:${x},${a.y}`);
      }
    } else {
      for (let y = Math.min(a.y, b.y); y < Math.max(a.y, b.y); y++) {
        barriers.add(`v:${a.x},${y}`);
      }
    }
  }
  /**
   * 対象レイヤーの既存素材を返す。
   * @param value セル
   * @returns 素材または未塗装
   */
  function material(value: CellKey): string | undefined {
    return tool.startsWith('floor-')
      ? plan.floors[value]
      : tool === 'track' || tool === 'track-double'
        ? plan.tracks[value]?.kind
        : plan.paint[value];
  }
  const seed = key(start.x, start.y);
  const original = material(seed);
  const result: CellKey[] = [];
  const queue: Cell[] = [start];
  const visited = new Set<CellKey>([seed]);
  if (tool.startsWith('floor-') && !site.has(seed)) {
    return [];
  }
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i];
    result.push(key(at.x, at.y));
    for (const next of [
      { x: at.x - 1, y: at.y },
      { x: at.x + 1, y: at.y },
      { x: at.x, y: at.y - 1 },
      { x: at.x, y: at.y + 1 },
    ]) {
      const edge = at.x !== next.x ? `v:${Math.max(at.x, next.x)},${at.y}` : `h:${at.x},${Math.max(at.y, next.y)}`;
      if (barriers.has(edge)) {
        continue;
      }
      if (next.x < 0 || next.y < 0 || next.x >= width || next.y >= height) {
        if (allowOpen) {
          continue;
        }
        return null;
      }
      const value = key(next.x, next.y);
      if (visited.has(value) || material(value) !== original || (tool.startsWith('floor-') && !site.has(value))) {
        continue;
      }
      visited.add(value);
      queue.push(next);
    }
  }
  return result;
}
