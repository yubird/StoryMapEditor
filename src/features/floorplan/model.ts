import type { FixtureMaterialId } from './materials.ts';
import type { CellKey, Division, Edge, GridPoint, Facility, Paint, Track } from '../../models/map.ts';

export type FloorMaterial = 'wood' | 'tatami' | 'earth' | 'corridor';
export interface PlanWall { id: string; kind: 'wall' | 'fence'; start: GridPoint; end: GridPoint; thickness: number }
export interface PlanFixture { id: string; parentId: string; kind: 'door' | 'window' | 'gate'; start: GridPoint; end: GridPoint; material: string; materialId?: FixtureMaterialId; transparency: number }
export interface PlanRoom { id: string; name: string; cells: CellKey[] }
export interface PlanConnection { x: number; y: number; side: Edge; road: 'road' | 'street' | null }
export interface Floorplan {
  id: string;
  level: '1階';
  cellMeters: 1;
  cols: number;
  rows: number;
  division: Division;
  site: CellKey[];
  paint: Partial<Record<CellKey, Paint>>;
  tracks: Partial<Record<CellKey, Track>>;
  stations: Facility[];
  floors: Partial<Record<CellKey, FloorMaterial>>;
  rooms: PlanRoom[];
  walls: PlanWall[];
  fixtures: PlanFixture[];
  connection: PlanConnection | null;
  inherited: boolean;
}
export const FLOOR_MATERIALS: Record<FloorMaterial, { name: string; color: string }> = {
  wood: { name: '板張り', color: '#ddbc91' }, tatami: { name: '畳', color: '#d6dfa8' },
  earth: { name: '土間', color: '#e1c0a9' }, corridor: { name: '廊下', color: '#f1e6c8' },
};
