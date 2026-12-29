/**
 * @file ワールドの輪郭と陸地の塗り方を独立して定義する。
 * @see [ワールド](../../../../docs/specs/L5/editor.world.md)
 */
import type { Paint } from '../../../models/map.ts';

type Pattern =
  | { kind: 'inland' | 'peninsula' }
  | { kind: 'mainland'; feature: 'coast' | 'offshore' | 'cape' }
  | { kind: 'single'; minArea: number; maxIslets: number; maxExtra: number }
  | { kind: 'islands'; count: readonly [number, number]; dominant: boolean }
  | { kind: 'basin'; open: boolean }
  | { kind: 'passage'; invert: boolean };

export type Landform = Pattern & { title: string; salt: number };

// 並び替えや追加で既存の輪郭が変わらないように、抽選には添字を使わない。
export const LANDFORMS = {
  inland: { title: '大陸', salt: 8, kind: 'inland' },
  coast: { title: '海岸のある大陸', salt: 9, kind: 'mainland', feature: 'coast' },
  offshore: { title: '大陸と島々', salt: 6, kind: 'mainland', feature: 'offshore' },
  cape: { title: '大陸と半島', salt: 7, kind: 'mainland', feature: 'cape' },
  peninsula: { title: '半島', salt: 11, kind: 'peninsula' },
  single: { title: '大きな島', salt: 10, kind: 'single', minArea: 0.43, maxIslets: 2, maxExtra: 0.004 },
  satellite: { title: '離島を伴う島', salt: 0, kind: 'islands', count: [3, 6], dominant: true },
  archipelago: { title: '群島', salt: 1, kind: 'islands', count: [5, 9], dominant: false },
  lake: { title: '大湖', salt: 2, kind: 'basin', open: false },
  inlet: { title: '内海', salt: 3, kind: 'basin', open: true },
  channel: { title: '海峡', salt: 4, kind: 'passage', invert: false },
  bridge: { title: '地峡', salt: 5, kind: 'passage', invert: true },
} as const satisfies Record<string, Landform>;

// 草・森林の下限は水分値。土・砂利主体では高地の土を砂利にする。
export const COVERS = {
  water: { title: '水域のみ', vegetation: null },
  forest: { title: '森林主体', vegetation: { grass: 31, forest: 44, gravelAbove: Infinity } },
  grass: { title: '草原主体', vegetation: { grass: 36, forest: 63, gravelAbove: Infinity } },
  dry: { title: '土・砂利主体', vegetation: { grass: 65, forest: 82, gravelAbove: 1.81 } },
} as const;

// 生成中だけ使うセル値。0は未設定。既存の地形IDを通して描画色を得る。
export const TERRAIN_PALETTE = [
  null,
  'water',
  'mountain',
  'grass',
  'forest',
  'earth',
  'gravel',
] as const satisfies readonly (Paint | null)[];
export interface TerrainSettings {
  landform: keyof typeof LANDFORMS;
  cover: keyof typeof COVERS;
  seed: number;
  mountainSeed: number;
  mountains: number;
  humidity: number;
}

export const MATERIAL = {
  water: TERRAIN_PALETTE.indexOf('water'),
  mountain: TERRAIN_PALETTE.indexOf('mountain'),
  grass: TERRAIN_PALETTE.indexOf('grass'),
  forest: TERRAIN_PALETTE.indexOf('forest'),
  earth: TERRAIN_PALETTE.indexOf('earth'),
  gravel: TERRAIN_PALETTE.indexOf('gravel'),
} as const;
