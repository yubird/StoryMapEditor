/**
 * @file 地形と線路を含む周辺環境の塗りと消去を扱う。
 * @see [ブラシ系共通仕様](../../../docs/specs/L5/editor.brush.md)
 */
import { key } from '../../utils/grid.ts';
import { invalidateMapCell } from '../canvas/map-blocks.ts';
import { PAINTS, type CellKey, type MapDocument, type Paint } from '../../models/map.ts';
import { paintTerrain } from './terrain-brush.ts';

export type EnvironmentTool = Paint | 'erase' | 'track' | 'track-double' | 'track-point' | 'track-erase';
export type Landscape = Pick<
  MapDocument,
  'cols' | 'rows' | 'division' | 'paint' | 'tracks' | 'trackLines' | 'facilities' | 'tunnels'
>;
/**
 * 地形・線路の共通ツールか調べる。
 * @param tool 操作
 * @returns 共通ブラシか
 */
export function isEnvironmentTool(tool: string): tool is EnvironmentTool {
  return Object.hasOwn(PAINTS, tool) || tool === 'erase';
}
/**
 * 同じ地形・線路ブラシを両モードへ適用する。
 * @param doc 塗り先
 * @param at セル
 * @param tool 操作
 * @returns なし
 */
export function paintEnvironment(
  doc: Pick<MapDocument, 'paint' | 'tracks'> & Partial<Pick<MapDocument, 'stairs' | 'directions' | 'division'>>,
  at: CellKey,
  tool: EnvironmentTool,
): void {
  if (tool === 'track') {
    doc.tracks[at] = { ...doc.tracks[at], kind: 'single' };
  } else if (tool === 'track-double') {
    if (doc.tracks[at]) {
      doc.tracks[at] = { ...doc.tracks[at]!, kind: 'double' };
    }
  } else if (tool === 'track-point') {
    if (doc.tracks[at]) {
      doc.tracks[at] = { ...doc.tracks[at]!, point: true };
    }
  } else if (tool === 'track-erase') {
    delete doc.tracks[at];
  } else {
    paintTerrain(doc, at, tool === 'erase' ? undefined : tool);
    return;
  }
  invalidateMapCell(doc, at);
}

/**
 * 地形・街道・その他の道を独立した消去対象として扱う。
 * @param doc 塗り先
 * @param at セル
 * @param targets 消去対象
 * @returns なし
 */
export function eraseEnvironment(
  doc: Parameters<typeof paintEnvironment>[0] & Pick<MapDocument, 'lights'>,
  at: CellKey,
  targets: ReadonlySet<string>,
): void {
  if (targets.has('lights') && doc.lights?.length) {
    doc.lights = doc.lights.filter(
      /**
       * 消去セルの外の光源を残す。
       * @param light 光源
       * @returns 残すか
       */
      light => key(light.cell.x, light.cell.y) !== at,
    );
  }
  const paint = doc.paint[at];
  if (!paint) {
    return;
  }
  if (targets.has(paint === 'road' || paint === 'street' ? paint : 'terrain')) {
    paintEnvironment(doc, at, 'erase');
  }
}
