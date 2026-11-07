import type { Cell, CellKey, Paint } from '../../models/map.ts';
import type { TrackSurface } from '../track/model.ts';
import type { Writing } from '../labels/writing.ts';

/** 保存対応前の編集用隧道。座標と幅は分割セル単位。 */
export interface Tunnel {
  id: string;
  kind: 'road' | 'track';
  path: Cell[];
  /** 操作中に点の間隔を保つための経路上の位相。 */
  dotPhase?: number;
  /** 各ガイド点の変形前の経路距離。ドラッグの影響範囲を安定させる。 */
  guideDistances?: number[];
  widths: [number, number];
  cells: CellKey[];
  tracks: { id: string; signature: string }[];
  /** 手動調整した名称の中心。分割セル単位。 */
  label?: Cell;
  name: string;
  subtitle: string;
  fontSize: number;
  writing: Writing;
}
/** 道路・軌道を持つ地域または間取り。 */
export interface TunnelSurface extends TrackSurface {
  cellMeters: number;
  paint: Partial<Record<CellKey, Paint>>;
  tunnels?: Tunnel[];
}
