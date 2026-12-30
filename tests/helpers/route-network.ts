/**
 * @file 経路と線路の単体試験に使う道路セルと線分を作る。
 * @see [試験データと補助処理](../../docs/test-and-specification.md#fixtureと補助処理)
 */
import type { CellKey } from '../../src/models/map.ts';
import type { TrackSegment } from '../../src/features/track/model.ts';
import { point } from '../../src/utils/grid.ts';

/** 道路の矩形・階段・穴を同じ記法で作る。@param rows 上から順の道路行 @returns 道路集合 */
export function roads(...rows:string[]): Set<CellKey> {
  const result=new Set<CellKey>();
  for(const [y,row] of rows.entries()) for(let x=0;x<row.length;x++) if(row[x]==='#') result.add(`${x},${y}`);
  return result;
}

/** 分割セル座標から試験線を作る。@param id ID @param ax 始点列 @param ay 始点行 @param bx 終点列 @param by 終点行 @returns 線路 */
export function line(id: string, ax: number, ay: number, bx: number, by: number): TrackSegment { return { id, start: point(ax, ay, 4), end: point(bx, by, 4) }; }
