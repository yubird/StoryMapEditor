import { invalidateMapCell } from '../canvas/map-blocks.ts';
import { PAINTS, type CellKey, type MapDocument, type Paint } from '../../models/map.ts';
import { paintTerrain } from './stairs.ts';

export type EnvironmentTool = Paint | 'erase' | 'track' | 'track-double' | 'track-point' | 'track-erase';
export type Landscape = Pick<MapDocument, 'cols' | 'rows' | 'division' | 'paint' | 'tracks' | 'facilities'>;
/** 地形・軌道の共通ツールか調べる。@param tool 操作 @returns 共通ブラシか */
export function isEnvironmentTool(tool: string): tool is EnvironmentTool { return Object.hasOwn(PAINTS, tool) || ['erase', 'track', 'track-double', 'track-point', 'track-erase'].includes(tool); }
/** 同じ地形・軌道ブラシを両モードへ適用する。@param doc 塗り先 @param at セル @param tool 操作 @returns なし */
export function paintEnvironment(doc: Pick<MapDocument, 'paint' | 'tracks'> & Partial<Pick<MapDocument, 'stairs' | 'directions' | 'division'>>, at: CellKey, tool: EnvironmentTool): void {
  if (tool === 'track') doc.tracks[at] = { ...doc.tracks[at], kind: 'single' };
  else if (tool === 'track-double') { if (doc.tracks[at]) doc.tracks[at] = { ...doc.tracks[at]!, kind: 'double' }; }
  else if (tool === 'track-point') { if (doc.tracks[at]) doc.tracks[at] = { ...doc.tracks[at]!, point: true }; }
  else if (tool === 'track-erase') delete doc.tracks[at];
  else { paintTerrain(doc, at, tool === 'erase' ? undefined : tool); return; }
  invalidateMapCell(doc, at);
}
