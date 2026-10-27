import type { PlanObject } from '../placed-assets/objects.ts';
import type { FixtureMaterialId } from './materials.ts';
import type { CellKey, Division, Edge, GridPoint, Facility, Paint, Track, NameRange } from '../../models/map.ts';

export type FloorMaterial = 'wood' | 'tatami' | 'earth' | 'stone';
export interface LevelConnection {
  id: string;
  kind: 'ladder' | 'stairs';
  stairKind: 'standard' | 'steep';
  /** 幅（m）。1mまたは0.5m。 */
  width: 1 | 0.5;
  direction: Edge;
  target: number;
  /** 設置元の階番号。地下1階は0、地上階は1以上。 */
  sourceLevel: number;
  origin: { x: number; y: number };
  previousFloors: Partial<Record<CellKey, FloorMaterial>>;
}
export interface PlanWall { id: string; kind: 'wall' | 'fence'; start: GridPoint; end: GridPoint }
export interface PlanFixture { id: string; parentId: string; kind: 'door' | 'window'; start: GridPoint; end: GridPoint; material: string; materialId: FixtureMaterialId; transparency: number; fixtureVersion: 1; waistHeightCm?: number; sillHeightCm?: number; openingHeightCm?: number; shutters?: boolean }
export interface PlanRoom { fontSize?: number; label?: GridPoint; subtitle?: string; writing?: import('../labels/writing.ts').Writing; id: string; name: string; cells: CellKey[] }
export interface PlanEntrance { id: string; number: 1 | 2 | 3 | 4; side: Edge; order: number; x: number | null; y: number | null }
export interface Floorplan {
  id: string;
  level: '地下1階' | `${number}階`;
  cellMeters: 1;
  cols: number;
  rows: number;
  division: Division;
  site: CellKey[];
  walkable: CellKey[];
  paint: Partial<Record<CellKey, Paint>>;
  tracks: Partial<Record<CellKey, Track>>;
  stations: Facility[];
  objects: PlanObject[];
  floors: Partial<Record<CellKey, FloorMaterial | 'hole'>>;
  rooms: PlanRoom[];
  walls: PlanWall[];
  fixtures: PlanFixture[];
  entrances: PlanEntrance[];
  inherited: boolean;
  basement?: Floorplan;
  upperFloors?: Floorplan[];
  labels?: NameRange[];
  connections?: LevelConnection[];
}
export const FLOOR_MATERIALS: Record<FloorMaterial, { name: string; color: string }> = {
  wood: { name: '板張り', color: '#ddbc91' }, tatami: { name: '畳', color: '#d6dfa8' },
  earth: { name: '土間', color: '#e1c0a9' }, stone: { name: '石敷き', color: '#d8d8d8' },
};
