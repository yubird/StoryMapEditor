import type { FixtureMaterialId } from './materials.ts';
import type { CellKey, Division, Edge, GridPoint, Facility, Paint, Track, StairDirection } from '../../models/map.ts';

export type FloorMaterial = 'wood' | 'tatami' | 'earth' | 'stone';
export interface PlanWall { id: string; kind: 'wall' | 'fence'; start: GridPoint; end: GridPoint }
export interface PlanFixture { id: string; parentId: string; kind: 'door' | 'window' | 'gate'; start: GridPoint; end: GridPoint; material: string; materialId?: FixtureMaterialId; transparency: number }
export interface PlanRoom { id: string; name: string; cells: CellKey[] }
export interface PlanEntrance { id: string; number: 1 | 2 | 3 | 4; side: Edge; order: number; x: number | null; y: number | null }
export interface Floorplan {
  id: string;
  level: '1階';
  cellMeters: 1;
  cols: number;
  rows: number;
  division: Division;
  site: CellKey[];
  walkable: CellKey[];
  paint: Partial<Record<CellKey, Paint>>;
  stairs: Partial<Record<CellKey, StairDirection>>;
  tracks: Partial<Record<CellKey, Track>>;
  stations: Facility[];
  floors: Partial<Record<CellKey, FloorMaterial>>;
  rooms: PlanRoom[];
  walls: PlanWall[];
  fixtures: PlanFixture[];
  entrances: PlanEntrance[];
  inherited: boolean;
}
export const FLOOR_MATERIALS: Record<FloorMaterial, { name: string; color: string }> = {
  wood: { name: '板張り', color: '#ddbc91' }, tatami: { name: '畳', color: '#d6dfa8' },
  earth: { name: '土間', color: '#e1c0a9' }, stone: { name: '石敷き', color: '#d8d8d8' },
};
