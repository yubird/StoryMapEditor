/**
 * @file 地域の編集文書とワールドと共有する描画データの型を定義する。
 * @see [関連仕様](../../docs/specs/architecture.md)
 */
import type { Light } from '../features/lights/model.ts';
import type { Floorplan } from '../features/floorplan/model.ts';

export type Division = 1 | 2 | 4;
export interface GridPoint {
  X: number;
  Y: number;
  SX: number;
  SY: number;
}
export type CellKey = `${number},${number}`;
export type Paint = 'road' | 'street' | 'water' | 'grass' | 'forest' | 'mountain' | 'earth' | 'stone' | 'gravel';
export type StairDirection = 'horizontal' | 'vertical';
export interface Track {
  kind: 'single' | 'double';
  point?: boolean;
}
export interface DirectionMarker {
  labelGap?: number;
  writing?: Writing;
  showLabel?: boolean;
  fontSize?: number;
  labelSide?: Edge;
  id: string;
  name: string;
  position: GridPoint;
  warning: boolean;
}
export interface FacilityEntrance {
  /** 地域の駅で通常ルートの接続先となった出入り口の固定ID。 */
  id?: string;
  side: Edge;
  x: number;
  y: number;
  automatic: boolean;
}
import type { Writing } from '../features/labels/writing.ts';
export interface Facility {
  subtitle?: string;
  paletteId?: string;
  fillColor?: string;
  writing?: Writing;
  floorplan?: Floorplan;
  /** パッケージ内の間取りへの参照。未表示の間取り本体は保持しない。 */
  floorplanId?: string;
  /** 未表示の間取り内の家具名。保存元の軽量索引から復元する。 */
  floorplanFurnitureNames?: string[];
  id: string;
  kind: 'facility' | 'station';
  name: string;
  origin: GridPoint;
  cells: CellKey[];
  appeared: boolean;
  label: GridPoint;
  fontSize: number;
  entrances: FacilityEntrance[];
}
export interface NameRange {
  subtitle?: string;
  paletteId?: string;
  showRange?: boolean;
  fillColor?: string;
  translucent?: boolean;
  writing?: Writing;
  id: string;
  name: string;
  cells: CellKey[];
  label: GridPoint;
  fontSize: number;
}
/** 地域マップの表示倍率とスクロール位置。間取りの表示は保存しない。 */
export interface MapViewport {
  zoom: number;
  left: number;
  top: number;
}
/** 地域とワールドの描画・操作で共有する編集面。 */
export interface MapDrawing {
  routes?: import('../features/routing/network.ts').LineRoute[];
  /** 編集中の行・列の対応。作品ファイルには含めない。 */
  editGrid?: import('../features/canvas/drawing-grid.ts').DrawingGrid;
  /** 保存未対応の試用中トンネル。 */
  tunnels?: import('../features/tunnel/model.ts').Tunnel[];
  viewport?: MapViewport;
  name: string;
  cols: number;
  rows: number;
  cellMeters: number;
  division: Division;
  north: Edge;
  paint: Partial<Record<CellKey, Paint>>;
  stairs: Partial<Record<CellKey, StairDirection>>;
  tracks: Partial<Record<CellKey, Track>>;
  trackLines?: import('../features/track/model.ts').TrackSegment[];
  facilities: Facility[];
  labels: NameRange[];
  directions: DirectionMarker[];
}
/** 地域文書は基準セル8mに固定する。 */
export interface MapDocument extends MapDrawing {
  railRoutes?: import('../features/routing/rail-draft.ts').RailRoute[];
  lights?: Light[];
  workComments?: {
    regionId: string;
    layers: import('../features/comments/model.ts').ScenarioLayer[];
    data: import('../features/comments/model.ts').CommentData;
  };
  cellMeters: 8;
  palettes: import('../features/palette/palette.ts').Palettes;
  objectNames: { furniture: string[]; landscape: string[] };
  objectColors: string[];
}
export interface Cell {
  x: number;
  y: number;
}
export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}
export type Edge = 'left' | 'right' | 'top' | 'bottom';
export type Tool =
  | 'set-route'
  | 'tunnel'
  | 'route'
  | 'select'
  | Paint
  | 'erase'
  | 'facility'
  | 'station'
  | 'track'
  | 'track-double'
  | 'track-erase'
  | 'track-point'
  | 'direction'
  | 'stairs'
  | 'stairs-erase'
  | 'name'
  | 'name-brush'
  | 'name-place';
export const TRACK_COLOR = '#e5b93f';
export const STATION_COLOR = '#ffc000';
export const PAINTS: Record<Paint, { name: string; color: string }> = {
  road: { name: '街道', color: '#595959' },
  street: { name: 'その他の道', color: '#a5a5a5' },
  water: { name: '水域', color: '#b4c6e7' },
  forest: { name: '森林', color: '#91c58f' },
  mountain: { name: '山', color: '#768ca1' },
  earth: { name: '土', color: '#e1c0a9' },
  gravel: { name: '砂利', color: '#bcb8ae' },
  stone: { name: '石垣', color: '#bfbfbf' },
  grass: { name: '草', color: '#d2e69d' },
};
