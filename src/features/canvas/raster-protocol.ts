import type { Division, MapDocument } from '../../models/map.ts';
export interface RasterRun {
  x: number;
  y: number;
  width: number;
  color: string;
}
export type RasterJob =
  | {
      kind: 'map';
      pixels: number;
      size: number;
      x: number;
      y: number;
      division: Division;
      paint: MapDocument['paint'];
      tracks: MapDocument['tracks'];
      stairs: MapDocument['stairs'];
    }
  | { kind: 'runs'; pixels: number; ratio: number; step: number; x: number; y: number; runs: RasterRun[] };
export interface RasterResult {
  id: number;
  image?: ImageBitmap;
  error?: string;
}
