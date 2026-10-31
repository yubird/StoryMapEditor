import type { CellKey } from '../../models/map.ts';
import type { LevelConnection } from './model.ts';
import { key } from '../../utils/grid.ts';

// 旧保存の接続形状。移行終了後は本ファイルとlayoutVersion省略時の分岐を削除できる。
/** 旧配置の占有範囲。互換読み込みの検証だけに使う。@param c 旧接続 @param n 分割 @returns セル */
export function legacyConnectionCells(c:LevelConnection,n:number):CellKey[]{const d={x:c.direction==='left'?-1:c.direction==='right'?1:0,y:c.direction==='top'?-1:c.direction==='bottom'?1:0},count=c.kind==='ladder'?1:c.stairKind==='standard'?3:2,result:CellKey[]=[];for(let i=0;i<count;i++)for(let y=0;y<(d.y?n:c.width*n);y++)for(let x=0;x<(d.x?n:c.width*n);x++)result.push(key((c.origin.x+d.x*i)*n+x,(c.origin.y+d.y*i)*n+y));return result;}
