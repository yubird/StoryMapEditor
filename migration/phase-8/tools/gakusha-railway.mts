import type { Floorplan } from '../../../src/features/floorplan/model.ts';
import type { Cell, CellKey, Facility } from '../../../src/models/map.ts';
import { center, point, rectangle } from '../../../src/utils/grid.ts';
import { nearestEntrance } from '../../../src/features/placed-assets/entrances.ts';

/** 元シート座標を学舎試験移行の格子へ換算する。@param x 列境界 @param y 行境界 @returns 0.25m格子座標 */
function transform(x: number, y: number): Cell { return { x: 16 + Math.round(x * 16 / 9), y: 16 + Math.round(y * 1.5) }; }
/** 点と線分との距離を求める。@param p 点 @param a 始点 @param b 終点 @returns 格子単位の距離 */
function distance(p: Cell, a: Cell, b: Cell): number { const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy))); return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); }

/** 学舎敷地外の単線を2m幅、島式ホームを1m幅の試験配置にする。@param plan 更新する1F @returns 更新した駅 */
export function setGakushaRailway(plan: Floorplan): Facility {
  if (plan.cols !== 90 || plan.rows !== 78 || plan.division !== 4) throw new Error('学舎試験移行と異なる格子のため更新を中止しました。');
  // 旧試験のホーム下地だけを取り除き、その他の地形は保つ。
  const left = transform(72, 0).x, right = transform(88, 0).x, upper = transform(0, 178.5).y;
  for (let y = upper + 5; y <= transform(0, 181.5).y + 6; y++) for (let x = left; x < right; x++) if (plan.paint[`${x},${y}`] === 'stone') delete plan.paint[`${x},${y}`];
  const paths = [ [[0,176.5,0],[58.5,176.5,0],[64,178.5,0],[96.5,178.5,0],[102,176.5,0],[105,176.5,0]], [[58.5,176.5,0],[71.5,181.5,8],[88.5,181.5,8],[102,176.5,0]] ];
  plan.tracks = {};
  for (const path of paths) for (let i = 1; i < path.length; i++) {
    const first = path[i - 1], second = path[i], a = transform(first[0], first[1]), b = transform(second[0], second[1]); a.y += first[2]; b.y += second[2];
    for (let y = Math.floor(Math.min(a.y,b.y)-4); y < Math.ceil(Math.max(a.y,b.y)+4); y++) for (let x = Math.max(16,Math.floor(Math.min(a.x,b.x)-4)); x < Math.ceil(Math.max(a.x,b.x)+4); x++) if (distance({x:x+.5,y:y+.5},a,b)<=4) plan.tracks[`${x},${y}`] = {kind: 'single'};
  }
  const lower = upper + 12, platform = rectangle({ x: left, y: upper + 4 }, { x: right - 1, y: lower - 5 });
  for (const at of platform) plan.paint[at] = 'stone';
  // 駅の軌道重複条件に必要な0.25mだけ北側の軌道へ重ねる。
  const stationCells: CellKey[] = rectangle({ x: 0, y: 0 }, { x: right - left - 1, y: 4 });
  const station: Facility = { id: 'gakusha-mae', kind: 'station', name: '学舎前駅（島式・無人）', appeared: false, brushed: true, origin: point(left, upper + 3, 4), cells: stationCells, label: center(platform, 4), fontSize: 14, entrances: [] };
  station.entrances = [nearestEntrance(station, 4, { x: (right - left) / 8, y: 0 }, 'top')];
  const stations: Facility[] = []; for (const existing of plan.stations) if (existing.id !== station.id) stations.push(existing); stations.push(station); plan.stations = stations;
  return station;
}
