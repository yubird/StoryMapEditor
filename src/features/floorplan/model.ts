/**
 * @file 間取りの各階や壁・部屋・建具の型と床材を定義する。
 * @see [地域・間取りの基本編集](../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import type { Light } from '../lights/model.ts';
import type { PlanPillar } from './pillars.ts';
import type { PlanObject } from '../placed-assets/objects.ts';
import type { FixtureMaterialId } from './fixture-materials.ts';
import type { CellKey, Division, Edge, GridPoint, Facility, Paint, Track, NameRange } from '../../models/map.ts';

export type FloorMaterial = 'wood' | 'tatami' | 'earth' | 'stone';
export interface LevelConnection {
  id: string;
  kind: 'ladder' | 'stairs';
  stairKind: 'standard' | 'steep';
  /** 新形式階段の長さ（基準セル数）。省略時は従来の2または3。 */
  length?: number;
  /** 幅（m）。分割セル刻み、梯子は最大1m、階段は最大2m。 */
  width: number;
  /** 梯子が所属する設置元の壁。 */
  parentWallId?: string;
  /** 接続先に自動作成した壁。 */
  generatedWallId?: string;
  direction: Edge;
  target: number;
  /** 設置元の階番号。地下1階は0、地上階は1以上。 */
  sourceLevel: number;
  origin: { x: number; y: number };
  previousFloors: Partial<Record<CellKey, FloorMaterial>>;
}
export interface PlanWall {
  id: string;
  kind: 'wall' | 'fence';
  start: GridPoint;
  end: GridPoint;
}
export interface PlanFixture {
  id: string;
  parentId: string;
  kind: 'door' | 'window';
  start: GridPoint;
  end: GridPoint;
  material: string;
  materialId: FixtureMaterialId;
  transparency: number;
  waistHeightCm?: number;
  sillHeightCm?: number;
  openingHeightCm?: number;
  shutters?: boolean;
  sourcePresetName?: string;
  configuration?: import('../fixture-presets/model.ts').Configuration;
}
export interface PlanRoom {
  fontSize?: number;
  label?: GridPoint;
  subtitle?: string;
  writing?: import('../labels/writing.ts').Writing;
  id: string;
  name: string;
  cells: CellKey[];
}
export interface PlanEntrance {
  id: string;
  number: 1 | 2 | 3 | 4;
  side: Edge;
  order: number;
  x: number | null;
  y: number | null;
}
export interface Floorplan {
  lights?: Light[];
  /** 全階共通の編集時の行・列の対応。1階のモデルで保持する。 */
  editGrid?: import('../canvas/drawing-grid.ts').DrawingGrid;
  /** トンネル。 */
  tunnels?: import('../tunnel/model.ts').Tunnel[];
  buildings?: import('./buildings.ts').PlanBuilding[];
  id: string;
  level: '地下1階' | `${number}階`;
  cellMeters: 1;
  cols: number;
  rows: number;
  division: Division;
  site: CellKey[];
  paint: Partial<Record<CellKey, Paint>>;
  tracks: Partial<Record<CellKey, Track>>;
  trackLines?: import('../track/model.ts').TrackSegment[];
  /** 地形に重ねた段差。旧データでは省略される。 */
  stairs?: import('../../models/map.ts').MapDocument['stairs'];
  stations: Facility[];
  objects: PlanObject[];
  floors: Partial<Record<CellKey, FloorMaterial | 'hole'>>;
  rooms: PlanRoom[];
  walls: PlanWall[];
  pillars?: PlanPillar[];
  fixtures: PlanFixture[];
  entrances: PlanEntrance[];
  inherited: boolean;
  basement?: Floorplan;
  upperFloors?: Floorplan[];
  labels?: NameRange[];
  connections?: LevelConnection[];
}
export const FLOOR_MATERIALS: Record<FloorMaterial, { name: string; color: string }> = {
  wood: { name: '板張り', color: '#b8733b' },
  tatami: { name: '畳', color: '#d6dfa8' },
  earth: { name: '土間', color: '#e2c6a9' },
  stone: { name: '石敷き', color: '#d8d8d8' },
};
